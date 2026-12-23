import { libraryRoutes, libraryFor } from './auth/library.js';
import { creationAddress } from "./creation-address.js";
import { canvasPage, canvasRoutes } from './canvas.js';
import Fastify from 'fastify';
import websocket from '@fastify/websocket';
import cookie from '@fastify/cookie';
import rateLimit from '@fastify/rate-limit';
import { createMcpHandler } from '@modelcontextprotocol/server';
import { toNodeHandler } from '@modelcontextprotocol/node';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

import { opaqueId } from './auth/tokens.js';
import { databaseReady, openDatabase } from './storage/database.js';
import { RoomService } from './rooms/service.js';
import { LeaseManager } from './rooms/leases.js';
import { ServiceError, fail } from './errors.js';
import { errorMessage, parseClientMessage, PROTOCOL_VERSION } from './protocol.js';
import { createRemoteMcpServer } from './mcp.js';
import { pageCsp, hostedLanding } from './pages.js';

export const SESSION_COOKIE = '__Host-hexmap_session';
const DEVELOPMENT_SESSION_COOKIE = 'hexmap_session';
const rootDirectory = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const webDirectory = resolve(rootDirectory, 'artifacts/web');

const cookieOptions = secure => ({
    path: '/',
    httpOnly: true,
    secure,
    sameSite: 'lax',
});

function readOrigin(request) {
    return request.headers.origin || '';
}

export async function createServer(options = {}) {
    const config = {
        database: options.database || ':memory:',
        allowedOrigins: options.allowedOrigins || ['http://localhost:3100'],
        allowedHosts: options.allowedHosts || [],
        secureCookies: options.secureCookies ?? false,
        publicRoomCreation: options.publicRoomCreation ?? false,
        trustProxy: options.trustProxy ?? false,
        rateLimitSecret: options.rateLimitSecret || opaqueId('rate-limit'),
        logger: options.logger ?? false,
    };
    const sessionCookie = config.secureCookies ? SESSION_COOKIE : DEVELOPMENT_SESSION_COOKIE;
    const app = Fastify({ logger: config.logger, bodyLimit: 70 * 1024 * 1024, trustProxy: config.trustProxy });
    const db = options.db || openDatabase(config.database);
    const rooms = new RoomService(db, options.serviceOptions);
    const leases = new LeaseManager(options.leaseOptions);
    const connections = new Map();
    const presenceTimers = new Map();

    await app.register(cookie);
    await app.register(rateLimit, { global: false, max: 60, timeWindow: '1 minute' });
    await app.register(websocket, { options: { maxPayload: 16 * 1024 * 1024, perMessageDeflate: false } });

    app.decorate('hexmap', { db, rooms, leases, connections, config });

    function originAllowed(request) {
        return config.allowedOrigins.includes(readOrigin(request));
    }

    function requireOrigin(request) {
        if (!originAllowed(request))
            fail('ORIGIN_DENIED', 'Esta origem não pode alterar o serviço.', 403);
        const fetchSite = request.headers['sec-fetch-site'];
        if (fetchSite && !['same-origin', 'none'].includes(fetchSite))
            fail('FETCH_SITE_DENIED', 'Esta requisição não veio da aplicação.', 403);
        if (request.method !== 'GET' && !String(request.headers['content-type'] || '').startsWith('application/json'))
            fail('CONTENT_TYPE', 'Envie mutações como JSON.', 415);
    }

    function sessionFor(request, required = true) {
        const session = rooms.sessionByToken(request.cookies?.[sessionCookie]);
        if (!session && required)
            fail('SESSION_REQUIRED', 'Entre novamente para continuar.', 401);
        return session;
    }

    function requireCsrf(request, session) {
        requireOrigin(request);
        if (!session || request.headers['x-hexmap-csrf'] !== session.csrf)
            fail('CSRF', 'A confirmação desta sessão é inválida.', 403);
    }

    function setSession(reply, token) {
        reply.setCookie(sessionCookie, token, cookieOptions(config.secureCookies));
    }

    function creationFingerprint(request) {
        return createHash('sha256').update(`${config.rateLimitSecret}:${creationAddress(request, options.creationProxies)}`, 'utf8').digest('hex');
    }

    function roomConnections(roomId) {
        if (!connections.has(roomId))
            connections.set(roomId, new Set());
        return connections.get(roomId);
    }

    function send(socket, message, { ephemeral = false } = {}) {
        if (socket.readyState !== 1)
            return;
        if (ephemeral && socket.bufferedAmount > 1024 * 1024)
            return;
        if (!ephemeral && socket.bufferedAmount > 32 * 1024 * 1024) {
            socket.close(1013, 'resync-required');
            return;
        }
        socket.send(JSON.stringify(message));
    }

    function broadcast(roomId, message, predicate = () => true, options = {}) {
        for (const connection of roomConnections(roomId))
            if (predicate(connection))
                send(connection.socket, message, options);
    }

    function activeLeaseMessage(roomId) {
        const roomSet = roomConnections(roomId);
        const locks = leases.list(roomId).map(lease => {
            const holder = [...roomSet].find(item => item.connectionId === lease.connectionId);
            return {
                actorId: lease.actorId,
                displayName: holder?.membership.displayName || 'Outra pessoa',
                color: holder?.membership.color || '#8D7759',
                resources: lease.resources,
                expiresAt: lease.expiresAt,
            };
        });
        return { type: 'lease.changed', protocolVersion: PROTOCOL_VERSION, locks };
    }

    function broadcastLeases(roomId) {
        broadcast(roomId, activeLeaseMessage(roomId), item => item.ready, { ephemeral: true });
    }

    function clearDragPreview(connection, leaseId = connection.dragPreviewLeaseId) {
        if (!leaseId)
            return;
        if (connection.dragPreviewLeaseId === leaseId)
            connection.dragPreviewLeaseId = null;
        broadcast(connection.roomId, {
            type: 'drag.preview',
            protocolVersion: PROTOCOL_VERSION,
            active: false,
            leaseId,
        }, item => item.ready && item !== connection, { ephemeral: true });
    }

    function schedulePresence(roomId) {
        if (presenceTimers.has(roomId))
            return;
        const timer = setTimeout(() => {
            presenceTimers.delete(roomId);
            const consolidated = new Map();
            for (const connection of roomConnections(roomId)) {
                if (!connection.presence) continue;
                const current = consolidated.get(connection.presence.actorId);
                consolidated.set(connection.presence.actorId, current
                    ? { ...connection.presence, tabs: current.tabs + 1 }
                    : { ...connection.presence, tabs: 1 });
            }
            broadcast(roomId, { type: 'presence.changed', protocolVersion: PROTOCOL_VERSION, participants: [...consolidated.values()] }, () => true, { ephemeral: true });
        // Large workshops need confirmed commands more than cursor freshness.
        // Keep accepting/coalescing 10 Hz input, but emit one roster snapshot/s.
        }, roomConnections(roomId).size >= 10 ? 1000 : 100);
        timer.unref?.();
        presenceTimers.set(roomId, timer);
    }

    function closeMatching(roomId, code, reason, predicate = () => true) {
        for (const connection of roomConnections(roomId)) {
            if (!predicate(connection)) continue;
            send(connection.socket, { type: 'access.changed', protocolVersion: PROTOCOL_VERSION, state: reason });
            connection.socket.close(code, reason);
        }
    }

    app.setErrorHandler((error, _request, reply) => {
        const known = error instanceof ServiceError || error.code;
        const statusCode = error.statusCode && error.statusCode >= 400 ? error.statusCode : 500;
        reply.code(statusCode).send({ error: { code: known ? error.code : 'INTERNAL_ERROR', message: known ? error.message : 'Não foi possível concluir esta ação.' } });
    });

    app.get('/health/live', async () => ({ status: 'live' }));
    app.get('/health/ready', async (_request, reply) => {
        if (!databaseReady(db))
            return reply.code(503).send({ status: 'not-ready' });
        return { status: 'ready' };
    });

    const oauth = libraryRoutes(app,rooms,config);
    for (const url of ['/mcp','/mcp/chatgpt','/mcp/account']) app.route({
        method: ['GET', 'POST', 'DELETE'],
        url,
        bodyLimit: 8 * 1024 * 1024,
        config: { rateLimit: { max: 120, timeWindow: '1 minute' } },
        handler: async (request, reply) => {
            if (config.allowedHosts.length && !config.allowedHosts.includes(request.hostname))
                return reply.code(403).send({ jsonrpc: '2.0', id: null, error: { code: -32000, message: 'Host não autorizado.' } });
            const origin = config.allowedOrigins[0].replace(/\/$/, '');
            const linked = url === '/mcp/account';
            let library;
            if (linked) {
                const discovery = ['initialize','notifications/initialized','ping','tools/list','resources/list','resources/templates/list','resources/read'];
                if (!discovery.includes(request.body?.method)) {
                    const account = oauth.resolve(request,reply);
                    if (!account) return reply;
                    library = libraryFor(rooms,account.account);
                    library.track = id => oauth.track(account,id);
                    library.importKey = () => oauth.ticket(account);
                }
            }
            const handler = createMcpHandler(() => createRemoteMcpServer({
                rooms,
                leases,
                canvas: widget, linked, library,
                conversation: request.body?.params?._meta?.['openai/session'],
                inlineCreation: url !== '/mcp',
                origin,
                publicRoomCreation: config.publicRoomCreation,
                creationFingerprint: creationFingerprint(request),
                broadcastCommand: (roomId, message) => broadcast(roomId, message, item => item.ready),
                broadcastLeases,
            }), {
                legacy: 'stateless',
                onerror: error => app.log.error({ err: error }, 'remote MCP request failed'),
            });
            const nodeHandler = toNodeHandler(handler, { onerror: error => app.log.error({ err: error }, 'remote MCP adapter failed') });
            reply.hijack();
            try {
                await nodeHandler(request.raw, reply.raw, request.body);
            }
            finally {
                await handler.close();
            }
        },
    });

    const standaloneHtml = options.editorHtml ?? readFileSync(resolve(webDirectory, 'editor.html'), 'utf8');
    const widget = canvasPage(standaloneHtml, new URL(config.allowedOrigins[0]).origin);
    const hostedHtml = standaloneHtml
        .replace("connect-src 'none'", "connect-src 'self' ws: wss:")
        .replace('Sem contas, nuvem ou telemetria.', 'Local-first, com colaboração opcional e sem telemetria.');
    const hostedCsp = pageCsp(hostedHtml, { collaboration: true });
    const landingHtml = hostedLanding(options.landingHtml ?? readFileSync(resolve(webDirectory, 'landing.html'), 'utf8'));
    const landingCsp = pageCsp(landingHtml);
    app.addHook('onSend', async (_request, reply, payload) => {
        reply.header('content-security-policy', reply.getHeader('content-security-policy') || hostedCsp);
        reply.header('x-content-type-options', 'nosniff');
        reply.header('referrer-policy', _request.routeOptions.url === '/oauth/authorize' ? 'same-origin' : 'no-referrer');
        reply.header('permissions-policy', 'camera=(), microphone=(), geolocation=(), payment=()');
        reply.header('x-frame-options', 'DENY');
        if (config.secureCookies)
            reply.header('strict-transport-security', 'max-age=31536000; includeSubDomains');
        return payload;
    });
    for (const route of ['/', '/landing.html'])
        app.get(route, async (_request, reply) => reply.type('text/html; charset=utf-8').header('cache-control', 'no-store').header('content-security-policy', landingCsp).send(landingHtml));
    app.get('/hexmap-source.zip', async (_request, reply) => reply.type('application/zip').header('content-disposition', 'attachment; filename="hexmap-source.zip"').header('cache-control', 'no-store').send(readFileSync(resolve(webDirectory, 'hexmap-source.zip'))));
    const editorRoutes = ['/app', '/app/', '/index.html', '/preview-inline.html', '/salas', '/salas/nova', '/entrar', '/acesso'];
    for (const route of editorRoutes)
        app.get(route, async (_request, reply) => reply.type('text/html; charset=utf-8').header('cache-control', 'no-store').send(hostedHtml));
    app.get('/salas/:roomId', async (_request, reply) => reply.type('text/html; charset=utf-8').header('cache-control', 'no-store').send(hostedHtml));

    app.get('/api/v1/session', async request => rooms.sessionSummary(sessionFor(request, false), config));

    app.post('/api/v1/session/guest', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (request, reply) => {
        if (!config.publicRoomCreation)
            fail('PUBLIC_CREATION_DISABLED', 'A criação pública de salas não está habilitada neste servidor.', 403);
        requireOrigin(request);
        const current = sessionFor(request, false);
        const result = rooms.establishPublicCreator(request.body?.displayName, current);
        if (result.session)
            setSession(reply, result.session.token);
        return rooms.sessionSummary(rooms.sessionByToken(result.session?.token) || rooms.sessionByToken(request.cookies?.[sessionCookie]), config);
    });

    app.post('/api/v1/session/logout', async (request, reply) => {
        const session = sessionFor(request);
        requireCsrf(request, session);
        rooms.db.prepare('UPDATE sessions SET revoked_at = ? WHERE id = ?').run(new Date().toISOString(), session.id);
        reply.clearCookie(sessionCookie, cookieOptions(config.secureCookies));
        for (const [roomId] of connections)
            closeMatching(roomId, 4401, 'revoked', connection => connection.session.id === session.id);
        return { loggedOut: true };
    });

    app.post('/api/v1/creator-grants/redeem', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (request, reply) => {
        requireOrigin(request);
        const { grant, displayName } = request.body || {};
        const result = rooms.redeemCreatorGrant(grant, displayName);
        setSession(reply, result.session.token);
        return rooms.sessionSummary(rooms.sessionByToken(result.session.token), config);
    });

    app.post('/api/v1/invites/inspect', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async request => {
        requireOrigin(request);
        return rooms.inspectInvite(request.body?.invite);
    });

    app.post('/api/v1/invites/redeem', { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async (request, reply) => {
        requireOrigin(request);
        const current = sessionFor(request, false);
        const result = rooms.redeemInvite({ token: request.body?.invite, displayName: request.body?.displayName, session: current });
        if (result.session)
            setSession(reply, result.session.token);
        return { roomId: result.membership.roomId, actorId: result.membership.actorId, role: result.membership.role };
    });

    app.post('/api/v1/rooms/:roomId/recovery/redeem', { config: { rateLimit: { max: 5, timeWindow: '15 minutes' } } }, async (request, reply) => {
        requireOrigin(request);
        const result = rooms.recoverOwner({ roomId: request.params.roomId, recoveryKey: request.body?.recoveryKey, displayName: request.body?.displayName });
        setSession(reply, result.session.token);
        closeMatching(request.params.roomId, 4403, 'owner-recovered');
        return { roomId: result.roomId, actorId: result.actorId, role: 'owner', recoveryKey: result.recoveryKey };
    });

    app.get('/api/v1/rooms', async request => {
        const session = sessionFor(request);
        return { rooms: rooms.listRooms(session.principalId) };
    });

    app.post('/api/v1/rooms', { bodyLimit: 16 * 1024 * 1024 }, async request => {
        const session = sessionFor(request);
        requireCsrf(request, session);
        return rooms.createRoom({
            principalId: session.principalId,
            project: request.body?.project,
            idempotencyKey: request.headers['idempotency-key'],
            creationFingerprint: config.publicRoomCreation ? creationFingerprint(request) : null,
        });
    });

    app.get('/api/v1/rooms/:roomId', async request => {
        const session = sessionFor(request);
        const membership = rooms.requireMembership(request.params.roomId, session.principalId);
        const room = rooms.db.prepare('SELECT * FROM rooms WHERE id = ? AND deleted_at IS NULL').get(request.params.roomId);
        return { roomId: membership.roomId, title: membership.title, state: membership.roomState, roomEpoch: membership.roomEpoch, revision: membership.revision, stateHash: rooms.stateHashForRoom(room), actorId: membership.actorId, role: membership.role };
    });

    app.get('/api/v1/rooms/:roomId/snapshots/:revision', async request => {
        const session = sessionFor(request);
        const revision = request.params.revision === 'latest' ? null : Number(request.params.revision);
        return rooms.snapshot(request.params.roomId, session.principalId, revision);
    });

    app.get('/api/v1/rooms/:roomId/operations', async request => {
        const session = sessionFor(request);
        return rooms.operationsAfter(request.params.roomId, session.principalId, request.query?.after, request.query?.limit);
    });

    app.get('/api/v1/rooms/:roomId/receipts/:opId', async (request, reply) => {
        const session = sessionFor(request);
        const receipt = rooms.receipt(request.params.roomId, session.principalId, request.params.opId);
        return receipt || reply.code(404).send({ error: { code: 'RECEIPT_MISSING', message: 'Esta tentativa ainda não possui recibo.' } });
    });

    app.post('/api/v1/rooms/:roomId/invites', async request => {
        const session = sessionFor(request);
        requireCsrf(request, session);
        return rooms.createInvite({ roomId: request.params.roomId, principalId: session.principalId, role: request.body?.role });
    });

    app.post('/api/v1/rooms/:roomId/invites/:inviteId/revoke', async request => {
        const session = sessionFor(request);
        requireCsrf(request, session);
        const result = rooms.revokeInvite({ roomId: request.params.roomId, principalId: session.principalId, inviteId: request.params.inviteId, revokeMembers: Boolean(request.body?.revokeMembers) });
        if (result.membersRevoked)
            closeMatching(request.params.roomId, 4403, 'revoked', connection => connection.membership.inviteId === request.params.inviteId);
        return result;
    });

    app.get('/api/v1/rooms/:roomId/participants', async request => {
        const session = sessionFor(request);
        return { participants: rooms.participants(request.params.roomId, session.principalId) };
    });

    app.get('/api/v1/rooms/:roomId/activity', async request => {
        const session = sessionFor(request);
        return rooms.activity(request.params.roomId, session.principalId, request.query?.cursor, request.query?.limit);
    });

    app.get('/api/v1/rooms/:roomId/undo-candidate', async request => {
        const session = sessionFor(request);
        return { candidate: rooms.undoCandidate(request.params.roomId, session.principalId) };
    });

    app.patch('/api/v1/rooms/:roomId/members/:membershipId', async request => {
        const session = sessionFor(request);
        requireCsrf(request, session);
        const result = rooms.updateMember({ roomId: request.params.roomId, principalId: session.principalId, membershipId: request.params.membershipId, role: request.body?.role, revoke: Boolean(request.body?.revoke) });
        closeMatching(request.params.roomId, 4403, result.revoked ? 'revoked' : 'role-changed', connection => connection.membership.actorId === result.actorId);
        return result;
    });

    app.post('/api/v1/rooms/:roomId/leave', async request => {
        const session = sessionFor(request);
        requireCsrf(request, session);
        const result = rooms.leaveRoom(request.params.roomId, session.principalId);
        closeMatching(request.params.roomId, 4403, 'left', connection => connection.membership.actorId === result.actorId);
        return result;
    });

    for (const [route, state] of [['archive', 'archived'], ['reopen', 'active']])
        app.post(`/api/v1/rooms/:roomId/${route}`, async request => {
            const session = sessionFor(request);
            requireCsrf(request, session);
            const result = rooms.transitionRoom(request.params.roomId, session.principalId, state);
            broadcast(request.params.roomId, { type: 'room.changed', protocolVersion: PROTOCOL_VERSION, state, revision: rooms.membership(request.params.roomId, session.principalId).revision });
            return result;
        });

    app.delete('/api/v1/rooms/:roomId', async request => {
        const session = sessionFor(request);
        requireCsrf(request, session);
        const result = rooms.deleteRoom(request.params.roomId, session.principalId, request.body?.confirmation);
        closeMatching(request.params.roomId, 4404, 'deleted');
        return result;
    });

    app.post('/api/v1/rooms/:roomId/exports', async request => {
        const session = sessionFor(request);
        requireCsrf(request, session);
        return rooms.createExport(request.params.roomId, session.principalId, request.body?.revision ?? null);
    });

    app.get('/api/v1/rooms/:roomId/exports/:exportId', async (request, reply) => {
        const session = sessionFor(request);
        const file = rooms.exportFile(request.params.roomId, session.principalId, request.params.exportId);
        return reply
            .type('application/zip')
            .header('x-content-type-options', 'nosniff')
            .header('content-disposition', `attachment; filename="${file.filename}"`)
            .send(file.bytes);
    });

    async function websocketAccess(request) {
        requireOrigin(request);
        const session = sessionFor(request);
        const membership = rooms.requireMembership(request.params.roomId, session.principalId);
        request.hexmapSession = session;
        request.hexmapMembership = membership;
    }

    app.get('/api/v1/rooms/:roomId/ws', { websocket: true, preValidation: websocketAccess }, (socket, request) => {
        attach(socket,request.params.roomId,request.hexmapSession,request.hexmapMembership,request.cookies[sessionCookie]);
    });
    canvasRoutes(app, rooms, attach, closeMatching);
    function attach(socket, roomId, session, initialMembership, token, canvas = false) {
        const connectionId = opaqueId('connection');
        const roomSet = roomConnections(roomId);
        const identityConnections = [...roomSet].filter(item => item.membership.principalId === initialMembership.principalId).length;
        // ChatGPT can keep several canvases alive in the same conversation.
        const identityLimit = canvas ? 8 : 2;
        if (roomSet.size >= 40 || identityConnections >= identityLimit) {
            send(socket, errorMessage(new ServiceError('ROOM_FULL', 'O limite de conexões desta sala foi atingido.', 409)));
            socket.close(4409, 'ROOM_FULL');
            return;
        }
        const connection = { socket, roomId, connectionId, session, membership: initialMembership, ready: false, presence: null, lastPresenceAt: 0, lastDragPreviewAt: 0, dragPreviewLeaseId: null, frameTimes: [] };
        roomSet.add(connection);

        // Browsers answer control frames even when a tab is idle. Retire a
        // half-open socket if a heartbeat is still outstanding on the next tick.
        let awaitingPong = false;
        socket.on('pong', () => { awaitingPong = false; });
        const heartbeat = setInterval(() => {
            if (socket.readyState !== 1) return;
            if (awaitingPong) return socket.terminate();
            awaitingPong = true;
            socket.ping();
        }, 30_000);
        heartbeat.unref?.();

        const currentMembership = () => {
            const currentSession = rooms.sessionByToken(token, canvas ? {canvasRoom:roomId} : {});
            if (!currentSession)
                fail('SESSION_REQUIRED', 'Sua sessão expirou.', 401);
            const membership = rooms.requireMembership(roomId, currentSession.principalId);
            connection.membership = membership;
            return membership;
        };

        const rateFrame = () => {
            const now = Date.now();
            connection.frameTimes = connection.frameTimes.filter(value => now - value < 1000);
            if (connection.frameTimes.length >= 40)
                fail('RATE_LIMITED', 'Muitas mensagens foram enviadas em pouco tempo.', 429);
            connection.frameTimes.push(now);
        };

        const handle = async raw => {
            let message;
            try {
                rateFrame();
                message = parseClientMessage(raw);
                if (message.type === 'presence.update') {
                    if (!connection.ready) return;
                    const now = Date.now();
                    const minimumInterval = roomSet.size >= 10 ? 1000 : 100;
                    if (now - connection.lastPresenceAt < minimumInterval)
                        return;
                    connection.lastPresenceAt = now;
                    const membership = currentMembership();
                    connection.presence = { actorId: membership.actorId, displayName: membership.displayName, color: membership.color, selectedIds: message.selectedIds, viewId: message.viewId, projection: message.projection || '2d' };
                    schedulePresence(roomId);
                    return;
                }
                const membership = currentMembership();
                if (message.type === 'hello') {
                    send(socket, { type: 'welcome', protocolVersion: PROTOCOL_VERSION, connectionId, actorId: membership.actorId, role: membership.role, roomEpoch: membership.roomEpoch, revision: membership.revision });
                    send(socket, { type: 'sync.plan', protocolVersion: PROTOCOL_VERSION, roomEpoch: membership.roomEpoch, revision: membership.revision, snapshotUrl: `/api/v1/rooms/${roomId}/snapshots/${membership.revision}` });
                    return;
                }
                if (message.type === 'sync.ready') {
                    if (message.revision > membership.revision)
                        fail('VERSION_CONFLICT', 'A revisão local está à frente da sala; sincronize novamente.', 409);
                    let cursor = message.revision;
                    while (cursor < membership.revision) {
                        const page = rooms.operationsAfter(roomId, membership.principalId, cursor, 500);
                        const events = page.events.filter(event => event.revision <= membership.revision);
                        if (!events.length)
                            fail('SNAPSHOT_REPLAY', 'Não foi possível completar a sincronização incremental.', 500);
                        for (const event of events)
                            send(socket, event);
                        cursor = events.at(-1).revision;
                    }
                    // Joining a room is sufficient for presence. A selection is optional.
                    connection.ready = true;
                    connection.presence ??= {
                        actorId: membership.actorId, displayName: membership.displayName,
                        color: membership.color, selectedIds: [], viewId: '', projection: '2d',
                    };
                    schedulePresence(roomId);
                    send(socket, { type: 'room.changed', protocolVersion: PROTOCOL_VERSION, state: membership.roomState, revision: membership.revision });
                    send(socket, activeLeaseMessage(roomId), { ephemeral: true });
                    return;
                }
                if (!connection.ready)
                    fail('SYNC_REQUIRED', 'Conclua a sincronização antes de editar.', 409);
                if (message.type === 'lease.acquire') {
                    if (!['editor', 'owner'].includes(membership.role))
                        fail('PERMISSION_DENIED', 'Seu acesso é somente leitura.', 403);
                    const lease = leases.acquire({ roomId, actorId: membership.actorId, connectionId, resources: message.resources });
                    send(socket, { type: 'lease.granted', protocolVersion: PROTOCOL_VERSION, requestId: message.requestId, lease });
                    broadcastLeases(roomId);
                    return;
                }
                if (message.type === 'lease.renew') {
                    const lease = leases.renew({ roomId, actorId: membership.actorId, connectionId, lease: message.lease });
                    send(socket, { type: 'lease.granted', protocolVersion: PROTOCOL_VERSION, lease });
                    broadcastLeases(roomId);
                    return;
                }
                if (message.type === 'lease.release') {
                    if (leases.release({ roomId, actorId: membership.actorId, connectionId, proof: message.lease })) {
                        clearDragPreview(connection, message.lease.id);
                        broadcastLeases(roomId);
                    }
                    return;
                }
                if (message.type === 'drag.preview') {
                    if (!['editor', 'owner'].includes(membership.role))
                        fail('PERMISSION_DENIED', 'Seu acesso é somente leitura.', 403);
                    const now = Date.now();
                    const minimumInterval = roomSet.size >= 10 ? 200 : 80;
                    if (now - connection.lastDragPreviewAt < minimumInterval)
                        return;
                    const resources = message.ids.map(id => `note:${id}`);
                    const lease = leases.validate({ roomId, actorId: membership.actorId, connectionId, proof: message.lease, resources });
                    connection.lastDragPreviewAt = now;
                    if (connection.dragPreviewLeaseId && connection.dragPreviewLeaseId !== lease.id)
                        clearDragPreview(connection);
                    connection.dragPreviewLeaseId = lease.id;
                    broadcast(roomId, {
                        type: 'drag.preview',
                        protocolVersion: PROTOCOL_VERSION,
                        active: true,
                        leaseId: lease.id,
                        actorId: membership.actorId,
                        displayName: membership.displayName,
                        color: membership.color,
                        viewId: message.viewId,
                        projection: message.projection,
                        ids: message.ids,
                        sequence: message.sequence,
                        movement: message.movement,
                    }, item => item.ready && item !== connection, { ephemeral: true });
                    return;
                }
                if (message.type === 'command.submit') {
                    try {
                        const accepted = await rooms.submitCommand({ roomId, membership, envelope: message, connectionId, leases });
                        send(socket, accepted);
                        broadcast(roomId, accepted, item => item.ready && item !== connection);
                    }
                    catch (error) {
                        send(socket, { type: 'command.rejected', protocolVersion: PROTOCOL_VERSION, opId: message.opId, code: error.code || 'INTERNAL_ERROR', message: error.code ? error.message : 'A alteração não foi salva.', ...(error.details ? { details: error.details } : {}) });
                    }
                    return;
                }
                if (message.type === 'undo.submit') {
                    try {
                        const accepted = await rooms.submitUndo({ roomId, membership, envelope: message, connectionId, leases });
                        send(socket, accepted);
                        broadcast(roomId, accepted, item => item.ready && item !== connection);
                    }
                    catch (error) {
                        send(socket, { type: 'command.rejected', protocolVersion: PROTOCOL_VERSION, opId: message.opId, code: error.code || 'INTERNAL_ERROR', message: error.code ? error.message : 'A alteração não foi desfeita.', ...(error.details ? { details: error.details } : {}) });
                    }
                    return;
                }
            }
            catch (error) {
                send(socket, errorMessage(error));
            }
        };

        socket.on('message', raw => { void handle(raw); });
        socket.on('close', () => {
            clearInterval(heartbeat);
            clearDragPreview(connection);
            const releasedLease = leases.releaseConnection(roomId, connectionId);
            roomSet.delete(connection);
            if (releasedLease)
                broadcastLeases(roomId);
            if (roomSet.size) schedulePresence(roomId);
            else {
                clearTimeout(presenceTimers.get(roomId));
                presenceTimers.delete(roomId);
                connections.delete(roomId);
            }
        });
    }

    app.addHook('onClose', async () => {
        for (const timer of presenceTimers.values())
            clearTimeout(timer);
        presenceTimers.clear();
        for (const room of connections.values())
            for (const connection of room)
                connection.socket.close(1012, 'server.draining');
        await rooms.close();
        if (!options.db)
            db.close();
    });

    return app;
}
