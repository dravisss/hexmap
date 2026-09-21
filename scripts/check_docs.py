#!/usr/bin/env python3
"""Check repository documentation entrypoints and relative Markdown links."""
from __future__ import annotations

import re
import subprocess
from pathlib import Path
from urllib.parse import unquote

ROOT = Path(__file__).resolve().parents[1]
REQUIRED_INDEXES = (
    "docs/README.md",
    "docs/history/README.md",
    "contracts/README.md",
    "deploy/README.md",
    "previews/README.md",
    "qa/README.md",
    "scripts/README.md",
    "server/README.md",
    "skills/README.md",
    "tests/README.md",
    "ui-v2/README.md",
)
LINK = re.compile(r"!?\[[^\]]*\]\(([^)]+)\)")
EXTERNAL_SCHEMES = (
    "http://", "https://", "mailto:", "data:", "plugin:",
    "chatgpt-conversation:", "codex:",
)


def markdown_files() -> list[Path]:
    result = subprocess.run(
        ["git", "ls-files", "*.md"],
        cwd=ROOT,
        check=True,
        capture_output=True,
        text=True,
    )
    files = {ROOT / line for line in result.stdout.splitlines() if line}
    files.update(ROOT / relative for relative in REQUIRED_INDEXES)
    return sorted(files)


def link_target(raw: str) -> str:
    value = raw.strip()
    if value.startswith("<") and ">" in value:
        value = value[1:value.index(">")]
    else:
        value = value.split(maxsplit=1)[0]
    return unquote(value).split("#", 1)[0].split("?", 1)[0]


def links_outside_code(path: Path):
    fenced = False
    for number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
        stripped = line.lstrip()
        if stripped.startswith("```") or stripped.startswith("~~~"):
            fenced = not fenced
            continue
        if fenced:
            continue
        for match in LINK.finditer(line):
            yield number, match.group(1)


def main() -> int:
    missing_indexes = [relative for relative in REQUIRED_INDEXES if not (ROOT / relative).is_file()]
    problems = [f"missing directory index: {relative}" for relative in missing_indexes]
    files = markdown_files()
    for source in files:
        if not source.is_file():
            problems.append(f"missing documentation file: {source.relative_to(ROOT)}")
            continue
        for line, raw in links_outside_code(source):
            target = link_target(raw)
            if not target or target.startswith("#") or target.startswith(EXTERNAL_SCHEMES):
                continue
            resolved = (ROOT / target.lstrip("/")) if target.startswith("/") else (source.parent / target)
            if not resolved.resolve().exists():
                problems.append(f"{source.relative_to(ROOT)}:{line}: broken link {raw}")
    if problems:
        raise SystemExit("FAIL documentation\n" + "\n".join(f"- {problem}" for problem in problems))
    print(f"PASS documentation navigation ({len(files)} Markdown files)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
