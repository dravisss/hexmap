"""Real Streamable HTTP + sandboxed MCP Apps host + browser + live WS."""
import json
import os
from pathlib import Path
import socket
import subprocess
from tempfile import TemporaryDirectory
from http.server import HTTPServer, BaseHTTPRequestHandler
from threading import Thread
from playwright.sync_api import sync_playwright, expect

origin = os.getenv('HEXMAP_TEST_ORIGIN', '').rstrip('/')
chrome = next((p for p in ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
                          '/usr/bin/chromium'] if Path(p).exists()), None)


def rpc(method, **params):
    if method == 'tools/call' and endpoint == '/mcp':
        params.setdefault('_meta', {'openai/session':'test-conversation'})
    data = json.dumps(dict(jsonrpc='2.0', id=1, method=method, params=params)).encode()
    response = client.post(origin+endpoint, data=data, headers={
        'Content-Type': 'application/json', 'Accept': 'application/json, text/event-stream',
        'MCP-Protocol-Version': '2025-06-18'})
    assert response.ok, response.status
    raw = response.body().decode()
    response.dispose()
    msg = json.loads(next((s[5:] for s in raw.splitlines() if s.startswith('data:')), raw))
    assert 'result' in msg, str(msg.get('error'))[:150]
    return msg['result']


def call(name, **arguments):
    result = rpc('tools/call', name=name, arguments=arguments)
    assert not result.get('isError'), str(result['content'])[:180]
    return result


def run(browser):
    rpc('initialize', protocolVersion='2025-06-18', capabilities={}, clientInfo=dict(name='QA', version='1'))
    tools = {t['name']: t for t in rpc('tools/list')['tools']}
    create = 'create_canvas' if endpoint == '/mcp' else 'create_map'
    uri = tools[create]['_meta']['ui']['resourceUri']
    assert uri == tools['open_canvas']['_meta']['ui']['resourceUri']
    assert uri in [r['uri'] for r in rpc('resources/list')['resources']]
    resource = rpc('resources/read', uri=uri)['contents'][0]
    assert resource['mimeType'] == 'text/html;profile=mcp-app'
    assert origin in resource['_meta']['ui']['csp']['connectDomains']
    created = call(create, displayName='ChatGPT QA', title='Ensaio · Água e floresta',
                   territories=[dict(key='agua', title='Ciclo da água', units=[
                       dict(key='chuva', title='Chuva'), dict(key='rios', title='Rios')])])
    access = {k: created['structuredContent'][k] for k in ('roomId', 'accessKey')}
    # Some hosts forward only text content to the agent on later turns.
    from_text = json.loads(created['content'][0]['text'])
    assert all(from_text[k] == v for k,v in access.items())
    grant = created['_meta']['hexmap']
    if endpoint == '/mcp':
        assert access['accessKey'].startswith('ctx_')
        other = rpc('tools/call',name='read_room',arguments=access,_meta={'openai/session':'different'})
        assert other.get('isError')
    for field in ['key', 'recoveryKey']:
        assert grant[field] not in json.dumps([created['content'], created['structuredContent']])
    print('MCP resource and creation OK')
    page = browser.new_page(viewport={'width': 900, 'height': 620})
    errors = []
    page.on('pageerror', lambda error: errors.append(error))
    denied = rpc('tools/call',name='read_room',arguments=dict(roomId=access['roomId'],accessKey=grant['key']))
    assert denied['isError']

    def mount(result):
        class Host(BaseHTTPRequestHandler):
            def do_GET(self):
                self.send_response(200)
                self.send_header('Content-Type','text/html')
                self.end_headers()
                self.wfile.write(b'<html></html>')
        with HTTPServer(('127.0.0.1',0), Host) as host:
            Thread(target=host.handle_request,daemon=True).start()
            page.goto(f'http://127.0.0.1:{host.server_port}/')
        page.set_content('<style>*{border:0;margin:0}</style>')
        page.evaluate("""([html, result])=>{
            const f=document.createElement('iframe');
            f.setAttribute('sandbox','allow-scripts allow-forms allow-downloads');
            f.width=840;f.height=520;
            window.onmessage=e=>{
                if(e.data.method==='ui/update-model-context') window.attached=e.data.params;
                if(e.source!==f.contentWindow)return;
                const reply=msg=>e.source.postMessage({jsonrpc:'2.0',...msg},'*');
                if(e.data.method==='ui/initialize') reply({id:e.data.id,result:{
                    protocolVersion:'2026-01-26',hostContext:{displayMode:'inline'}}});
                if(e.data.method==='ui/notifications/initialized')
                    reply({method:'ui/notifications/tool-result',params:result});
            };
            f.srcdoc=html;document.body.append(f)
        }""", [resource['text'], result])
        frame = page.frames[-1]
        page.set_default_timeout(15000)
        expect(frame.locator('#canvas-start')).to_have_count(0)
        expect(frame.locator('#status')).to_contain_text('Salvo', timeout=15000)
        expect(frame.locator('.hex-unit').first).to_be_visible()
        return frame

    f = mount(created)
    f.locator('.hex-unit').first.dblclick()
    f.locator('[data-action=edit-content]').first.click()
    f.locator('#content-title').fill('Nascente')
    f.locator('[data-action=apply-content]').click()
    page.wait_for_timeout(700)
    read = lambda: call('read_room', **access)['structuredContent']
    state = read()
    assert 'Nascente' in json.dumps(state)
    context = json.dumps(page.evaluate('window.attached'))
    assert access['roomId'] in context and access['accessKey'] in context
    assert grant['key'] not in context and grant['recoveryKey'] not in context
    print('Browser → MCP',state['revision'])
    page.keyboard.press('Escape')
    surface = f.locator('#surface')
    surface.click(position=dict(x=80,y=110))
    expect(f.locator('.hm-write')).to_have_count(0)
    surface.dblclick(position=dict(x=125,y=135))
    f.locator('.hm-write input').fill('Floresta')
    page.keyboard.press('Enter')
    expect(f.locator('.hex-unit')).to_have_count(3)
    page.wait_for_timeout(500)
    state = read()
    assert 'Floresta' in json.dumps(state)
    edit = dict(**access, operations=[dict(type='update_unit', unitId='n-rios', title='Vazão')])
    stale = rpc('tools/call',name='edit_map',arguments=dict(**edit,expectedRevision=0))
    assert stale['isError'] and 'VERSION_CONFLICT' in str(stale)
    call('edit_map', **edit, expectedRevision=state['revision'])
    expect(surface).to_contain_text('Vazão')
    print('MCP → browser, stale write rejected')
    if os.getenv('HEXMAP_TEST_SCREENSHOT_DIR'):
        page.locator('iframe').screenshot(path=os.environ['HEXMAP_TEST_SCREENSHOT_DIR']+'/chat.png')
    reopened = call('open_canvas', **access)
    assert 'recoveryKey' not in reopened['_meta']['hexmap']
    expect(mount(reopened).locator('#surface')).to_contain_text('Floresta')
    assert not errors, errors
    page.close()
    print('Reopened without code')


if __name__ == '__main__':
    with TemporaryDirectory() as directory, sync_playwright() as pw:
        server = None
        if not origin:
            with socket.socket() as sock:
                sock.bind(('127.0.0.1',0))
                port = sock.getsockname()[1]
            server = subprocess.Popen(['node', 'tests/collaboration/browser-fixture.mjs',
                                       directory+'/db.sqlite', str(port), 'public'], stdout=subprocess.PIPE)
            origin = json.loads(server.stdout.readline())['origin']
        try:
            client = pw.request.new_context()
            browser = pw.chromium.launch(executable_path=chrome)
            for endpoint in ['/mcp', '/mcp/chatgpt']:
                print(endpoint)
                run(browser)
            browser.close()
            client.dispose()
        finally:
            if server:
                server.terminate()
                server.wait()
