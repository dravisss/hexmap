"""Interaction regressions against the actual standalone editor.
Uses a fresh browser profile; never touches a user's open map or shared room.
Run after npm run build:inline. Optional --output stores review screenshots.
"""
from pathlib import Path
import argparse
import json
import math
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser()
parser.add_argument('--output', type=Path)
args = parser.parse_args()
if args.output:
    args.output.mkdir(parents=True, exist_ok=True)


def action(page, name, extra=''):
    page.locator(f'[data-action="{name}"]{extra}').first.click()


def state(page):
    return page.evaluate('hexmap.getState()')


def note(page, id):
    return page.evaluate('id => HexMapStudio.getMap().hexagons.find(n => n.id === id)', id)


def cell(page, id):
    return page.locator(f'#map-svg [data-entity="hex"][data-id="{id}"] .hex-paper').first


def bounded(page, selector):
    box = page.locator(selector).first.bounding_box()
    assert box, f'{selector} is not visible'
    size = page.viewport_size
    assert box['x'] >= -1 and box['y'] >= -1 and box['x'] + box['width'] <= size['width'] + 1 and box['y'] + box['height'] <= size['height'] + 1, f'{selector}: {box} outside {size}'
    return box


def snapshot(page, name):
    if args.output:
        page.screenshot(path=str(args.output / f'{name}.png'))


def drag(page, id, dq, dr, cancel=False):
    box = cell(page, id).bounding_box()
    s = state(page)
    x, y = box['x'] + box['width']/2, box['y'] + box['height']/2
    dx, dy = 62*math.sqrt(3)*(dq + dr/2), 93*dr
    if s['projection'] == '3d':
        yaw, tilt = s['camera3D']['yaw'], s['camera3D']['tilt']
        dx, dy = dx*math.cos(yaw)-dy*math.sin(yaw), (dx*math.sin(yaw)+dy*math.cos(yaw))*math.cos(tilt)
    dx *= s['camera']['zoom']
    dy *= s['camera']['zoom']
    page.mouse.move(x, y)
    page.mouse.down()
    page.mouse.move(x+dx, y+dy, steps=9)
    if cancel:
        page.keyboard.press('Escape')
    page.mouse.up()
    page.wait_for_timeout(100)


results, failures, errors = [], [], []
with sync_playwright() as pw:
    candidates = [Path('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'), Path('/Applications/Chromium.app/Contents/MacOS/Chromium'), Path('/usr/bin/chromium')]
    executable = next((str(p) for p in candidates if p.exists()), None)
    browser = pw.chromium.launch(headless=True, executable_path=executable, args=['--enable-unsafe-swiftshader', '--use-angle=swiftshader'])

    def newpage(width=1440, height=900, touch=False):
        page = browser.new_page(viewport={'width': width, 'height': height}, has_touch=touch)
        page.set_default_timeout(6000)
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto((ROOT/'artifacts'/'web'/'editor.html').as_uri()+'?qa', wait_until='load')
        page.wait_for_selector('#map-svg .hex-unit')
        return page

    def run(name, fn):
        try:
            fn()
            results.append(name)
            print('PASS', name, flush=True)
        except Exception as error:
            failures.append({'test': name, 'error': str(error)})
            print('FAIL', name, str(error), flush=True)

    def connections():
        p = newpage()
        assert state(p)['autoGroup']
        action(p, 'tool', '[data-tool="connect"]')
        p.select_option('.link-options select', 'cluster')
        cell(p, 'autonomy').click()
        assert state(p)['connection'] == {'type': 'cluster', 'id': 'work'}
        target = p.locator('#sidebar [data-rail="group"][data-id="gov"] span')
        target.click()
        r = p.evaluate('HexMapStudio.getMap().relations.at(-1)')
        assert (r['sourceType'], r['targetType'], r['source'], r['target']) == ('cluster', 'cluster', 'work', 'gov'), r
        assert not state(p)['pending'] and not state(p)['inspectorOpen']
        p.select_option('.link-options select', 'hex')
        cell(p, 'autonomy').click()
        box = cell(p, 'decisionrights').bounding_box()
        p.mouse.move(box['x']+box['width']/2, box['y']+box['height']/2)
        p.wait_for_timeout(80)
        assert p.locator('.connection-trace').count() == 1
        snapshot(p, 'connection-preview')
        cell(p, 'decisionrights').click()
        r = p.evaluate('HexMapStudio.getMap().relations.at(-1)')
        assert r['sourceType'] == r['targetType'] == 'hexagon'
        p.keyboard.press('Escape')
        assert state(p)['tool'] == 'move'
        assert p.locator('.cluster-topoline').count() >= 12
        snapshot(p, 'desktop-editorial')
        p.close()
    run('typed cluster/hex connections, live preview and continuous tool', connections)

    def movement():
        p = newpage()
        for projection in ['2d', '3d']:
            action(p, 'projection', f'[data-mode="{projection}"]')
            before = note(p, 'autonomy')
            history = state(p)['history']
            drag(p, 'autonomy', 3, 0)
            after = note(p, 'autonomy')
            assert after['q'] == before['q']+3 and after['r'] == before['r'], (projection, before['q'], after['q'])
            assert after['clusterId'] is None, after
            assert not state(p)['pending'] and not state(p)['inspectorOpen']
            assert state(p)['history'] == history+1
            action(p, 'undo')
            restored = note(p, 'autonomy')
            assert (restored['q'], restored['r'], restored['clusterId']) == (before['q'], before['r'], before['clusterId'])
            drag(p, 'autonomy', 3, 0, cancel=True)
            assert note(p, 'autonomy')['q'] == before['q']
            assert not state(p)['pending']
            destination = p.evaluate('''() => {
                const m = HexMapStudio.getMap(), occupied = new Set(m.hexagons.map(n=>`${n.q},${n.r}`));
                const directions = [[1,0],[0,1],[-1,1],[-1,0],[0,-1],[1,-1]], candidates = [];
                for (const n of m.hexagons.filter(n=>n.clusterId==='gov')) for (const [dq,dr] of directions) {
                    const q=n.q+dq,r=n.r+dr; if(!occupied.has(`${q},${r}`)) candidates.push({q,r});
                }
                return candidates.sort((a,b)=>Math.hypot(a.q+5,a.r+1)-Math.hypot(b.q+5,b.r+1))[0];
            }''')
            drag(p, 'autonomy', destination['q']-before['q'], destination['r']-before['r'])
            assert note(p, 'autonomy')['clusterId'] == 'gov', (projection, destination, note(p, 'autonomy'))
            action(p, 'undo')
            assert note(p, 'autonomy')['clusterId'] == before['clusterId']
            p.locator('#map-svg [data-entity="hex"][data-id="localknowledge"]').focus()
            keyboard_before = note(p, 'localknowledge')['q']
            p.keyboard.press('Alt+ArrowRight')
            assert note(p, 'localknowledge')['q'] == keyboard_before+1
            assert not state(p)['pending']
            action(p, 'undo')
        snapshot(p, 'desktop-3d')
        p.close()
    run('real pointer movement in 2D/3D, detachment, one undo, Escape cancellation', movement)

    def optout():
        p = newpage()
        action(p, 'view-settings')
        p.locator('#view-form [name="autoGroup"]').uncheck()
        action(p, 'save-view-settings')
        assert not state(p)['autoGroup']
        before = note(p, 'autonomy')
        drag(p, 'autonomy', 3, 0)
        assert note(p, 'autonomy')['clusterId'] == before['clusterId']
        p.close()
    run('spatial membership opt-out remains functional', optout)

    def tooltip():
        p = newpage()
        cell(p, 'autonomy').hover()
        assert p.locator('#hover-note').is_visible()
        while state(p)['camera']['zoom'] <= .85:
            action(p, 'zoom-in')
        cell(p, 'autonomy').hover()
        assert p.locator('#hover-note').is_hidden()
        p.close()
    run('85-percent tooltip rule preserved', tooltip)

    def marquee_selection():
        p = newpage()
        targets = [cell(p, 'division').bounding_box(), cell(p, 'autonomy').bounding_box()]
        left = min(box['x'] for box in targets) - 72
        top = min(box['y'] for box in targets) - 72
        right = max(box['x'] + box['width'] for box in targets) + 18
        bottom = max(box['y'] + box['height'] for box in targets) + 18
        assert p.evaluate('(pt)=>document.elementFromPoint(pt.x,pt.y)?.closest?.("[data-entity]")===null', {'x': left, 'y': top}), 'marquee must start on paper, not an entity'
        before = state(p)['camera'].copy()
        surface = p.locator('#surface').bounding_box()
        p.mouse.move(surface['x'] + surface['width']*.48, surface['y'] + surface['height']*.42)
        p.mouse.down()
        p.mouse.move(surface['x'] + surface['width']*.55, surface['y'] + surface['height']*.49, steps=6)
        assert p.locator('.marquee-selection-zone').count() == 0
        assert p.locator('.cluster-heading:focus-visible').count() == 0
        p.mouse.up()
        after = state(p)['camera']
        assert abs(after['x'] - before['x']) > 10 or abs(after['y'] - before['y']) > 10, (before, after)
        p.keyboard.down('Space')
        assert p.locator('#surface').evaluate('e=>e.classList.contains("is-marquee-armed")')
        p.mouse.move(left, top)
        p.mouse.down()
        p.mouse.move(right, bottom, steps=7)
        assert p.locator('.marquee-selection-zone').count() == 1
        assert p.locator('.marquee-selection-hit').count() >= 2
        p.mouse.up()
        p.keyboard.up('Space')
        selected = set(state(p)['selected'])
        assert {'division', 'autonomy'} <= selected, selected
        assert p.locator('.selection-bar').is_visible()
        assert not p.locator('#surface').evaluate('e=>e.classList.contains("is-marquee-armed")')
        snapshot(p, 'marquee-selection')
        p.close()
    run('desktop marquee selects multiple units while Space-drag pans without focus artifacts', marquee_selection)

    for width, height in [(1440,900),(1280,720),(1024,768),(834,1112),(600,800),(390,844),(320,568),(844,390),(641,360)]:
        def responsive(width=width, height=height):
            p = newpage(width, height, touch=width <= 600)
            assert p.evaluate('document.documentElement.scrollWidth <= innerWidth'), 'horizontal overflow'
            for selector in ['#header', '#surface', '.mapbar', '.toolbelt', '.zoom-controls']:
                bounded(p, selector)
            tools, zoom = bounded(p, '.toolbelt'), bounded(p, '.zoom-controls')
            overlap_w = min(tools['x']+tools['width'],zoom['x']+zoom['width'])-max(tools['x'],zoom['x'])
            overlap_h = min(tools['y']+tools['height'],zoom['y']+zoom['height'])-max(tools['y'],zoom['y'])
            assert overlap_w <= 1 or overlap_h <= 1, 'toolbelt overlaps zoom'
            if width <= 600:
                action(p, 'projection', '[data-mode="3d"]')
                surface = p.locator('#surface').bounding_box()
                x, y = surface['x'] + 18, surface['y'] + 55
                p.mouse.move(x, y)
                p.mouse.down()
                p.mouse.move(x + 36, y + 28, steps=5)
                hint = p.locator('.drag-hint')
                assert hint.is_visible(), 'mobile pan hint missing during drag'
                hint_box = hint.bounding_box()
                assert hint_box['height'] < 70, f'mobile drag hint became a blocking surface: {hint_box}'
                assert hint_box['height'] < surface['height'] * .2, f'mobile drag hint covers the map: {hint_box}'
                p.mouse.up()
                action(p, 'projection', '[data-mode="2d"]')
            p.evaluate('HexMapStudio.selectHexagon("autonomy")')
            action(p, 'inspector-tab', '[data-tab="appearance"]')
            for selector in ['#inspector', '.inspector-footer']:
                bounded(p, selector)
            picker = p.locator('.color-picker').bounding_box()
            assert picker['x'] >= 0 and picker['x']+picker['width'] <= width+1
            assert p.locator('.color-swatch').count() == 12
            snapshot(p, f'inspector-{width}x{height}')
            action(p, 'close-inspector')
            action(p, 'tool', '[data-tool="connect"]')
            assert not p.locator('.connection-banner').count()
            bounded(p, '.link-options')
            p.select_option('.link-options select', 'cluster')
            assert state(p)['connectionScope'] == 'cluster'
            snapshot(p, f'connect-{width}x{height}')
            p.close()
        run(f'responsive controls, inspector, palette and connection modes {width}x{height}', responsive)

    def accessibility():
        p = newpage(390,844)
        p.emulate_media(reduced_motion='reduce', forced_colors='active')
        p.locator('#map-svg [data-entity="hex"][data-id="autonomy"]').focus()
        p.keyboard.press('Enter')
        assert state(p)['inspectorOpen']
        action(p, 'close-inspector')
        assert state(p)['selection']['id'] == 'autonomy'
        p.close()
    run('keyboard, reduced motion and forced-colors remain operable', accessibility)
    browser.close()

report = {'passed': len(results), 'failed': len(failures), 'tests': results, 'failures': failures, 'runtimeErrors': errors}
if args.output:
    (args.output/'report.json').write_text(json.dumps(report, ensure_ascii=False, indent=2)+'\n')
print(json.dumps(report, ensure_ascii=False, indent=2))
assert not failures and not errors, 'Browser interaction regressions failed'
