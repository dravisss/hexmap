import { randomUUID } from 'node:crypto';
import { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';

import { applyCommand, applySimpleMovement } from '../ui-v2/src/commands.js';
import { emptyProject } from '../ui-v2/src/core.js';
import { opaqueId } from './auth/tokens.js';

const ACCESS_KEY = z.string().min(32).max(200).describe('Chave opaca devolvida por create_room ou join_room. Não a publique nem a inclua em conteúdo do mapa.');
const ROOM_ID = z.string().min(8).max(200).describe('Identificador room_… da sala.');

function output(data, text = null) {
    return {
        content: [{ type: 'text', text: text || JSON.stringify(data, null, 2) }],
        structuredContent: data,
    };
}

function safe(handler) {
    return async args => {
        try {
            return await handler(args);
        }
        catch (error) {
            const payload = {
                ok: false,
                error: {
                    code: error?.code || 'HEXMAP_MCP_ERROR',
                    message: error?.code ? error.message : 'Não foi possível concluir a operação no HexMap.',
                    ...(error?.details ? { details: error.details } : {}),
                },
            };
            return { ...output(payload), isError: true };
        }
    };
}

function inviteToken(value) {
    const raw = String(value || '').trim();
    try {
        const parsed = new URL(raw);
        return new URLSearchParams(parsed.hash.slice(1)).get('invite') || raw;
    }
    catch {
        return raw;
    }
}

function requireSession(rooms, accessKey) {
    const session = rooms.sessionByToken(accessKey);
    if (!session)
        throw Object.assign(new Error('A chave de acesso expirou ou foi revogada.'), { code: 'ACCESS_KEY_INVALID' });
    return session;
}

export function createRemoteMcpServer({
    rooms,
    leases,
    origin,
    publicRoomCreation,
    creationFingerprint,
    broadcastCommand = () => {},
    broadcastLeases = () => {},
}) {
    const server = new McpServer({ name: 'hexmap-collaboration', version: '1.0.0' });

    server.registerTool('server_info', {
        title: 'Conhecer o HexMap público',
        description: 'Retorna os endereços e o modo de criação deste servidor HexMap, sem autenticar ou alterar dados.',
        inputSchema: z.object({}),
        annotations: { readOnlyHint: true, openWorldHint: true },
    }, safe(async () => output({
        ok: true,
        service: 'HexMap Studio',
        webUrl: origin,
        mcpUrl: `${origin}/mcp`,
        publicRoomCreation,
        collaboration: 'people-and-agents',
    })));

    server.registerTool('create_room', {
        title: 'Criar sala HexMap',
        description: 'Cria uma sala colaborativa. Use project para publicar um projeto canônico completo; sem project, cria um atlas vazio com o título informado. A resposta contém accessKey privada para chamadas posteriores e recoveryKey que deve ser entregue ao responsável humano.',
        inputSchema: z.object({
            displayName: z.string().min(1).max(80).describe('Nome público deste agente ou pessoa na sala.'),
            title: z.string().min(1).max(160).optional().describe('Título usado somente quando project não é enviado.'),
            project: z.record(z.string(), z.unknown()).optional().describe('Projeto canônico HexMap já validável pelo mesmo núcleo do editor.'),
            accessKey: ACCESS_KEY.optional().describe('Chave existente para criar outra sala com a mesma identidade.'),
            idempotencyKey: z.string().min(8).max(200).optional().describe('Reutilize exatamente a mesma chave ao repetir uma tentativa cujo resultado foi perdido.'),
        }),
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    }, safe(async ({ displayName, title, project, accessKey, idempotencyKey }) => {
        let session;
        let issuedAccessKey = accessKey || null;
        if (accessKey) {
            session = requireSession(rooms, accessKey);
            if (publicRoomCreation && !session.canCreateRooms) {
                rooms.establishPublicCreator(displayName, session);
                session = requireSession(rooms, accessKey);
            }
        }
        else {
            if (!publicRoomCreation)
                throw Object.assign(new Error('Este servidor exige uma identidade previamente autorizada.'), { code: 'PUBLIC_CREATION_DISABLED' });
            const identity = rooms.establishPublicCreator(displayName);
            issuedAccessKey = identity.session.token;
            session = requireSession(rooms, issuedAccessKey);
        }
        const source = project || emptyProject(String(title || '').trim() || 'Atlas sem título');
        const created = rooms.createRoom({
            principalId: session.principalId,
            project: source,
            idempotencyKey: idempotencyKey || randomUUID(),
            creationFingerprint: publicRoomCreation ? creationFingerprint : null,
        });
        const data = {
            ok: true,
            ...created,
            accessKey: issuedAccessKey,
            roomUrl: `${origin}/salas/${encodeURIComponent(created.roomId)}`,
            next: 'Guarde accessKey em armazenamento secreto, entregue recoveryKey ao responsável e use create_invite para conectar outras pessoas ou agentes.',
        };
        return output(data);
    }));

    server.registerTool('join_room', {
        title: 'Entrar em sala HexMap',
        description: 'Resgata um convite de leitura ou edição com identidade própria para este agente. Aceita o link completo ou apenas seu token.',
        inputSchema: z.object({
            invite: z.string().min(16).max(2048).describe('Link /entrar#invite=… ou token de convite.'),
            displayName: z.string().min(1).max(80),
            accessKey: ACCESS_KEY.optional().describe('Chave existente para manter a mesma identidade entre salas.'),
        }),
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    }, safe(async ({ invite, displayName, accessKey }) => {
        const current = accessKey ? requireSession(rooms, accessKey) : null;
        const joined = rooms.redeemInvite({ token: inviteToken(invite), displayName, session: current });
        const issuedAccessKey = accessKey || joined.session?.token;
        return output({
            ok: true,
            roomId: joined.membership.roomId,
            actorId: joined.membership.actorId,
            role: joined.membership.role,
            accessKey: issuedAccessKey,
            roomUrl: `${origin}/salas/${encodeURIComponent(joined.membership.roomId)}`,
            next: 'Use read_room antes de editar e nunca publique accessKey no conteúdo do mapa.',
        });
    }));

    server.registerTool('list_rooms', {
        title: 'Listar salas HexMap',
        description: 'Lista as salas às quais a identidade desta accessKey pertence.',
        inputSchema: z.object({ accessKey: ACCESS_KEY }),
        annotations: { readOnlyHint: true, openWorldHint: true },
    }, safe(async ({ accessKey }) => {
        const session = requireSession(rooms, accessKey);
        return output({ ok: true, rooms: rooms.listRooms(session.principalId) });
    }));

    server.registerTool('read_room', {
        title: 'Ler sala HexMap',
        description: 'Lê o snapshot canônico confirmado, a revisão e os stamps de uma sala. Chame novamente depois de qualquer conflito.',
        inputSchema: z.object({ accessKey: ACCESS_KEY, roomId: ROOM_ID, revision: z.number().int().min(0).optional() }),
        annotations: { readOnlyHint: true, openWorldHint: true },
    }, safe(async ({ accessKey, roomId, revision }) => {
        const session = requireSession(rooms, accessKey);
        const membership = rooms.requireMembership(roomId, session.principalId);
        const snapshot = rooms.snapshot(roomId, session.principalId, revision ?? null);
        return output({ ok: true, roomId, actorId: membership.actorId, role: membership.role, ...snapshot });
    }));

    server.registerTool('apply_command', {
        title: 'Editar sala HexMap',
        description: 'Aplica um comando semântico do HexMap na revisão lida. O servidor adquire reservas, verifica conflitos, persiste uma revisão e transmite o resultado às pessoas conectadas. Use project.mutate para efeitos semânticos ou cells.move/cells.moveAxes para movimento.',
        inputSchema: z.object({
            accessKey: ACCESS_KEY,
            roomId: ROOM_ID,
            expectedRevision: z.number().int().min(0).describe('Revisão devolvida pela última chamada read_room.'),
            command: z.record(z.string(), z.unknown()).describe('Comando semântico validado pelo mesmo executor usado no editor.'),
            operationId: z.string().uuid().optional().describe('UUID reutilizável somente ao repetir exatamente a mesma intenção.'),
        }),
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    }, safe(async ({ accessKey, roomId, expectedRevision, command, operationId }) => {
        const session = requireSession(rooms, accessKey);
        const membership = rooms.requireMembership(roomId, session.principalId, ['editor', 'owner']);
        const snapshot = rooms.snapshot(roomId, session.principalId);
        if (snapshot.revision !== expectedRevision)
            throw Object.assign(new Error(`A sala está na revisão ${snapshot.revision}; leia novamente antes de editar.`), { code: 'VERSION_CONFLICT', details: { expectedRevision, currentRevision: snapshot.revision } });
        const execution = command?.name === 'cells.move' && command.autoGroup === false
            ? applySimpleMovement(snapshot.project, command)
            : applyCommand(snapshot.project, command);
        const connectionId = opaqueId('mcp-call');
        const resources = execution.leaseResources.length ? execution.leaseResources : [`room:${roomId}`];
        const lease = leases.acquire({ roomId, actorId: membership.actorId, connectionId, resources });
        broadcastLeases(roomId);
        try {
            const stamps = new Map(snapshot.stamps.map(item => [item.resource, item.stamp]));
            const accepted = await rooms.submitCommand({
                roomId,
                membership,
                connectionId,
                leases,
                envelope: {
                    type: 'command.submit',
                    protocolVersion: 1,
                    opId: operationId || randomUUID(),
                    roomEpoch: snapshot.roomEpoch,
                    baseRevision: snapshot.revision,
                    command,
                    expected: execution.readSet.map(resource => ({ resource, stamp: stamps.get(resource) || 0 })),
                    lease: { id: lease.id, bootId: lease.bootId, fence: lease.fence },
                },
            });
            broadcastCommand(roomId, accepted);
            return output({ ok: true, roomId, ...accepted });
        }
        finally {
            leases.release({ roomId, actorId: membership.actorId, connectionId, proof: lease });
            broadcastLeases(roomId);
        }
    }));

    server.registerTool('create_invite', {
        title: 'Convidar para sala HexMap',
        description: 'Cria um convite de leitura ou edição. Apenas a identidade responsável pela sala pode executar esta ação.',
        inputSchema: z.object({ accessKey: ACCESS_KEY, roomId: ROOM_ID, role: z.enum(['reader', 'editor']).default('editor') }),
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    }, safe(async ({ accessKey, roomId, role }) => {
        const session = requireSession(rooms, accessKey);
        const invite = rooms.createInvite({ roomId, principalId: session.principalId, role });
        return output({
            ok: true,
            roomId,
            role,
            inviteId: invite.inviteId,
            expiresAt: invite.expiresAt,
            inviteUrl: `${origin}/entrar#invite=${encodeURIComponent(invite.token)}`,
        });
    }));

    server.registerTool('room_activity', {
        title: 'Ler atividade da sala HexMap',
        description: 'Retorna o histórico confirmado de alterações humanas e de agentes.',
        inputSchema: z.object({ accessKey: ACCESS_KEY, roomId: ROOM_ID, cursor: z.number().int().min(1).optional(), limit: z.number().int().min(1).max(100).default(50) }),
        annotations: { readOnlyHint: true, openWorldHint: true },
    }, safe(async ({ accessKey, roomId, cursor, limit }) => {
        const session = requireSession(rooms, accessKey);
        return output({ ok: true, roomId, ...rooms.activity(roomId, session.principalId, cursor ?? null, limit) });
    }));

    return server;
}
