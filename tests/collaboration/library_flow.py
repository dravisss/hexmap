"""OAuth consent, recovery file and cross-chat library in a sandboxed viewer."""
import json
import socket
import subprocess
from tempfile import TemporaryDirectory
from http.server import HTTPServer, BaseHTTPRequestHandler
from threading import Thread
from playwright.sync_api import sync_playwright, expect
import canvas_flow as host_api
from canvas_flow import chrome, rpc, call
import secrets,base64,hashlib
from urllib.parse import urlencode,urlsplit,parse_qs
with TemporaryDirectory() as directory, sync_playwright() as pw:
    with socket.socket() as sock:
        sock.bind(('127.0.0.1',0))
        port=sock.getsockname()[1]
    server=subprocess.Popen(['node','tests/collaboration/browser-fixture.mjs',directory+'/db.sqlite',str(port),'public'],stdout=subprocess.PIPE)
    try:
        host_api.origin=origin=json.loads(server.stdout.readline())['origin']
        browser=pw.chromium.launch(executable_path=chrome,args=['--host-resolver-rules=MAP chatgpt.com ~NOTFOUND'])
        page=browser.new_page()
        callback='https://chatgpt.com/connector_platform_oauth_redirect'
        verifier=secrets.token_urlsafe(32)
        challenge=base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip('=')
        host_api.client=client=pw.request.new_context()
        host_api.endpoint=endpoint='/mcp'
        legacy=call('create_canvas',title='Bosque',units=[{'key':'arvore','title':'Árvore'}])['_meta']['hexmap']
        host_api.endpoint=endpoint='/mcp/account'
        reg=client.post(origin+'/oauth/register',data={'redirect_uris':[callback],'token_endpoint_auth_method':'client_secret_post'}).json()
        params=dict(response_type='code',redirect_uri=callback,client_id=reg['client_id'],resource=origin+endpoint,scope='maps',state='sample',code_challenge=challenge,code_challenge_method='S256')
        redirects=[]
        # Intercept the redirect locally. No code is ever sent to the real callback.
        def consent(route):
            response=route.fetch(max_redirects=0)
            assert response.status==303
            redirects.append(response.headers['location'])
            route.fulfill(status=200,body='Authorized',content_type='text/plain')
        page.route(origin+'/oauth/authorize',consent)
        page.goto(origin+'/oauth/authorize?'+urlencode(params))
        page.get_by_text('Conectar ao ChatGPT',exact=True).click()
        token=client.post(origin+'/oauth/token',form=dict(grant_type='authorization_code',code=parse_qs(urlsplit(redirects[0]).query)['code'][0],code_verifier=verifier,client_id=reg['client_id'],redirect_uri=callback,client_secret=reg['client_secret'])).json()
        host_api.client=client=pw.request.new_context(extra_http_headers={'authorization':'Bearer '+token['access_token']})
        print('Browser consent and client_secret_post OK')
        assets=rpc('resources/read',uri=next(t for t in rpc('tools/list')['tools'] if t['name']=='list_rooms')['_meta']['ui']['resourceUri'])['contents'][0]
        class Host(BaseHTTPRequestHandler):
            def do_GET(self):
                self.send_response(200)
                self.send_header('Content-Type','text/html')
                self.end_headers()
                self.wfile.write(b'<html></html>')
        def library():
            results=call('list_rooms')
            with HTTPServer(('127.0.0.1',0), Host) as host:
                Thread(target=host.handle_request,daemon=True).start()
                page.goto(f'http://127.0.0.1:{host.server_port}/')
            page.evaluate("""([html,result])=>{
                const f=document.createElement('iframe');
                f.setAttribute('sandbox','allow-scripts allow-forms');
                f.width=600;f.height=520;
                window.onmessage=e=>{
                    if(e.source!==f.contentWindow)return;
                    const reply=msg=>e.source.postMessage({jsonrpc:'2.0',...msg},'*');
                    if(e.data.method==='ui/initialize') reply({id:e.data.id,result:{protocolVersion:'2026-01-26',hostContext:{displayMode:'inline'}}});
                    if(e.data.method==='ui/notifications/initialized') reply({method:'ui/notifications/tool-result',params:result});
                    if(e.data.method==='tools/call') window.todo=e.data;
                }; f.srcdoc=html;document.body.append(f)
            }""",[assets['text'],results])
            frame=page.frames[-1]
            expect(frame.get_by_role('heading',name='Meus mapas')).to_be_visible()
            return frame
        def finish(f):
            page.wait_for_function('!!window.todo',timeout=5000)
            req=page.evaluate('window.todo')
            m=call(req['params']['name'],**req['params']['arguments'])
            page.evaluate("""([id,result])=>document.querySelector('iframe').contentWindow.postMessage({jsonrpc:'2.0',id,result},'*')""",[req['id'],m])
            expect(f.locator('#status')).to_contain_text('Salvo')
            expect(f.locator('#surface')).to_contain_text('Árvore')
        f=library()
        f.get_by_text('Vincular mapa antigo…').click()
        f.locator('#canvas-start input[type=file]').set_input_files({'name':'old.txt','mimeType':'text/plain','buffer':('Sala: '+legacy['roomId']+'\nChave de recuperação: '+legacy['recoveryKey']+'\n').encode()})
        finish(f)
        print('Legacy file import and open OK')
        f=library()
        f.get_by_label('Buscar mapas').fill('bosq')
        f.get_by_role('button',name='Bosque',exact=False).click()
        finish(f)
        print('Library search and open OK')
        f=library()
        f.get_by_text('Vincular mapa antigo…').click()
        f.get_by_label('Chave de recuperação').fill(legacy['recoveryKey'])
        f.get_by_role('button', name='Vincular à minha biblioteca').click()
        finish(f)
        assert len(call('list_rooms')['structuredContent']['rooms'])==1
        print('Sandbox import without downloads OK')
        browser.close()
    finally:
        server.terminate()
        server.wait()
