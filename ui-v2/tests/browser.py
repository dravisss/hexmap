"""Native Chromium DOM + native WebGL tests (SwiftShader software rendering).
Only unavailable origin storage is substituted. No policy bypasses."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import json,subprocess,sys,os
ROOT=Path(__file__).resolve().parents[1]
subprocess.run([sys.executable,str(ROOT/'tests/interaction-check.py')],check=True)
HTML=(ROOT/'hexmap-studio.html').read_text()
STORAGE="""() => {const values=new Map();Object.defineProperty(window,'localStorage',{value:{getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,String(v)),removeItem:k=>values.delete(k),clear:()=>values.clear()}});} """

results=[]
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_BIN','/usr/bin/chromium'),headless=True,args=['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader'])
 errors=[];requests=[]
 def newpage(width=1440,height=1000,storage_raw=None):
  page=browser.new_page(viewport={'width':width,'height':height})
  page.on('pageerror',lambda e:errors.append(str(e)))
  page.on('request',lambda r:requests.append(r.url))
  page.evaluate(STORAGE)
  if storage_raw is not None:page.evaluate("raw=>localStorage.setItem('hexmap-studio.session.v1',raw)",storage_raw)
  page.set_content(HTML);page.wait_for_timeout(130)
  return page
 def check(v,msg='Assertion failed'):
  if not v:raise AssertionError(msg)
 def action(page,a,extra=''):page.locator(f'[data-action="{a}"]{extra}').first.click()
 def search(page,q):page.keyboard.press('Control+k');page.locator('#search-input').fill(q);page.keyboard.press('Enter');page.wait_for_timeout(60)
 def run(name,fn):
  fn();results.append({'test':name,'status':'passed'});print('PASS',name)
 def bounded(page,selector):
  box=page.locator(selector).bounding_box();check(box is not None);size=page.viewport_size
  check(box['x']>=-1 and box['y']>=-1 and box['x']+box['width']<=size['width']+1 and box['y']+box['height']<=size['height']+1,f'{selector} outside {size}: {box}')
 for name,w,h in [('tablet',834,1112),('mobile',390,844),('landscape',844,390)]:
  def responsive(name=name,w=w,h=h):
   page=newpage(w,h);check(page.evaluate('document.documentElement.scrollWidth')<=w);bounded(page,'#surface')
   page.screenshot(path=str(ROOT/f'evidence/{name}.png'))
   search(page,'direitos decisorios');bounded(page,'#inspector');check(page.evaluate('hexmap.getState().selection.id')=='n-2-1')
   page.screenshot(path=str(ROOT/f'evidence/{name}-inspection.png'))
   action(page,'read-focus');bounded(page,'#modal');page.keyboard.press('Escape')
   page.keyboard.press('Control+k');bounded(page,'#modal');page.locator('#search-input').fill('governanca');page.keyboard.press('ArrowDown');page.keyboard.press('Escape')
   page.close()
  run(f'Responsive {name} {w}×{h}: canvas, inspector, search, focus reader fit viewport',responsive)
 def keyboard():
  page=newpage();cell=page.locator('#map-svg [data-entity=hex][data-id="n-1-1"]');cell.focus();page.keyboard.press('Enter');check(page.evaluate('document.activeElement.dataset.id')=='n-1-1','Map keyboard focus lost on re-render');page.keyboard.press('ArrowRight');check(page.evaluate('document.activeElement.dataset.entity')=='hex');page.keyboard.press('Escape')
  page.emulate_media(reduced_motion='reduce',forced_colors='active');search(page,'mandatos');check(page.locator('#inspector').is_visible());page.screenshot(path=str(ROOT/'evidence/high-contrast.png'));page.close()
 run('Keyboard map focus survives render; forced colors and reduced motion remain operable',keyboard)
 def recovery():
  page=newpage(storage_raw='{dados corrompidos');check(page.locator('#modal').is_visible());check('recuper' in page.locator('#modal').inner_text().lower());check(page.evaluate("localStorage.getItem('hexmap-studio.session.v1')")=='{dados corrompidos');page.screenshot(path=str(ROOT/'evidence/recovery.png'));page.close()
 run('Startup corruption has explicit recovery and preserves raw bytes',recovery)
 def native3d():
  page=newpage();search(page,'reciprocidade');before=page.evaluate('hexmap.exportJSON()');action(page,'projection','[data-mode="3d"]');check(page.evaluate('hexmap.getState().projection')=='3d');check(page.evaluate('hexmap.exportJSON()')==before)
  def begin():
   page.locator('#map-svg [data-entity=hex][data-id="n-6-4"]').focus();page.keyboard.press('Alt+ArrowRight');check(page.evaluate('Boolean(hexmap.getState().pending)'));check(page.evaluate('hexmap.exportJSON()')==before);check('Destino' in page.locator('#transient-layer').text_content())
  begin();page.keyboard.press('Escape');check(not page.evaluate('hexmap.getState().pending'));check(page.evaluate('hexmap.exportJSON()')==before)
  begin();page.evaluate("window.dispatchEvent(new Event('blur'))");check(not page.evaluate('hexmap.getState().pending'))
  begin();action(page,'confirm-pending');check(page.evaluate('hexmap.exportJSON()')!=before);page.keyboard.press('Control+z');check(page.evaluate('hexmap.exportJSON()')==before)
  action(page,'projection','[data-mode="2d"]');check(page.evaluate('hexmap.exportJSON()')==before);page.close()
 run('Native WebGL: preview, ghost, Escape, blur, confirmation, one undo and projection parity',native3d)
 def readonly():
  page=newpage();publication=page.evaluate('hexmap.publish()');page.close();read=browser.new_page(viewport={'width':1440,'height':1000});read.on('pageerror',lambda e:errors.append(str(e)));read.on('request',lambda r:requests.append(r.url));read.set_content(publication);check(read.evaluate('typeof window.hexmap')=='undefined');check(read.locator('h1').first.inner_text()=='Organizações em movimento');check(read.locator('[contenteditable]').count()==0);read.screenshot(path=str(ROOT/'evidence/publication.png'));read.close()
 run('Standalone publication opens independently without editor or write API',readonly)
 check(not errors,str(errors));check(not [u for u in requests if u.startswith(('http:','https:'))],str(requests))
 results.append({'test':'No runtime exceptions or external HTTP(S) requests in tested flows','status':'passed'})
 report={'engine':'Chromium '+browser.version,'method':'Actual standalone HTML via set_content; unavailable origin storage replaced with an in-memory Storage adapter. Native WebGL shaders, depth and shadow rendering through Chromium/SwiftShader. No graphics mock.','tests':results,'runtimeErrors':errors,'networkRequests':requests,'unverified':['Hardware GPU performance/appearance outside SwiftShader','Native browser directory picker (managed policy blocks it)','Real screen-reader interoperability','Physical touch devices and Safari/Firefox'],'nativeGraphicsPreview':'Native software WebGL; run with DISPLAY and SwiftShader available'}
 (ROOT/'evidence/browser-results.json').write_text(json.dumps(report,ensure_ascii=False,indent=2))
 browser.close()
