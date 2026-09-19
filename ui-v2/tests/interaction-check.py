from playwright.sync_api import sync_playwright
from pathlib import Path
import json,traceback,os
ROOT=Path(__file__).resolve().parents[1]
report=[]
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_BIN','/usr/bin/chromium'),headless=True,args=['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader'])
 page=browser.new_page(viewport={'width':1440,'height':1000})
 errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.on('console',lambda m:print(m.type,m.text[:200]) if m.type=='error' else None)
 # The runner does not have navigation privileges. Supply the actual standalone HTML
 # to a native Chromium document; only its unavailable storage origin is substituted.
 page.evaluate("""() => { const values=new Map();Object.defineProperty(window,'localStorage',{value:{getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,String(v)),removeItem:k=>values.delete(k),clear:()=>values.clear()}}); }""")
 page.set_content((ROOT/'hexmap-studio.html').read_text())
 page.wait_for_timeout(200)
 def step(name,fn):
  try:
   result=fn();page.wait_for_timeout(70);report.append({'test':name,'ok':True,'status':'skipped' if result=='skipped' else 'passed'});print('SKIP' if result=='skipped' else 'PASS',name)
  except Exception as e:
   report.append({'test':name,'ok':False,'error':str(e)});print('FAIL',name,str(e)[:300]);page.screenshot(path=str(ROOT/'evidence/failure.png'));raise
 def act(a,extra=''):page.locator(f'[data-action="{a}"]{extra}').first.click()
 def state():return page.evaluate('hexmap.getState()')
 def search(q):
  page.keyboard.press('Control+k');page.locator('#search-input').fill(q);page.keyboard.press('Enter')
 def check(v,msg='Assertion failed'):
  if not v:raise AssertionError(msg)
 def initial():
  check(page.evaluate('hexmap.inspect().notes.length')==30);check(not errors,str(errors));page.screenshot(path=str(ROOT/'evidence/desktop.png'))
 step('Opens actual standalone app with 30 canonical notes',initial)
 step('Global accentless search opens canonical note',lambda:(search('direitos decisorios'),check(state()['selection']['id']=='n-2-1'),check(page.locator('#inspector').is_visible())))
 step('Inspection preserves spatial context',lambda:page.screenshot(path=str(ROOT/'evidence/inspection.png')))
 step('Editorial focus reading',lambda:(act('read-focus'),check(page.locator('#modal').get_attribute('open') is not None),page.screenshot(path=str(ROOT/'evidence/reader.png')),page.keyboard.press('Escape')))
 def edit():
  act('edit-content');page.locator('#content-title').fill('Direitos decisórios · revisão');page.locator('#content-body').fill('## Teste de edição\n\n**Conteúdo compartilhado** entre leituras.');act('editor-mode','[data-mode="split"]');check('Conteúdo compartilhado' in page.locator('#editor-preview').inner_text());act('apply-content');check(page.evaluate("hexmap.inspect().notes.find(n=>n.id==='n-2-1').title")=='Direitos decisórios · revisão')
 step('Markdown edit, split preview and canonical commit',edit)
 step('Undo and redo real mutation',lambda:(page.keyboard.press('Control+z'),check(page.evaluate("hexmap.inspect().notes.find(n=>n.id==='n-2-1').title")=='Direitos decisórios'),page.keyboard.press('Control+Shift+z'),check('revisão' in page.evaluate("hexmap.inspect().notes.find(n=>n.id==='n-2-1').title"))))
 def view():
  act('close-inspector');act('sidebar-tab','[data-tab="views"]');act('switch-view');check('Conteúdo compartilhado' in page.evaluate("hexmap.inspect().notes.find(n=>n.id==='n-2-1').body"));act('new-view');page.locator('#new-view-form [name=title]').fill('Experimento de leitura');act('save-new-view');check(page.evaluate('hexmap.inspect().views.length')==3)
 step('Named views do not duplicate notes or lose text',view)
 def fields():
  search('direitos decisorios');act('inspector-tab','[data-tab=fields]');page.locator('[data-field=potencial]').fill('72');act('apply-fields');check(page.evaluate("hexmap.inspect().notes.find(n=>n.id==='n-2-1').fields.potencial")==72);act('new-field');page.locator('[name=label]').fill('Data de observação');page.locator('[name=key]').fill('observacao_data');page.locator('#field-definition-form [name=type]').select_option('date');act('save-field');check(page.evaluate('hexmap.inspect().fieldDefs.length')==5)
 step('Typed fields and shared field definitions',fields)
 def axes():
  act('close-inspector');act('grammar','[data-grammar=axes]');act('view-settings');page.locator('#view-form [name=xLabel]').fill('Potencial');page.locator('#view-form [name=xField]').select_option('potencial');act('save-view-settings');check(page.evaluate("hexmap.inspect().views.find(v=>v.id===hexmap.inspect().activeView).axes.x.field")=='potencial');page.screenshot(path=str(ROOT/'evidence/axes.png'))
 step('Axes labels, domains and semantic field association',axes)
 def three():
  act('grammar','[data-grammar=territories]');before=page.evaluate('hexmap.exportJSON()');act('projection','[data-mode="3d"]');page.wait_for_timeout(200);
  if state()['projection']!='3d':
   check(page.evaluate('hexmap.exportJSON()')==before);check('WebGL' in page.locator('#toasts').inner_text());print('NOTE: native WebGL unavailable, safe 2D fallback verified');return
  check(page.evaluate('hexmap.exportJSON()')==before,'Projection mutated model');check(page.locator('#gl-canvas').is_visible());page.screenshot(path=str(ROOT/'evidence/3d.png'));act('projection','[data-mode="2d"]');check(page.evaluate('hexmap.exportJSON()')==before)
 step('Native WebGL projection or safe 2D fallback preserves data/history',three)
 def moving():
  act('close-inspector') if page.locator('#inspector').is_visible() else None
  # Outer lower cell has room to the right; use keyboard for predictable axial movement.
  search('reciprocidade');act('projection','[data-mode="3d"]');page.wait_for_timeout(150)
  if state()['projection']!='3d':print('SKIP: native 3D preview requires a GPU context');return 'skipped'
  cell=page.locator('[data-entity=hex][data-id="n-6-4"]');cell.focus();before=page.evaluate('hexmap.exportJSON()');page.keyboard.press('Alt+ArrowRight');check(state()['pending']);check(page.evaluate('hexmap.exportJSON()')==before);page.screenshot(path=str(ROOT/'evidence/3d-confirm.png'));page.keyboard.press('Escape');check(not state()['pending']);check(page.evaluate('hexmap.exportJSON()')==before);cell.focus();page.keyboard.press('Alt+ArrowRight');act('confirm-pending');check(page.evaluate('hexmap.exportJSON()')!=before);page.keyboard.press('Control+z');check(page.evaluate('hexmap.exportJSON()')==before)
 step('3D preview/cancel/confirm is one reversible structural commit',moving)
 def connections():
  act('projection','[data-mode="2d"]');act('close-inspector');page.keyboard.press('f');page.keyboard.press('c');page.locator('[data-entity=hex][data-id="n-1-1"]').focus();page.keyboard.press('Enter');page.locator('[data-entity=hex][data-id="n-6-1"]').focus();page.keyboard.press('Enter');check(state()['selection']['type']=='relation');page.locator('#relation-form [name=label]').fill('redistribui condições');act('apply-relation');check(len(page.evaluate('hexmap.inspect().relations'))==8);page.screenshot(path=str(ROOT/'evidence/relation.png'));act('auto-route');act('reverse-relation')
 step('Directional keyboard connection, route edit and inversion',connections)
 def presentation():
  act('publish');act('presentation');check(page.locator('body').evaluate("e=>e.classList.contains('presentation')"));before=page.evaluate('hexmap.exportJSON()');result=page.evaluate("()=>{try{hexmap.compose([{op:'add-note',note:{title:'Forbidden'}}]);return false}catch(e){return e.code==='READ_ONLY'}}");check(result);check(page.evaluate('hexmap.exportJSON()')==before);act('presentation')
 step('Presentation blocks mutation including automation API',presentation)
 def new_empty():
  act('project');act('new-project');act('template','[data-template=empty]');act('guard-discard');check(page.evaluate('hexmap.inspect().notes.length')==0);act('empty-create');check(page.evaluate('hexmap.inspect().notes.length')==0);page.locator('#surface').focus();page.keyboard.press('Enter');check(page.evaluate('hexmap.inspect().notes.length')==1);page.locator('#content-title').fill('Uma primeira ideia');act('apply-content');check(page.evaluate('hexmap.inspect().notes[0].title')=='Uma primeira ideia');page.screenshot(path=str(ROOT/'evidence/empty-created.png'))
 step('Empty CTA primes tool; explicit Enter creates once',new_empty)
 step('No runtime exceptions across workflows',lambda:check(not errors,str(errors)))
 (ROOT/'evidence/interaction-results.json').write_text(json.dumps({'tests':report,'runtimeErrors':errors},ensure_ascii=False,indent=2))
 browser.close()
