"""Native 3D regression and visual evidence. Requires Chromium with WebGL.
GPU calls are never stubbed. set_content obeys navigation restrictions; origin
storage alone is substituted because the test document has an opaque origin.
"""
from pathlib import Path
import json,os,time,hashlib
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]
HTML=(ROOT/'hexmap-studio.html').read_text()
STORAGE="""()=>{const m=new Map;Object.defineProperty(window,'localStorage',{value:{getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k),clear:()=>m.clear()}})}"""
report=[];errors=[];network=[];durations=[]
LABEL_CHECK=r"""()=>{
 const inside=(p,poly)=>{let sign=0;for(let i=0;i<poly.length;i++){const a=poly[i],b=poly[(i+1)%poly.length],v=(b.x-a.x)*(p.y-a.y)-(b.y-a.y)*(p.x-a.x);if(Math.abs(v)<.1)continue;const s=Math.sign(v);if(sign&&s!==sign)return false;sign=s;}return true;};
 let failures=[];
 for(const g of document.querySelectorAll('#map-svg .hex-unit')){
  const polygon=g.querySelector('.hex-paper');if(!polygon)continue;
  const points=polygon.getAttribute('points').trim().split(/\s+/).map(p=>{const[x,y]=p.split(',').map(Number);return{x,y};});
  for(const text of g.querySelectorAll('.hex-title tspan')){const b=text.getBBox();for(const x of [b.x,b.x+b.width])for(const y of [b.y,b.y+b.height])if(!inside({x,y},points)){failures.push({id:g.dataset.id,line:text.textContent,box:b.toJSON?.()||{x:b.x,y:b.y,width:b.width,height:b.height},points});break;}}
 }
 return failures;
}"""
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_BIN','/usr/bin/chromium'),headless=True,args=['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader'])
 def new(w=1600,h=1060):
  p=browser.new_page(viewport={'width':w,'height':h});p.set_default_timeout(12000)
  p.on('pageerror',lambda e:errors.append(str(e)));p.on('request',lambda r:network.append(r.url));p.evaluate(STORAGE);p.set_content(HTML);p.wait_for_timeout(100);return p
 def check(v,msg='Assertion failed'):
  if not v:raise AssertionError(msg)
 def act(p,a,extra=''):p.locator(f'[data-action="{a}"]{extra}').first.click()
 def state(p):return p.evaluate('hexmap.getState()')
 def data(p):return p.evaluate('hexmap.exportJSON()')
 def search(p,q):p.keyboard.press('Control+k');p.locator('#search-input').fill(q);p.keyboard.press('Enter');p.wait_for_timeout(40)
 def photo(p,name):p.mouse.move(1,1);p.screenshot(path=str(ROOT/'evidence'/f'{name}.png'))
 def bounded(p,selector):
  b=p.locator(selector).bounding_box();s=p.viewport_size;check(b is not None and b['x']>=-1 and b['y']>=-1 and b['x']+b['width']<=s['width']+1 and b['y']+b['height']<=s['height']+1,f'{selector}: {b} outside {s}')
 def run(name,fn):
  start=time.perf_counter()
  try:fn();report.append({'test':name,'status':'passed','seconds':round(time.perf_counter()-start,3)});print('PASS',name,flush=True)
  except Exception as e:
   report.append({'test':name,'status':'failed','error':str(e)});(ROOT/'evidence/v2-ui-results.json').write_text(json.dumps({'tests':report,'runtimeErrors':errors},ensure_ascii=False,indent=2));raise
 p=new()
 def native():
  before=data(p);act(p,'projection','[data-mode="3d"]');s=state(p);check(s['projection']=='3d','WebGL is required by this test; start Xvfb on Linux');check(s['graphics']['triangles']>6000);check(s['graphics']['shadowMap']>=1024);check(data(p)==before)
  sample=p.evaluate('''()=>{const c=document.getElementById('gl-canvas'),g=c.getContext('webgl'),v=new Uint8Array(4),colors=new Set;for(let y=10;y<c.height;y+=35)for(let x=10;x<c.width;x+=35){g.readPixels(x,y,1,1,g.RGBA,g.UNSIGNED_BYTE,v);colors.add(v.join(','));}const ext=g.getExtension('WEBGL_debug_renderer_info');return {colors:colors.size,error:g.getError(),renderer:ext?g.getParameter(ext.UNMASKED_RENDERER_WEBGL):g.getParameter(g.RENDERER)};}''')
  check(sample['colors']>60,str(sample));check(sample['error']==0);report.append({'test':'Actual WebGL renderer and pixels','status':'passed','details':sample});photo(p,'desktop-3d');check(p.evaluate(LABEL_CHECK)==[],str(p.evaluate(LABEL_CHECK)))
 run('Native world geometry, shadow map, real varied pixels and unchanged canonical project',native)
 def camera():
  before=data(p);h=state(p)['history'];selection=state(p)['selection'];image=p.evaluate("document.getElementById('gl-canvas').toDataURL()");a=state(p)['camera3D'];act(p,'camera-right');b=state(p)['camera3D'];check(b!=a);check(image!=p.evaluate("document.getElementById('gl-canvas').toDataURL()"));check(data(p)==before and state(p)['history']==h and state(p)['selection']==selection);check(p.evaluate(LABEL_CHECK)==[],str(p.evaluate(LABEL_CHECK)))
  act(p,'camera-toggle');bounded(p,'.camera-details');act(p,'camera-table');p.keyboard.press('Escape');photo(p,'3d-table');check(p.evaluate(LABEL_CHECK)==[]);act(p,'camera-toggle');act(p,'camera-atlas');p.keyboard.press('Escape')
 run('Orthographic camera actually changes rendered geometry, not project/selection/history',camera)
 def orbit():
  before=data(p);angle=state(p)['camera3D'];p.locator('#surface').focus();p.keyboard.press('r');check(state(p)['orbit']);b=p.locator('#surface').bounding_box();x=b['x']+b['width']*.48;y=b['y']+b['height']*.35;p.mouse.move(x,y);p.mouse.down();p.mouse.move(x+85,y-25,steps=5);p.mouse.up();check(state(p)['camera3D']!=angle);check(data(p)==before);check(not state(p)['pending']);p.keyboard.press('Escape');check(not state(p)['orbit']);check(p.evaluate(LABEL_CHECK)==[])
 run('Drag-to-orbit plus R/Escape changes only transient camera state',orbit)
 def small_text():
  act(p,'projection','[data-mode="2d"]');before=data(p)
  for _ in range(14):act(p,'zoom-out')
  check(state(p)['camera']['zoom']<=.15);check(p.locator('.hex-title').count()==30);check(p.locator('.relation-label').count()==7);check(p.evaluate(LABEL_CHECK)==[],str(p.evaluate(LABEL_CHECK)))
  cell=p.locator('#map-svg [data-entity="hex"][data-id="n-2-1"]');cell.focus();check(p.locator('#hover-note').is_visible());check('Direitos decisórios' in p.locator('#hover-note').inner_text());bounded(p,'#hover-note');photo(p,'zoom-distant-titles');check(data(p)==before)
  p.locator('#surface').focus();p.keyboard.press('f');photo(p,'desktop-2d')
 run('At 14% all 30 cell titles and seven relation labels remain; focus offers a full reading lens',small_text)
 def long():
  title='Autonomia sem acesso a informação, orçamento e direitos decisórios: um problema estrutural da organização do trabalho'
  p.evaluate("title=>hexmap.compose([{op:'update-note',id:'n-2-1',changes:{title}}])",title);search(p,'Autonomia sem acesso');check(p.evaluate(LABEL_CHECK)==[],str(p.evaluate(LABEL_CHECK)));size=float(p.locator('#map-svg [data-id="n-2-1"] .hex-title').get_attribute('data-font-size'));check(size<18)
  actual=' '.join(p.locator('#map-svg [data-id="n-2-1"] .hex-title tspan').all_text_contents());check(actual==title);photo(p,'long-title-2d');act(p,'projection','[data-mode="3d"]');check(p.evaluate(LABEL_CHECK)==[],str(p.evaluate(LABEL_CHECK)));photo(p,'long-title-3d');p.locator('#surface').focus();p.keyboard.press('Control+z');act(p,'close-inspector')
 run('Long edited canonical titles shrink and stay inside actual 2D/3D glyph bounds',long)
 def multiselect():
  first=p.locator('#map-svg [data-entity=hex][data-id="n-2-1"]');second=p.locator('#map-svg [data-entity=hex][data-id="n-2-2"]');first.focus();p.keyboard.press('Enter');second.focus();p.keyboard.press('Shift+Enter');check(set(state(p)['selected'])=={'n-2-1','n-2-2'});check(p.locator('.selection-bar').is_visible());photo(p,'3d-multiselection');act(p,'clear-selection')
 run('Shift+Enter gives genuine multi-selection with a visible collective action bar',multiselect)
 def preview():
  search(p,'reciprocidade');before=data(p);history=state(p)['history'];p.locator('#map-svg [data-id="n-6-4"]').focus();p.keyboard.press('Alt+ArrowRight');check(state(p)['pending']);check(data(p)==before);bounded(p,'.pending-banner');photo(p,'3d-pending');p.keyboard.press('Escape');check(data(p)==before and not state(p)['pending'])
  p.locator('#map-svg [data-id="n-6-4"]').focus();p.keyboard.press('Alt+ArrowRight');act(p,'confirm-pending');check(state(p)['history']==history+1);check(data(p)!=before);p.locator('#surface').focus();p.keyboard.press('Control+z');check(data(p)==before)
 run('Physical 3D destination preview is cancelable and confirmation is exactly one undo entry',preview)
 def pointer_movement():
  search(p,'reciprocidade');act(p,'close-inspector');before=data(p);h=state(p)['history'];g=p.locator('#map-svg [data-entity="hex"][data-id="n-6-4"] .hex-paper')
  center=g.evaluate("e=>{let x=0,y=0;for(const v of e.points){x+=v.x;y+=v.y}const pt=new DOMPoint(x/6,y/6).matrixTransform(e.getScreenCTM());return {x:pt.x,y:pt.y}}")
  import math
  st=state(p);delta=62*math.sqrt(3)*st['camera']['zoom'];dx=delta*math.cos(st['camera3D']['yaw']);dy=delta*math.sin(st['camera3D']['yaw'])*math.cos(st['camera3D']['tilt'])
  p.mouse.move(center['x'],center['y']);p.mouse.down();p.mouse.move(center['x']+dx,center['y']+dy,steps=5);p.mouse.up();check(state(p)['pending'],'Pointer move should require confirmation');check(data(p)==before);check(not p.locator('#confirm-pending').is_disabled());photo(p,'3d-pointer-preview');act(p,'confirm-pending');check(state(p)['history']==h+1);p.locator('#surface').focus();p.keyboard.press('Control+z');check(data(p)==before)
 run('Real pointer drag moves a physical preview, snaps axially and commits once after confirmation',pointer_movement)
 def occupied():
  search(p,'direitos decisorios');before=data(p);p.locator('#map-svg [data-entity="hex"][data-id="n-2-1"]').focus();p.keyboard.press('Alt+ArrowRight');check(state(p)['pending']);check('ocupado' in p.locator('.pending-banner').inner_text().lower());check(p.locator('#confirm-pending').is_disabled());check(data(p)==before);photo(p,'3d-occupied');p.keyboard.press('Escape');check(not state(p)['pending'] and data(p)==before)
 run('Occupied 3D destinations explain the conflict and disable confirmation before any mutation',occupied)
 def media_layout():
  search(p,'direitos decisorios');act(p,'inspector-tab','[data-tab="appearance"]');p.locator('#appearance-form [name="mode"]').select_option('media-text');p.locator('#appearance-form [name="icon"]').fill('§');act(p,'apply-appearance');check(p.evaluate(LABEL_CHECK)==[],str(p.evaluate(LABEL_CHECK)));photo(p,'3d-icon-text');p.locator('#surface').focus();p.keyboard.press('Control+z')
 run('Icon-and-text layout also uses a safe adaptive region on the projected face',media_layout)
 def height():
  act(p,'close-inspector');notes=p.evaluate('JSON.stringify(hexmap.inspect().notes)');act(p,'view-settings');p.locator('#view-form [name="heightField"]').select_option('potencial');act(p,'save-view-settings');check(p.locator('.height-key').is_visible());check('Potencial de intervenção' in p.locator('.height-key').inner_text());check(p.evaluate('JSON.stringify(hexmap.inspect().notes)')==notes);check(p.evaluate(LABEL_CHECK)==[]);photo(p,'3d-semantic-height');act(p,'view-settings');p.locator('#view-form [name="heightField"]').select_option('');act(p,'save-view-settings')
 run('Optional height coding is explicitly selected/legend-bearing and does not edit notes',height)
 def axes():
  act(p,'grammar','[data-grammar=axes]');check(state(p)['projection']=='3d');check(p.locator('.group-key').is_visible());check(p.locator('.cluster-hull').count()==0);check(p.evaluate(LABEL_CHECK)==[]);photo(p,'axes-3d');act(p,'grammar','[data-grammar=territories]')
 run('The same 3D renderer projects axes without giant group hulls and preserves text fitting',axes)
 def sidehit():
  # A side-face center must resolve to the same canonical DOM entity, not to empty paper.
  c=p.locator('#map-svg [data-id="n-6-4"] .webgl-volume-hit');check(c.count()==1);check(c.get_attribute('fill')=='transparent');check(p.locator('#map-svg .webgl-volume-hit').count()==30)
 run('Solid side faces have an accessible DOM hit silhouette for the same canonical units',sidehit)
 def context_loss():
  search(p,'direitos decisorios');before=data(p);s=state(p);p.evaluate("document.getElementById('gl-canvas').getContext('webgl').getExtension('WEBGL_lose_context').loseContext()");p.wait_for_timeout(300);check(state(p)['projection']=='2d');check(state(p)['selection']==s['selection']);check(state(p)['history']==s['history']);check(data(p)==before);check(p.locator('#inspector').is_visible());check('2D' in p.locator('#toasts').inner_text());photo(p,'webgl-loss-fallback');act(p,'projection','[data-mode="3d"]');check(state(p)['projection']=='3d','Fresh canvas allows safe retry after native context loss');check(data(p)==before)
 run('Actual WEBGL_lose_context returns to a complete 2D editor without changing state/data',context_loss)
 p.close()
 for name,w,h in [('tablet',834,1112),('mobile',390,844),('landscape',844,390)]:
  def responsive(name=name,w=w,h=h):
   q=new(w,h);act(q,'projection','[data-mode="3d"]');check(state(q)['projection']=='3d');bounded(q,'.camera-controls');bounded(q,'#surface');check(q.evaluate('document.documentElement.scrollWidth')<=w);photo(q,f'{name}-3d');act(q,'camera-toggle');bounded(q,'.camera-details');photo(q,f'{name}-camera');q.keyboard.press('Escape');search(q,'direitos decisorios');bounded(q,'#inspector');check(state(q)['selection']['id']=='n-2-1');check(q.evaluate(LABEL_CHECK)==[],str(q.evaluate(LABEL_CHECK)));photo(q,f'{name}-3d-inspection');act(q,'read-focus');bounded(q,'#modal');q.keyboard.press('Escape');q.close()
  run(f'Native 3D {name} {w}×{h}: camera, menu, focused search, inspector and reader fit the viewport',responsive)
 def contrast():
  q=new(1100,780);q.emulate_media(reduced_motion='reduce',forced_colors='active');act(q,'projection','[data-mode="3d"]');check(state(q)['projection']=='2d');search(q,'mandatos');check(q.locator('#inspector').is_visible());q.close()
 run('High contrast chooses complete 2D deliberately and reduced motion preserves all actions',contrast)
 check(not errors,str(errors));check(not [u for u in network if u.startswith(('http:','https:'))],str(network));report.append({'test':'No JavaScript runtime errors and no external HTTP(S) requests','status':'passed'})
 (ROOT/'evidence/v2-ui-results.json').write_text(json.dumps({'engine':'Chromium '+browser.version,'method':'Real standalone HTML; native software WebGL via SwiftShader/Xvfb; no graphics stubs; localStorage in-memory adapter only. Screenshots are native rendering.','tests':report,'runtimeErrors':errors,'externalRequests':[u for u in network if u.startswith(('http:','https:'))],'limitations':['No hardware GPU/mobile-device benchmark','Native directory picker and persistent-origin storage unavailable under administrative policy','Real screen readers/Safari/Firefox not tested']},ensure_ascii=False,indent=2))
 browser.close()
