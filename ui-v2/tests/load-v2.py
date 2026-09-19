"""A delimited load scenario, not an FPS or cross-device benchmark."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import json,os,time
R=Path(__file__).resolve().parents[1]
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_BIN','/usr/bin/chromium'),headless=True,args=['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader'])
 p=b.new_page(viewport={'width':1440,'height':1000});errors=[];requests=[];p.on('pageerror',lambda e:errors.append(str(e)));p.on('request',lambda r:requests.append(r.url));p.evaluate("()=>{const m=new Map;Object.defineProperty(window,'localStorage',{value:{getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v)}})}");p.set_content((R/'hexmap-studio.html').read_text());p.wait_for_timeout(80)
 start=time.perf_counter()
 p.evaluate(r"""()=>hexmap.compose(Array.from({length:500},(_,i)=>({op:'add-note',note:{id:'load-'+i,title:'Nota de campo '+(i+1),summary:'Registro sintético de carga, não evidência de pesquisa.',body:'## Registro de teste\n\nEsta nota exercita busca, enquadramento e leitura com centenas de unidades.',q:17+i%25,r:Math.floor(i/25),tags:['teste de carga']}})))""")
 creation=time.perf_counter()-start;p.locator('[data-action=fit]').click();assert p.locator('.hex-title').count()==530;before=p.evaluate('hexmap.exportJSON()')
 start=time.perf_counter();p.locator('[data-action=projection][data-mode="3d"]').click();state=p.evaluate('hexmap.getState()');assert state['projection']=='3d';projection=time.perf_counter()-start;assert p.evaluate('hexmap.exportJSON()')==before;assert p.locator('.hex-title').count()==530
 p.screenshot(path=str(R/'evidence/load-530.png'))
 start=time.perf_counter();p.keyboard.press('Control+k');p.locator('#search-input').fill('Nota de campo 437');p.keyboard.press('Enter');assert p.evaluate('hexmap.getState().selection.id')=='load-436';search=time.perf_counter()-start
 assert 'Nota de campo 437' in p.locator('#inspector').inner_text();assert not errors;assert not [u for u in requests if u.startswith(('http:','https:'))]
 report={'test':'530 notes: canonical composition, full titles, native 3D parity, search and focal inspection','status':'passed','engine':b.version,'environment':'Chromium headless / SwiftShader software WebGL / opaque origin Storage adapter','notes':530,'triangles':state['graphics']['triangles'],'timingSeconds':{'create500AndRender2D':round(creation,3),'switchTo3DAndFit':round(projection,3),'searchAndFocusOneNote':round(search,3)},'runtimeErrors':errors,'externalRequests':[],'interpretation':'Single sample including automation overhead. Not an FPS measurement, hardware benchmark or evidence for the 5,000-note limit.'}
 (R/'evidence/load-results.json').write_text(json.dumps(report,ensure_ascii=False,indent=2));print(json.dumps(report,ensure_ascii=False,indent=2));b.close()
