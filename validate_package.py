from __future__ import annotations

from pathlib import Path
import json
import os
import py_compile
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parent


def run(*args: str, cwd: Path = ROOT) -> None:
    subprocess.run(list(args), cwd=cwd, check=True)


def require(paths: list[str]) -> None:
    missing = [path for path in paths if not (ROOT / path).exists()]
    if missing:
        raise SystemExit(f"FAIL missing files: {missing}")


require([
    'index.html', 'preview-inline.html', 'README.md', 'ARCHITECTURE.md', 'PRODUCT.md',
    'VALIDATION.md', 'LLM_INTEGRATION.md', 'WORKSPACE.md', 'ROUTING.md',
    'package.json', 'pyproject.toml', 'LICENSE', 'CHANGELOG.md',
    'hexmap_cli.py', 'hexmap_platform.py', 'hexmap_mcp.py', 'hexmap_export.py', 'server.py',
    'build_inline.py', 'certify_harnesses.py',
    'schemas/hexmap.schema.json', 'schemas/project.schema.json', 'schemas/bundle.schema.json',
    'schemas/operation-result.schema.json', 'contracts/CONTRACT.md', 'contracts/ERRORS.md',
    'docs/README.md', 'docs/INSTALLATION.md', 'docs/PRIVACY.md', 'docs/RELEASE.md',
    'docs/HOSTED-SERVICE.md', 'docs/COLLABORATION-API.md', 'docs/COLLABORATION-RUNBOOK.md',
    'scripts/build_release.py', 'scripts/check_release.py', 'scripts/check_docs.py',
    'server/app.js', 'server/mcp.js', 'server/rooms/service.js',
    'ui-v2/src/app.js', 'ui-v2/src/core.js', 'ui-v2/src/commands.js',
    'ui-v2/src/files.js', 'ui-v2/src/style.css', 'ui-v2/scripts/build.mjs',
    'examples/organizational-system.json', 'examples/minimal-map.json', 'examples/axes-map.json',
])
print('PASS package structure')

run(sys.executable, str(ROOT / 'scripts/check_docs.py'))

for script in ['hexmap_cli.py', 'hexmap_platform.py', 'hexmap_mcp.py', 'hexmap_export.py', 'server.py',
               'certify_harnesses.py', 'build_inline.py', 'scripts/build_release.py',
               'scripts/check_release.py', 'scripts/check_docs.py', 'scripts/v2_browser_smoke.py']:
    py_compile.compile(str(ROOT / script), doraise=True)
print('PASS Python compilation')

run('node', '--check', str(ROOT / 'ui-v2/src/app.js'))
run('node', '--check', str(ROOT / 'server/app.js'))
run('npm', 'test')
run(sys.executable, '-m', 'unittest', 'tests/test_platform.py', 'tests/test_release_security.py', '-v')
print('PASS unit tests')

for example in sorted((ROOT / 'examples').glob('*.json')):
    payload = json.loads(example.read_text(encoding='utf-8'))
    if payload.get('format') == 'hexmap-workspace':
        continue
    assert payload.get('$schema') == '../schemas/hexmap.schema.json', f'{example.name}: missing relative $schema'
    run(sys.executable, str(ROOT / 'hexmap_cli.py'), 'validate', str(example))
    run(sys.executable, str(ROOT / 'hexmap_cli.py'), 'audit', str(example))
print('PASS JSON Schema and structural audits')

skill_expectations = {
    'build-hexmap': ['references/schema-reference.md', 'references/modeling-guide.md', 'scripts/new_map.py', 'scripts/validate_map.py'],
    'compose-hexmap': ['references/layout-grammar.md', 'references/routing-guide.md', 'scripts/layout_map.py', 'scripts/reset_routes.py'],
    'audit-hexmap': ['references/quality-gates.md', 'references/roast-checklist.md', 'scripts/audit_map.py', 'scripts/quick_validate.py'],
    'orchestrate-hexmap': ['references/handoff-contract.md', 'references/collaboration-handoff.md', 'scripts/run_pipeline.py'],
    'collaborate-hexmap': ['references/tool-contract.md', 'references/visual-composition.md'],
}
for skill_name, children in skill_expectations.items():
    skill_root = ROOT / 'skills' / skill_name
    require([str((skill_root / 'SKILL.md').relative_to(ROOT)), *[str((skill_root / child).relative_to(ROOT)) for child in children]])
    for script in (skill_root / 'scripts').glob('*.py'):
        py_compile.compile(str(script), doraise=True)
print('PASS Agent Skills structure')

with tempfile.TemporaryDirectory() as temp:
    temp_root = Path(temp)
    site = temp_root / 'site'
    run(sys.executable, '-m', 'pip', 'install', '--no-deps', '--target', str(site), str(ROOT), cwd=temp_root)
    env = {**os.environ, 'PYTHONPATH': str(site)}
    subprocess.run([sys.executable, '-m', 'hexmap_cli', 'doctor', '--json'], cwd=temp_root, env=env, check=True)
    rendered = temp_root / 'installed-preview.html'
    subprocess.run([sys.executable, '-m', 'hexmap_cli', 'render', str(ROOT / 'examples/workspace'), '-o', str(rendered), '--json'], cwd=temp_root, env=env, check=True)
    assert rendered.stat().st_size > 100_000
print('PASS clean package installation')

run(sys.executable, str(ROOT / 'certify_harnesses.py'))
print('PASS MCP and harness protocol certification')

run(sys.executable, str(ROOT / 'build_inline.py'))
inline = (ROOT / 'preview-inline.html').read_text(encoding='utf-8')
assert '<script type="module" src="./app.js"></script>' not in inline
assert '<style>' in inline and 'HexMapStudio' in inline
print('PASS V2 standalone build')

if os.environ.get('HEXMAP_RUN_BROWSER') == '1':
    run(sys.executable, str(ROOT / 'scripts/v2_browser_smoke.py'))
    print('PASS V2 browser smoke')

html = (ROOT / 'index.html').read_text(encoding='utf-8')
app = (ROOT / 'ui-v2/src/app.js').read_text(encoding='utf-8')
schema = json.loads((ROOT / 'schemas/hexmap.schema.json').read_text(encoding='utf-8'))
for expected_text in ['id="app"', 'HexMap Studio', 'Atlas de conhecimento']:
    assert expected_text in html
for expected_text in ['renderMap', 'openReader', 'setProjection', 'openProject', 'HexMapStudio']:
    assert expected_text in app
assert schema['$schema'] == 'https://json-schema.org/draft/2020-12/schema'
print('PASS V2 feature gates')
print('PASS')
