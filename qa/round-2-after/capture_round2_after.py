#!/usr/bin/env python3
from pathlib import Path
import json
from playwright.sync_api import sync_playwright

OUT = Path(__file__).resolve().parent
URL = "http://127.0.0.1:8123/preview-inline.html"

def shot(page, name):
    page.evaluate("document.querySelector('#toast').hidden = true")
    page.mouse.move(12, 12)
    page.screenshot(path=str(OUT / name), animations="disabled")

with sync_playwright() as p:
    executable = next(str(path) for path in (
        Path("/usr/bin/chromium"),
        Path("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"),
    ) if path.exists())
    browser = p.chromium.launch(headless=True, executable_path=executable, args=["--no-sandbox"])
    evidence = {"url": URL, "states": {}, "errors": []}
    for label, width, height in (("desktop",1440,900),("tablet",1024,768),("mobile",390,844)):
        page = browser.new_page(viewport={"width":width,"height":height})
        page.set_default_timeout(5000)
        page.on("pageerror", lambda exc, state=label: evidence["errors"].append(f"{state}:{exc}"))
        page.goto(URL, wait_until="load")
        page.locator("#resetBtn").evaluate("e => e.click()")
        page.wait_for_timeout(250)
        shot(page, f"01-{label}-default-{width}x{height}.png")
        page.locator('[data-entity="autonomy"]').click()
        page.wait_for_timeout(200)
        shot(page, f"02-{label}-drawer-read-{width}x{height}.png")
        evidence["states"][f"{label}_drawer"] = {
            "markdown_mode": "Ler" if page.locator("[data-start-edit]").count() else "unknown",
            "preview": page.locator(".markdown-preview:visible").count(),
            "textarea": page.locator("#entityMarkdown:visible").count(),
        }
        if label == "mobile":
            page.locator("#drawerClose").click()
            page.locator("#moreBtn").click()
            shot(page, "03-mobile-more-actions-390x844.png")
        page.close()

    page = browser.new_page(viewport={"width":1440,"height":900})
    page.set_default_timeout(5000)
    page.goto(URL, wait_until="load")
    page.locator("#resetBtn").evaluate("e => e.click()")
    page.wait_for_timeout(250)
    before = page.evaluate("HexMapStudio.routingReport()")
    label = page.locator('[data-cluster-label="work"]')
    box = label.bounding_box()
    page.mouse.move(box["x"]+box["width"]/2, box["y"]+box["height"]/2)
    page.mouse.down()
    page.mouse.move(box["x"]+box["width"]/2-130, box["y"]+box["height"]/2+55, steps=14)
    page.mouse.up()
    page.wait_for_timeout(400)
    after = page.evaluate("HexMapStudio.routingReport()")
    shot(page, "04-desktop-after-cluster-drag-1440x900.png")
    evidence["states"]["cluster_drag"] = {"routing_before":before,"routing_after":after}
    browser.close()
    (OUT / "evidence.json").write_text(json.dumps(evidence, ensure_ascii=False, indent=2), encoding="utf-8")
