"""Portable HexMap operations shared by the CLI and MCP adapter."""
from __future__ import annotations

import copy
import base64
import datetime as dt
import json
import math
import mimetypes
import os
import shutil
import sys
import tempfile
from pathlib import Path
from typing import Any, Iterable

import yaml

VERSION = "10.1.0"
SCHEMA_VERSION = "1.0.0"
WORKSPACE_VERSION = "1.0.0"
MANIFEST_PATH = Path(".hexmap/map.json")
PROJECT_PATH = Path("hexmap.yaml")
RESERVED = {"id", "title", "summary", "cluster", "tags", "visual", "hexmap"}
PALETTE = ["#bf7448", "#6f85ac", "#5f9887", "#a18e37", "#8f78a8", "#5f9bad", "#af6678", "#7a8b5f"]
PRESETS = {
    "editorial": {"density": "medium", "relationEmphasis": "high", "annotationStyle": "editorial", "cellContent": "title"},
    "research": {"density": "medium", "relationEmphasis": "medium", "annotationStyle": "note", "cellContent": "title-status"},
    "ecosystem": {"density": "loose", "relationEmphasis": "high", "annotationStyle": "editorial", "cellContent": "title"},
    "causal": {"density": "loose", "relationEmphasis": "maximum", "annotationStyle": "label", "cellContent": "title"},
    "actors": {"density": "medium", "relationEmphasis": "medium", "annotationStyle": "note", "cellContent": "title"},
    "process": {"density": "compact", "relationEmphasis": "high", "annotationStyle": "label", "cellContent": "title"},
    "roadmap": {"density": "medium", "relationEmphasis": "medium", "annotationStyle": "editorial", "cellContent": "title-status"},
    "comparison": {"density": "medium", "relationEmphasis": "low", "annotationStyle": "editorial", "cellContent": "title"},
    "technical": {"density": "compact", "relationEmphasis": "high", "annotationStyle": "label", "cellContent": "title"},
    "minimal": {"density": "loose", "relationEmphasis": "low", "annotationStyle": "editorial", "cellContent": "title"},
}


class HexMapError(RuntimeError):
    def __init__(self, code: str, message: str, details: Any = None):
        super().__init__(message)
        self.code, self.details = code, details


def project_root() -> Path:
    env = os.environ.get("HEXMAP_HOME")
    candidates = [Path(env)] if env else []
    module_root = Path(__file__).resolve().parent
    candidates += [module_root, module_root / "share/hexmap-studio", Path(sys.prefix) / "share/hexmap-studio", Path.cwd()]
    for candidate in candidates:
        for path in [candidate, *candidate.parents]:
            if (path / "schemas/hexmap.schema.json").exists() and ((path / "preview-inline.html").exists() or (path / "web/preview-inline.html").exists()):
                return path
    raise HexMapError("HEXMAP_WORKSPACE_INVALID", "HexMap runtime not found; install the package or set HEXMAP_HOME")


def envelope(operation: str, *, data: Any = None, artifacts: Iterable[Path | str] = (), diagnostics: list[dict[str, Any]] | None = None) -> dict[str, Any]:
    return {"ok": True, "operation": operation, "version": VERSION, "artifacts": [str(item) for item in artifacts], "diagnostics": diagnostics or [], "data": data}


def atomic_text(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, temp_name = tempfile.mkstemp(prefix=f".{path.name}.", dir=path.parent)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            handle.write(text)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(temp_name, path)
    finally:
        if os.path.exists(temp_name):
            os.unlink(temp_name)


def atomic_json(path: Path, value: Any) -> None:
    atomic_text(path, json.dumps(value, ensure_ascii=False, indent=2) + "\n")


def slugify(value: str) -> str:
    import re
    from unicodedata import normalize
    value = normalize("NFD", value).encode("ascii", "ignore").decode().lower().strip()
    return re.sub(r"[^a-z0-9]+", "-", value).strip("-") or "item"


def split_markdown(text: str) -> tuple[dict[str, Any], str]:
    if not text.startswith("---"):
        return {}, text.strip()
    parts = text.split("---", 2)
    if len(parts) < 3:
        raise HexMapError("HEXMAP_INPUT_INVALID", "Unclosed YAML frontmatter")
    try:
        metadata = yaml.safe_load(parts[1]) or {}
    except yaml.YAMLError as exc:
        raise HexMapError("HEXMAP_INPUT_INVALID", f"Invalid YAML frontmatter: {exc}") from exc
    if not isinstance(metadata, dict):
        raise HexMapError("HEXMAP_INPUT_INVALID", "Frontmatter must be a YAML mapping")
    return metadata, parts[2].strip()


def parse_note(path: Path, root: Path) -> dict[str, Any]:
    metadata, body = split_markdown(path.read_text(encoding="utf-8"))
    relative = path.relative_to(root).as_posix()
    heading = next((line[2:].strip() for line in body.splitlines() if line.startswith("# ")), None)
    note_id = str(metadata.get("id") or slugify(relative.removesuffix(".md")))
    tags = metadata.get("tags", [])
    if not isinstance(tags, list): tags = [tags]
    return {
        "id": note_id, "title": str(metadata.get("title") or heading or path.stem),
        "summary": str(metadata.get("summary") or ""), "cluster": str(metadata["cluster"]) if metadata.get("cluster") else None,
        "tags": [str(item) for item in tags], "visual": metadata.get("visual") if isinstance(metadata.get("visual"), dict) else None,
        "fields": {key: value for key, value in metadata.items() if key not in RESERVED},
        "bodyMarkdown": body, "sourcePath": relative, "originalFrontmatter": metadata,
    }


def default_layout() -> dict[str, Any]:
    return {"type": "free", "viewport": {"x": 0, "y": 0, "zoom": 1}, "axes": {"xLabel": "Eixo X", "xMin": 0, "xMax": 10, "yLabel": "Eixo Y", "yMin": 0, "yMax": 100, "frame": {"x": 250, "y": 170, "width": 1700, "height": 980}}}


def default_visual() -> dict[str, Any]:
    return {"mode": "text", "image": {"src": "", "fit": "cover", "position": "50% 50%", "overlay": .38}}


def infer_fields(notes: list[dict[str, Any]]) -> list[dict[str, Any]]:
    seen: dict[str, list[Any]] = {}
    for note in notes:
        for key, value in note["fields"].items(): seen.setdefault(key, []).append(value)
    output = []
    for key, values in seen.items():
        sample = next((item for item in values if item is not None), "")
        kind = "boolean" if isinstance(sample, bool) else "number" if isinstance(sample, (int, float)) else "multi-select" if isinstance(sample, list) else "text"
        output.append({"key": slugify(key), "label": key.replace("-", " ").replace("_", " ").title(), "type": kind})
    return output


def load_workspace(directory: Path | str) -> tuple[dict[str, Any], dict[str, Any]]:
    root = Path(directory).resolve()
    if not root.is_dir(): raise HexMapError("HEXMAP_WORKSPACE_INVALID", f"Not a directory: {root}")
    project: dict[str, Any] = {}
    if (root / PROJECT_PATH).exists():
        try: project = yaml.safe_load((root / PROJECT_PATH).read_text(encoding="utf-8")) or {}
        except yaml.YAMLError as exc: raise HexMapError("HEXMAP_INPUT_INVALID", f"Invalid hexmap.yaml: {exc}") from exc
    manifest: dict[str, Any] = {}
    if (root / MANIFEST_PATH).exists():
        try: manifest = json.loads((root / MANIFEST_PATH).read_text(encoding="utf-8"))
        except json.JSONDecodeError as exc: raise HexMapError("HEXMAP_INPUT_INVALID", f"Invalid manifest: {exc}") from exc
    paths = sorted(path for path in root.rglob("*.md") if ".hexmap" not in path.parts and ".git" not in path.parts)
    notes = [parse_note(path, root) for path in paths]
    duplicate_ids = sorted({note["id"] for note in notes if sum(other["id"] == note["id"] for other in notes) > 1})
    if duplicate_ids: raise HexMapError("HEXMAP_DUPLICATE_ID", f"Duplicate note IDs: {', '.join(duplicate_ids)}")
    saved = {item.get("id"): item for item in manifest.get("hexagons", [])}
    cluster_ids = list(dict.fromkeys(note["cluster"] for note in notes if note["cluster"]))
    old_clusters = {item.get("id"): item for item in manifest.get("clusters", [])}
    clusters = []
    for index, cluster_id in enumerate(cluster_ids):
        clusters.append({"id": cluster_id, "title": old_clusters.get(cluster_id, {}).get("title", cluster_id.replace("-", " ").title()), "description": old_clusters.get(cluster_id, {}).get("description", ""), "bodyMarkdown": old_clusters.get(cluster_id, {}).get("bodyMarkdown", ""), "tags": old_clusters.get(cluster_id, {}).get("tags", []), "fields": old_clusters.get(cluster_id, {}).get("fields", {}), "color": old_clusters.get(cluster_id, {}).get("color", PALETTE[index % len(PALETTE)]), "label": old_clusters.get(cluster_id, {}).get("label", {"mode": "auto", "offsetX": 0, "offsetY": 0})})
    hexagons = []
    occupied: set[tuple[int, int]] = set()
    for index, note in enumerate(notes):
        previous = saved.get(note["id"], {})
        q, r = previous.get("q", index), previous.get("r", 0)
        while (int(q), int(r)) in occupied: q = int(q) + 1
        occupied.add((int(q), int(r)))
        visual = default_visual(); visual.update(previous.get("visual", {})); visual.update(note["visual"] or {})
        hexagons.append({"id": note["id"], "title": note["title"], "summary": note["summary"], "description": note["summary"], "bodyMarkdown": note["bodyMarkdown"], "tags": note["tags"], "fields": note["fields"], "visual": visual, "q": int(q), "r": int(r), "clusterId": note["cluster"] or previous.get("clusterId"), "axisPosition": previous.get("axisPosition"), "sourcePath": note["sourcePath"]})
    now = dt.datetime.now(dt.timezone.utc).isoformat()
    result = {"$schema": "./schemas/hexmap.schema.json", "schemaVersion": manifest.get("schemaVersion", SCHEMA_VERSION), "workspaceVersion": WORKSPACE_VERSION, "id": project.get("id", manifest.get("id", slugify(root.name))), "title": project.get("title", manifest.get("title", root.name)), "description": project.get("description", manifest.get("description", "")), "createdAt": manifest.get("createdAt", now), "updatedAt": now, "layout": manifest.get("layout", default_layout()), "fieldDefinitions": manifest.get("fieldDefinitions") or infer_fields(notes), "styleRules": manifest.get("styleRules", {"colorByField": None, "colorMap": {}}), "hexagons": hexagons, "clusters": clusters, "relations": [rel for rel in manifest.get("relations", []) if rel.get("source") in cluster_ids and rel.get("target") in cluster_ids], "annotations": manifest.get("annotations", []), "nextEntity": len(hexagons)+1, "nextCluster": len(clusters)+1, "nextRelation": len(manifest.get("relations", []))+1, "nextAnnotation": len(manifest.get("annotations", []))+1, "paletteCursor": len(clusters)}
    diagnostics = [{"severity": "warning", "code": "HEXMAP_SOURCE_MISSING", "message": f"Source missing for {item.get('id')}"} for item in manifest.get("hexagons", []) if item.get("id") not in {n["id"] for n in notes}]
    return result, {"root": root, "project": project, "manifest": manifest, "notes": notes, "diagnostics": diagnostics}


def layout_manifest(map_data: dict[str, Any]) -> dict[str, Any]:
    return {key: copy.deepcopy(map_data[key]) for key in ("workspaceVersion", "schemaVersion", "id", "title", "description", "createdAt", "updatedAt", "layout", "fieldDefinitions", "styleRules", "clusters", "relations", "annotations") if key in map_data} | {"hexagons": [{key: copy.deepcopy(item.get(key)) for key in ("id", "sourcePath", "q", "r", "clusterId", "axisPosition", "visual")} for item in map_data["hexagons"]]}


def serialize_note(item: dict[str, Any]) -> str:
    metadata = copy.deepcopy(item.get("fields", {})); metadata["id"] = item["id"]; metadata["title"] = item["title"]
    if item.get("summary"): metadata["summary"] = item["summary"]
    if item.get("clusterId"): metadata["cluster"] = item["clusterId"]
    if item.get("tags"): metadata["tags"] = item["tags"]
    visual = item.get("visual", {})
    if visual.get("mode") != "text" or visual.get("image", {}).get("src"): metadata["visual"] = visual
    return "---\n" + yaml.safe_dump(metadata, allow_unicode=True, sort_keys=False).strip() + "\n---\n\n" + item.get("bodyMarkdown", "").strip() + "\n"


def save_workspace(directory: Path | str, map_data: dict[str, Any], *, dry_run: bool = False) -> list[Path]:
    root = Path(directory).resolve(); artifacts = [root / MANIFEST_PATH, root / PROJECT_PATH]
    project = {"version": WORKSPACE_VERSION, "id": map_data["id"], "title": map_data["title"], "description": map_data.get("description", ""), "notes": ["**/*.md"], "manifest": MANIFEST_PATH.as_posix(), "preset": map_data.get("styleRules", {}).get("preset", "editorial")}
    if not dry_run:
        atomic_json(root / MANIFEST_PATH, layout_manifest(map_data))
        atomic_text(root / PROJECT_PATH, yaml.safe_dump(project, allow_unicode=True, sort_keys=False))
    for item in map_data.get("hexagons", []):
        relative = Path(item.get("sourcePath") or f"notas/{slugify(item['title'])}.md"); item["sourcePath"] = relative.as_posix(); target = (root / relative).resolve()
        if root not in target.parents: raise HexMapError("HEXMAP_INPUT_INVALID", f"Unsafe source path: {relative}")
        artifacts.append(target)
        if not dry_run: atomic_text(target, serialize_note(item))
    return artifacts


def init_workspace(directory: Path | str, title: str, *, dry_run: bool = False) -> list[Path]:
    root = Path(directory).resolve()
    if root.exists() and any(root.iterdir()): raise HexMapError("HEXMAP_OPERATION_FAILED", f"Workspace directory is not empty: {root}")
    map_data = {"$schema": "./schemas/hexmap.schema.json", "schemaVersion": SCHEMA_VERSION, "workspaceVersion": WORKSPACE_VERSION, "id": slugify(title), "title": title, "description": "", "createdAt": dt.datetime.now(dt.timezone.utc).isoformat(), "updatedAt": dt.datetime.now(dt.timezone.utc).isoformat(), "layout": default_layout(), "fieldDefinitions": [], "styleRules": {"colorByField": None, "colorMap": {}, "preset": "editorial", "presetConfig": PRESETS["editorial"]}, "hexagons": [], "clusters": [], "relations": [], "annotations": [], "nextEntity": 1, "nextCluster": 1, "nextRelation": 1, "nextAnnotation": 1, "paletteCursor": 0}
    if not dry_run: root.mkdir(parents=True, exist_ok=True)
    return save_workspace(root, map_data, dry_run=dry_run)


def hex_disk(radius: int) -> list[tuple[int, int]]:
    cells = [(q, r) for q in range(-radius, radius+1) for r in range(-radius, radius+1) if max(abs(q), abs(r), abs(-q-r)) <= radius]
    return sorted(cells, key=lambda cell: (max(abs(cell[0]), abs(cell[1]), abs(-cell[0]-cell[1])), math.atan2(cell[1], cell[0]), cell))


def scalable_compose(map_data: dict[str, Any], preset: str = "editorial", seed: int = 0) -> dict[str, Any]:
    if preset not in PRESETS: raise HexMapError("HEXMAP_INPUT_INVALID", f"Unknown preset: {preset}")
    result = copy.deepcopy(map_data); groups: list[tuple[str | None, list[dict[str, Any]]]] = []
    for cluster in result.get("clusters", []): groups.append((cluster["id"], [item for item in result["hexagons"] if item.get("clusterId") == cluster["id"]]))
    ungrouped = [item for item in result["hexagons"] if not item.get("clusterId")]
    if ungrouped: groups.append((None, ungrouped))
    radii = [max(1, math.ceil((math.sqrt(max(1, len(items))*12-3)-3)/6)) for _, items in groups]
    columns = max(1, math.ceil(math.sqrt(len(groups))))
    max_radius = max(radii, default=1); spacing = max_radius * 2 + 3
    for index, ((_, items), radius) in enumerate(zip(groups, radii)):
        row, col = divmod(index, columns); center_r = (row - (math.ceil(len(groups)/columns)-1)/2) * spacing; center_q = (col - (columns-1)/2) * spacing - center_r / 2
        cells = hex_disk(radius)
        for item, (dq, dr) in zip(sorted(items, key=lambda value: value["id"]), cells): item["q"], item["r"] = round(center_q)+dq, round(center_r)+dr
    result["layout"]["type"] = "free"; result["layout"]["viewport"] = {"x": 0, "y": 0, "zoom": 1}
    result.setdefault("styleRules", {})["preset"] = preset; result["styleRules"]["presetConfig"] = PRESETS[preset]
    for relation in result.get("relations", []): relation["routing"] = {"mode": "auto", "offset": {"along": 0, "perpendicular": .2}}
    return result


def semantic_lod(map_data: dict[str, Any], scale: float) -> str:
    if scale < .48: return "overview"
    if scale < .72: return "medium"
    return "detail"


def render_project(map_data: dict[str, Any], output: Path | str, asset_root: Path | str | None = None) -> Path:
    rendered_map = copy.deepcopy(map_data)
    if asset_root:
        root = Path(asset_root).resolve()
        for item in rendered_map.get("hexagons", []):
            src = item.get("visual", {}).get("image", {}).get("src", "")
            if src and not src.startswith(("data:", "http://", "https://")):
                asset = (root / src).resolve()
                if not asset.is_file():
                    fallback = (project_root() / src).resolve()
                    if fallback.is_file(): asset = fallback
                runtime = project_root()
                if asset.is_file() and (root in asset.parents or runtime in asset.parents):
                    mime = mimetypes.guess_type(asset.name)[0] or "application/octet-stream"
                    item["visual"]["image"]["src"] = f"data:{mime};base64,{base64.b64encode(asset.read_bytes()).decode()}"
    runtime = project_root(); template_path = runtime / "preview-inline.html"
    if not template_path.exists(): template_path = runtime / "web/preview-inline.html"
    template = template_path.read_text(encoding="utf-8")
    payload = json.dumps(rendered_map, ensure_ascii=False).replace("</", "<\\/")
    bootstrap = f'<script>window.addEventListener("load",()=>HexMapStudio.setMap({payload}));</script>'
    rendered = template.replace("</body>", bootstrap + "</body>")
    target = Path(output).resolve(); atomic_text(target, rendered); return target


def screenshot_project(html_path: Path | str, output_dir: Path | str, viewports: Iterable[str] = ("desktop", "tablet", "mobile")) -> list[Path]:
    try: from playwright.sync_api import sync_playwright
    except ImportError as exc: raise HexMapError("HEXMAP_DEPENDENCY_MISSING", "Install hexmap-studio[visual]") from exc
    sizes = {"desktop": (1440, 900), "tablet": (1024, 768), "mobile": (390, 844)}
    targets = []; out = Path(output_dir).resolve(); out.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as playwright:
        candidates = [Path("/usr/bin/chromium"), Path("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"), Path("/Applications/Chromium.app/Contents/MacOS/Chromium")]
        executable = next((str(path) for path in candidates if path.exists()), None)
        browser = playwright.chromium.launch(headless=True, executable_path=executable, args=["--no-sandbox"])
        for name in viewports:
            if name not in sizes: raise HexMapError("HEXMAP_INPUT_INVALID", f"Unknown viewport: {name}")
            width, height = sizes[name]; page = browser.new_page(viewport={"width": width, "height": height}); errors: list[str] = []
            page.on("console", lambda message, state=name: errors.append(f"{state}:console:{message.text}") if message.type == "error" else None)
            page.on("pageerror", lambda error, state=name: errors.append(f"{state}:page:{error}"))
            page.on("response", lambda response, state=name: errors.append(f"{state}:http:{response.status}:{response.url}") if response.status >= 400 else None)
            page.goto(Path(html_path).resolve().as_uri(), wait_until="load"); page.wait_for_timeout(300)
            target = out / f"{name}-{width}x{height}.png"; page.screenshot(path=str(target), animations="disabled"); targets.append(target); page.close()
            if errors: browser.close(); raise HexMapError("HEXMAP_RENDER_FAILED", "Browser errors during capture", errors)
        browser.close()
    return targets


def audit_map(map_data: dict[str, Any]) -> dict[str, Any]:
    ids: dict[str, set[str]] = {}; diagnostics: list[dict[str, Any]] = []
    for kind in ("hexagons", "clusters", "relations", "annotations"):
        values = [str(item.get("id", "")) for item in map_data.get(kind, [])]; ids[kind] = set(values)
        for value in set(values):
            if values.count(value) > 1: diagnostics.append({"severity": "error", "code": "HEXMAP_DUPLICATE_ID", "message": f"Duplicate {kind} ID: {value}"})
    occupied: dict[tuple[int, int], list[str]] = {}
    for item in map_data.get("hexagons", []): occupied.setdefault((item.get("q", 0), item.get("r", 0)), []).append(item.get("id", ""))
    for cell, values in occupied.items():
        if len(values) > 1: diagnostics.append({"severity": "error", "code": "HEXMAP_LAYOUT_OVERLAP", "message": f"Overlap at {cell}: {', '.join(values)}"})
    cluster_ids = ids.get("clusters", set())
    for relation in map_data.get("relations", []):
        if relation.get("source") not in cluster_ids or relation.get("target") not in cluster_ids: diagnostics.append({"severity": "error", "code": "HEXMAP_RELATION_ORPHAN", "message": f"Orphan relation: {relation.get('id')}"})
    count = len(map_data.get("hexagons", [])); overview_risk = count > 120
    if overview_risk: diagnostics.append({"severity": "warning", "code": "HEXMAP_LOD_RECOMMENDED", "message": f"Large map ({count} cells) requires semantic LOD"})
    return {"verdict": "REJECT" if any(item["severity"] == "error" for item in diagnostics) else "ACCEPT_WITH_GAPS" if diagnostics else "PASS", "metrics": {"hexagons": count, "clusters": len(cluster_ids), "occupiedCells": len(occupied), "preset": map_data.get("styleRules", {}).get("preset")}, "diagnostics": diagnostics}


def export_bundle(directory: Path | str, output: Path | str) -> Path:
    root = Path(directory).resolve(); files = {}
    for path in sorted(root.rglob("*")):
        if path.is_file() and ".git" not in path.parts and (path.suffix.lower() == ".md" or path.relative_to(root) in (PROJECT_PATH, MANIFEST_PATH)):
            files[path.relative_to(root).as_posix()] = path.read_text(encoding="utf-8")
    target = Path(output).resolve(); atomic_json(target, {"format": "hexmap-workspace", "version": WORKSPACE_VERSION, "files": files}); return target


def import_bundle(bundle_path: Path | str, directory: Path | str, *, dry_run: bool = False) -> list[Path]:
    bundle = json.loads(Path(bundle_path).read_text(encoding="utf-8"))
    if bundle.get("format") != "hexmap-workspace" or not isinstance(bundle.get("files"), dict): raise HexMapError("HEXMAP_INPUT_INVALID", "Invalid workspace bundle")
    root = Path(directory).resolve(); artifacts = []
    for relative, content in bundle["files"].items():
        target = (root / relative).resolve()
        if root not in target.parents and target != root: raise HexMapError("HEXMAP_INPUT_INVALID", f"Unsafe bundle path: {relative}")
        artifacts.append(target)
        if not dry_run: atomic_text(target, content)
    return artifacts


def install_skills(target: Path | str, *, force: bool = False) -> list[Path]:
    source = project_root() / "skills"; destination = Path(target).expanduser().resolve(); destination.mkdir(parents=True, exist_ok=True)
    artifacts = []
    for skill in sorted(path for path in source.iterdir() if path.is_dir() and (path / "SKILL.md").exists()):
        output = destination / skill.name
        if output.exists() and not force: raise HexMapError("HEXMAP_OPERATION_FAILED", f"Skill already exists: {output}; use --force")
        if output.exists(): shutil.rmtree(output)
        shutil.copytree(skill, output, ignore=shutil.ignore_patterns("__pycache__", "*.pyc")); artifacts.append(output)
    return artifacts
