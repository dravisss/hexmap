#!/usr/bin/env python3
"""Validate the clean HexMap repository layout and its runnable surfaces."""
from __future__ import annotations

import os
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PYTHON_ENV = {**os.environ, "PYTHONPATH": str(ROOT / "local") + (os.pathsep + os.environ["PYTHONPATH"] if os.environ.get("PYTHONPATH") else "")}


def run(*command: str, env: dict[str, str] | None = None) -> None:
    subprocess.run(command, cwd=ROOT, env=env or PYTHON_ENV, check=True)


def require(*relative: str) -> None:
    missing = [path for path in relative if not (ROOT / path).exists()]
    if missing:
        raise SystemExit(f"missing repository paths: {missing}")


def main() -> int:
    require(
        "apps/studio/src/app.js", "apps/landing/main.js", "collaboration/app.js",
        "local/hexmap/cli.py", "local/hexmap/mcp.py", "shared/schemas/hexmap.schema.json",
        "shared/contracts/CONTRACT.md", "agents/skills", "tooling/build_release.py", "ops/hexmap.service",
    )
    run(sys.executable, "tooling/check_docs.py")
    run(sys.executable, "-m", "compileall", "-q", "local", "tooling")
    run("node", "--check", "apps/studio/src/app.js")
    run("node", "--check", "collaboration/app.js")
    run("npm", "run", "build:web")
    run("npm", "test")
    run(sys.executable, "-m", "unittest", "tests/test_platform.py", "tests/test_release_security.py", "-v")
    print("PASS clean repository layout and runtime checks")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
