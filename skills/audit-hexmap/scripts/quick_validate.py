#!/usr/bin/env python3
from pathlib import Path
import subprocess
import sys
ROOT = Path(__file__).resolve().parents[3]
map_path = sys.argv[1] if len(sys.argv) > 1 else None
if not map_path:
    raise SystemExit('usage: quick_validate.py MAP.json')
for command in (['validate', map_path], ['audit', map_path]):
    code = subprocess.call([sys.executable, str(ROOT / 'hexmap_cli.py'), *command])
    if code:
        raise SystemExit(code)
print('PASS HexaMap quick validation')
