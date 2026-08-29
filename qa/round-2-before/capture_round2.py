#!/usr/bin/env python3
"""Capture deterministic round-2 visual-QA evidence without mutating app sources."""

from pathlib import Path
import json

from playwright.sync_api import sync_playwright


OUT = Path(__file__).resolve().parent
URL = "http://127.0.0.1:8123/preview-inline.html"


def hide_transient(page):
    page.evaluate("""() => {
      const toast = document.querySelector('#toast');
      if (toast) toast.hidden = true;
    }""")


def capture(page, name):
    hide_transient(page)
    page.mouse.move(12, 12)
    page.screenshot(path=str(OUT / name), animations="disabled")


with sync_playwright() as p:
    browser_candidates = (
        Path("/usr/bin/chromium"),
        Path("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"),
        Path("/Applications/Chromium.app/Contents/MacOS/Chromium"),
    )
    browser_executable = next(str(path) for path in browser_candidates if path.exists())
    browser = p.chromium.launch(
        headless=True,
        executable_path=browser_executable,
        args=["--no-sandbox", "--disable-dev-shm-usage"],
    )
    evidence = {"url": URL, "states": {}, "errors": []}

    for label, width, height in (
        ("desktop", 1440, 900),
        ("tablet", 1024, 768),
        ("mobile", 390, 844),
    ):
        page = browser.new_page(viewport={"width": width, "height": height})
        page.on(
            "console",
            lambda msg, state=label: evidence["errors"].append(
                f"{state}:console:{msg.type}:{msg.text}"
            )
            if msg.type == "error"
            else None,
        )
        page.on(
            "pageerror",
            lambda exc, state=label: evidence["errors"].append(
                f"{state}:pageerror:{exc}"
            ),
        )
        page.goto(URL, wait_until="load")
        page.wait_for_timeout(350)
        page.locator("#resetBtn").evaluate("e => e.click()")
        page.wait_for_timeout(250)
        capture(page, f"01-{label}-default-{width}x{height}.png")
        evidence["states"][f"{label}_default"] = {
            "nodes": page.locator(".hex-node").count(),
            "relations": page.locator(".relation-path").count(),
            "scroll_width": page.evaluate("document.documentElement.scrollWidth"),
            "client_width": page.evaluate("document.documentElement.clientWidth"),
        }

        page.locator('[data-entity="autonomy"]').click()
        page.wait_for_timeout(300)
        capture(page, f"02-{label}-drawer-default-{width}x{height}.png")
        evidence["states"][f"{label}_drawer"] = {
            "drawer_class": page.locator("#drawer").get_attribute("class"),
            "active_tab": page.locator("[data-drawer-tab].active").inner_text(),
            "visible_preview": page.locator(".markdown-preview:visible").count(),
            "visible_textarea": page.locator("#entityMarkdown:visible").count(),
        }
        page.close()

    page = browser.new_page(viewport={"width": 1440, "height": 900})
    page.goto(URL, wait_until="load")
    page.wait_for_timeout(350)
    page.locator("#resetBtn").evaluate("e => e.click()")
    page.wait_for_timeout(250)

    # Expose routing and select one relation before moving a connected cluster.
    page.locator('[data-relation-hit="r1"]').evaluate(
        "e => e.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true}))"
    )
    page.wait_for_timeout(250)
    capture(page, "03-desktop-relation-selected-before-drag-1440x900.png")
    before = page.evaluate("HexMapStudio.routingReport()")
    if "open" in (page.locator("#drawer").get_attribute("class") or ""):
        page.locator("#drawerClose").evaluate("e => e.click()")
        page.wait_for_timeout(180)

    label = page.locator('[data-cluster-label="work"]')
    box = label.bounding_box()
    page.mouse.move(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
    page.mouse.down()
    page.mouse.move(
        box["x"] + box["width"] / 2 - 130,
        box["y"] + box["height"] / 2 + 55,
        steps=14,
    )
    page.mouse.up()
    page.wait_for_timeout(500)
    after = page.evaluate("HexMapStudio.routingReport()")
    capture(page, "04-desktop-after-cluster-drag-1440x900.png")

    # Select r1 again if it remains rendered after movement.
    relation_hit = page.locator('[data-relation-hit="r1"]')
    if relation_hit.count():
        relation_hit.evaluate(
            "e => e.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true}))"
        )
        page.wait_for_timeout(180)
        capture(page, "05-desktop-relation-selected-after-drag-1440x900.png")
    evidence["states"]["cluster_drag"] = {
        "routing_before": before,
        "routing_after": after,
        "route_r1": page.locator('[data-relation="r1"] .relation-path').get_attribute("d")
        if page.locator('[data-relation="r1"] .relation-path').count()
        else None,
    }
    page.close()
    browser.close()

    (OUT / "evidence.json").write_text(
        json.dumps(evidence, ensure_ascii=False, indent=2), encoding="utf-8"
    )
