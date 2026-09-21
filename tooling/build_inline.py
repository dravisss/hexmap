from pathlib import Path
import subprocess

root = Path(__file__).resolve().parents[1]
subprocess.run(['node', str(root / "apps" / "studio" / "scripts" / "build.mjs")], cwd=root, check=True)
print('built artifacts/web/editor.html from the HexMap Studio frontend')
