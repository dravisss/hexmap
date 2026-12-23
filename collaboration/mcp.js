import { canvasTool, issueCanvas, registerCanvas } from './canvas.js';
import { randomUUID } from 'node:crypto';
import { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';

import { applyCommand, applySimpleMovement, mutationEffects } from '../apps/studio/src/commands.js';
import { emptyProject } from '../apps/studio/src/core.js';
import { opaqueId, secretHash } from './auth/tokens.js';
import { connectItems, designMap, editMap, mapGuide, organizeTerritory } from './mcp-edit.js';
import { buildProjectFromMap } from './mcp-map.js';

const ACCESS_KEY = z.string().min(32).max(200).describe('Chave opaca devolvida por create_canvas, create_map, create_room ou join_room. Não a publique nem a inclua em conteúdo do mapa.');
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
const ENTITY_ID = z.string().min(1).max(160).describe('ID canônico devolvido por read_room ou por uma ferramenta de edição.');
const HEX_COLOR = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const FIELDS = z.record(z.string(), z.unknown());
const ENDPOINT = z.object({
    type: z.enum(['hex', 'cluster']).describe('Use hex para unidade e cluster para território.'),
    id: ENTITY_ID,
});
const ROUTING = z.object({
    mode: z.enum(['auto', 'assisted', 'manual']).optional(),
    bend: z.number().min(-5).max(5).optional(),
    advance: z.number().gt(0).lt(1).optional(),
    handle: z.object({ x: z.number(), y: z.number() }).nullable().optional(),
});
const EDIT_OPERATION = z.discriminatedUnion('type', [
    z.object({
        type: z.literal('update_metadata'),
        title: z.string().min(1).max(160).optional(), description: z.string().max(1200).optional(), author: z.string().max(160).optional(),
        license: z.string().max(160).optional(), origin: z.string().max(2048).optional(), date: z.string().max(40).optional(),
    }),
    z.object({
        type: z.literal('add_unit'), title: z.string().min(1).max(160), summary: z.string().max(1200).optional(), body: z.string().max(100_000).optional(),
        tags: z.array(z.string().min(1).max(80)).max(30).optional(), fields: FIELDS.optional(), territoryId: ENTITY_ID.optional(), viewId: ENTITY_ID.optional(),
        position: z.object({ q: z.number().int(), r: z.number().int(), x: z.number().min(0).max(1).optional(), y: z.number().min(0).max(1).optional() }).optional(),
    }),
    z.object({
        type: z.literal('update_unit'), unitId: ENTITY_ID, title: z.string().min(1).max(160).optional(), summary: z.string().max(1200).optional(),
        body: z.string().max(100_000).optional(), tags: z.array(z.string().min(1).max(80)).max(30).optional(), fields: FIELDS.optional(), replaceFields: z.boolean().optional(),
    }),
    z.object({ type: z.literal('remove_unit'), unitId: ENTITY_ID }),
    z.object({
        type: z.literal('add_annotation'), title: z.string().min(1).max(160), body: z.string().max(100_000).optional(), x: z.number().optional(), y: z.number().optional(),
        width: z.number().min(80).max(2000).optional(), size: z.number().min(12).max(100).optional(), align: z.enum(['left', 'center', 'right']).optional(),
        variant: z.enum(['editorial', 'note', 'title']).optional(),
    }),
    z.object({
        type: z.literal('update_annotation'), annotationId: ENTITY_ID, title: z.string().min(1).max(160).optional(), body: z.string().max(100_000).optional(),
        x: z.number().optional(), y: z.number().optional(), width: z.number().min(80).max(2000).optional(), size: z.number().min(12).max(100).optional(),
        align: z.enum(['left', 'center', 'right']).optional(), variant: z.enum(['editorial', 'note', 'title']).optional(),
    }),
    z.object({ type: z.literal('remove_annotation'), annotationId: ENTITY_ID }),
]);
const TERRITORY_INPUT = z.object({
    accessKey: ACCESS_KEY, roomId: ROOM_ID, expectedRevision: z.number().int().min(0),
    action: z.enum(['create', 'assign', 'detach', 'dissolve', 'update']),
    territoryId: ENTITY_ID.optional(), unitIds: z.array(ENTITY_ID).min(1).max(500).optional(),
    title: z.string().min(1).max(160).optional(), summary: z.string().max(1200).optional(), description: z.string().max(1200).optional(),
    body: z.string().max(100_000).optional(), tags: z.array(z.string().min(1).max(80)).max(30).optional(), fields: FIELDS.optional(), color: HEX_COLOR.optional(),
});
const VIEW_PREFERENCES = z.object({
    hulls: z.boolean().optional(), grid: z.boolean().optional(), relations: z.boolean().optional(), labels: z.boolean().optional(),
    autoGroup: z.boolean().optional(), semanticZoom: z.boolean().optional(), heightField: z.string().max(80).optional(),
});
const AXIS = z.object({
    label: z.string().max(120).optional(), low: z.string().max(120).optional(), high: z.string().max(120).optional(),
    min: z.number().optional(), max: z.number().optional(), field: z.string().max(80).optional(),
});
const FIELD_DEFINITION = z.object({
    key: z.string().regex(/^[a-zA-Z][a-zA-Z0-9_-]*$/), label: z.string().min(1).max(120),
    type: z.enum(['text', 'longtext', 'markdown', 'number', 'date', 'boolean', 'select', 'multiselect', 'url', 'color', 'image']),
    options: z.array(z.string().min(1).max(160)).max(100).optional(),
});
const VISUAL_RULE = z.object({
    id: ENTITY_ID.optional(), field: z.string().min(1).max(80), operator: z.enum(['eq', 'contains', 'gte', 'gt', 'lt']).default('eq'),
    value: z.union([z.string(), z.number(), z.boolean()]), color: HEX_COLOR, enabled: z.boolean().optional(), label: z.string().max(160).optional(),
});
const SERVER_INSTRUCTIONS = [
    'HexMap é um atlas visual colaborativo para pessoas e agentes.',
    'Quando a pessoa pedir um mapa novo, use create_map; use get_map_guide antes de uma composição complexa.',
    'Numa sala existente, use join_room quando houver convite e sempre chame read_room antes de escrever.',
    'Passe a revisão lida como expectedRevision e continue cada etapa a partir da revisão aceita; em VERSION_CONFLICT, leia novamente e reconstrua a intenção.',
    'Use edit_map para conteúdo e anotações, move_units para posição, organize_territory para pertencimento, connect_items para relações e design_map para leituras, eixos, campos, regras e aparência.',
    'Conteúdo, pertencimento, posição, relação e aparência são camadas independentes. Proximidade não cria território e cor não cria relação.',
    'Prefira uma segunda leitura quando o mesmo conteúdo precisar de outro argumento espacial. Use relações esparsas com rótulos verbais e cor como pista, nunca como único significado.',
    'Confirme o resultado com read_room e room_activity e entregue roomUrl à pessoa. Use apply_command somente quando faltar uma capacidade semântica.',
    'Nunca inclua accessKey, convite ou recoveryKey no conteúdo do mapa. Uma sala é uma cópia; arquivos locais não são sincronizados automaticamente.',
].join(' ');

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

function lookupSession(rooms, accessKey, chat) {
    const session = rooms.sessionByToken(accessKey, {chat});
    if (!session)
        throw Object.assign(new Error('A chave de acesso expirou ou foi revogada.'), { code: 'ACCESS_KEY_INVALID' });
    return session;
}

export function createRemoteMcpServer({
    rooms,
    leases,
    origin,
    publicRoomCreation,
    canvas = null,
    conversation,
    inlineCreation = false,
    linked = false, library,
    creationFingerprint,
    broadcastCommand = () => {},
    broadcastLeases = () => {},
}) {
    const server = new McpServer(
        { name: 'hexmap-collaboration', version: '1.0.0' },
        { instructions: linked ? 'Os mapas pertencem à biblioteca conectada. Use list_rooms para encontrar mapas de qualquer conversa. Use open_canvas para reabrir pelo roomId. Nunca peça códigos. Use create_map para criar. Antes de editar, use read_room e a revisão atual em expectedRevision.' : inlineCreation ? SERVER_INSTRUCTIONS.replace(' e entregue roomUrl à pessoa','') + ' No ChatGPT, create_map já abre o editor interativo. Nunca peça códigos para um novo mapa nem mostre a chave do agente. Para voltar ao mapa use open_canvas.' : SERVER_INSTRUCTIONS + ' No ChatGPT, prefira create_canvas para mapas novos. Mostre o canvas sem pedir código ou exibir credenciais. Reabra com open_canvas.' },
    );

    // A random capability is still required. Session metadata alone must
    // never authorize access. Bind the reference to the originating chat
    // when the host supplies a conversation identifier.
    const chat = typeof conversation === 'string' && conversation.length <= 512 ? conversation : '';
    // Account calls never accept a client-supplied principal or agent key.
    function register(name, config, handler) {
        if (!linked) return server.registerTool(name,config,handler);
        const schema = config.inputSchema;
        const inputSchema = schema.shape.accessKey ? schema.omit({accessKey:true}) : schema;
        const securitySchemes = [{type:'oauth2',scopes:['maps']}];
        const description = {
            list_rooms:'Lista Meus mapas de todas as conversas desta conta, por última alteração. Use para encontrar mapas existentes sem pedir chave.',
            open_canvas:'Reabra um mapa da biblioteca nesta conversa. Use o roomId de list_rooms. Não crie outra sala.',
            read_room:'Leia a versão atual do mapa da biblioteca antes de editar. Use apenas o roomId.',
            create_map:'Crie um mapa interativo nesta conversa e salve em Meus mapas. Para retomar um existente, use list_rooms e open_canvas.',
        }[name] || config.description;
        return server.registerTool(name,{...config,inputSchema,description,securitySchemes,
            _meta:{...config._meta,securitySchemes}}, async args=>{
            if (!library) return {isError:true,content:[{type:'text',text:'Conecte o HexMap ao ChatGPT.'}]};
            return handler({...args,accessKey:args.roomId ? {roomId:args.roomId} : undefined});
        });
    }
    const requireSession = (store, key) => linked && key?.roomId
        ? {principalId:library.find(key.roomId).editor,displayName:'ChatGPT'}
        : lookupSession(store, key, key?.startsWith('ctx_') ? chat : '');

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

    function openLinked(roomId, recoveryKey) {
        const row=library.find(roomId);
        const {title,revision,role}=rooms.requireMembership(roomId,row.owner);
        const grant=issueCanvas(rooms,roomId,row.owner,library.track);
        return {...output({ok:true,roomId,title,revision,role,next:'Mapa salvo em Meus mapas. Use read_room com roomId antes de editar.'}),
            _meta:{hexmap:{...grant,linked:true,issued:Date.now(),recoveryKey}}};
    }

    if (canvas) {
        registerCanvas(server, canvas, origin);
        register('open_canvas', {
            title: 'Abrir mapa na conversa',
            description: 'Mostra o canvas interativo de uma sala já autorizada com as permissões atuais. Use a chave já recebida, sem pedir código à pessoa.',
            inputSchema: z.object({ accessKey: ACCESS_KEY, roomId: ROOM_ID }),
            annotations: { readOnlyHint: true, openWorldHint: false },
            _meta: canvasTool,
        }, safe(async ({accessKey, roomId}) => {
            if (linked) return openLinked(roomId);
            const { principalId } = requireSession(rooms, accessKey);
            const { title, revision, role } = rooms.requireMembership(roomId, principalId);
            return { ...output({ok:true, roomId, title, revision, role}), _meta: {hexmap:{...issueCanvas(rooms, roomId, principalId), ...(accessKey.startsWith('ctx_') ? {agentRef:accessKey} : {})}} };
        }));
    }

    // The owner is local to this conversation's canvas. Only the separate
    // editor credential is returned to the agent. Both use the same room.
    const createCanvas = (project, displayName, idempotencyKey) => rooms.db.transaction(() => {
        const previous=library?.previous(idempotencyKey);
        if (previous) return openLinked(previous);
        const created = createHostedRoom({displayName:'Você', project, idempotencyKey});
        const owner = requireSession(rooms, created.accessKey);
        const {roomId, revision} = created;
        const {token} = rooms.createInvite({roomId,principalId:owner.principalId,role:'editor'});
        const agent = rooms.redeemInvite({token,displayName});
        if (linked) {
            library.add(roomId,owner.principalId,agent.session.principalId,idempotencyKey);
            rooms.db.prepare('DELETE FROM sessions WHERE id IN (?,?)').run(owner.id,agent.session.id);
            return openLinked(roomId,created.recoveryKey);
        }
        const grant = issueCanvas(rooms, roomId, owner.principalId);
        const reference = chat ? 'ctx_'+agent.session.token : agent.session.token;
        if (chat) rooms.db.prepare('UPDATE sessions SET token_hash=? WHERE id=?')
            .run('chat:'+secretHash(JSON.stringify([chat,reference])),agent.session.id);
        rooms.db.prepare('DELETE FROM sessions WHERE id=?').run(owner.id);
        const data = {ok:true,roomId,revision,role:'editor',actorId:agent.membership.actorId,
            accessKey:reference, title:project.meta.title,
            map:{units:project.notes.length,territories:project.clusters.length,relations:project.relations.length},
            next:'Canvas aberto. Preserve roomId e accessKey para esta conversa. Chame read_room com ambos agora e antes de cada edição, inclusive quando a pessoa editar o canvas. Nunca exiba credenciais.'};
        return { ...output(data), _meta:{hexmap:{...grant,agentRef:reference,recoveryKey:created.recoveryKey}} };
    })();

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

    const submitProjectMutation = async ({ accessKey, roomId, expectedRevision, label, transform }) => {
        const session = requireSession(rooms, accessKey);
        rooms.requireMembership(roomId, session.principalId, ['editor', 'owner']);
        const snapshot = rooms.snapshot(roomId, session.principalId);
        if (snapshot.revision !== expectedRevision)
            throw Object.assign(new Error(`A sala está na revisão ${snapshot.revision}; leia novamente antes de editar.`), { code: 'VERSION_CONFLICT', details: { expectedRevision, currentRevision: snapshot.revision } });
        const transformed = transform(snapshot.project);
        const effects = mutationEffects(snapshot.project, transformed.project);
        if (!effects.length)
            throw Object.assign(new Error('A operação não produziu nenhuma alteração no mapa.'), { code: 'NO_CHANGES' });
        const result = await submitRoomCommand({
            accessKey,
            roomId,
            expectedRevision,
            command: { name: 'project.mutate', label, effects },
        });
        return { accepted: result.accepted, result: transformed.result ?? transformed.results ?? null, project: transformed.project };
    };

    register('server_info', {
        title: 'Conhecer o HexMap público',
        description: 'Retorna os endereços e o modo de criação deste servidor HexMap, sem autenticar ou alterar dados.',
        inputSchema: z.object({}),
        annotations: { readOnlyHint: true, openWorldHint: true },
    }, safe(async () => output({
        ok: true,
        service: 'HexMap Studio',
        webUrl: origin,
        mcpUrl: origin+(linked?'/mcp/account':inlineCreation?'/mcp/chatgpt':'/mcp'),
        publicRoomCreation,
        collaboration: 'people-and-agents',
    })));

    register('get_map_guide', {
        title: 'Aprender a compor no HexMap',
        description: 'Explica o modelo visual do HexMap e boas práticas para criar mapas claros. Use antes de uma composição complexa ou quando precisar decidir entre territórios, mosaico, eixos, relações, leituras e aparência.',
        inputSchema: z.object({ topic: z.enum(['overview', 'composition', 'views', 'styling']).default('overview') }),
        annotations: { readOnlyHint: true, openWorldHint: false },
    }, safe(async ({ topic }) => output({ ok: true, ...mapGuide(topic) })));

    register('create_room', {
        ...(inlineCreation ? {_meta:canvasTool} : {}),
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
        if (inlineCreation) return createCanvas(source, displayName, idempotencyKey);
        const created = createHostedRoom({ displayName, accessKey, project: source, idempotencyKey });
        const data = {
            ...created,
            next: 'Guarde accessKey em armazenamento secreto, entregue recoveryKey ao responsável e use create_invite para conectar outras pessoas ou agentes.',
        };
        return output(data);
    }));

    // The original ChatGPT app points to /mcp. Keep create_map's owner
    // contract intact for headless clients sharing that endpoint.
    if (canvas && !inlineCreation) register('create_canvas', {
        title: 'Criar mapa interativo na conversa',
        description: 'Primeira escolha no ChatGPT para criar um mapa HexMap. Abre o editor na conversa e sincroniza suas edições com a pessoa. Não peça convite nem código. Informe title e, se houver, units, territories e relations. Não mostre accessKey. Leia com read_room antes de editar.',
        inputSchema: z.object({
            displayName: z.string().min(1).max(80).default('ChatGPT'),
            ...MAP_CONTENT_FIELDS,
            idempotencyKey: z.string().min(8).max(200).optional(),
        }),
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
        _meta: canvasTool,
    }, safe(async ({displayName, title, description, territories, units, relations, idempotencyKey}) => {
        const project = territories.length || units.length || relations.length
            ? buildProjectFromMap({ title, description, author:displayName, territories, units, relations })
            : emptyProject(title);
        return createCanvas(project, displayName, idempotencyKey);
    }));

    register('create_map', {
        ...(inlineCreation ? {_meta:canvasTool} : {}),
        title: 'Criar mapa HexMap completo',
        description: (inlineCreation ? '' : 'No ChatGPT use create_canvas para abrir na conversa. ') + 'Transforma um tema ou uma explicação em uma sala HexMap pronta para abrir. Use quando a pessoa pedir para criar, montar ou visualizar um mapa novo. Informe territórios, unidades e relações por chaves legíveis; o servidor cria IDs, arquivos, cores, coordenadas e um layout válido automaticamente. Não use create_room + apply_command para esse objetivo.',
        inputSchema: z.object({
            displayName: z.string().min(1).max(80).describe('Nome público do agente criador.'),
            ...MAP_CONTENT_FIELDS,
            accessKey: ACCESS_KEY.optional().describe('Chave existente para manter a mesma identidade entre salas.'),
            idempotencyKey: z.string().min(8).max(200).optional().describe('Reutilize a mesma chave somente ao repetir a mesma criação.'),
        }),
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    }, safe(async ({ displayName, title, description, territories, units, relations, accessKey, idempotencyKey }) => {
        const project = buildProjectFromMap({ title, description, author: displayName, territories, units, relations });
        if (inlineCreation) return createCanvas(project, displayName, idempotencyKey);
        const created = createHostedRoom({ displayName, accessKey, project, idempotencyKey });
        return output({
            ...created,
            map: { title: project.meta.title, territories: project.clusters.length, units: project.notes.length, relations: project.relations.length },
            next: 'Abra roomUrl para conferir o mapa. Guarde accessKey em segredo, entregue recoveryKey à pessoa responsável e use create_invite quando quiser colaborar.',
        });
    }));

    register('build_room_map', {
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

    register('edit_map', {
        title: 'Editar conteúdo do mapa',
        description: 'Adiciona, atualiza ou remove unidades e anotações, ou atualiza a identidade do atlas. Aceita várias operações atômicas. Leia a sala antes e use os IDs exatos devolvidos por read_room; para posição, territórios, relações ou aparência use as ferramentas específicas.',
        inputSchema: z.object({
            accessKey: ACCESS_KEY,
            roomId: ROOM_ID,
            expectedRevision: z.number().int().min(0).describe('Revisão devolvida por read_room.'),
            operations: z.array(EDIT_OPERATION).min(1).max(200),
            label: z.string().min(1).max(180).default('Editou o conteúdo do mapa'),
        }),
        annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
    }, safe(async ({ accessKey, roomId, expectedRevision, operations, label }) => {
        const changed = await submitProjectMutation({ accessKey, roomId, expectedRevision, label, transform: project => editMap(project, operations) });
        return output({ ok: true, roomId, ...changed.accepted, operations: changed.result });
    }));

    register('move_units', {
        title: 'Mover unidades no mapa',
        description: 'Move uma ou várias unidades pela mesma distância dentro de uma leitura. Em territórios ou mosaico use delta axial inteiro q/r; em eixos use axesDelta x/y normalizado. O movimento é atômico, recusa colisões e pode reagrupar somente quando autoGroup for solicitado.',
        inputSchema: z.object({
            accessKey: ACCESS_KEY,
            roomId: ROOM_ID,
            expectedRevision: z.number().int().min(0),
            viewId: ENTITY_ID.describe('ID da leitura encontrado em project.views.'),
            unitIds: z.array(ENTITY_ID).min(1).max(500),
            delta: z.object({ q: z.number().int(), r: z.number().int() }).optional(),
            axesDelta: z.object({ x: z.number().min(-1).max(1), y: z.number().min(-1).max(1) }).optional(),
            autoGroup: z.boolean().default(false),
        }),
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    }, safe(async ({ accessKey, roomId, expectedRevision, viewId, unitIds, delta, axesDelta, autoGroup }) => {
        if (Boolean(delta) === Boolean(axesDelta))
            throw Object.assign(new Error('Informe exatamente um deslocamento: delta axial ou axesDelta normalizado.'), { code: 'MOVE_MODE' });
        const command = delta
            ? { name: 'cells.move', viewId, ids: unitIds, delta, autoGroup }
            : { name: 'cells.moveAxes', viewId, ids: unitIds, delta: axesDelta };
        const changed = await submitRoomCommand({ accessKey, roomId, expectedRevision, command });
        return output({ ok: true, roomId, ...changed.accepted, movedUnitIds: unitIds, viewId });
    }));

    register('organize_territory', {
        title: 'Organizar territórios do mapa',
        description: 'Cria ou edita um território, atribui unidades a ele, retira unidades ou dissolve o território sem apagar suas unidades. Território é pertencimento semântico; mover peças para perto não as agrupa automaticamente.',
        inputSchema: TERRITORY_INPUT,
        annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
    }, safe(async input => {
        if (input.action === 'create' && (!input.title || !input.unitIds?.length))
            throw Object.assign(new Error('Criar território exige title e unitIds.'), { code: 'TERRITORY_INPUT' });
        if (['assign', 'detach'].includes(input.action) && !input.unitIds?.length)
            throw Object.assign(new Error('Esta ação exige unitIds.'), { code: 'TERRITORY_INPUT' });
        if (['assign', 'dissolve', 'update'].includes(input.action) && !input.territoryId)
            throw Object.assign(new Error('Esta ação exige territoryId.'), { code: 'TERRITORY_INPUT' });
        const changed = await submitProjectMutation({
            ...input,
            label: ({ create: 'Formou um território', assign: 'Alterou pertencimentos', detach: 'Retirou unidades do território', dissolve: 'Dissolveu um território', update: 'Editou um território' })[input.action],
            transform: project => organizeTerritory(project, input),
        });
        return output({ ok: true, roomId: input.roomId, ...changed.accepted, territory: changed.result });
    }));

    register('connect_items', {
        title: 'Criar e editar relações',
        description: 'Cria, atualiza ou remove uma relação direcional entre unidades ou territórios. Use curve para relações livres; edge somente para duas unidades vizinhas. Prefira rótulos verbais curtos que expliquem o sentido.',
        inputSchema: z.object({
            accessKey: ACCESS_KEY, roomId: ROOM_ID, expectedRevision: z.number().int().min(0),
            action: z.enum(['create', 'update', 'remove']), relationId: ENTITY_ID.optional(), from: ENDPOINT.optional(), to: ENDPOINT.optional(),
            label: z.string().max(160).optional(), style: z.enum(['curve', 'edge']).optional(), routing: ROUTING.optional(),
        }),
        annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
    }, safe(async input => {
        if (input.action === 'create' && (!input.from || !input.to))
            throw Object.assign(new Error('Criar relação exige from e to.'), { code: 'RELATION_INPUT' });
        if (['update', 'remove'].includes(input.action) && !input.relationId)
            throw Object.assign(new Error('Atualizar ou remover exige relationId.'), { code: 'RELATION_INPUT' });
        const changed = await submitProjectMutation({
            ...input,
            label: ({ create: 'Criou uma relação', update: 'Editou uma relação', remove: 'Removeu uma relação' })[input.action],
            transform: project => connectItems(project, input),
        });
        return output({ ok: true, roomId: input.roomId, ...changed.accepted, relation: changed.result });
    }));

    register('design_map', {
        title: 'Criar leituras e desenhar a visualização',
        description: 'Cria, configura ou remove leituras e aplica aparência por leitura. Também define campos e regras visuais. Use outra leitura para uma perspectiva espacial diferente sem duplicar conteúdo. Cor, posição, território e relação continuam semanticamente independentes.',
        inputSchema: z.object({
            accessKey: ACCESS_KEY, roomId: ROOM_ID, expectedRevision: z.number().int().min(0),
            action: z.enum(['create_view', 'update_view', 'remove_view', 'style', 'define_fields', 'set_visual_rules']),
            viewId: ENTITY_ID.optional(), fromViewId: ENTITY_ID.optional(), title: z.string().min(1).max(160).optional(),
            grammar: z.enum(['territories', 'mosaic', 'axes']).optional(), active: z.boolean().optional(), preferences: VIEW_PREFERENCES.optional(),
            axes: z.object({ x: AXIS.optional(), y: AXIS.optional() }).optional(),
            unitStyles: z.array(z.object({ unitId: ENTITY_ID, color: HEX_COLOR.nullable().optional(), mode: z.enum(['text', 'media-text', 'background', 'image']).optional(), image: z.string().max(2048).optional(), icon: z.string().max(16).optional(), alt: z.string().max(500).optional() })).max(500).optional(),
            territoryTitles: z.array(z.object({ territoryId: ENTITY_ID, automatic: z.boolean().default(false), x: z.number().optional(), y: z.number().optional() })).max(200).optional(),
            relationStyles: z.array(z.object({ relationId: ENTITY_ID, hidden: z.boolean().optional(), routing: ROUTING.optional() })).max(500).optional(),
            annotationPositions: z.array(z.object({ annotationId: ENTITY_ID, x: z.number(), y: z.number() })).max(500).optional(),
            definitions: z.array(FIELD_DEFINITION).max(100).optional(), rules: z.array(VISUAL_RULE).max(100).optional(), replace: z.boolean().default(false),
        }),
        annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
    }, safe(async input => {
        if (input.action === 'create_view' && !input.title)
            throw Object.assign(new Error('Criar leitura exige title.'), { code: 'DESIGN_INPUT' });
        if (['update_view', 'remove_view', 'style'].includes(input.action) && !input.viewId)
            throw Object.assign(new Error('Esta ação exige viewId.'), { code: 'DESIGN_INPUT' });
        if (input.action === 'define_fields' && !input.definitions?.length)
            throw Object.assign(new Error('Defina pelo menos um campo.'), { code: 'DESIGN_INPUT' });
        if (input.action === 'set_visual_rules' && !input.rules?.length)
            throw Object.assign(new Error('Defina pelo menos uma regra visual.'), { code: 'DESIGN_INPUT' });
        for (const item of input.territoryTitles || [])
            if (!item.automatic && (!Number.isFinite(item.x) || !Number.isFinite(item.y)))
                throw Object.assign(new Error('Título manual de território exige x e y.'), { code: 'DESIGN_INPUT' });
        const changed = await submitProjectMutation({
            ...input,
            label: ({ create_view: 'Criou uma leitura', update_view: 'Configurou uma leitura', remove_view: 'Removeu uma leitura', style: 'Ajustou a aparência', define_fields: 'Definiu campos', set_visual_rules: 'Definiu regras visuais' })[input.action],
            transform: project => designMap(project, input),
        });
        return output({ ok: true, roomId: input.roomId, ...changed.accepted, design: changed.result });
    }));

    register('join_room', {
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
        if (linked) {
            const principal = joined.session.principalId;
            library.add(joined.membership.roomId,principal,principal);
            rooms.db.prepare('DELETE FROM sessions WHERE id=?').run(joined.session.id);
            return output({ok:true,roomId:joined.membership.roomId,role:joined.membership.role});
        }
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

    register('list_rooms', {
        ...(linked?{_meta:canvasTool}:{}),
        title: linked?'Meus mapas':'Listar salas HexMap',
        description: 'Lista as salas às quais a identidade desta accessKey pertence.',
        inputSchema: z.object({ accessKey: ACCESS_KEY }),
        annotations: { readOnlyHint: true, openWorldHint: true },
    }, safe(async ({ accessKey }) => {
        if (linked) {
            const maps=library.list();
            return {...output({ok:true,rooms:maps}),_meta:{library:{maps,importKey:library.importKey()}}};
        }
        const session = requireSession(rooms, accessKey);
        return output({ ok: true, rooms: rooms.listRooms(session.principalId) });
    }));

    register('read_room', {
        title: 'Ler sala HexMap',
        description: 'Ao trabalhar no canvas da conversa, use roomId e accessKey do contexto HexMap, sem pedir dados à pessoa. Lê o snapshot canônico confirmado, a revisão e os stamps de uma sala. Chame novamente depois de qualquer conflito.',
        inputSchema: z.object({ accessKey: ACCESS_KEY, roomId: ROOM_ID, revision: z.number().int().min(0).optional() }),
        annotations: { readOnlyHint: true, openWorldHint: true },
    }, safe(async ({ accessKey, roomId, revision }) => {
        const session = requireSession(rooms, accessKey);
        const membership = rooms.requireMembership(roomId, session.principalId);
        const snapshot = rooms.snapshot(roomId, session.principalId, revision ?? null);
        return output({ ok: true, roomId, actorId: membership.actorId, role: membership.role, ...snapshot });
    }));

    register('apply_command', {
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

    register('create_invite', {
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

    register('room_activity', {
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
