import { applyCommand, applyEffects, applySimpleMovement, commandLabel, mutationEffects } from '../../apps/studio/src/commands.js';
import { assertProject } from '../../apps/studio/src/core.js';
import { clone, stableStringify } from '../../apps/studio/src/util.js';
import { exportBundle } from '../../apps/studio/src/files.js';
import { fail } from '../errors.js';
import { opaqueId, secret, secretHash, stableHash } from '../auth/tokens.js';
import { SnapshotWriter } from './snapshot-writer.js';
import { gunzipSync } from 'node:zlib';

const COLORS = ['#C99068', '#6F88A3', '#798C69', '#9A7DAD', '#A46F68', '#5F8F8B'];
const iso = value => new Date(value).toISOString();
const plus = (now, milliseconds) => iso(now.getTime() + milliseconds);
const json = value => JSON.stringify(value);
const parse = value => JSON.parse(value);
const snapshotJson = value => value.startsWith('gzip:')
    ? gunzipSync(Buffer.from(value.slice(5), 'base64')).toString('utf8')
    : value;

export class RoomService {
    constructor(db, { now = () => new Date(), maxRoomsPerCreator = 10, maxPublicRoomCreationsPerHour = 5, maxHistoryBytes = 512 * 1024 * 1024, batchWindowMs = 50 } = {}) {
        this.db = db;
        this.now = now;
        this.maxRoomsPerCreator = maxRoomsPerCreator;
        this.maxPublicRoomCreationsPerHour = maxPublicRoomCreationsPerHour;
        this.maxHistoryBytes = maxHistoryBytes;
        this.batchWindowMs = batchWindowMs;
        this.queues = new Map();
        this.projects = new Map();
        this.hashes = new Map();
        this.historySizes = new Map();
        this.snapshotWriter = new SnapshotWriter(db);
        this.snapshotSchedule = new Map();
        this.snapshotFailures = new Map();
    }

    issueCreatorGrant({ ttlMs = 24 * 60 * 60 * 1000 } = {}) {
        const token = secret();
        const now = this.now();
        this.db.prepare(`INSERT INTO creator_grants(id, token_hash, expires_at, created_at)
                         VALUES (?, ?, ?, ?)`)
            .run(opaqueId('grant'), secretHash(token), plus(now, ttlMs), iso(now));
        return token;
    }

    createPrincipal(displayName, canCreateRooms = false) {
        const name = String(displayName || 'Participante').trim().slice(0, 80) || 'Participante';
        const principal = { id: opaqueId('principal'), displayName: name, canCreateRooms: Boolean(canCreateRooms) };
        this.db.prepare(`INSERT INTO principals(id, display_name, can_create_rooms, created_at)
                         VALUES (?, ?, ?, ?)`)
            .run(principal.id, principal.displayName, principal.canCreateRooms ? 1 : 0, iso(this.now()));
        return principal;
    }

    createSession(principalId, { canvasRoom } = {}) {
        const token = secret();
        const csrf = secret();
        const now = this.now();
        const session = {
            id: opaqueId('session'),
            token,
            csrf,
            principalId,
            absoluteExpiresAt: plus(now, 30 * 24 * 60 * 60 * 1000),
            inactiveExpiresAt: plus(now, 7 * 24 * 60 * 60 * 1000),
        };
        this.db.prepare(`INSERT INTO sessions(id, token_hash, principal_id, csrf_token, created_at, last_seen_at, absolute_expires_at, inactive_expires_at)
                         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
            .run(session.id, canvasRoom ? 'canvas:'+secretHash(canvasRoom+':'+token) : secretHash(token), principalId, csrf, iso(now), iso(now), session.absoluteExpiresAt, session.inactiveExpiresAt);
        return session;
    }

    establishPublicCreator(displayName, session = null) {
        const name = String(displayName || '').trim().slice(0, 80);
        if (!name)
            fail('DISPLAY_NAME_REQUIRED', 'Informe como você quer aparecer.');
        if (session) {
            this.db.prepare('UPDATE principals SET display_name = ?, can_create_rooms = 1 WHERE id = ?')
                .run(name, session.principalId);
            return { principal: { id: session.principalId, displayName: name, canCreateRooms: true }, session: null };
        }
        const principal = this.createPrincipal(name, true);
        return { principal, session: this.createSession(principal.id) };
    }

    redeemCreatorGrant(token, displayName) {
        const now = this.now();
        const transaction = this.db.transaction(() => {
            const grant = this.db.prepare('SELECT * FROM creator_grants WHERE token_hash = ?').get(secretHash(token));
            if (!grant || grant.used_at)
                fail('GRANT_INVALID', 'Este código de ativação é inválido ou já foi utilizado.', 403);
            if (grant.expires_at <= iso(now))
                fail('GRANT_EXPIRED', 'Este código de ativação expirou.', 403);
            const principal = this.createPrincipal(displayName, true);
            this.db.prepare('UPDATE creator_grants SET used_at = ? WHERE id = ?').run(iso(now), grant.id);
            const session = this.createSession(principal.id);
            return { principal, session };
        });
        return transaction();
    }

    sessionByToken(token, { touch = true, canvasRoom, chat } = {}) {
        if (!token)
            return null;
        const now = this.now();
        const row = this.db.prepare(`SELECT s.*, p.display_name, p.can_create_rooms, p.state AS principal_state
                                     FROM sessions s JOIN principals p ON p.id = s.principal_id
                                     WHERE s.token_hash = ?`).get(chat ? 'chat:'+secretHash(JSON.stringify([chat,token]))
                                         : canvasRoom ? 'canvas:'+secretHash(canvasRoom+':'+token) : secretHash(token));
        if (!row || row.revoked_at || row.principal_state !== 'active'
            || row.absolute_expires_at <= iso(now) || row.inactive_expires_at <= iso(now))
            return null;
        if (touch && now.getTime() - Date.parse(row.last_seen_at) >= 60_000)
            this.db.prepare('UPDATE sessions SET last_seen_at = ?, inactive_expires_at = ? WHERE id = ?')
                .run(iso(now), plus(now, 7 * 24 * 60 * 60 * 1000), row.id);
        return {
            id: row.id,
            principalId: row.principal_id,
            displayName: row.display_name,
            canCreateRooms: Boolean(row.can_create_rooms),
            csrf: row.csrf_token,
            absoluteExpiresAt: row.absolute_expires_at,
        };
    }

    sessionSummary(session, { publicRoomCreation = false } = {}) {
        if (!session)
            return { authenticated: false, capabilities: publicRoomCreation ? ['startPublicSession'] : [], roomCreation: publicRoomCreation ? 'public' : 'activation' };
        return {
            authenticated: true,
            principalId: session.principalId,
            displayName: session.displayName,
            capabilities: session.canCreateRooms ? ['createRoom'] : publicRoomCreation ? ['startPublicSession'] : [],
            roomCreation: publicRoomCreation ? 'public' : 'activation',
            csrfToken: session.csrf,
            rooms: this.listRooms(session.principalId),
        };
    }

    listRooms(principalId) {
        return this.db.prepare(`SELECT r.id, r.title, r.state, r.revision, m.actor_id, m.role, r.updated_at
                                FROM memberships m JOIN rooms r ON r.id = m.room_id
                                WHERE m.principal_id = ? AND m.revoked_at IS NULL AND r.deleted_at IS NULL
                                ORDER BY r.updated_at DESC LIMIT 100`)
            .all(principalId)
            .map(row => ({ roomId: row.id, title: row.title, state: row.state, revision: row.revision, actorId: row.actor_id, role: row.role, updatedAt: row.updated_at }));
    }

    createRoom({ principalId, project, idempotencyKey, creationFingerprint = null }) {
        if (typeof idempotencyKey !== 'string' || idempotencyKey.length < 8 || idempotencyKey.length > 200)
            fail('IDEMPOTENCY_KEY_REQUIRED', 'Informe uma chave de idempotência válida.');
        const principal = this.db.prepare('SELECT * FROM principals WHERE id = ?').get(principalId);
        if (!principal?.can_create_rooms)
            fail('PERMISSION_DENIED', 'Esta sessão não pode criar salas.', 403);
        const safeProject = assertProject(clone(project));
        const requestHash = stableHash(stableStringify(safeProject));
        const existing = this.db.prepare('SELECT * FROM room_requests WHERE principal_id = ? AND request_key = ?').get(principalId, idempotencyKey);
        if (existing) {
            if (existing.request_hash !== requestHash)
                fail('IDEMPOTENCY_KEY_REUSED', 'Esta chave já foi usada para outro projeto.', 409);
            return parse(existing.response_json);
        }
        const count = this.db.prepare(`SELECT COUNT(*) AS count FROM rooms WHERE owner_principal_id = ? AND deleted_at IS NULL`).get(principalId).count;
        if (count >= this.maxRoomsPerCreator)
            fail('ROOM_QUOTA', 'O limite de salas ativas desta sessão foi atingido.', 409);
        if (creationFingerprint) {
            const threshold = iso(new Date(this.now().getTime() - 60 * 60 * 1000));
            const recent = this.db.prepare('SELECT COUNT(*) AS count FROM public_room_creation_events WHERE fingerprint = ? AND created_at >= ?')
                .get(creationFingerprint, threshold).count;
            if (recent >= this.maxPublicRoomCreationsPerHour)
                fail('PUBLIC_ROOM_RATE_LIMIT', 'Muitas salas foram criadas a partir desta conexão. Tente novamente mais tarde.', 429);
        }

        const now = this.now();
        const roomId = opaqueId('room');
        const epoch = opaqueId('epoch');
        const actorId = opaqueId('actor');
        const recoveryKey = secret();
        const response = { roomId, roomEpoch: epoch, revision: 0, actorId, role: 'owner', recoveryKey };
        const stateJson = json(safeProject);
        const transaction = this.db.transaction(() => {
            this.db.prepare(`INSERT INTO rooms(id, epoch, title, owner_principal_id, project_json, created_at, updated_at)
                             VALUES (?, ?, ?, ?, ?, ?, ?)`)
                .run(roomId, epoch, safeProject.meta.title, principalId, stateJson, iso(now), iso(now));
            this.db.prepare(`INSERT INTO memberships(id, room_id, principal_id, actor_id, display_name, color, role, created_at)
                             VALUES (?, ?, ?, ?, ?, ?, 'owner', ?)`)
                .run(opaqueId('member'), roomId, principalId, actorId, principal.display_name, COLORS[0], iso(now));
            this.db.prepare(`INSERT INTO recovery_keys(id, room_id, token_hash, generation, created_at)
                             VALUES (?, ?, ?, 1, ?)`)
                .run(opaqueId('recovery'), roomId, secretHash(recoveryKey), iso(now));
            this.db.prepare(`INSERT INTO snapshots(room_id, revision, epoch, schema_version, state_json, state_hash, created_at)
                             VALUES (?, 0, ?, 1, ?, ?, ?)`)
                .run(roomId, epoch, stateJson, stableHash(stateJson), iso(now));
            this.db.prepare(`INSERT INTO room_requests(principal_id, request_key, request_hash, response_json, created_at)
                             VALUES (?, ?, ?, ?, ?)`)
                .run(principalId, idempotencyKey, requestHash, json(response), iso(now));
            if (creationFingerprint)
                this.db.prepare(`INSERT INTO public_room_creation_events(principal_id, request_key, fingerprint, created_at)
                                 VALUES (?, ?, ?, ?)`)
                    .run(principalId, idempotencyKey, creationFingerprint, iso(now));
        });
        transaction();
        this.projects.set(roomId, { revision: 0, project: safeProject });
        this.hashes.set(roomId, { revision: 0, hash: stableHash(stateJson) });
        return response;
    }

    projectForRoom(room) {
        const cached = this.projects.get(room.id);
        if (cached?.revision === room.revision)
            return cached.project;
        const stored = this.db.prepare('SELECT * FROM snapshots WHERE room_id = ? AND revision <= ? ORDER BY revision DESC LIMIT 1').get(room.id, room.revision);
        if (!stored || stableHash(stored.state_json) !== stored.state_hash)
            fail('SNAPSHOT_CORRUPT', 'A sala não passou na verificação de integridade.', 500);
        let project = assertProject(parse(snapshotJson(stored.state_json)));
        const operations = this.db.prepare('SELECT revision, effects_json FROM operations WHERE room_id = ? AND revision > ? AND revision <= ? ORDER BY revision')
            .all(room.id, stored.revision, room.revision);
        if (operations.length !== room.revision - stored.revision)
            fail('SNAPSHOT_REPLAY', 'O histórico confirmado da sala está incompleto.', 500);
        for (const operation of operations)
            project = applyEffects(project, parse(operation.effects_json));
        this.projects.set(room.id, { revision: room.revision, project });
        return project;
    }

    stateHashForRoom(room) {
        const cached = this.hashes.get(room.id);
        if (cached?.revision === room.revision)
            return cached.hash;
        const hash = stableHash(json(this.projectForRoom(room)));
        this.hashes.set(room.id, { revision: room.revision, hash });
        return hash;
    }

    membership(roomId, principalId) {
        const row = this.db.prepare(`SELECT m.*, r.state AS room_state, r.epoch, r.revision, r.title
                                     FROM memberships m JOIN rooms r ON r.id = m.room_id
                                     WHERE m.room_id = ? AND m.principal_id = ? AND m.revoked_at IS NULL AND r.deleted_at IS NULL`)
            .get(roomId, principalId);
        return row ? {
            id: row.id,
            roomId,
            principalId,
            actorId: row.actor_id,
            displayName: row.display_name,
            color: row.color,
            role: row.role,
            inviteId: row.invite_id,
            roomState: row.room_state,
            roomEpoch: row.epoch,
            revision: row.revision,
            title: row.title,
        } : null;
    }

    requireMembership(roomId, principalId, roles = ['reader', 'editor', 'owner']) {
        const membership = this.membership(roomId, principalId);
        if (!membership || !roles.includes(membership.role))
            fail('PERMISSION_DENIED', 'Você não tem acesso a esta sala.', 403);
        return membership;
    }

    createInvite({ roomId, principalId, role = 'editor', ttlMs = 7 * 24 * 60 * 60 * 1000, maxRedemptions = 1 }) {
        this.requireMembership(roomId, principalId, ['owner']);
        if (!['reader', 'editor'].includes(role))
            fail('INVITE_ROLE', 'O convite precisa permitir leitura ou edição.');
        const inviteId = opaqueId('invite');
        const token = secret();
        const now = this.now();
        this.db.prepare(`INSERT INTO invites(id, room_id, token_hash, role, expires_at, max_redemptions, created_by, created_at)
                         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
            .run(inviteId, roomId, secretHash(token), role, plus(now, ttlMs), maxRedemptions, principalId, iso(now));
        return { inviteId, token, role, expiresAt: plus(now, ttlMs), maxRedemptions };
    }

    inspectInvite(token) {
        const row = this.db.prepare('SELECT role, expires_at, max_redemptions, redemptions, revoked_at FROM invites WHERE token_hash = ?').get(secretHash(token));
        if (!row || row.revoked_at)
            fail('INVITE_INVALID', 'Este convite é inválido ou foi revogado.', 404);
        if (row.expires_at <= iso(this.now()))
            fail('INVITE_EXPIRED', 'Este convite expirou.', 410);
        if (row.redemptions >= row.max_redemptions)
            fail('INVITE_EXHAUSTED', 'Este convite atingiu seu limite de entradas.', 409);
        return { role: row.role };
    }

    redeemInvite({ token, displayName, session = null }) {
        const now = this.now();
        const transaction = this.db.transaction(() => {
            const invite = this.db.prepare('SELECT * FROM invites WHERE token_hash = ?').get(secretHash(token));
            if (!invite || invite.revoked_at)
                fail('INVITE_INVALID', 'Este convite é inválido ou foi revogado.', 404);
            if (invite.expires_at <= iso(now))
                fail('INVITE_EXPIRED', 'Este convite expirou.', 410);
            if (invite.redemptions >= invite.max_redemptions)
                fail('INVITE_EXHAUSTED', 'Este convite atingiu seu limite de entradas.', 409);
            const principal = session
                ? this.db.prepare('SELECT id, display_name, can_create_rooms FROM principals WHERE id = ?').get(session.principalId)
                : this.createPrincipal(displayName, false);
            let membership = this.membership(invite.room_id, principal.id);
            if (!membership) {
                const active = this.db.prepare(`SELECT COUNT(*) AS count FROM memberships WHERE room_id = ? AND revoked_at IS NULL`).get(invite.room_id).count;
                if (active >= 20)
                    fail('ROOM_FULL', 'A sala atingiu o limite de participantes.', 409);
                const actorId = opaqueId('actor');
                this.db.prepare(`INSERT INTO memberships(id, room_id, principal_id, actor_id, display_name, color, role, invite_id, created_at)
                                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
                    .run(opaqueId('member'), invite.room_id, principal.id, actorId, String(displayName || principal.display_name).trim().slice(0, 80) || 'Participante', COLORS[active % COLORS.length], invite.role, invite.id, iso(now));
                this.db.prepare('UPDATE invites SET redemptions = redemptions + 1 WHERE id = ?').run(invite.id);
                membership = this.membership(invite.room_id, principal.id);
            }
            const nextSession = session ? null : this.createSession(principal.id);
            return { membership, session: nextSession };
        });
        return transaction();
    }

    snapshot(roomId, principalId, revision = null) {
        this.requireMembership(roomId, principalId);
        const room = this.db.prepare('SELECT * FROM rooms WHERE id = ? AND deleted_at IS NULL').get(roomId);
        if (!room)
            fail('ROOM_MISSING', 'Sala não encontrada.', 404);
        if (revision !== null && Number(revision) !== room.revision) {
            const targetRevision = Number(revision);
            if (!Number.isInteger(targetRevision) || targetRevision < 0 || targetRevision > room.revision)
                fail('SNAPSHOT_MISSING', 'A revisão solicitada não está disponível.', 404);
            const stored = this.db.prepare('SELECT * FROM snapshots WHERE room_id = ? AND revision <= ? ORDER BY revision DESC LIMIT 1').get(roomId, targetRevision);
            if (!stored)
                fail('SNAPSHOT_MISSING', 'A revisão solicitada não está disponível.', 404);
            if (stableHash(stored.state_json) !== stored.state_hash)
                fail('SNAPSHOT_CORRUPT', 'O snapshot não passou na verificação de integridade.', 500);
            let project = assertProject(parse(snapshotJson(stored.state_json)));
            const operations = this.db.prepare('SELECT revision, effects_json FROM operations WHERE room_id = ? AND revision > ? AND revision <= ? ORDER BY revision')
                .all(roomId, stored.revision, targetRevision);
            if (operations.length !== targetRevision - stored.revision)
                fail('SNAPSHOT_REPLAY', 'O histórico necessário para esta revisão está incompleto.', 500);
            for (const operation of operations)
                project = applyEffects(project, parse(operation.effects_json));
            const stateJson = json(project);
            return { roomEpoch: room.epoch, revision: targetRevision, project, hash: stableHash(stateJson), stamps: this.stampsAtRevision(roomId, targetRevision) };
        }
        const project = this.projectForRoom(room);
        const stateJson = json(project);
        const hash = stableHash(stateJson);
        this.hashes.set(roomId, { revision: room.revision, hash });
        return { roomEpoch: room.epoch, revision: room.revision, project, hash, stamps: this.stamps(roomId) };
    }

    operationsAfter(roomId, principalId, after = 0, limit = 200) {
        this.requireMembership(roomId, principalId);
        const safeLimit = Math.max(1, Math.min(500, Number(limit) || 200));
        const rows = this.db.prepare(`SELECT r.result_json FROM operations o
                                     JOIN operation_receipts r ON r.room_id = o.room_id AND r.op_id = o.op_id
                                     WHERE o.room_id = ? AND o.revision > ? ORDER BY o.revision LIMIT ?`).all(roomId, Number(after) || 0, safeLimit + 1);
        const events = [];
        let bytes = 0;
        for (const row of rows.slice(0, safeLimit)) {
            bytes += Buffer.byteLength(row.result_json);
            if (bytes > 2 * 1024 * 1024) break;
            events.push(parse(row.result_json));
        }
        return { events, hasMore: rows.length > events.length, nextRevision: events.at(-1)?.revision ?? (Number(after) || 0) };
    }

    stamps(roomId) {
        return this.db.prepare('SELECT resource, stamp FROM resource_stamps WHERE room_id = ? ORDER BY resource').all(roomId)
            .map(row => ({ resource: row.resource, stamp: row.stamp }));
    }

    stampsAtRevision(roomId, revision) {
        const stamps = new Map();
        const rows = this.db.prepare('SELECT revision, write_set_json FROM operations WHERE room_id = ? AND revision <= ? ORDER BY revision')
            .all(roomId, revision);
        for (const row of rows)
            for (const resource of parse(row.write_set_json))
                stamps.set(resource, row.revision);
        return [...stamps].sort(([left], [right]) => left.localeCompare(right)).map(([resource, stamp]) => ({ resource, stamp }));
    }

    receipt(roomId, principalId, opId) {
        const membership = this.requireMembership(roomId, principalId);
        const row = this.db.prepare('SELECT * FROM operation_receipts WHERE room_id = ? AND op_id = ?').get(roomId, opId);
        if (!row || (row.actor_id !== membership.actorId && membership.role !== 'owner'))
            return null;
        return parse(row.result_json);
    }

    recoverOwner({ roomId, recoveryKey, displayName }) {
        const now = this.now();
        const transaction = this.db.transaction(() => {
            const key = this.db.prepare(`SELECT * FROM recovery_keys WHERE room_id = ? AND token_hash = ? AND revoked_at IS NULL ORDER BY generation DESC LIMIT 1`)
                .get(roomId, secretHash(recoveryKey));
            if (!key)
                fail('RECOVERY_INVALID', 'A chave de recuperação é inválida ou já foi rotacionada.', 403);
            const room = this.db.prepare('SELECT * FROM rooms WHERE id = ? AND deleted_at IS NULL').get(roomId);
            if (!room)
                fail('ROOM_MISSING', 'Sala não encontrada.', 404);
            const previousOwner = room.owner_principal_id;
            const principal = this.createPrincipal(displayName, false);
            const session = this.createSession(principal.id);
            const actorId = opaqueId('actor');
            this.db.prepare('UPDATE recovery_keys SET revoked_at = ? WHERE id = ?').run(iso(now), key.id);
            this.db.prepare(`UPDATE memberships SET revoked_at = ? WHERE room_id = ? AND role = 'owner' AND revoked_at IS NULL`).run(iso(now), roomId);
            this.db.prepare(`INSERT INTO memberships(id, room_id, principal_id, actor_id, display_name, color, role, created_at)
                             VALUES (?, ?, ?, ?, ?, ?, 'owner', ?)`).run(opaqueId('member'), roomId, principal.id, actorId, principal.displayName, COLORS[0], iso(now));
            this.db.prepare('UPDATE rooms SET owner_principal_id = ?, updated_at = ? WHERE id = ?').run(principal.id, iso(now), roomId);
            this.db.prepare('UPDATE sessions SET revoked_at = ? WHERE principal_id = ? AND revoked_at IS NULL').run(iso(now), previousOwner);
            const nextKey = secret();
            this.db.prepare(`INSERT INTO recovery_keys(id, room_id, token_hash, generation, created_at) VALUES (?, ?, ?, ?, ?)`)
                .run(opaqueId('recovery'), roomId, secretHash(nextKey), key.generation + 1, iso(now));
            return { roomId, actorId, session, recoveryKey: nextKey };
        });
        return transaction();
    }

    participants(roomId, principalId) {
        this.requireMembership(roomId, principalId);
        return this.db.prepare(`SELECT id AS membership_id, actor_id, display_name, color, role, created_at
                                FROM memberships WHERE room_id = ? AND revoked_at IS NULL
                                ORDER BY CASE role WHEN 'owner' THEN 0 WHEN 'editor' THEN 1 ELSE 2 END, created_at`)
            .all(roomId)
            .map(row => ({ membershipId: row.membership_id, actorId: row.actor_id, displayName: row.display_name, color: row.color, role: row.role, joinedAt: row.created_at }));
    }

    activity(roomId, principalId, cursor = null, limit = 50) {
        this.requireMembership(roomId, principalId);
        const safeLimit = Math.max(1, Math.min(100, Number(limit) || 50));
        const before = cursor == null ? Number.MAX_SAFE_INTEGER : Number(cursor);
        const rows = this.db.prepare(`SELECT o.revision, o.op_id, o.actor_id, o.command_json, o.committed_at,
                                            COALESCE(m.display_name, 'Participante anterior') AS display_name
                                     FROM operations o
                                     LEFT JOIN memberships m ON m.room_id = o.room_id AND m.actor_id = o.actor_id
                                     WHERE o.room_id = ? AND o.revision < ?
                                     ORDER BY o.revision DESC LIMIT ?`).all(roomId, before, safeLimit + 1);
        const hasMore = rows.length > safeLimit;
        const items = rows.slice(0, safeLimit).map(row => {
            const command = parse(row.command_json);
            return { revision: row.revision, opId: row.op_id, actorId: row.actor_id, displayName: row.display_name, label: commandLabel(command), committedAt: row.committed_at };
        });
        return { items, nextCursor: hasMore ? items.at(-1).revision : null };
    }

    transitionRoom(roomId, principalId, state) {
        const membership = this.requireMembership(roomId, principalId, ['owner']);
        if (!['active', 'archived'].includes(state))
            fail('ROOM_STATE', 'Estado de sala inválido.');
        this.db.prepare('UPDATE rooms SET state = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL')
            .run(state, iso(this.now()), roomId);
        return { roomId, state, actorId: membership.actorId };
    }

    deleteRoom(roomId, principalId, confirmation) {
        const membership = this.requireMembership(roomId, principalId, ['owner']);
        const room = this.db.prepare('SELECT title FROM rooms WHERE id = ? AND deleted_at IS NULL').get(roomId);
        if (!room || confirmation !== room.title)
            fail('DELETE_CONFIRMATION', 'Digite exatamente o título da sala para confirmar.', 409);
        const now = iso(this.now());
        this.db.prepare(`UPDATE rooms SET state = 'deleted', deleted_at = ?, updated_at = ? WHERE id = ?`).run(now, now, roomId);
        this.projects.delete(roomId);
        this.hashes.delete(roomId);
        return { roomId, state: 'deleted', actorId: membership.actorId, removalScheduled: true };
    }

    leaveRoom(roomId, principalId) {
        const membership = this.requireMembership(roomId, principalId);
        if (membership.role === 'owner')
            fail('OWNER_CANNOT_LEAVE', 'Transfira a responsabilidade ou exclua a sala antes de sair.', 409);
        this.db.prepare('UPDATE memberships SET revoked_at = ? WHERE id = ?').run(iso(this.now()), membership.id);
        return { roomId, actorId: membership.actorId, left: true };
    }

    updateMember({ roomId, principalId, membershipId, role, revoke = false }) {
        this.requireMembership(roomId, principalId, ['owner']);
        const target = this.db.prepare('SELECT * FROM memberships WHERE id = ? AND room_id = ? AND revoked_at IS NULL').get(membershipId, roomId);
        if (!target)
            fail('MEMBER_MISSING', 'Participante não encontrado.', 404);
        if (target.role === 'owner')
            fail('OWNER_PROTECTED', 'A responsabilidade precisa ser transferida explicitamente.', 409);
        if (revoke)
            this.db.prepare('UPDATE memberships SET revoked_at = ? WHERE id = ?').run(iso(this.now()), membershipId);
        else {
            if (!['reader', 'editor'].includes(role))
                fail('MEMBER_ROLE', 'Papel inválido.');
            this.db.prepare('UPDATE memberships SET role = ? WHERE id = ?').run(role, membershipId);
        }
        return { membershipId, role: revoke ? null : role, revoked: Boolean(revoke), actorId: target.actor_id };
    }

    revokeInvite({ roomId, principalId, inviteId, revokeMembers = false }) {
        this.requireMembership(roomId, principalId, ['owner']);
        const invite = this.db.prepare('SELECT * FROM invites WHERE id = ? AND room_id = ?').get(inviteId, roomId);
        if (!invite)
            fail('INVITE_MISSING', 'Convite não encontrado.', 404);
        const now = iso(this.now());
        const transaction = this.db.transaction(() => {
            this.db.prepare('UPDATE invites SET revoked_at = ? WHERE id = ?').run(now, inviteId);
            if (revokeMembers)
                this.db.prepare(`UPDATE memberships SET revoked_at = ? WHERE room_id = ? AND invite_id = ? AND role != 'owner' AND revoked_at IS NULL`).run(now, roomId, inviteId);
        });
        transaction();
        return { inviteId, revoked: true, membersRevoked: Boolean(revokeMembers) };
    }

    createExport(roomId, principalId, revision = null) {
        const membership = this.requireMembership(roomId, principalId);
        const snapshot = this.snapshot(roomId, principalId, revision);
        const bytes = Buffer.from(exportBundle(snapshot.project));
        const exportId = opaqueId('export');
        const safeTitle = snapshot.project.meta.title.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9_-]+/g, '-').toLowerCase() || 'hexmap';
        const filename = `${safeTitle}-rev-${snapshot.revision}.hexmap.zip`;
        const now = this.now();
        this.db.prepare(`INSERT INTO room_exports(id, room_id, principal_id, revision, filename, bytes, created_at, expires_at)
                         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(exportId, roomId, membership.principalId, snapshot.revision, filename, bytes, iso(now), plus(now, 60 * 60 * 1000));
        return { exportId, revision: snapshot.revision, filename, downloadUrl: `/api/v1/rooms/${roomId}/exports/${exportId}` };
    }

    exportFile(roomId, principalId, exportId) {
        this.requireMembership(roomId, principalId);
        const row = this.db.prepare('SELECT * FROM room_exports WHERE id = ? AND room_id = ? AND principal_id = ?').get(exportId, roomId, principalId);
        if (!row || row.expires_at <= iso(this.now()))
            fail('EXPORT_MISSING', 'Esta exportação expirou ou não existe.', 404);
        return { filename: row.filename, revision: row.revision, bytes: row.bytes };
    }

    undoCandidate(roomId, principalId) {
        const membership = this.requireMembership(roomId, principalId, ['editor', 'owner']);
        const operations = this.db.prepare(`SELECT * FROM operations WHERE room_id = ? AND actor_id = ? ORDER BY revision DESC LIMIT 80`)
            .all(roomId, membership.actorId);
        for (const operation of operations) {
            const resources = parse(operation.write_set_json);
            const compatible = resources.every(resource => {
                const stamp = this.db.prepare('SELECT stamp FROM resource_stamps WHERE room_id = ? AND resource = ?').get(roomId, resource)?.stamp || 0;
                return stamp === operation.revision;
            });
            if (compatible)
                return { targetOpId: operation.op_id, revision: operation.revision, leaseResources: this.leaseResourcesFor(resources), label: commandLabel(parse(operation.command_json)) };
        }
        return null;
    }

    leaseResourcesFor(resources) {
        return [...new Set(resources.map(value => {
            const parts = value.split(':');
            if (parts[0] === 'view' && parts[2] === 'position' && parts[3]) return `note:${parts[3]}`;
            if (parts[0] === 'view' && parts[2] === 'cluster-title' && parts[3]) return `cluster:${parts[3]}`;
            return `${parts[0]}:${parts[1]}`;
        }))].sort();
    }

    applyStoredInverse(project, inverse) {
        if (['project.mutate', 'cells.move', 'cells.moveAxes'].includes(inverse?.name))
            return applyCommand(project, inverse);
        if (inverse?.name !== 'positions.restore')
            fail('UNDO_UNSUPPORTED', 'Esta ação não possui uma reversão compatível.', 409);
        const next = clone(project);
        const view = next.views.find(item => item.id === inverse.viewId);
        if (!view)
            fail('UNDO_CONFLICT', 'A leitura original não existe mais.', 409);
        for (const [id, position] of Object.entries(inverse.positions || {}))
            view.positions[id] = clone(position);
        for (const [id, fields] of Object.entries(inverse.fields || {})) {
            const note = next.notes.find(item => item.id === id);
            if (note) note.fields = clone(fields);
        }
        for (const [id, clusterId] of Object.entries(inverse.memberships || {}))
            clusterId ? next.memberships[id] = clusterId : delete next.memberships[id];
        if (inverse.clusters) next.clusters = clone(inverse.clusters);
        if (inverse.relations) next.relations = clone(inverse.relations);
        if (inverse.clusterTitle !== undefined) {
            const clusterId = inverse.clusterTitleId;
            if (!clusterId)
                fail('UNDO_CONFLICT', 'O grupo original não pode ser identificado.', 409);
            view.clusterStyles[clusterId] ||= {};
            if (inverse.clusterTitle) view.clusterStyles[clusterId].title = clone(inverse.clusterTitle);
            else delete view.clusterStyles[clusterId].title;
        }
        assertProject(next);
        return { nextProject: next, effects: mutationEffects(project, next) };
    }

    async submitUndo({ roomId, membership, envelope, connectionId, leases }) {
        return this.enqueue(roomId, () => this.commitUndo({ roomId, membership, envelope, connectionId, leases }));
    }

    commitUndo({ roomId, membership, envelope, connectionId, leases }) {
        if (membership.role === 'reader')
            fail('PERMISSION_DENIED', 'Seu acesso é somente leitura.', 403);
        this.assertSnapshotWriterHealthy(roomId);
        const room = this.db.prepare('SELECT * FROM rooms WHERE id = ? AND deleted_at IS NULL').get(roomId);
        if (!room || room.state !== 'active')
            fail('ROOM_ARCHIVED', 'A sala não aceita edições agora.', 409);
        if (envelope.roomEpoch !== room.epoch)
            fail('ROOM_EPOCH_MISMATCH', 'A sala foi recuperada; sincronize novamente.', 409);
        this.assertHistoryCapacity(roomId);
        const intentHash = stableHash(stableStringify({ actorId: membership.actorId, targetOpId: envelope.targetOpId, roomEpoch: envelope.roomEpoch }));
        const existing = this.db.prepare('SELECT * FROM operation_receipts WHERE room_id = ? AND op_id = ?').get(roomId, envelope.opId);
        if (existing) {
            if (existing.actor_id !== membership.actorId || existing.intent_hash !== intentHash)
                fail('OP_ID_REUSED', 'Este identificador já foi usado para outra intenção.', 409);
            return parse(existing.result_json);
        }
        const target = this.db.prepare('SELECT * FROM operations WHERE room_id = ? AND op_id = ?').get(roomId, envelope.targetOpId);
        if (!target || target.actor_id !== membership.actorId)
            fail('UNDO_TARGET', 'Esta ação não pertence à sua participação.', 403);
        const resources = parse(target.write_set_json);
        for (const resource of resources) {
            const stamp = this.db.prepare('SELECT stamp FROM resource_stamps WHERE room_id = ? AND resource = ?').get(roomId, resource)?.stamp || 0;
            if (stamp !== target.revision)
                fail('UNDO_CONFLICT', 'Este aspecto mudou depois da ação e não pode ser desfeito sem sobrescrever outra contribuição.', 409, { resource, expected: target.revision, current: stamp });
        }
        leases.validate({ roomId, actorId: membership.actorId, connectionId, proof: envelope.lease, resources: this.leaseResourcesFor(resources) });
        const project = this.projectForRoom(room);
        const inverse = parse(target.inverse_json);
        const execution = this.applyStoredInverse(project, inverse);
        const revision = room.revision + 1;
        const committedAt = iso(this.now());
        const command = { name: 'history.undo', targetOpId: target.op_id, label: `Desfez: ${commandLabel(parse(target.command_json))}` };
        const stamped = resources.map(resource => ({ resource, stamp: revision }));
        const result = { type: 'command.accepted', protocolVersion: 1, roomEpoch: room.epoch, revision, opId: envelope.opId, actorId: membership.actorId, committedAt, label: command.label, effects: execution.effects, stamps: stamped, undoOf: target.op_id };
        const operationJson = {
            command: json(command),
            effects: json(execution.effects),
            inverse: target.command_json,
            readSet: json(resources),
            writeSet: json(resources),
        };
        const transaction = this.db.transaction(() => {
            this.db.prepare('UPDATE rooms SET revision = ?, updated_at = ? WHERE id = ?').run(revision, committedAt, roomId);
            this.db.prepare(`INSERT INTO operations(room_id, revision, op_id, actor_id, command_json, effects_json, inverse_json, read_set_json, write_set_json, committed_at)
                             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(roomId, revision, envelope.opId, membership.actorId, operationJson.command, operationJson.effects, operationJson.inverse, operationJson.readSet, operationJson.writeSet, committedAt);
            this.db.prepare(`INSERT INTO operation_receipts(room_id, op_id, actor_id, intent_hash, status, result_json, created_at)
                             VALUES (?, ?, ?, ?, 'accepted', ?, ?)`).run(roomId, envelope.opId, membership.actorId, intentHash, json(result), committedAt);
            const stamp = this.db.prepare(`INSERT INTO resource_stamps(room_id, resource, stamp, exists_flag) VALUES (?, ?, ?, 1)
                                           ON CONFLICT(room_id, resource) DO UPDATE SET stamp = excluded.stamp, exists_flag = 1`);
            for (const resource of resources) stamp.run(roomId, resource, revision);
            this.persistSnapshot(roomId, revision, room.epoch, execution.nextProject, committedAt);
        });
        transaction();
        this.addHistoryBytes(roomId, operationJson);
        this.projects.set(roomId, { revision, project: execution.nextProject });
        this.hashes.delete(roomId);
        return result;
    }

    enqueue(roomId, task) {
        return new Promise((resolve, reject) => {
            let queue = this.queues.get(roomId);
            if (!queue) {
                queue = [];
                this.queues.set(roomId, queue);
                setTimeout(() => this.flushQueue(roomId), this.batchWindowMs);
            }
            queue.push({ task, resolve, reject });
        });
    }

    flushQueue(roomId) {
        const queue = this.queues.get(roomId);
        if (!queue?.length)
            return;
        this.queues.delete(roomId);
        const outcomes = [];
        try {
            this.db.transaction(() => {
                for (const item of queue) {
                    try { outcomes.push({ item, result: item.task() }); }
                    catch (error) { outcomes.push({ item, error }); }
                }
            })();
        }
        catch (error) {
            this.projects.delete(roomId);
            this.hashes.delete(roomId);
            this.historySizes.delete(roomId);
            for (const item of queue) item.reject(error);
            return;
        }
        for (const outcome of outcomes)
            outcome.error ? outcome.item.reject(outcome.error) : outcome.item.resolve(outcome.result);
    }

    historyBytes(roomId) {
        const cached = this.historySizes.get(roomId);
        if (cached !== undefined)
            return cached;
        const row = this.db.prepare(`SELECT COALESCE(SUM(length(command_json) + length(effects_json) + length(COALESCE(inverse_json,'')) + length(read_set_json) + length(write_set_json)), 0) AS bytes
                                     FROM operations WHERE room_id = ?`).get(roomId);
        const bytes = Number(row.bytes) || 0;
        this.historySizes.set(roomId, bytes);
        return bytes;
    }

    addHistoryBytes(roomId, operationJson) {
        const current = this.historyBytes(roomId);
        const added = operationJson.command.length + operationJson.effects.length + operationJson.inverse.length
            + operationJson.readSet.length + operationJson.writeSet.length;
        this.historySizes.set(roomId, current + added);
    }

    assertHistoryCapacity(roomId) {
        if (this.historyBytes(roomId) >= this.maxHistoryBytes)
            fail('HISTORY_QUOTA', 'A sala atingiu o limite de histórico. Leitura e exportação continuam disponíveis, mas novas escritas estão pausadas.', 507);
    }

    assertSnapshotWriterHealthy(roomId) {
        const error = this.snapshotFailures.get(roomId);
        if (error)
            fail('SNAPSHOT_WRITE_FAILED', 'A sala entrou em somente leitura porque um snapshot não pôde ser salvo.', 507, { cause: error.message });
    }

    shouldSnapshot(roomId, revision, committedAt) {
        if (revision % 100 === 0)
            return true;
        const scheduled = this.snapshotSchedule.get(roomId);
        if (scheduled)
            return Date.parse(committedAt) - Date.parse(scheduled.createdAt) >= 60_000;
        const latest = this.db.prepare('SELECT created_at FROM snapshots WHERE room_id = ? ORDER BY revision DESC LIMIT 1').get(roomId);
        return !latest || Date.parse(committedAt) - Date.parse(latest.created_at) >= 60_000;
    }

    persistSnapshot(roomId, revision, epoch, project, committedAt) {
        if (!this.shouldSnapshot(roomId, revision, committedAt))
            return;
        const stateJson = json(project);
        this.snapshotSchedule.set(roomId, { revision, createdAt: committedAt });
        void this.snapshotWriter.write({ roomId, revision, epoch, stateJson, committedAt, hash: stableHash })
            .catch(error => this.snapshotFailures.set(roomId, error));
    }

    async drainSnapshots() {
        await this.snapshotWriter.drain();
    }

    async close() {
        await this.snapshotWriter.close();
    }

    async submitCommand({ roomId, membership, envelope, connectionId, leases }) {
        return this.enqueue(roomId, () => this.commitCommand({ roomId, membership, envelope, connectionId, leases }));
    }

    commitCommand({ roomId, membership, envelope, connectionId, leases }) {
        if (membership.role === 'reader')
            fail('PERMISSION_DENIED', 'Seu acesso a esta sala é somente leitura.', 403);
        this.assertSnapshotWriterHealthy(roomId);
        if (membership.roomState !== 'active')
            fail('ROOM_ARCHIVED', 'A sala está arquivada e aceita somente leitura.', 409);
        const room = this.db.prepare('SELECT * FROM rooms WHERE id = ? AND deleted_at IS NULL').get(roomId);
        if (!room)
            fail('ROOM_MISSING', 'Sala não encontrada.', 404);
        this.assertHistoryCapacity(roomId);
        if (envelope.roomEpoch !== room.epoch)
            fail('ROOM_EPOCH_MISMATCH', 'A sala foi recuperada; sincronize novamente antes de editar.', 409);
        if (envelope.baseRevision > room.revision)
            fail('VERSION_CONFLICT', 'A revisão enviada está à frente do servidor.', 409);
        const intentHash = stableHash(stableStringify({ actorId: membership.actorId, roomEpoch: envelope.roomEpoch, command: envelope.command, expected: envelope.expected }));
        const existing = this.db.prepare('SELECT * FROM operation_receipts WHERE room_id = ? AND op_id = ?').get(roomId, envelope.opId);
        if (existing) {
            if (existing.actor_id !== membership.actorId || existing.intent_hash !== intentHash)
                fail('OP_ID_REUSED', 'Este identificador já foi usado para outra intenção.', 409);
            return parse(existing.result_json);
        }

        const project = this.projectForRoom(room);
        const execution = envelope.command?.name === 'cells.move' && envelope.command.autoGroup === false
            ? applySimpleMovement(project, envelope.command, { timestamp: iso(this.now()) })
            : applyCommand(project, envelope.command, { timestamp: iso(this.now()) });
        const expected = new Map((envelope.expected || []).map(item => [item.resource, item.stamp]));
        for (const resource of execution.readSet) {
            if (!expected.has(resource))
                fail('VERSION_CONFLICT', 'O comando não informou todas as condições necessárias.', 409, { resource });
            const current = this.db.prepare('SELECT stamp FROM resource_stamps WHERE room_id = ? AND resource = ?').get(roomId, resource)?.stamp || 0;
            if (expected.get(resource) !== current)
                fail('VERSION_CONFLICT', 'Este elemento mudou enquanto você editava.', 409, { resource, expected: expected.get(resource), current });
        }
        leases.validate({
            roomId,
            actorId: membership.actorId,
            connectionId,
            proof: envelope.lease,
            resources: execution.leaseResources,
        });

        if (!execution.effects.length) {
            const result = { type: 'command.accepted', protocolVersion: 1, roomEpoch: room.epoch, revision: room.revision, opId: envelope.opId, actorId: membership.actorId, committedAt: iso(this.now()), label: execution.label, effects: [], stamps: [], noop: true };
            this.db.prepare(`INSERT INTO operation_receipts(room_id, op_id, actor_id, intent_hash, status, result_json, created_at)
                             VALUES (?, ?, ?, ?, 'noop', ?, ?)`)
                .run(roomId, envelope.opId, membership.actorId, intentHash, json(result), result.committedAt);
            return result;
        }

        const revision = room.revision + 1;
        const committedAt = iso(this.now());
        const stamped = execution.writeSet.map(resource => ({ resource, stamp: revision }));
        const result = { type: 'command.accepted', protocolVersion: 1, roomEpoch: room.epoch, revision, opId: envelope.opId, actorId: membership.actorId, committedAt, label: execution.label, effects: execution.effects, stamps: stamped };
        const operationJson = {
            command: json(execution.command),
            effects: json(execution.effects),
            inverse: json(execution.inverseCandidate),
            readSet: json(execution.readSet),
            writeSet: json(execution.writeSet),
        };
        const transaction = this.db.transaction(() => {
            this.db.prepare('UPDATE rooms SET revision = ?, updated_at = ? WHERE id = ?')
                .run(revision, committedAt, roomId);
            this.db.prepare(`INSERT INTO operations(room_id, revision, op_id, actor_id, command_json, effects_json, inverse_json, read_set_json, write_set_json, committed_at)
                             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
                .run(roomId, revision, envelope.opId, membership.actorId, operationJson.command, operationJson.effects, operationJson.inverse, operationJson.readSet, operationJson.writeSet, committedAt);
            this.db.prepare(`INSERT INTO operation_receipts(room_id, op_id, actor_id, intent_hash, status, result_json, created_at)
                             VALUES (?, ?, ?, ?, 'accepted', ?, ?)`)
                .run(roomId, envelope.opId, membership.actorId, intentHash, json(result), committedAt);
            const stamp = this.db.prepare(`INSERT INTO resource_stamps(room_id, resource, stamp, exists_flag)
                                           VALUES (?, ?, ?, 1)
                                           ON CONFLICT(room_id, resource) DO UPDATE SET stamp = excluded.stamp, exists_flag = excluded.exists_flag`);
            for (const resource of execution.writeSet)
                stamp.run(roomId, resource, revision);
            this.persistSnapshot(roomId, revision, room.epoch, execution.nextProject, committedAt);
        });
        transaction();
        this.addHistoryBytes(roomId, operationJson);
        this.projects.set(roomId, { revision, project: execution.nextProject });
        this.hashes.delete(roomId);
        return result;
    }
}
