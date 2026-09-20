import { randomUUID } from 'node:crypto';
import { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';

import { applyCommand, applySimpleMovement, mutationEffects } from '../ui-v2/src/commands.js';
import { emptyProject } from '../ui-v2/src/core.js';
import { opaqueId } from './auth/tokens.js';
import { buildProjectFromMap } from './mcp-map.js';

const ACCESS_KEY = z.string().min(32).max(200).describe('Chave opaca devolvida por create_map, create_room ou join_room. Não a publique nem a inclua em conteúdo do mapa.');
const ROOM_ID = z.string().min(8).max(200).describe('Identificador room_… da sala.');
const MAP_KEY = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,79}$/).describe('Chave curta, única e estável, como crescimento ou extracao. Use-a nas relações.');
const MAP_UNIT = z.object({
    key: MAP_KEY,
    title: z.string().min(1).max(160),
    summary: z.string().max(1200).optional(),
    body: z.string().max(100_000).optional().describe('Conteúdo Markdown da unidade.'),
    tags: z.array(z.string().min(1).max(80)).max(30).optional(),
});
const MAP_TERRITORY = z.object({
    key: MAP_KEY,
    title: z.string().min(1).max(160),
    description: z.string().max(1200).optional(),
    body: z.string().max(100_000).optional().describe('Conteúdo Markdown do território.'),
    color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
    units: z.array(MAP_UNIT).min(1).max(100),
});
const MAP_RELATION = z.object({
    from: MAP_KEY.describe('Chave da unidade ou território de origem.'),
    to: MAP_KEY.describe('Chave da unidade ou território de destino.'),
    label: z.string().max(160).optional(),
});
const MAP_CONTENT_FIELDS = {
    title: z.string().min(1).max(160),
    description: z.string().max(1200).optional(),
    territories: z.array(MAP_TERRITORY).max(30).default([]).describe('Grupos semânticos. Cada território contém suas unidades.'),
    units: z.array(MAP_UNIT).max(200).default([]).describe('Unidades que ficam fora de territórios.'),
    relations: z.array(MAP_RELATION).max(500).default([]).describe('Relações direcionais entre chaves de unidades ou territórios.'),
};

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

    const creatorSession = (displayName, accessKey = null) => {
        let session;
        let issuedAccessKey = accessKey;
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
        return { session, accessKey: issuedAccessKey };
    };

    const createHostedRoom = ({ displayName, accessKey, project, idempotencyKey }) => {
        const creator = creatorSession(displayName, accessKey);
        const created = rooms.createRoom({
            principalId: creator.session.principalId,
            project,
            idempotencyKey: idempotencyKey || randomUUID(),
            creationFingerprint: publicRoomCreation ? creationFingerprint : null,
        });
        return {
            ok: true,
            ...created,
            accessKey: creator.accessKey,
            roomUrl: `${origin}/salas/${encodeURIComponent(created.roomId)}`,
        };
    };

    const submitRoomCommand = async ({ accessKey, roomId, expectedRevision, command, operationId }) => {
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
            return { accepted, project: execution.nextProject };
        }
        finally {
            leases.release({ roomId, actorId: membership.actorId, connectionId, proof: lease });
            broadcastLeases(roomId);
        }
    };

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
        description: 'Cria uma sala vazia ou publica um projeto canônico HexMap já pronto. Para transformar um tema, uma lista de conceitos ou uma explicação em um mapa novo, use create_map: ela cria conteúdo e layout automaticamente.',
        inputSchema: z.object({
            displayName: z.string().min(1).max(80).describe('Nome público deste agente ou pessoa na sala.'),
            title: z.string().min(1).max(160).optional().describe('Título usado somente quando project não é enviado.'),
            project: z.record(z.string(), z.unknown()).optional().describe('Projeto canônico HexMap já validável pelo mesmo núcleo do editor.'),
            accessKey: ACCESS_KEY.optional().describe('Chave existente para criar outra sala com a mesma identidade.'),
            idempotencyKey: z.string().min(8).max(200).optional().describe('Reutilize exatamente a mesma chave ao repetir uma tentativa cujo resultado foi perdido.'),
        }),
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    }, safe(async ({ displayName, title, project, accessKey, idempotencyKey }) => {
        const source = project || emptyProject(String(title || '').trim() || 'Atlas sem título');
        const created = createHostedRoom({ displayName, accessKey, project: source, idempotencyKey });
        const data = {
            ...created,
            next: 'Guarde accessKey em armazenamento secreto, entregue recoveryKey ao responsável e use create_invite para conectar outras pessoas ou agentes.',
        };
        return output(data);
    }));

    server.registerTool('create_map', {
        title: 'Criar mapa HexMap completo',
        description: 'Transforma um tema ou uma explicação em uma sala HexMap pronta para abrir. Use quando a pessoa pedir para criar, montar ou visualizar um mapa novo. Informe territórios, unidades e relações por chaves legíveis; o servidor cria IDs, arquivos, cores, coordenadas e um layout válido automaticamente. Não use create_room + apply_command para esse objetivo.',
        inputSchema: z.object({
            displayName: z.string().min(1).max(80).describe('Nome público do agente criador.'),
            ...MAP_CONTENT_FIELDS,
            accessKey: ACCESS_KEY.optional().describe('Chave existente para manter a mesma identidade entre salas.'),
            idempotencyKey: z.string().min(8).max(200).optional().describe('Reutilize a mesma chave somente ao repetir a mesma criação.'),
        }),
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    }, safe(async ({ displayName, title, description, territories, units, relations, accessKey, idempotencyKey }) => {
        const project = buildProjectFromMap({ title, description, author: displayName, territories, units, relations });
        const created = createHostedRoom({ displayName, accessKey, project, idempotencyKey });
        return output({
            ...created,
            map: { title: project.meta.title, territories: project.clusters.length, units: project.notes.length, relations: project.relations.length },
            next: 'Abra roomUrl para conferir o mapa. Guarde accessKey em segredo, entregue recoveryKey à pessoa responsável e use create_invite quando quiser colaborar.',
        });
    }));

    server.registerTool('build_room_map', {
        title: 'Preencher sala vazia com um mapa',
        description: 'Cria territórios, unidades, relações e layout dentro de uma sala colaborativa que ainda está vazia. Use depois de join_room ou quando create_room já criou uma sala vazia. O servidor gera posições válidas automaticamente e recusa substituir conteúdo existente.',
        inputSchema: z.object({
            accessKey: ACCESS_KEY,
            roomId: ROOM_ID,
            expectedRevision: z.number().int().min(0).describe('Revisão devolvida por read_room.'),
            ...MAP_CONTENT_FIELDS,
        }),
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    }, safe(async ({ accessKey, roomId, expectedRevision, title, description, territories, units, relations }) => {
        const session = requireSession(rooms, accessKey);
        const snapshot = rooms.snapshot(roomId, session.principalId);
        if (snapshot.project.notes.length || snapshot.project.clusters.length || snapshot.project.relations.length || snapshot.project.annotations.length)
            throw Object.assign(new Error('Esta sala já possui conteúdo. Use as ferramentas de edição para alterá-la sem substituir o trabalho existente.'), { code: 'ROOM_NOT_EMPTY' });
        const project = buildProjectFromMap({ title, description, author: session.displayName, territories, units, relations });
        const command = {
            name: 'project.mutate',
            label: `Criou o mapa “${title}”`,
            effects: mutationEffects(snapshot.project, project),
        };
        const result = await submitRoomCommand({ accessKey, roomId, expectedRevision, command });
        return output({
            ok: true,
            roomId,
            ...result.accepted,
            map: { title: project.meta.title, territories: project.clusters.length, units: project.notes.length, relations: project.relations.length },
            roomUrl: `${origin}/salas/${encodeURIComponent(roomId)}`,
        });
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
        description: 'Ferramenta avançada para editar uma sala existente depois de read_room. Aplica um comando canônico na revisão lida, verifica conflitos e transmite o resultado. Para criar um mapa inteiro a partir de uma ideia, use create_map, que não exige conhecer posições nem o schema interno.',
        inputSchema: z.object({
            accessKey: ACCESS_KEY,
            roomId: ROOM_ID,
            expectedRevision: z.number().int().min(0).describe('Revisão devolvida pela última chamada read_room.'),
            command: z.record(z.string(), z.unknown()).describe('Comando semântico validado pelo mesmo executor usado no editor.'),
            operationId: z.string().uuid().optional().describe('UUID reutilizável somente ao repetir exatamente a mesma intenção.'),
        }),
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    }, safe(async ({ accessKey, roomId, expectedRevision, command, operationId }) => {
        const result = await submitRoomCommand({ accessKey, roomId, expectedRevision, command, operationId });
        return output({ ok: true, roomId, ...result.accepted });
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
