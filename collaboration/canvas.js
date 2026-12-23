// The widget uses an isolated principal and a room-bound credential. The browser's
// regular cookie, agent's key and recovery key are never used as widget credentials.
import { readFileSync } from 'node:fs';
import { fail } from './errors.js';

const URI = 'ui://hexmap/canvas-v5.html';
const MIME = 'text/html;profile=mcp-app';
export const canvasTool = {
    ui: { resourceUri: URI, visibility:['model','app'] },
    'openai/widgetAccessible': true,
    'openai/outputTemplate': URI,
    'openai/toolInvocation/invoking': 'Preparando o mapa…',
    'openai/toolInvocation/invoked': 'Mapa pronto',
};

export function registerCanvas(server, html, origin) {
    const connectDomains = [origin, origin.replace(/^http/, 'ws')];
    const meta = {
        ui: { prefersBorder: true, csp: { connectDomains, resourceDomains: [] } },
        'openai/ui': { preferredDisplayMode: 'inline', availableDisplayModes: ['inline', 'fullscreen'] },
        'openai/widgetCSP': { connect_domains: connectDomains, resource_domains: [] },
        'openai/widgetDescription': 'Mapa editável ao vivo. Dois cliques no papel criam uma ideia. Dois cliques numa ideia abrem a nota.',
    };
    for (const uri of [URI,'ui://hexmap/canvas-v4.html','ui://hexmap/canvas-v3.html']) server.registerResource('HexMap', uri, { mimeType: MIME, description: 'Editor colaborativo HexMap', _meta: meta },
        () => ({ contents: [{ uri, mimeType: MIME, text: html, _meta: meta }] }));
}

export function canvasPage(html, origin) {
    const source = readFileSync(new URL('./canvas-client.js', import.meta.url), 'utf8');
    const prefix = '<script>('+source+')('+JSON.stringify(origin)+')</script>';
    return html.replace("connect-src 'none'", "connect-src "+origin+' '+origin.replace(/^http/, 'ws'))
        .replace('<body>', () => '<body><div id="canvas-start" role="status" style="position:fixed;inset:0;z-index:99999;display:grid;place-items:center;background:#f4efe5;color:#564b3b;font:20px Georgia">Abrindo o mapa…</div>'+prefix);
}

export function issueCanvas(rooms, roomId, principalId, track) {
    rooms.requireMembership(roomId, principalId);
    const {token:key,id} = rooms.createSession(principalId, {canvasRoom:roomId});
    track?.(id);
    return { roomId, key };
}

function authenticate(rooms, roomId, key) {
    if (typeof key !== 'string' || !/^[\w-]{43}$/.test(key)) fail('SESSION_REQUIRED','Acesso inválido.',401);
    const token = key;
    const session = rooms.sessionByToken(token, {canvasRoom:roomId});
    if (!session) fail('SESSION_REQUIRED','Peça para reabrir o mapa na conversa.',401);
    const membership = rooms.requireMembership(roomId, session.principalId);
    return { token, session, membership };
}

export function canvasRoutes(app, rooms, attach, closeMatching) {
    // Only this credential-only API allows cross-origin calls. No ambient cookies.
    app.post('/canvas/:roomId/data', { bodyLimit: 4096, config: { rateLimit: {max: 300, timeWindow:'1 minute'} } }, async (req, reply) => {
        reply.header('access-control-allow-origin','*').header('cache-control','no-store');
        const { roomId } = req.params;
        let body;
        try { body = JSON.parse(req.body); } catch { fail('BAD_REQUEST','Pedido inválido.',400); }
        const { session, membership } = authenticate(rooms, roomId, body?.key);
        const id = session.principalId;
        const base = '/api/v1/rooms/'+roomId;
        const url = new URL(body.path, 'https://hexmap.invalid');
        if (url.pathname === '/api/v1/session') return { principalId: id, authenticated: true };
        if (url.pathname === base) {
            const { actorId, role, roomEpoch, revision } = membership;
            return { roomId, actorId, role, roomEpoch, revision, state:membership.roomState };
        }
        if (!url.pathname.startsWith(base+'/')) fail('PERMISSION_DENIED','Mapa diferente.',403);
        const path = url.pathname.slice(base.length+1);
        if (path === 'participants') return {participants:rooms.participants(roomId,id)};
        if (path === 'activity') return rooms.activity(roomId,id,url.searchParams.get('cursor') ?? undefined,url.searchParams.get('limit') ?? undefined);
        if (path === 'undo-candidate') return {candidate:rooms.undoCandidate(roomId,id)};
        if (/^snapshots\/(latest|\d+)$/.test(path)) return rooms.snapshot(roomId,id,path.endsWith('latest')?null:Number(path.split('/')[1]));
        if (/^receipts\/[\w-]+$/.test(path)) {
            const receipt = rooms.receipt(roomId,id,path.split('/')[1]);
            if (!receipt) fail('RECEIPT_MISSING','Sem recibo.',404);
            return receipt;
        }
        if (/^members\/[\w-]+$/.test(path) && body.method==='PATCH') {
            const { role, revoke } = JSON.parse(body.body);
            const result = rooms.updateMember({roomId,principalId:id,membershipId:path.split('/')[1],role,revoke:Boolean(revoke)});
            closeMatching(roomId,4403,result.revoked?'revoked':'role-changed',c=>c.membership.actorId===result.actorId);
            return result;
        }
        fail('CANVAS_ACTION','Ação indisponível nesta visualização.',400);
    });
    app.get('/canvas/:roomId/ws', {websocket:true,config:{rateLimit:{max:90,timeWindow:'1 minute'}}}, (socket, req) => {
        const timer = setTimeout(()=>socket.terminate(), 7000);
        socket.once('close',()=>clearTimeout(timer));
        socket.once('message', raw => {
            clearTimeout(timer);
            try {
                if (raw.length !== 43) return socket.close(4401);
                const {session,membership,token} = authenticate(rooms,req.params.roomId,raw.toString());
                attach(socket,req.params.roomId,session,membership,token,true);
            } catch { socket.close(4401); }
        });
    });
}
