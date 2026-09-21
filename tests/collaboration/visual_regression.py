from pathlib import Path
from statistics import median
from tempfile import TemporaryDirectory
import json
import socket
import subprocess

from playwright.sync_api import sync_playwright


root = Path(__file__).resolve().parents[2]
browser_candidates = [
    Path('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'),
    Path('/Applications/Chromium.app/Contents/MacOS/Chromium'),
    Path('/usr/bin/chromium'),
]
browser_executable = next((str(path) for path in browser_candidates if path.exists()), None)


def reference_map():
    source = r'''
import { createNote, createRelation, duplicateView, emptyProject } from './apps/studio/src/core.js';
import { v2ToCanonical } from './apps/studio/src/compat.js';
const project = emptyProject('Referência visual colaborativa');
const body = 'HexMap colaboração persistente e verificável. '.repeat(210) + '\n';
for (let index = 0; index < 500; index += 1) {
  const note = createNote(project, { id: `perf-${index}`, title: `Unidade ${index + 1}`, q: (index % 25) * 4, r: Math.floor(index / 25) * 4 });
  note.body = `# Unidade ${index + 1}\n\n${body}`;
}
for (let index = 0; index < 500; index += 1) {
  createRelation(project, { type: 'hex', id: `perf-${index}` }, { type: 'hex', id: `perf-${(index + 1) % 500}` }, 'curve', 'sequência');
  createRelation(project, { type: 'hex', id: `perf-${index}` }, { type: 'hex', id: `perf-${(index + 17) % 500}` }, 'curve', 'referência');
}
for (let index = 1; index < 5; index += 1) duplicateView(project, `Leitura ${index + 1}`);
process.stdout.write(JSON.stringify(v2ToCanonical(project)));
'''
    output = subprocess.run(
        ['node', '--input-type=module', '-e', source], cwd=root,
        check=True, capture_output=True, text=True,
    ).stdout
    return json.loads(output)


def sample_frames(page, milliseconds=5000):
    return page.evaluate(
        '''duration => new Promise(resolve => {
          const samples = [];
          const initialGraphics = globalThis.hexmap.getState().graphics?.frames || 0;
          const started = performance.now();
          let previous = started;
          let step = 0;
          const tick = now => {
            samples.push(now - previous);
            previous = now;
            if (now - started >= duration) {
              const finalGraphics = globalThis.hexmap.getState().graphics?.frames || 0;
              resolve({samples: samples.slice(2), graphicsFrames: finalGraphics - initialGraphics});
            } else {
              document.querySelector(`[data-action="${step++ % 2 ? 'zoom-out' : 'zoom-in'}"]`).click();
              requestAnimationFrame(tick);
            }
          };
          document.querySelector('[data-action="zoom-in"]').click();
          requestAnimationFrame(tick);
        })''',
        milliseconds,
    )


with socket.socket() as probe:
    probe.bind(('127.0.0.1', 0))
    port = probe.getsockname()[1]

with TemporaryDirectory(prefix='hexmap-visual-regression-') as temporary:
    database = str(Path(temporary) / 'rooms.sqlite')
    server = subprocess.Popen(
        ['node', 'tests/collaboration/browser-fixture.mjs', database, str(port)],
        cwd=root, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
    )
    ready = json.loads(server.stdout.readline())
    try:
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(headless=True, executable_path=browser_executable)
            page = browser.new_page(viewport={'width': 1280, 'height': 800})
            page.goto(f"{ready['origin']}/acesso#grant={ready['grant']}")
            page.get_by_label('Seu nome').fill('Ravi Visual QA')
            page.get_by_role('button', name='Ativar', exact=True).click()
            page.wait_for_url(f"{ready['origin']}/salas/nova")
            page.evaluate('(map) => globalThis.hexmap.setMap(map)', reference_map())
            page.get_by_role('button', name='Cancelar', exact=True).click()
            page.locator('[data-action="projection"][data-mode="3d"]').click()
            page.wait_for_timeout(1000)
            local = sample_frames(page)

            page.get_by_role('button', name='Criar uma sala compartilhada', exact=True).click()
            page.locator('[data-action="create-room"]').click()
            page.wait_for_url(f"{ready['origin']}/salas/*")
            with page.expect_download() as recovery_download:
                page.get_by_role('button', name='Baixar chave', exact=True).click()
            recovery_download.value
            page.locator('[data-action="projection"][data-mode="3d"]').click()
            page.wait_for_timeout(1000)
            room = sample_frames(page)
            browser.close()

        local_median = median(local['samples'])
        room_median = median(room['samples'])
        regression = ((room_median / local_median) - 1) * 100
        report = {
            'ok': regression <= 15,
            'project': {'notes': 500, 'relations': 1000, 'views': 5},
            'sampleMilliseconds': 5000,
            'local': {'medianFrameMs': local_median, 'graphicsFrames': local['graphicsFrames']},
            'room': {'medianFrameMs': room_median, 'graphicsFrames': room['graphicsFrames']},
            'regressionPercent': regression,
        }
        print(json.dumps(report, ensure_ascii=False, indent=2))
        if not report['ok']:
            raise SystemExit(1)
    finally:
        server.terminate()
        try:
            server.wait(timeout=5)
        except subprocess.TimeoutExpired:
            server.kill()
