from pathlib import Path
import subprocess

root = Path(__file__).resolve().parent
subprocess.run(['node', str(root / 'ui-v2' / 'scripts' / 'build.mjs')], cwd=root, check=True)
print('built index.html and preview-inline.html from the HexMap Studio V2 frontend')
