#!/usr/bin/env python3
"""Capture the six product states displayed in the repository README.

Run `npm run build:web` first. The captures use only the generated local build
and an ephemeral loopback server; no draft, room, or public service is touched.
"""
from __future__ import annotations

import argparse
import sys
import threading
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "artifacts" / "web"
sys.path.insert(0, str(ROOT / "local"))
from hexmap.static_server import make_server


def action(page, name: str, extra: str = ""):
    page.locator(f'[data-action="{name}"]{extra}').first.click()


def editor_page(context, base: str, errors: list[str]):
    page = context.new_page()
    page.set_default_timeout(8_000)
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.add_init_script("localStorage.clear(); sessionStorage.clear();")
    page.goto(f"{base}/app?showcase", wait_until="load")
    page.wait_for_selector('#map-svg [data-entity="hex"]')
    page.wait_for_timeout(150)
    return page


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", type=Path, default=ROOT / "assets" / "showcase")
    args = parser.parse_args()
    if not (WEB / "editor.html").is_file() or not (WEB / "landing.html").is_file():
        raise SystemExit("Rode npm run build:web antes de capturar o showcase.")
    args.output.mkdir(parents=True, exist_ok=True)

    server = make_server(port=0, directory=WEB)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    base = f"http://127.0.0.1:{server.server_address[1]}"
    errors: list[str] = []

    try:
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(headless=True, args=["--enable-unsafe-swiftshader", "--use-angle=swiftshader"])
            context = browser.new_context(viewport={"width": 1440, "height": 900}, device_scale_factor=1)

            page = editor_page(context, base, errors)
            page.screenshot(path=str(args.output / "editor-map.png"), animations="disabled")
            page.evaluate('HexMapStudio.selectHexagon("decisionrights")')
            page.wait_for_selector("#inspector:not([hidden])")
            page.screenshot(path=str(args.output / "editor-inspector.png"), animations="disabled")
            page.close()

            page = editor_page(context, base, errors)
            action(page, "grammar", '[data-grammar="axes"]')
            action(page, "view-settings")
            page.locator('#view-form [name="xField"]').select_option("time")
            page.locator('#view-form [name="yField"]').select_option("energy")
            action(page, "save-view-settings")
            page.wait_for_timeout(150)
            page.screenshot(path=str(args.output / "editor-axes.png"), animations="disabled")
            page.close()

            page = editor_page(context, base, errors)
            action(page, "tool", '[data-tool="connect"]')
            page.locator('#map-svg [data-entity="hex"][data-id="autonomy"] .hex-paper').click()
            page.wait_for_timeout(120)
            page.screenshot(path=str(args.output / "editor-relations.png"), animations="disabled")
            page.close()

            page = editor_page(context, base, errors)
            action(page, "projection", '[data-mode="3d"]')
            page.wait_for_selector("#gl-canvas:not([hidden])")
            page.wait_for_timeout(180)
            page.screenshot(path=str(args.output / "editor-3d.png"), animations="disabled")
            page.close()

            page = context.new_page()
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.goto(f"{base}/?showcase", wait_until="load")
            page.wait_for_selector('[data-demo-root][data-ready="true"]')
            page.wait_for_timeout(150)
            page.screenshot(path=str(args.output / "landing.png"), animations="disabled")
            page.close()
            browser.close()
    finally:
        server.shutdown()
        server.server_close()

    if errors:
        raise SystemExit(f"Erros no runtime durante a captura: {errors}")
    print(f"Showcase atualizado em {args.output}")


if __name__ == "__main__":
    main()
