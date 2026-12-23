import { createHash } from 'node:crypto';
import { secret, secretHash, opaqueId, hashesEqual } from './tokens.js';
import { fail } from '../errors.js';

// Separate tables keep the existing room schema and snapshot checksums intact.
const sql = `
CREATE TABLE IF NOT EXISTS library_clients (
 id TEXT PRIMARY KEY, redirect TEXT NOT NULL, method TEXT NOT NULL, digest TEXT);
CREATE TABLE IF NOT EXISTS library_grants (
 digest TEXT PRIMARY KEY, kind TEXT NOT NULL, client TEXT NOT NULL, account TEXT NOT NULL,
 expires INTEGER NOT NULL, proof TEXT, family TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS library_family ON library_grants(family);
CREATE TABLE IF NOT EXISTS library_maps (
 account TEXT NOT NULL, room TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
 owner TEXT NOT NULL REFERENCES principals(id), editor TEXT NOT NULL REFERENCES principals(id),
 request TEXT, PRIMARY KEY(account,room), UNIQUE(account,request), UNIQUE(room,owner));`;

const callback = /^https:\/\/chatgpt\.com\/(?:connector_platform_oauth_redirect|connector\/oauth\/[a-zA-Z0-9_-]+)$/;
const short = {config:{rateLimit:{max:60,timeWindow:'1 minute'}},bodyLimit:16384};
const day = 86400000;
const scope = 'maps';
const invalid = (res, error='invalid_request', status=400) => res.code(status).send({error});
const fields = body => Object.fromEntries(new URLSearchParams(body));
const challenge = v => createHash('sha256').update(v).digest('base64url');

export function libraryRoutes(app,rooms,config) {
    const db = rooms.db;
    db.exec(sql);
    const issuer = new URL(config.allowedOrigins[0]).origin;
    const resource = issuer+'/mcp/account';
    const metadata = '/.well-known/oauth-protected-resource/mcp/account';
    const now = () => rooms.now().getTime();
    const get = (kind, value) => typeof value === 'string' && value.length===43
        ? db.prepare('SELECT * FROM library_grants WHERE digest=? AND kind=? AND expires>?').get(secretHash(value),kind,now()) : null;
    const remove = row => db.prepare('DELETE FROM library_grants WHERE digest=?').run(row.digest);
    function mint(kind, client, account, duration, family=opaqueId('family'), proof=null) {
        const value = secret();
        db.prepare('DELETE FROM library_grants WHERE expires<=?').run(now());
        db.prepare('INSERT INTO library_grants VALUES (?,?,?,?,?,?,?)')
            .run(secretHash(value),kind,client,account,now()+duration,proof,family);
        return value;
    }
    const cookie = config.secureCookies ? '__Host-hx_library' : 'hx_library';
    const opts = {httpOnly:true,secure:config.secureCookies,sameSite:'lax',path:'/'};
    const clientFor = id => typeof id==='string' && db.prepare('SELECT * FROM library_clients WHERE id=?').get(id);
    function revoke(family) {
        db.transaction(()=>{
            db.prepare("UPDATE sessions SET revoked_at=? WHERE id IN (SELECT proof FROM library_grants WHERE kind='canvas' AND family=?)")
                .run(rooms.now().toISOString(),family);
            db.prepare('DELETE FROM library_grants WHERE family=?').run(family);
        })();
    }
    app.addContentTypeParser('application/x-www-form-urlencoded',{parseAs:'string'},(_req,body,done)=>done(null,fields(body)));
    for (const path of [metadata,'/.well-known/oauth-protected-resource']) {
        app.get(path, async()=>({resource,authorization_servers:[issuer],scopes_supported:[scope]}));
    }
    app.get('/.well-known/oauth-authorization-server',async()=>({
        issuer,authorization_endpoint:issuer+'/oauth/authorize',token_endpoint:issuer+'/oauth/token',
        registration_endpoint:issuer+'/oauth/register',revocation_endpoint:issuer+'/oauth/revoke',
        response_types_supported:['code'],grant_types_supported:['authorization_code','refresh_token'],
        code_challenge_methods_supported:['S256'],authorization_response_iss_parameter_supported:true,
        token_endpoint_auth_methods_supported:['none','client_secret_post','client_secret_basic'],scopes_supported:[scope]
    }));
    app.post('/oauth/register',short,async(req,res)=>{
        res.header('cache-control','no-store');
        const {redirect_uris:uris,token_endpoint_auth_method:method='client_secret_basic'}=req.body||{};
        if (!Array.isArray(uris)||uris.length!==1||typeof uris[0]!=='string'||!callback.test(uris[0]))
            return invalid(res,'invalid_redirect_uri');
        if (!['none','client_secret_post','client_secret_basic'].includes(method)) return invalid(res,'invalid_client_metadata');
        const id=opaqueId('client'), key=method==='none'?null:secret();
        db.prepare('INSERT INTO library_clients VALUES(?,?,?,?)').run(id,uris[0],method,key&&secretHash(key));
        return res.code(201).send({client_id:id,redirect_uris:uris,token_endpoint_auth_method:method,
            ...(key?{client_secret:key,client_secret_expires_at:0}:{}),grant_types:['authorization_code','refresh_token'],
            response_types:['code'],scope});
    });
    app.get('/oauth/authorize',short,async(req,res)=>{
        const q=req.query,c=clientFor(q.client_id);
        if (!c || q.redirect_uri!==c.redirect || q.response_type!=='code'||q.code_challenge_method!=='S256'
            ||typeof q.code_challenge!=='string'|| !/^[\w-]{43}$/.test(q.code_challenge)
            ||typeof q.state!=='string'||!q.state||q.state.length>2048|| (q.resource && q.resource!==resource)
            || (q.scope && q.scope!==scope)) return invalid(res);
        const prior=get('device',req.cookies[cookie]);
        const form=mint('form',c.id,prior?.account||'',600000,undefined,JSON.stringify({challenge:q.code_challenge,state:q.state}));
        res.setCookie(cookie+'_form',form,{...opts,maxAge:600});
        res.header('cache-control','no-store').header('content-security-policy',"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self' https://chatgpt.com");
        return res.type('text/html; charset=utf-8').send(`<!doctype html><html lang="pt-BR"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Conectar o HexMap</title>
<style>body{background:#f5f0e7;color:#40382e;margin:0;font:17px/1.55 system-ui}main{max-width:440px;margin:10vh auto;padding:32px}strong{font:26px Georgia}h1{font:40px/1.1 Georgia}button{width:100%;padding:15px;border:0;border-radius:10px;font:inherit;cursor:pointer;background:#305b4c;color:white;margin-top:12px}button+button{color:#514737;background:transparent}small{display:block;margin:18px 0;color:#635747}</style>
<main><strong>⬡ HexMap</strong><h1>Seus mapas em qualquer conversa</h1>
<p>O ChatGPT poderá listar, abrir, criar e editar os mapas desta biblioteca. Você poderá desconectar o HexMap nas configurações do ChatGPT.</p>
<form action="/oauth/authorize" method="post"><input type="hidden" name="form" value="${form}">
${prior?'<p>Este navegador já tem uma biblioteca. Só continue nela se for sua.</p><button name="choice" value="resume">Conectar minha biblioteca existente</button>':''}
<button name="choice" value="new">${prior?'Criar uma biblioteca separada':'Conectar ao ChatGPT'}</button>
<button name="choice" value="cancel">Cancelar</button>
<small>A conexão fica no ChatGPT. Este navegador também lembrará a biblioteca para uma futura reconexão.</small></form></main></html>`);
    });
    app.post('/oauth/authorize',short,async(req,res)=>{
        res.header('cache-control','no-store');
        const {form,choice}=req.body||{},pending=get('form',form);
        if (!pending||req.headers.origin!==issuer||form!==req.cookies[cookie+'_form']||!['cancel','new','resume'].includes(choice))
            return invalid(res);
        const {challenge,state}=JSON.parse(pending.proof);
        const client=clientFor(pending.client);
        const target=new URL(client.redirect);
        target.searchParams.set('state',state);
        target.searchParams.set('iss',issuer);
        remove(pending);
        res.clearCookie(cookie+'_form',opts);
        if (choice==='cancel') target.searchParams.set('error','access_denied');
        else {
            if (choice==='resume' && (!pending.account||get('device',req.cookies[cookie])?.account!==pending.account)) return invalid(res);
            const account=choice==='resume'?pending.account:opaqueId('library');
            const code=mint('code',client.id,account,90000,undefined,challenge);
            res.setCookie(cookie,mint('device',client.id,account,180*day),{...opts,maxAge:180*86400});
            target.searchParams.set('code',code);
        }
        return res.redirect(target.href,303);
    });
    function authenticate(req) {
        let {client_id:id,client_secret:key}=req.body||{};
        const basic=req.headers.authorization?.startsWith('Basic ');
        if (basic) [id,key]=Buffer.from(req.headers.authorization.slice(6),'base64').toString().split(':');
        const c=clientFor(id);
        if (!c || (c.method==='client_secret_basic')!==Boolean(basic)) return null;
        if (c.digest && (typeof key!=='string'||!hashesEqual(c.digest,secretHash(key)))) return null;
        return c;
    }
    app.post('/oauth/token',short,async(req,res)=>{
        res.header('cache-control','no-store').header('pragma','no-cache');
        const c=authenticate(req), b=req.body;
        if (!c) return invalid(res,'invalid_client',401);
        if ((b.resource && b.resource!==resource)||(b.scope && b.scope!==scope)) return invalid(res,'invalid_target');
        const refresh=b.grant_type==='refresh_token';
        if (!refresh&&b.grant_type!=='authorization_code') return invalid(res,'unsupported_grant_type');
        const result=db.transaction(()=>{
            const old=get(refresh?'refresh':'code',refresh?b.refresh_token:b.code);
            if (!old||old.client!==c.id) return;
            if (!refresh && (b.redirect_uri!==c.redirect || typeof b.code_verifier!=='string'
                || !/^[\w.~-]{43,128}$/.test(b.code_verifier) || challenge(b.code_verifier)!==old.proof)) return;
            remove(old);
            return {access_token:mint('access',c.id,old.account,3600000,old.family),
                refresh_token:mint('refresh',c.id,old.account,365*day,old.family),
                token_type:'Bearer',expires_in:3600,scope};
        }).immediate();
        return result?res.send(result):invalid(res,'invalid_grant');
    });
    app.post('/oauth/revoke',short,async(req,res)=>{
        const c=authenticate(req);
        if (!c) return invalid(res,'invalid_client',401);
        const token=get('access',req.body.token)||get('refresh',req.body.token);
        if (token?.client===c.id) revoke(token.family);
        return res.header('cache-control','no-store').send('');
    });
    app.post('/canvas/import',{bodyLimit:2048,config:{rateLimit:{max:10,timeWindow:'15 minutes'}}},async(req,res)=>{
        res.header('access-control-allow-origin','*').header('cache-control','no-store');
        let data;
        try { data=JSON.parse(req.body); } catch { return invalid(res); }
        const ticket=get('import',data?.ticket);
        if (!ticket || typeof data.file!=='string') return invalid(res,'expired',403);
        const match=/^Sala: (room_[\w-]+)\s+Chave de recuperação: ([\w-]{43})\s*$/u.exec(data.file);
        const key=match?.[2] ?? data.file.trim();
        if (!/^[\w-]{43}$/.test(key)) return invalid(res,'invalid_file');
        return db.transaction(()=>{
            const row=db.prepare(`SELECT r.id,r.owner_principal_id AS owner FROM rooms r JOIN recovery_keys k ON k.room_id=r.id
                WHERE r.deleted_at IS NULL AND k.revoked_at IS NULL AND k.token_hash=?`).get(secretHash(key));
            const id=row?.id;
            if (!row || (match && match[1]!==id)) fail('INVALID_FILE','Arquivo inválido ou desatualizado.',403);
            const existing=db.prepare('SELECT account FROM library_maps WHERE room=? AND owner=?').get(id,row.owner);
            if (existing && existing.account!==ticket.account) fail('ALREADY_LINKED','Mapa já vinculado a outra biblioteca.',409);
            if (!existing) {
                const {token}=rooms.createInvite({roomId:id,principalId:row.owner,role:'editor'});
                const agent=rooms.redeemInvite({token,displayName:'ChatGPT'});
                libraryFor(rooms,ticket.account).add(id,row.owner,agent.session.principalId);
                db.prepare('DELETE FROM sessions WHERE id=?').run(agent.session.id);
            }
            remove(ticket);
            return {roomId:id};
        }).immediate();
    });
    return { track: (auth,id)=>mint('canvas',auth.client,auth.account,31*day,auth.family,id),
        ticket: auth=>mint('import',auth.client,auth.account,600000,auth.family), resolve(req,res) {
        const match=/^Bearer ([\w-]{43})$/i.exec(req.headers.authorization||'');
        const auth=match && get('access',match[1]);
        if (!auth) {
            res.header('www-authenticate', 'Bearer resource_metadata="'+issuer+metadata+'", scope="maps"'+(match?', error="invalid_token"':''));
            invalid(res,'unauthorized',401);
            return null;
        }
        return auth;
    }};
}

export function libraryFor(rooms,account) {
    const db=rooms.db;
    function list() {
        return db.prepare(`SELECT r.id AS roomId,r.title,r.state,r.revision,r.updated_at AS updatedAt,m.role
          FROM library_maps l JOIN rooms r ON r.id=l.room
          JOIN memberships m ON m.room_id=r.id AND m.principal_id=l.owner
          WHERE l.account=? AND m.revoked_at IS NULL AND r.deleted_at IS NULL
          ORDER BY r.updated_at DESC,r.id`).all(account);
    }
    function find(id) {
        const row=db.prepare('SELECT * FROM library_maps WHERE account=? AND room=?').get(account,id);
        if (!row || !rooms.membership(id,row.owner)) fail('MAP_UNAVAILABLE','Este mapa não está disponível nesta biblioteca.',403);
        return row;
    }
    function add(id,owner,editor,request=null) {
        db.prepare('INSERT INTO library_maps(account,room,owner,editor,request) VALUES (?,?,?,?,?)')
            .run(account,id,owner,editor,request);
    }
    function previous(key) {
        return key && db.prepare('SELECT room FROM library_maps WHERE account=? AND request=?').get(account,key)?.room;
    }
    return {list,find,add,previous};
}
