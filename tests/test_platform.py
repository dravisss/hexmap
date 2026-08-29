from __future__ import annotations
import json
import tempfile
import unittest
from pathlib import Path

from hexmap_cli import initial_map
from hexmap_mcp import dispatch
from hexmap_platform import audit_map, export_bundle, import_bundle, init_workspace, load_workspace, render_project, save_workspace, scalable_compose

ROOT = Path(__file__).resolve().parents[1]


class PlatformTests(unittest.TestCase):
    def test_workspace_headless_roundtrip(self):
        data, context = load_workspace(ROOT / "examples/workspace")
        self.assertEqual(len(data["hexagons"]), 2)
        self.assertFalse(context["diagnostics"])
        with tempfile.TemporaryDirectory() as temp:
            bundle = export_bundle(ROOT / "examples/workspace", Path(temp) / "project.json")
            targets = import_bundle(bundle, Path(temp) / "imported")
            self.assertGreaterEqual(len(targets), 4)
            imported, _ = load_workspace(Path(temp) / "imported")
            self.assertEqual({item["id"] for item in imported["hexagons"]}, {item["id"] for item in data["hexagons"]})

    def test_workspace_can_be_created_without_database(self):
        with tempfile.TemporaryDirectory() as temp:
            project = Path(temp) / "new-project"
            artifacts = init_workspace(project, "Novo Projeto")
            self.assertTrue((project / "hexmap.yaml").exists())
            self.assertTrue((project / ".hexmap/map.json").exists())
            loaded, _ = load_workspace(project)
            self.assertEqual(loaded["id"], "novo-projeto")
            self.assertGreaterEqual(len(artifacts), 2)

    def test_scalable_composer_is_stable_without_overlaps(self):
        data = initial_map("Scale test")
        for cluster_index in range(12):
            cluster_id = f"cluster-{cluster_index}"
            data["clusters"].append({"id": cluster_id, "title": cluster_id, "description": "", "bodyMarkdown": "", "tags": [], "fields": {}, "color": "#687b9b", "label": {"mode": "auto", "offsetX": 0, "offsetY": 0}})
            for item_index in range(25):
                data["hexagons"].append({"id": f"h-{cluster_index}-{item_index}", "title": "Item", "summary": "", "bodyMarkdown": "", "tags": [], "fields": {}, "visual": {"mode": "text", "image": {}}, "q": 0, "r": 0, "clusterId": cluster_id, "axisPosition": None})
        first = scalable_compose(data, "research", seed=42)
        second = scalable_compose(data, "research", seed=42)
        coordinates = [(item["q"], item["r"]) for item in first["hexagons"]]
        self.assertEqual(len(coordinates), len(set(coordinates)))
        self.assertEqual(coordinates, [(item["q"], item["r"]) for item in second["hexagons"]])
        self.assertEqual(audit_map(first)["verdict"], "ACCEPT_WITH_GAPS")

    def test_all_visual_presets_preserve_semantics(self):
        data, _ = load_workspace(ROOT / "examples/workspace")
        baseline_ids = {item["id"] for item in data["hexagons"]}
        for preset in ("editorial", "research", "ecosystem", "causal", "actors", "process", "roadmap", "comparison", "technical", "minimal"):
            composed = scalable_compose(data, preset)
            self.assertEqual({item["id"] for item in composed["hexagons"]}, baseline_ids)
            self.assertEqual(composed["styleRules"]["preset"], preset)

    def test_arbitrary_project_renders_standalone(self):
        data, _ = load_workspace(ROOT / "examples/workspace")
        with tempfile.TemporaryDirectory() as temp:
            output = render_project(data, Path(temp) / "preview.html")
            text = output.read_text(encoding="utf-8")
            self.assertIn("HexMapStudio.setMap", text)
            self.assertIn("exemplo-local-first", text)

    def test_mcp_lists_and_calls_tools(self):
        listed = dispatch({"jsonrpc": "2.0", "id": 1, "method": "tools/list"})
        names = {item["name"] for item in listed["result"]["tools"]}
        self.assertIn("compose_project", names)
        called = dispatch({"jsonrpc": "2.0", "id": 2, "method": "tools/call", "params": {"name": "inspect_project", "arguments": {"project": str(ROOT / "examples/workspace")}}})
        self.assertFalse(called["result"]["isError"])
        self.assertEqual(called["result"]["structuredContent"]["data"]["map"]["id"], "exemplo-local-first")


if __name__ == "__main__": unittest.main()
