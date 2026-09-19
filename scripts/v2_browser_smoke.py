from pathlib import Path
import json
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
out = root / 'previews' / 'v2-integration'
out.mkdir(parents=True, exist_ok=True)

browser_candidates = [
    Path('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'),
    Path('/Applications/Chromium.app/Contents/MacOS/Chromium'),
    Path('/usr/bin/chromium'),
]
browser_executable = next((str(path) for path in browser_candidates if path.exists()), None)

report = {}
errors = []
with sync_playwright() as playwright:
    browser = playwright.chromium.launch(headless=True, executable_path=browser_executable)
    page = browser.new_page(viewport={'width': 1440, 'height': 900})
    page.set_default_timeout(5000)
    page.on('console', lambda message: errors.append(f'console:{message.type}:{message.text}') if message.type == 'error' else None)
    page.on('pageerror', lambda error: errors.append(f'pageerror:{error}'))
    page.goto((root / 'index.html').as_uri() + '?qa', wait_until='load')
    page.wait_for_selector('.map-svg [data-entity="hex"]')
    print('stage: 2d ready', flush=True)

    report['brand'] = page.locator('.brand-word').inner_text().replace('\n', ' ')
    report['version'] = page.evaluate('HexMapStudio.version')
    canonical = page.evaluate('HexMapStudio.getMap()')
    report['canonical_schema'] = canonical['schemaVersion']
    report['nodes_2d'] = page.evaluate("new Set([...document.querySelectorAll('.map-svg [data-entity=hex]')].map(e => e.dataset.id)).size")
    report['clusters_2d'] = page.evaluate("new Set([...document.querySelectorAll('.map-svg [data-entity=cluster]')].map(e => e.dataset.id)).size")
    report['relations_2d'] = page.evaluate("new Set([...document.querySelectorAll('.map-svg [data-entity=relation]')].map(e => e.dataset.id)).size")
    report['toolbelt'] = page.locator('.toolbelt').is_visible()
    report['reader_before'] = page.locator('#modal[open]').count()
    sidebar_width = page.locator('#sidebar').bounding_box()['width']
    page.locator('[data-action="collapse-sidebar"]').click()
    page.wait_for_timeout(350)
    report['sidebar_collapsed_aria'] = page.locator('#sidebar').get_attribute('aria-hidden')
    report['sidebar_collapsed_width'] = page.locator('#sidebar').bounding_box()['width']
    report['sidebar_collapses'] = report['sidebar_collapsed_aria'] == 'true' and report['sidebar_collapsed_width'] < 1
    report['sidebar_reveal_visible'] = page.locator('[data-action="toggle-sidebar"]').is_visible()
    page.screenshot(path=str(out / 'sidebar-collapsed.png'))
    page.locator('[data-action="toggle-sidebar"]').click()
    page.wait_for_timeout(350)
    report['sidebar_restores'] = page.locator('#sidebar').get_attribute('aria-hidden') == 'false' and page.locator('#sidebar').bounding_box()['width'] >= sidebar_width - 1
    report['routing_report'] = len(page.evaluate('HexMapStudio.routingReport()')) == canonical['relations'].__len__()
    page.screenshot(path=str(out / 'desktop-2d.png'))

    page.locator('[data-action="projection"][data-mode="3d"]').click()
    page.wait_for_selector('#gl-canvas:not([hidden])')
    print('stage: 3d ready', flush=True)
    report['projection_3d'] = page.locator('[data-action="projection"][data-mode="3d"]').get_attribute('aria-pressed') == 'true'
    report['webgl_canvas'] = page.locator('#gl-canvas').is_visible()
    report['camera_controls'] = page.locator('#scene-controls button').first.is_visible()
    report['context_loss_hook'] = page.evaluate('HexMapStudio.forceThreeContextLossForQA()')
    page.wait_for_timeout(100)
    report['context_loss_falls_back'] = page.locator('[data-action="projection"][data-mode="2d"]').get_attribute('aria-pressed') == 'true'
    page.screenshot(path=str(out / 'desktop-3d.png'))

    page.evaluate("HexMapStudio.selectHexagon('autonomy')")
    print('stage: entity selected', flush=True)
    page.get_by_role('button', name='Ler sem distrações').click()
    page.wait_for_selector('#modal.reader-dialog[open] .reader-content')
    print('stage: reader ready', flush=True)
    report['reader_title'] = page.locator('#modal[open] h1').inner_text()
    report['reader_context'] = page.locator('#modal[open]').inner_text().find('ORGANIZAÇÃO DO TRABALHO') >= 0
    page.screenshot(path=str(out / 'reader.png'))

    exported = json.loads(page.evaluate('HexMapStudio.getJson()'))
    report['export_is_canonical'] = exported.get('schemaVersion') == '1.0.0' and 'hexagons' in exported and 'notes' not in exported
    exported['title'] = 'Contrato canônico preservado'
    returned = page.evaluate('(value) => HexMapStudio.setMap(value)', exported)
    print('stage: canonical roundtrip', flush=True)
    report['set_map_roundtrip'] = returned['title'] == exported['title'] and returned['hexagons'][0]['id'] == exported['hexagons'][0]['id']
    page.keyboard.press('Escape')
    page.locator('[data-action="projection"][data-mode="2d"]').click()
    page.set_viewport_size({'width': 390, 'height': 844})
    page.wait_for_timeout(100)
    report['mobile_no_horizontal_overflow'] = page.evaluate('document.documentElement.scrollWidth <= document.documentElement.clientWidth')
    report['mobile_toolbelt'] = page.locator('.toolbelt').is_visible()
    page.screenshot(path=str(out / 'mobile.png'))
    report['errors'] = errors
    browser.close()

expected = {
    'brand': 'hexmap STUDIO', 'version': '0.10.2', 'canonical_schema': '1.0.0',
    'nodes_2d': 48, 'clusters_2d': 6, 'relations_2d': 6, 'toolbelt': True,
    'reader_before': 0, 'sidebar_collapses': True, 'sidebar_reveal_visible': True,
    'sidebar_restores': True, 'routing_report': True, 'projection_3d': True, 'webgl_canvas': True,
    'context_loss_hook': True, 'context_loss_falls_back': True,
    'camera_controls': True, 'reader_title': 'Autonomia', 'reader_context': True,
    'export_is_canonical': True, 'set_map_roundtrip': True,
    'mobile_no_horizontal_overflow': True, 'mobile_toolbelt': True, 'errors': [],
}
for key, value in expected.items():
    assert report.get(key) == value, f'{key}: expected {value!r}, got {report.get(key)!r}'

(out / 'report.json').write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
print(json.dumps(report, ensure_ascii=False, indent=2))
