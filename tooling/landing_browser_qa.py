#!/usr/bin/env python3
"""Browser acceptance for the actual landing build. Never touches real drafts or rooms."""
from __future__ import annotations
import argparse
import hashlib
import json
from pathlib import Path
import sys
import threading
import time
import traceback
import zipfile
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'local'))
from hexmap.static_server import make_server

WEB = ROOT / 'artifacts' / 'web'

OUT = ROOT / '.runtime' / 'landing'
CHROME = next((str(p) for p in [Path('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'), Path('/usr/bin/chromium')] if p.exists()), None)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--capture-only', action='store_true')
    parser.add_argument('--references', action='store_true')
    args = parser.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    server = make_server(port=0, directory=WEB)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    base = f'http://127.0.0.1:{server.server_address[1]}'
    report = {'candidate':hashlib.sha256((WEB/'landing.html').read_bytes()).hexdigest(), 'checks':{}, 'screenshots':[], 'errors':[]}
    failures=[]

    def check(name, fn):
        try:
            result=fn()
            if result is False:
                raise AssertionError(name)
            report['checks'][name] = True if result is None else result
            print(f'PASS {name}', flush=True)
        except Exception as error:
            report['checks'][name] = {'error':str(error),'trace':traceback.format_exc(limit=3)}
            failures.append(name)
            print(f'FAIL {name}: {error}', flush=True)

    def capture(page, name, full=False):
        dest=OUT/f'{name}.png'
        page.screenshot(path=str(dest), full_page=full, animations='disabled')
        report['screenshots'].append(str(dest.relative_to(ROOT)))

    try:
        with sync_playwright() as pw:
            browser=pw.chromium.launch(headless=True, executable_path=CHROME)
            context=browser.new_context(viewport={'width':1440,'height':1000}, device_scale_factor=1)
            page=context.new_page()
            page.set_default_timeout(6000)
            page.on('pageerror', lambda error: report['errors'].append(str(error)))
            page.on('console', lambda message: report['errors'].append(f'console: {message.text}') if message.type=='error' else None)
            requests=[]
            page.on('request',lambda request:requests.append(request.url))
            page.goto(base+'/landing.html?qa',wait_until='load')
            page.wait_for_selector('[data-demo-root][data-ready=true]')
            page.wait_for_timeout(150)
            capture(page,'desktop-hero')
            capture(page,'desktop-full',True)
            check('real_svg_nodes',lambda:page.locator('[data-map-svg] .hex-unit').count()==12)
            check('initial_no_webgl',lambda:page.evaluate('HexMapLanding.metrics().webgl===null'))
            check('no_external_requests',lambda:all(url.startswith(base) or url.startswith('data:') for url in requests))
            check('unique_svg_ids',lambda:page.evaluate('(()=>{const ids=[...document.querySelectorAll("[id]")].map(e=>e.id);return ids.length===new Set(ids).size})()'))
            report['transfer']={'html_bytes':(WEB/'landing.html').stat().st_size, 'requests':len(requests)}
            for section in ['agentes','juntos','arquivos','aberto']:
                page.locator('#'+section).scroll_into_view_if_needed()
                page.wait_for_timeout(80)
                capture(page,section)
            for width,height in [(1024,900),(768,1024),(390,844),(360,800)]:
                page.set_viewport_size({'width':width,'height':height})
                page.evaluate('scrollTo(0,0)')
                page.wait_for_timeout(100)
                check(f'no_overflow_{width}',lambda:page.evaluate('document.documentElement.scrollWidth<=innerWidth'))
                capture(page,f'viewport-{width}')
                if width==390:
                    page.locator('#experimente').scroll_into_view_if_needed()
                    capture(page,'mobile-map')
                    capture(page,'mobile-full',True)
            page.set_viewport_size({'width':1440,'height':1000})
            page.locator('#experimente').scroll_into_view_if_needed()
            page.wait_for_timeout(100)

            if not args.capture_only:
                first=page.locator('[data-map-svg] .hex-unit[data-id="ideia-0-0"]')
                def read_edit():
                    first.press('Enter')
                    assert page.locator('#landing-dialog').is_visible()
                    page.locator('[data-action="edit-entity"]').click()
                    page.locator('#landing-dialog input[name=title]').fill('Minha pergunta de teste')
                    page.locator('#landing-dialog textarea[name=body]').fill('Uma alteração real, mantida na exportação.')
                    page.locator('#landing-dialog button[type=submit]').click()
                    return page.evaluate('HexMapLanding.getProject().notes[0].title')=='Minha pergunta de teste'
                check('read_and_edit_real_note',read_edit)

                def keyboard_move():
                    before=page.evaluate('HexMapLanding.getProject().views[0].positions["ideia-0-0"].q')
                    first.press('ArrowLeft')
                    after=page.evaluate('HexMapLanding.getProject().views[0].positions["ideia-0-0"].q')
                    return after==before-1
                check('keyboard_moves_real_note',keyboard_move)

                def mouse_drag():
                    before=page.evaluate('HexMapLanding.getProject().views[0].positions["ideia-0-0"].q')
                    center=first.bounding_box()
                    zoom=page.evaluate('document.querySelector("[data-map-world]").getScreenCTM().a')
                    x=center['x']+center['width']/2;y=center['y']+center['height']/2
                    page.mouse.move(x,y);page.mouse.down();page.mouse.move(x+107.39*zoom,y,steps=10);page.mouse.up()
                    return page.evaluate('HexMapLanding.getProject().views[0].positions["ideia-0-0"].q')==before+1
                check('pointer_drag_real_note',mouse_drag)

                def collision():
                    before=page.evaluate('HexMapLanding.getProject().views[0].positions["ideia-0-0"]')
                    first.press('ArrowRight')
                    return page.evaluate('HexMapLanding.getProject().views[0].positions["ideia-0-0"]')==before
                check('collision_is_atomic',collision)

                def connect():
                    count=page.evaluate('HexMapLanding.getProject().relations.length')
                    page.locator('button[data-tool=connect]').click()
                    first.press('Enter')
                    page.locator('[data-map-svg] .hex-unit[data-id="ideia-0-1"]').press('Enter')
                    assert page.evaluate('HexMapLanding.getProject().relations.length')==count+1
                    page.locator('[data-undo]').click()
                    assert page.evaluate('HexMapLanding.getProject().relations.length')==count
                    page.locator('[data-redo]').click()
                    return page.evaluate('HexMapLanding.getProject().relations.length')==count+1
                check('connect_undo_redo',connect)

                def readings():
                    before=page.evaluate('HexMapLanding.getProject().notes')
                    for grammar in ['mosaic','axes','territories']:
                        page.locator(f'button[data-reading={grammar}]').click()
                        assert page.evaluate('HexMapLanding.getProject().notes')==before
                    return len(page.evaluate('HexMapLanding.getProject().views'))==3
                check('readings_preserve_content',readings)

                def three():
                    page.locator('button[data-mode="3d"]').click()
                    page.wait_for_timeout(250)
                    assert page.evaluate('HexMapLanding.getState().mode')=='3d'
                    assert page.evaluate('HexMapLanding.metrics().webgl.triangles')>0
                    assert page.evaluate('''() => {
                        const canvas=document.querySelector('[data-map-canvas]'), gl=canvas.getContext('webgl'), cr=canvas.getBoundingClientRect();
                        return ['ideia-0-1','ideia-1-0','ideia-2-0'].every(id=>{
                            const r=document.querySelector(`[data-map-svg] .hex-unit[data-id="${id}"]`).getBoundingClientRect();
                            const px=Math.round((r.x+r.width/2-cr.x)*canvas.width/cr.width), py=canvas.height-Math.round((r.y+r.height/2-cr.y)*canvas.height/cr.height);
                            const color=new Uint8Array(4);gl.readPixels(px,py,1,1,gl.RGBA,gl.UNSIGNED_BYTE,color);
                            return Math.abs(color[0]-244)+Math.abs(color[1]-239)+Math.abs(color[2]-229)>65 && color[3]>200;
                        });
                    }'''), 'WebGL tiles must align with the SVG interaction layer'
                    capture(page,'desktop-3d')
                    before=page.evaluate('HexMapLanding.getProject()')
                    assert page.evaluate('HexMapLanding.forceContextLoss()')
                    page.wait_for_function('HexMapLanding.getState().mode==="2d"')
                    return before==page.evaluate('HexMapLanding.getProject()')
                check('real_3d_context_loss_fallback',three)

                def agent():
                    assert 'Nenhuma IA' in page.locator('[data-agent-result]').inner_text()
                    assert 'Exemplo guiado' in page.locator('.honest-label').inner_text()
                    before=page.evaluate('HexMapLanding.getProject().notes.length')
                    page.locator('[data-action=agent-example]').click()
                    assert page.evaluate('HexMapLanding.getProject().notes.length')==before+1
                    page.locator('[data-action=agent-example][disabled]').wait_for(state='attached')
                    capture(page,'agent-applied')
                    return True
                check('guided_agent_is_honest_and_real',agent)

                def downloads():
                    with page.expect_download() as item:
                        page.locator('[data-action=download]').first.click()
                    download=item.value
                    dest=OUT/download.suggested_filename
                    download.save_as(str(dest))
                    with zipfile.ZipFile(dest) as archive:
                        assert 'hexmap.yaml' in archive.namelist()
                        note=next(path for path in archive.namelist() if path.startswith('notas/') and path.endswith('.md'))
                        assert archive.read(note)
                    return True
                check('portable_zip_download',downloads)

                def source_download():
                    with page.expect_download() as item:page.locator('[data-source-download]').click()
                    item.value.save_as(str(OUT/'source.zip'))
                    with zipfile.ZipFile(OUT/'source.zip') as archive:
                        assert 'apps/landing/main.js' in archive.namelist()
                        assert 'apps/studio/src/core.js' in archive.namelist()
                        assert 'LICENSE' in archive.namelist()
                        assert not any('/.runtime/' in name or name.startswith('.git/') or name.endswith('.sqlite') for name in archive.namelist())
                    return True
                check('source_archive_download',source_download)

                def file_viewer():
                    page.locator('[data-action=files]').click()
                    assert page.locator('[data-file-content]').inner_text()
                    page.locator('[data-file=".hexmap/map.json"]').click()
                    assert '{' in page.locator('[data-file-content]').inner_text()
                    page.keyboard.press('Escape')
                    return True
                check('files_are_generated_from_current_map',file_viewer)

                def handoff():
                    before=page.evaluate('HexMapLanding.getMap()')
                    page.evaluate('localStorage.setItem("hexmap-studio.session.v1","prior-draft-preserved")')
                    page.locator('[data-action=continue]').first.click()
                    page.wait_for_function('typeof HexMapStudio!=="undefined"')
                    assert page.evaluate('HexMapStudio.getMap().hexagons.length')==len(before['hexagons'])
                    assert page.evaluate('HexMapStudio.getMap().hexagons[0].title')=='Minha pergunta de teste'
                    assert page.evaluate('localStorage.getItem("hexmap-studio.session.v1")')=='prior-draft-preserved'
                    page.reload(wait_until='load')
                    page.wait_for_function('typeof HexMapStudio!=="undefined"')
                    assert page.evaluate('HexMapStudio.getMap().hexagons[0].title')=='Minha pergunta de teste'
                    capture(page,'editor-handoff')
                    return page.locator('#modal[open]').count()==0
                check('handoff_reload_preserves_previous_draft',handoff)

                reduced=browser.new_context(viewport={'width':390,'height':844},reduced_motion='reduce',has_touch=True,is_mobile=True)
                rp=reduced.new_page();rp.set_default_timeout(6000)
                rp.goto(base+'/landing.html?qa',wait_until='load');rp.wait_for_selector('[data-demo-root][data-ready=true]')
                def touch():
                    rp.locator('#experimente').scroll_into_view_if_needed()
                    assert rp.evaluate('getComputedStyle(document.querySelector("[data-surface]")).touchAction')=='pan-y'
                    rp.locator('[data-touch-edit]').tap()
                    assert rp.evaluate('getComputedStyle(document.querySelector("[data-surface]")).touchAction')=='none'
                    rp.locator('[data-touch-edit]').tap()
                    rp.locator('[data-group-step="1"]').tap()
                    assert '2/3' in rp.locator('[data-group-label]').inner_text()
                    rp.locator('[data-action=contents]').tap()
                    rp.locator('[data-action=read-note]').first.tap()
                    assert rp.locator('#landing-dialog .reader-prose').is_visible()
                    rp.keyboard.press('Escape')
                    capture(rp,'mobile-reduced-motion')
                    return rp.evaluate('document.documentElement.scrollWidth<=innerWidth')
                check('mobile_touch_and_reduced_motion',touch)
                reduced.close()

                nojs=browser.new_context(java_script_enabled=False,viewport={'width':390,'height':844})
                np=nojs.new_page();np.goto(base+'/landing.html',wait_until='load')
                check('no_javascript_readable_fallback',lambda:np.locator('h1').is_visible() and np.locator('[data-poster] svg').count()==1 and np.locator('noscript').inner_text().find('modo de leitura')>=0)
                capture(np,'no-javascript',True);nojs.close()

                blocked=browser.new_context(viewport={'width':390,'height':844})
                blocked.add_init_script("Object.defineProperty(window,'sessionStorage',{get(){throw new Error('Storage blocked by test')}})")
                bp=blocked.new_page();bp.goto(base+'/landing.html?qa',wait_until='load');bp.wait_for_selector('[data-demo-root][data-ready=true]')
                bp.locator('[data-action=continue]').first.click()
                check('blocked_storage_has_download_recovery',lambda:bp.locator('#dialog-title').inner_text()=='Leve o mapa por arquivo')
                blocked.close()

            if args.references:
                refs=[]
                refpage=context.new_page()
                for index,url in enumerate(['https://kinopio.club/','https://obsidian.md/canvas','https://www.tldraw.com/','https://github.com/dravisss/hexmap-studio']):
                    record={'url':url}
                    try:
                        response=refpage.goto(url,wait_until='domcontentloaded',timeout=20000)
                        refpage.wait_for_timeout(500)
                        record.update({'status':response.status if response else None,'title':refpage.title(),'excerpt':refpage.locator('body').inner_text()[:500]})
                        capture(refpage,f'reference-{index+1}')
                    except Exception as error:record['error']=str(error)
                    refs.append(record)
                report['references']=refs
            browser.close()
    finally:
        server.shutdown();server.server_close()
        report['failures']=failures
        (OUT/'report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2))
        print(json.dumps(report,ensure_ascii=False,indent=2))
    if failures or report['errors']:raise SystemExit(1)

if __name__=='__main__':main()
