import WebSocket from 'ws';
import {once} from 'node:events';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash, randomBytes} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from '../../collaboration/app.js';

const origin='https://hexmap.example';
const redirect_uri='https://chatgpt.com/connector_platform_oauth_redirect';
const resource=origin+'/mcp/account';
const code_verifier=randomBytes(32).toString('base64url');
const code_challenge=createHash('sha256').update(code_verifier).digest('base64url');
const form='application/x-www-form-urlencoded';
test('ChatGPT library survives chat, session expiry, OAuth rotation and process restart',async t=>{
    const dir=mkdtempSync(join(tmpdir(),'hx-library-'));
    let clock=Date.now(),app,address;
    const start=async()=>{
        app=await createServer({database:join(dir,'test.sqlite'),allowedOrigins:[origin],
            publicRoomCreation:true,serviceOptions:{now:()=>new Date(clock)}});
        address=await app.listen({host:'127.0.0.1',port:0});
    };
    await start();
    t.after(async()=>{await app.close();rmSync(dir,{recursive:true,force:true});});
    const post=(path,data,headers={})=>app.inject({method:'POST',url:'/oauth/'+path,
        headers:{'content-type':form,...headers},payload:new URLSearchParams(data).toString()});
    const reg=url=>app.inject({method:'POST',url:'/oauth/register',payload:{redirect_uris:[url],token_endpoint_auth_method:'none'}});
    assert.equal((await reg('https://example.com/callback')).statusCode,400);
    const {client_id}=(await reg(redirect_uri)).json();
    const login=async()=>{
        const q={resource,scope:'maps',client_id,redirect_uri,state:'sample',response_type:'code',code_challenge,code_challenge_method:'S256'};
        const page=await app.inject('/oauth/authorize?'+new URLSearchParams(q));
        assert.equal(page.statusCode,200);
        const data={form:page.body.match(/name="form" value="([^"]+)"/)[1],choice:'new'};
        assert.equal((await post('authorize',data,{origin})).statusCode,400);
        const ok=await post('authorize',data,{origin,cookie:page.headers['set-cookie'].split(';')[0]});
        assert.equal(ok.statusCode,303);
        const cb=new URL(ok.headers.location);
        assert.equal(cb.searchParams.get('state'),'sample');
        assert.equal(cb.searchParams.get('iss'),origin);
        const request={client_id,resource,code_verifier,redirect_uri,code:cb.searchParams.get('code'),grant_type:'authorization_code'};
        assert.equal((await post('token',{...request,code_verifier:'wrong'.repeat(10)})).statusCode,400);
        const token=await post('token',request);
        assert.equal(token.statusCode,200);
        assert.equal((await post('token',request)).statusCode,400);
        return token.json();
    };
    let chat='A';
    const rpc=async(token,name,args={},method='tools/call')=>{
        const r=await fetch(address+'/mcp/account',{method:'POST',headers:{
            'content-type':'application/json',accept:'text/event-stream, application/json',
            ...(token?{authorization:'Bearer '+token.access_token}:{})},
            body:JSON.stringify({jsonrpc:'2.0',id:1,method,params:method==='tools/call'?{name,arguments:args,_meta:{'openai/session':chat}}:{}})});
        if(r.status===401){assert.match(r.headers.get('www-authenticate'),/resource_metadata/);return null;}
        const body=await r.text();
        assert.equal(r.status,200);
        const msg=JSON.parse(body.match(/^data: (.*)$/m)?.[1]||body);
        assert.ok(msg.result,msg.error?.message);
        return msg.result;
    };
    const tools=(await rpc(null,null,{},'tools/list')).tools;
    assert.ok(tools.length>12);
    for (const tool of tools) assert.ok(!tool.inputSchema.properties.accessKey,tool.name);
    assert.equal(await rpc(null,'list_rooms'),null);
    const one=await login(),two=await login();
    const args={title:'Água',displayName:'ChatGPT',units:[{key:'rio',title:'Rio'}],idempotencyKey:'test-water'};
    const created=await rpc(one,'create_map',args);
    assert.ok(!created.isError,created.structuredContent.error?.code);
    const {roomId}=created.structuredContent;
    assert.ok(roomId && !created.structuredContent.accessKey && created._meta.hexmap.linked);
    assert.equal((await rpc(one,'create_map',args)).structuredContent.roomId,roomId);
    assert.equal((await rpc(two,'list_rooms')).structuredContent.rooms.length,0);
    for(const name of ['open_canvas','read_room']) assert.ok((await rpc(two,name,{roomId})).isError);
    chat='B';
    clock+=32*86400000;
    await app.close(); await start();
    assert.equal(await rpc(one,'list_rooms'),null);
    const request={client_id,grant_type:'refresh_token',refresh_token:one.refresh_token};
    const next=(await post('token',request)).json();
    assert.ok(next.access_token&&next.refresh_token!==one.refresh_token);
    assert.equal((await post('token',request)).statusCode,400);
    const results=await rpc(next,'list_rooms');
    assert.equal(results.structuredContent.rooms.length,1);
    assert.equal(results.structuredContent.rooms[0].roomId,roomId);
    const reopened=await rpc(next,'open_canvas',{roomId});
    assert.equal(reopened.structuredContent.role,'owner');
    assert.ok(reopened._meta.hexmap.key!==created._meta.hexmap.key);
    const load=key=>app.inject({method:'POST',url:'/canvas/'+roomId+'/data',headers:{'content-type':'text/plain'},
        payload:JSON.stringify({key,path:'/api/v1/rooms/'+roomId})});
    assert.equal((await load(created._meta.hexmap.key)).statusCode,401);
    assert.equal((await load(reopened._meta.hexmap.key)).json().role,'owner');
    // Earlier messages remain mounted when another conversation reopens the map.
    const sockets=[];
    try {
        for (let i=0;i<3;i++) {
            const widget=await rpc(next,'open_canvas',{roomId});
            const ws=new WebSocket(address.replace('http:', 'ws:')+'/canvas/'+roomId+'/ws');
            sockets.push(ws);
            await once(ws,'open');
            const reply=once(ws,'message',{signal:AbortSignal.timeout(3000)});
            ws.send(widget._meta.hexmap.key);
            ws.send(JSON.stringify({type:'hello',protocolVersion:1,roomEpoch:null,lastRevision:0}));
            assert.equal(JSON.parse((await reply)[0]).type,'welcome');
        }
    } finally { for(const ws of sockets) ws.terminate(); }
    const edit=await rpc(next,'edit_map',{roomId,expectedRevision:0,operations:[{type:'update_unit',unitId:'n-rio',title:'Rio vivo'}]});
    assert.ok(!edit.isError,edit.structuredContent.error?.code);
    assert.equal((await rpc(next,'read_room',{roomId})).structuredContent.project.notes[0].title,'Rio vivo');
    assert.equal((await post('revoke',{client_id,token:next.refresh_token})).statusCode,200);
    assert.equal(await rpc(next,'list_rooms'),null);
    assert.equal((await load(reopened._meta.hexmap.key)).statusCode,401);
});
