from pathlib import Path
from tempfile import TemporaryDirectory
import json
import os
import re
import socket
import subprocess

from playwright.sync_api import expect, sync_playwright

root = Path(__file__).resolve().parents[2]
browser_candidates = [
    Path('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'),
    Path('/Applications/Chromium.app/Contents/MacOS/Chromium'),
    Path('/usr/bin/chromium'),
]
browser_executable = next((str(path) for path in browser_candidates if path.exists()), None)

external_origin = os.environ.get('HEXMAP_TEST_ORIGIN', '').rstrip('/')
grant_file = os.environ.get('HEXMAP_TEST_GRANT_FILE')
browser_name = os.environ.get('HEXMAP_BROWSER', 'chromium').lower()
restart_during_flow = os.environ.get('HEXMAP_TEST_RESTART') == '1'
public_room_creation = os.environ.get('HEXMAP_TEST_PUBLIC') == '1'
screenshot_directory = os.environ.get('HEXMAP_TEST_SCREENSHOT_DIR')
if browser_name not in {'chromium', 'firefox', 'webkit'}:
    raise RuntimeError('HEXMAP_BROWSER deve ser chromium, firefox ou webkit.')

if not external_origin:
    with socket.socket() as probe:
        probe.bind(('127.0.0.1', 0))
        port = probe.getsockname()[1]

with TemporaryDirectory(prefix='hexmap-browser-') as temporary:
    database = str(Path(temporary) / 'rooms.sqlite')
    local_workspace = Path(temporary) / 'organizational-system'
    subprocess.run(
        ['node', 'apps/studio/src/cli.mjs', 'import', 'examples/organizational-system.json', '--out', str(local_workspace)],
        cwd=root,
        check=True,
        capture_output=True,
        text=True,
    )
    server = None
    if external_origin:
        if not public_room_creation and not grant_file:
            raise RuntimeError('HEXMAP_TEST_GRANT_FILE é obrigatório para testar um serviço externo.')
        origin = external_origin
        grant = None if public_room_creation else Path(grant_file).read_text(encoding='utf-8').strip()
    else:
        def start_server():
            return subprocess.Popen(
                ['node', 'tests/collaboration/browser-fixture.mjs', database, str(port), 'public' if public_room_creation else 'private'],
                cwd=root,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True,
            )

        server = start_server()
        ready = json.loads(server.stdout.readline())
        origin, grant = ready['origin'], ready['grant']
    try:
        errors = []
        with sync_playwright() as playwright:
            browser_type = getattr(playwright, browser_name)
            launch_options = {'headless': True}
            if browser_name == 'chromium' and browser_executable:
                launch_options['executable_path'] = browser_executable
            browser = browser_type.launch(**launch_options)
            owner = browser.new_context(viewport={'width': 1280, 'height': 800})
            owner_page = owner.new_page()
            owner_page.on('pageerror', lambda error: errors.append(f'owner:{error}'))
            owner_page.goto(f'{origin}/salas/nova')
            expect(owner_page.locator('#modal')).to_contain_text('Qual mapa vai para a sala?')
            expect(owner_page.locator('#modal')).to_contain_text('Abrir uma pasta do computador')
            with owner_page.expect_file_chooser() as local_project:
                owner_page.locator('[data-action="room-open-folder"]').click()
            local_project.value.set_files(str(local_workspace))
            if public_room_creation:
                expect(owner_page.locator('#modal')).to_contain_text('Como você quer aparecer?')
                owner_page.get_by_label('Seu nome').fill('Ravi QA')
                owner_page.get_by_role('button', name='Continuar', exact=True).click()
            else:
                expect(owner_page.locator('#modal')).to_contain_text('Ativar criação de salas')
                owner_page.get_by_label('Código de ativação').fill(grant)
                owner_page.get_by_label('Seu nome').fill('Ravi QA')
                owner_page.get_by_role('button', name='Ativar e continuar', exact=True).click()
            create_room_button = owner_page.locator('[data-action="create-room"]')
            try:
                create_room_button.wait_for(state='visible', timeout=5000)
            except Exception:
                session_debug = owner_page.evaluate("fetch('/api/v1/session').then(r => r.json())")
                button_debug = owner_page.locator('#modal button').evaluate_all("buttons => buttons.map(button => ({ text: button.textContent, action: button.dataset.action, html: button.outerHTML }))")
                raise AssertionError(f"create room dialog missing; modal={owner_page.locator('#modal').inner_text()!r}; buttons={button_debug!r}; errors={errors!r}; session={session_debug!r}")
            create_room_button.click()
            owner_page.wait_for_url(f'{origin}/salas/*')
            expect(owner_page.locator('#status')).to_contain_text('Sala compartilhada · Salvo')
            screenshot_path = None
            if screenshot_directory:
                screenshot_path = Path(screenshot_directory)
                screenshot_path.mkdir(parents=True, exist_ok=True)
                owner_page.screenshot(path=str(screenshot_path / 'recovery-key-desktop.png'))
                owner_page.set_viewport_size({'width': 390, 'height': 844})
                owner_page.screenshot(path=str(screenshot_path / 'recovery-key-mobile.png'))
                owner_page.set_viewport_size({'width': 1280, 'height': 800})
            with owner_page.expect_download() as recovery_download:
                owner_page.get_by_role('button', name='Baixar chave', exact=True).click()
            assert recovery_download.value.suggested_filename.startswith('hexmap-recuperacao-')
            room_url = owner_page.url

            owner_page.get_by_role('button', name='Convidar para a sala', exact=True).click()
            owner_page.get_by_role('button', name='Criar convite', exact=True).click()
            owner_page.wait_for_selector('#invite-link')
            if screenshot_path:
                owner_page.screenshot(path=str(screenshot_path / 'invite-ready-desktop.png'))
                owner_page.set_viewport_size({'width': 390, 'height': 844})
                owner_page.screenshot(path=str(screenshot_path / 'invite-ready-mobile.png'))
                owner_page.set_viewport_size({'width': 1280, 'height': 800})
            invite_link = owner_page.locator('#invite-link').inner_text()
            owner_page.get_by_role('button', name='Concluir', exact=True).click()

            editor = browser.new_context(viewport={'width': 1280, 'height': 800})
            editor_page = editor.new_page()
            editor_page.on('pageerror', lambda error: errors.append(f'editor:{error}'))
            editor_page.goto(invite_link)
            editor_page.get_by_label('Como você quer aparecer').fill('Lu QA <img src=x onerror=alert(1)>')
            editor_page.get_by_role('button', name='Entrar na sala', exact=True).click()
            editor_page.wait_for_url(room_url)
            expect(editor_page.locator('#status')).to_contain_text('Sala compartilhada · Salvo')

            selector = '[data-entity="hex"][data-id="platforms"]'
            position_expression = "(({q, r}) => ({q, r}))(HexMapStudio.getMap().hexagons.find(item => item.id === 'platforms'))"
            before = owner_page.evaluate(position_expression)

            owner_box = owner_page.locator(selector).bounding_box()
            assert owner_box, 'owner hexagon is not visible for the lease test'
            owner_page.mouse.move(owner_box['x'] + owner_box['width'] / 2, owner_box['y'] + owner_box['height'] / 2)
            owner_page.mouse.down()
            expect(editor_page.locator(selector)).to_have_class(re.compile(r'\bis-locked\b'))
            expect(editor_page.locator(f'{selector} .lease-outline')).to_be_visible()
            expect(editor_page.locator(f'{selector} .lease-name')).to_contain_text('Ravi QA movendo')
            owner_page.mouse.move(owner_box['x'] + owner_box['width'] / 2 + 90, owner_box['y'] + owner_box['height'] / 2 + 20)
            expect(editor_page.locator('.remote-drag-preview .remote-drag-target')).to_be_visible()
            expect(editor_page.locator('.remote-drag-preview .remote-drag-label')).to_contain_text('Ravi QA está movendo')
            expect(editor_page.locator('#status')).to_contain_text('1 movendo')
            expect(editor_page.locator('#live-region')).to_contain_text('Ravi QA está movendo uma unidade')
            if screenshot_directory:
                editor_page.screenshot(path=str(screenshot_path / 'remote-drag-preview-2d.png'))
            if browser_name == 'chromium':
                editor_page.get_by_role('button', name='3D', exact=True).click()
                expect(editor_page.locator('#surface')).to_have_attribute('data-projection', '3d')
                expect(editor_page.locator(f'{selector} .lease-outline')).to_be_visible()
                expect(editor_page.locator('.remote-drag-preview .remote-drag-target')).to_be_visible()
                if screenshot_directory:
                    editor_page.screenshot(path=str(screenshot_path / 'remote-drag-preview-3d.png'))
                editor_page.get_by_role('button', name='2D', exact=True).click()
                expect(editor_page.locator('#surface')).to_have_attribute('data-projection', '2d')

            editor_box = editor_page.locator(selector).bounding_box()
            assert editor_box, 'editor hexagon is not visible for the lease test'
            editor_x = editor_box['x'] + editor_box['width'] / 2
            editor_y = editor_box['y'] + editor_box['height'] / 2
            editor_page.locator(selector).dispatch_event('pointerdown', {'button': 0, 'buttons': 1, 'pointerId': 77, 'clientX': editor_x, 'clientY': editor_y})
            editor_page.locator('#surface').dispatch_event('pointermove', {'button': 0, 'buttons': 1, 'pointerId': 77, 'clientX': editor_x + 30, 'clientY': editor_y})
            editor_page.locator('#surface').dispatch_event('pointerup', {'button': 0, 'buttons': 0, 'pointerId': 77, 'clientX': editor_x + 30, 'clientY': editor_y})
            expect(editor_page.locator('#toasts')).to_contain_text('Ravi QA')

            owner_page.keyboard.press('Escape')
            owner_page.mouse.up()
            expect(editor_page.locator(selector)).not_to_have_class(re.compile(r'\bis-locked\b'))
            expect(editor_page.locator('.remote-drag-preview')).to_have_count(0)
            owner_page.evaluate("HexMapStudio.selectHexagon('platforms')")
            owner_page.locator('#surface').focus()
            movement_key = owner_page.evaluate("""(() => {
                const cells = HexMapStudio.getMap().hexagons;
                const cell = cells.find(item => item.id === 'platforms');
                const occupied = new Set(cells.map(item => `${item.q},${item.r}`));
                const choices = [
                    ['ArrowRight', 1, 0], ['ArrowLeft', -1, 0],
                    ['ArrowDown', 0, 1], ['ArrowUp', 0, -1],
                ];
                return choices.find(([, q, r]) => !occupied.has(`${cell.q + q},${cell.r + r}`))?.[0] || null;
            })()""")
            assert movement_key, 'platforms has no free keyboard destination in this imported layout'
            owner_page.evaluate("([key]) => document.querySelector('#surface').dispatchEvent(new KeyboardEvent('keydown', {key, altKey: true, bubbles: true}))", [movement_key])
            owner_page.wait_for_timeout(750)
            if 'revisão 1' not in owner_page.locator('#status').inner_text():
                raise AssertionError(f"movement not confirmed; status={owner_page.locator('#status').inner_text()!r}; toasts={owner_page.locator('#toasts').inner_text()!r}; state={owner_page.evaluate('hexmap.getState()')!r}")
            expect(editor_page.locator('#status')).to_contain_text('revisão 1')
            owner_after = owner_page.evaluate(position_expression)
            editor_after = editor_page.evaluate(position_expression)

            assert before != owner_after, 'owner did not render the confirmed movement'
            assert owner_after == editor_after, 'the two browsers rendered different confirmed state'

            if restart_during_flow:
                server.kill()
                server.wait(timeout=5)
                expect(owner_page.locator('#status')).to_contain_text('Reconectando', timeout=5000)
                server = start_server()
                restarted = json.loads(server.stdout.readline())
                assert restarted['origin'] == origin
                expect(owner_page.locator('#status')).to_contain_text('Sala compartilhada · Salvo', timeout=20000)
                expect(editor_page.locator('#status')).to_contain_text('Sala compartilhada · Salvo', timeout=20000)

            owner_page.get_by_role('button', name='Editar', exact=True).click()
            owner_page.get_by_label('Título', exact=True).fill('Plataformas compartilhadas')
            owner_page.get_by_role('button', name='Aplicar ao mapa', exact=True).click()
            expect(owner_page.locator('#status')).to_contain_text('revisão 2')
            expect(editor_page.locator('#status')).to_contain_text('revisão 2')
            editor_title = editor_page.evaluate("HexMapStudio.getMap().hexagons.find(item => item.id === 'platforms').title")
            assert editor_title == 'Plataformas compartilhadas', 'content transaction did not converge'
            owner_page.get_by_role('button', name='Ver participantes e atividade', exact=True).click()
            expect(owner_page.locator('#modal')).to_contain_text('Lu QA')
            assert owner_page.locator('#modal img[src="x"]').count() == 0, 'participant name became active HTML'
            expect(owner_page.locator('#modal')).to_contain_text('Editar conteúdo')
            if screenshot_path:
                owner_page.screenshot(path=str(screenshot_path / 'participants-desktop.png'))
                owner_page.set_viewport_size({'width': 390, 'height': 844})
                owner_page.screenshot(path=str(screenshot_path / 'participants-mobile.png'))
                owner_page.set_viewport_size({'width': 1280, 'height': 800})
            owner_page.get_by_role('button', name='Desfazer minha última ação', exact=True).click()
            expect(owner_page.locator('#status')).to_contain_text('revisão 3')
            expect(editor_page.locator('#status')).to_contain_text('revisão 3')
            assert editor_page.evaluate("HexMapStudio.getMap().hexagons.find(item => item.id === 'platforms').title") == 'Plataformas'
            owner_page.get_by_role('button', name='Desfazer minha última ação', exact=True).click()
            expect(owner_page.locator('#status')).to_contain_text('revisão 4')
            expect(editor_page.locator('#status')).to_contain_text('revisão 4')
            assert editor_page.evaluate("HexMapStudio.getMap().hexagons.find(item => item.id === 'platforms').title") == 'Plataformas compartilhadas'
            with owner_page.expect_download() as download_info:
                owner_page.get_by_role('button', name='Exportar cópia local', exact=True).click()
            assert '-rev-4.hexmap.zip' in download_info.value.suggested_filename
            assert not errors, errors
            assert owner_page.evaluate("localStorage.getItem('hexmap-studio-session-v1')") is None, 'room state leaked into the local draft'

            editor.close()
            owner.close()
            browser.close()

        print(json.dumps({
            'ok': True,
            'browser': browser_name,
            'room': room_url,
            'revision': 4,
            'same_rendered_state': owner_after == editor_after,
            'content_transaction': editor_title,
            'revision_export': download_info.value.suggested_filename,
            'local_draft_untouched': True,
            'process_restart': restart_during_flow,
        }, ensure_ascii=False, indent=2))
    finally:
        if server:
            server.terminate()
            try:
                server.wait(timeout=5)
            except subprocess.TimeoutExpired:
                server.kill()
