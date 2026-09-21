#!/usr/bin/env python3
from __future__ import annotations

from pathlib import Path
import json
import os
import py_compile
import re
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
    'index.html', 'preview-inline.html', 'styles.css', 'app.js', 'data.js', 'hex.js', 'renderers/three-view.js', 'three-view.bundle.js', 'three-view.inline.js',
    'router.js', 'markdown.js', 'frontmatter.js', 'workspace.js', 'README.md', 'WORKSPACE.md', 'ARCHITECTURE.md', 'ROUTING.md',
    'LLM_INTEGRATION.md', 'VALIDATION.md', 'package.json',
    'SECURITY.md', 'CONTRIBUTING.md', 'CODE_OF_CONDUCT.md', 'CHANGELOG.md', 'MANIFEST.in',
    'docs/INSTALLATION.md', 'docs/PRIVACY.md', 'docs/BROWSER-COMPATIBILITY.md', 'docs/RELEASE.md',
    'docs/PLATFORM-HARDENING-REQUIREMENTS.md', 'scripts/build_release.py', 'scripts/check_release.py', 'scripts/check_docs.py',
    'contracts/README.md', 'deploy/README.md', 'previews/README.md', 'qa/README.md', 'scripts/README.md',
    'server/README.md', 'skills/README.md', 'tests/README.md', 'ui-v2/README.md', 'docs/history/README.md',
    'docs/history/AUDIT-LOOP-V9.md', 'docs/history/LOCAL-FIRST-IMPLEMENTATION-PLAN.md',
    'docs/history/RESOLVED-BACKLOG-2026-09-05.md',
    'server.py', 'start.sh', 'start.command', 'build_inline.py', 'browser_smoke.py',
    'hexmap_cli.py', 'schemas/hexmap.schema.json',
    'hexmap_platform.py', 'hexmap_mcp.py', 'pyproject.toml', 'LICENSE',
    'schemas/project.schema.json', 'schemas/bundle.schema.json', 'schemas/operation-result.schema.json',
    'contracts/CONTRACT.md', 'contracts/ERRORS.md', 'UNIVERSAL-AGENT-PLATFORM.md',
    'examples/organizational-system.json', 'examples/minimal-map.json', 'examples/axes-map.json',
])
print('PASS package structure')

run(sys.executable, str(ROOT / 'scripts/check_docs.py'))

for script in ['app.js', 'data.js', 'hex.js', 'router.js', 'markdown.js', 'frontmatter.js', 'workspace.js', 'renderers/three-view.js']:
    run('node', '--check', str(ROOT / script))
print('PASS JavaScript syntax')

for script in ['hexmap_cli.py', 'hexmap_platform.py', 'hexmap_mcp.py', 'certify_harnesses.py', 'build_inline.py', 'browser_smoke.py', 'server.py', 'scripts/build_release.py', 'scripts/check_release.py', 'scripts/check_docs.py']:
    py_compile.compile(str(ROOT / script), doraise=True)
if (ROOT / 'hexmap_export.py').exists():
    py_compile.compile(str(ROOT / 'hexmap_export.py'), doraise=True)
print('PASS Python compilation')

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
    skill_md = skill_root / 'SKILL.md'
    require([str(skill_md.relative_to(ROOT)), *[str((skill_root / child).relative_to(ROOT)) for child in children]])
    text = skill_md.read_text(encoding='utf-8')
    frontmatter = re.match(r'^---\n(.*?)\n---\n', text, flags=re.S)
    assert frontmatter, f'{skill_name}: invalid YAML frontmatter'
    lines = [line for line in frontmatter.group(1).splitlines() if line.strip()]
    keys = [line.split(':', 1)[0].strip() for line in lines]
    assert keys == ['name', 'description'], f'{skill_name}: expected only name and description, got {keys}'
    assert f'name: {skill_name}' in frontmatter.group(1)
    assert len(text.splitlines()) < 120, f'{skill_name}: SKILL.md should remain concise'
    for script in (skill_root / 'scripts').glob('*.py'):
        py_compile.compile(str(script), doraise=True)
print('PASS Agent Skills structure')

with tempfile.TemporaryDirectory() as temp:
    temp_root = Path(temp)
    new_map = temp_root / 'new.json'
    laid_out = temp_root / 'layout.json'
    routed = temp_root / 'routed.json'
    run(sys.executable, str(ROOT / 'skills/build-hexmap/scripts/new_map.py'), '--title', 'Skill smoke', '-o', str(new_map))
    run(sys.executable, str(ROOT / 'skills/build-hexmap/scripts/validate_map.py'), str(new_map))
    run(sys.executable, str(ROOT / 'skills/compose-hexmap/scripts/layout_map.py'), str(ROOT / 'examples/minimal-map.json'), '--template', 'free', '-o', str(laid_out))
    run(sys.executable, str(ROOT / 'skills/compose-hexmap/scripts/reset_routes.py'), str(laid_out), '-o', str(routed))
    run(sys.executable, str(ROOT / 'skills/audit-hexmap/scripts/quick_validate.py'), str(routed))
print('PASS Agent Skills scripts')

for skill_script in (ROOT / 'skills').glob('*/scripts/*.py'):
    source = skill_script.read_text(encoding='utf-8')
    assert '/Users/' not in source and '.hermes/profiles' not in source and '.codex/' not in source, f'non-portable skill path: {skill_script}'
print('PASS harness-agnostic skill paths')

with tempfile.TemporaryDirectory() as temp:
    temp_root = Path(temp)
    site = temp_root / 'site'
    run(sys.executable, '-m', 'pip', 'install', '--no-deps', '--target', str(site), str(ROOT), cwd=temp_root)
    env = {**os.environ, 'PYTHONPATH': str(site)}
    subprocess.run([sys.executable, '-m', 'hexmap_cli', 'doctor', '--json'], cwd=temp_root, env=env, check=True)
    installed_skills = temp_root / 'installed-skills'
    subprocess.run([
        sys.executable, '-m', 'hexmap_cli', 'skills', 'install',
        '--target', str(installed_skills), '--json',
    ], cwd=temp_root, env=env, check=True)
    installed_names = {path.name for path in installed_skills.iterdir() if (path / 'SKILL.md').exists()}
    assert installed_names == set(skill_expectations), f'installed skills: expected {set(skill_expectations)}, got {installed_names}'
    optional_modules = []
    if (ROOT / 'hexmap_export.py').exists():
        optional_modules.append('hexmap_export')
    if (ROOT / 'migrations').is_dir():
        optional_modules.append('migrations')
    if optional_modules:
        subprocess.run([sys.executable, '-c', f"import {', '.join(optional_modules)}"], cwd=temp_root, env=env, check=True)
    rendered = temp_root / 'installed-preview.html'
    subprocess.run([sys.executable, '-m', 'hexmap_cli', 'render', str(ROOT / 'examples/workspace'), '-o', str(rendered), '--json'], cwd=temp_root, env=env, check=True)
    assert rendered.stat().st_size > 100_000
print('PASS clean package installation')

run(sys.executable, str(ROOT / 'certify_harnesses.py'))
certification = json.loads((ROOT / 'harnesses/certification.json').read_text(encoding='utf-8'))
assert certification['verdict'] == 'PASS' and len(certification['protocol']['tools']) >= 9
print('PASS MCP and harness protocol certification')

run(sys.executable, str(ROOT / 'build_inline.py'))
inline = (ROOT / 'preview-inline.html').read_text(encoding='utf-8')
assert '<script type="module" src="./app.js"></script>' not in inline
assert '<style>' in inline and "'HexMapStudio'" in inline
print('PASS inline standalone build')

browser_report_path = ROOT / 'previews/v2-integration/report.json'
if os.environ.get('HEXMAP_RUN_BROWSER') == '1':
    subprocess.run([sys.executable, str(ROOT / 'scripts/v2_browser_smoke.py')], cwd=ROOT, check=True, timeout=240)
if not browser_report_path.exists():
    raise SystemExit('FAIL missing V2 browser report; run python3 scripts/v2_browser_smoke.py')
core_mtime = max(path.stat().st_mtime for path in [ROOT / 'index.html', ROOT / 'ui-v2/src/app.js', ROOT / 'ui-v2/src/style.css', ROOT / 'ui-v2/src/compat.js', ROOT / 'ui-v2/src/webgl.js'])
if browser_report_path.stat().st_mtime < core_mtime:
    raise SystemExit('FAIL V2 browser report is stale; run python3 scripts/v2_browser_smoke.py')
report = json.loads(browser_report_path.read_text(encoding='utf-8'))
expected = {
    'version': '0.10.2',
    'brand': 'hexmap STUDIO',
    'canonical_schema': '1.0.0',
    'nodes_2d': 48,
    'clusters_2d': 6,
    'relations_2d': 6,
    'toolbelt': True,
    'reader_before': 0,
    'projection_3d': True,
    'webgl_canvas': True,
    'camera_controls': True,
    'reader_title': 'Autonomia',
    'reader_context': True,
    'export_is_canonical': True,
    'set_map_roundtrip': True,
    'mobile_no_horizontal_overflow': True,
    'mobile_toolbelt': True,
    'errors': [],
}
for key, value in expected.items():
    assert report.get(key) == value, f'browser report {key}: expected {value!r}, got {report.get(key)!r}'
print('PASS V2 browser smoke')

preview_names = ['desktop-2d.png', 'desktop-3d.png', 'reader.png', 'mobile.png']
preview_root = ROOT / 'previews' / 'v2-integration'
missing_previews = [name for name in preview_names if not (preview_root / name).exists()]
if missing_previews:
    raise SystemExit(f'FAIL missing previews: {missing_previews}')
for name in preview_names:
    assert (preview_root / name).stat().st_size > 10_000, f'preview too small: {name}'
print('PASS V2 preview evidence')

html = (ROOT / 'index.html').read_text(encoding='utf-8')
app = (ROOT / 'ui-v2/src/app.js').read_text(encoding='utf-8')
styles = (ROOT / 'ui-v2/src/style.css').read_text(encoding='utf-8')
compat = (ROOT / 'ui-v2/src/compat.js').read_text(encoding='utf-8')
schema = json.loads((ROOT / 'schemas/hexmap.schema.json').read_text(encoding='utf-8'))
for expected_text in ['id="app"', 'HexMap Studio', 'Atlas de conhecimento']:
    assert expected_text in html
for expected_text in ['renderMap', 'openReader', 'setProjection', 'openProject', 'HexMapStudio', 'canonicalToV2', 'v2ToCanonical']:
    assert expected_text in app
for expected_text in ['canonicalToV2', 'v2ToCanonical', 'canonicalProjectFiles', 'PUBLIC_VERSION']:
    assert expected_text in compat
for expected_text in ['.toolbelt', '.reader-dialog', '.camera-controls', '.map-svg', '.inspector']:
    assert expected_text in styles
assert schema['$schema'] == 'https://json-schema.org/draft/2020-12/schema'
print('PASS feature gates')

workspace_example = ROOT / 'examples' / 'workspace'
assert (workspace_example / 'hexmap.yaml').exists()
assert len(list((workspace_example / 'notas').glob('*.md'))) >= 2
assert (workspace_example / '.hexmap' / 'map.json').exists()
bundle = json.loads((ROOT / 'examples' / 'workspace-bundle.json').read_text(encoding='utf-8'))
assert bundle.get('format') == 'hexmap-workspace' and bundle.get('files')
print('PASS local-first workspace fixtures')
print('PASS')
