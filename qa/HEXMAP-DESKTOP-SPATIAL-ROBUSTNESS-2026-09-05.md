# HexMap Desktop Spatial Robustness — 2026-09-05

## Verdict

**ACCEPT.** The desktop 2D/3D spatial interaction surface is materially more robust than the `9924fd7` baseline. Mouse wheel, trackpad, keyboard, interrupted pointer gestures, persisted viewport state, reduced motion, focus visibility, and Windows-style forced colors now have direct browser counterproof.

Mobile is deliberately outside the product focus of this pass. Previously implemented touch coverage remains as compatibility regression only; it did not drive the desktop decisions below.

## Reproduced defects and corrections

### P0 — saved viewport was not actually restored

- The map stored `layout.viewport`, but startup always called `fitMap(false)` after rendering.
- Every window resize also called `fitMap(false)`, discarding the user's spatial position.
- Startup now honors a meaningful stored viewport; a fresh/legacy default still receives a safe first fit.
- Same-mode desktop resizing preserves the world point at the center of the window. Crossing the compact/focal breakpoint still performs an intentional fit.
- Pan, zoom, fit, and keyboard navigation now synchronize the viewport to the canonical map through a debounced save.

### P1 — trackpad and wheel semantics were conflated

- A horizontal-only trackpad event had `deltaY === 0` and was interpreted as zoom-out.
- Dominant horizontal deltas now pan. Vertical wheel deltas produce proportional, cursor-anchored zoom.
- Browser checks prove horizontal pan keeps scale fixed and vertical zoom keeps the world point under the cursor fixed.

### P1 — interrupted 2D gestures could commit or remain visually stuck

- Drag and pan state did not identify the initiating pointer.
- `pointercancel` and window blur were not handled.
- Entity, cluster, annotation, relation-control, and canvas-pan gestures now reject unrelated pointer events.
- Cancellation restores the pre-gesture map snapshot or pan transform and clears all transient classes.

### P1 — interrupted 3D cluster drag could disable the camera indefinitely

- The cluster-label drag listened for document `pointermove`/`pointerup`, but not `pointercancel`.
- The gesture did not store a `pointerId`, so an unrelated pointer could mutate or finish it.
- Cancellation is now unified across canvas cancel, document cancel, blur, hidden document, renderer deactivation, and non-interactive tool transitions.
- A cancelled preview rebuilds canonical geometry and re-enables camera controls.

### P1 — canvas navigation was mouse-dependent

- A focused 2D canvas only supported `0` for fit.
- Arrow keys now pan, Shift+Arrow pans coarsely, `+`/`-` zoom, and `0` fits.
- The help surface documents these controls.
- A fixed inset focus treatment remains visible even though the workspace fills and clips the viewport.

### P1 — forced-colors mode erased core structure

- Semi-transparent fills, shadows, cluster membranes, relation strokes, active tools, and selection rings were not guaranteed to survive system color remapping.
- The forced-colors layer now uses system colors for chrome, controls, map structure, labels, relations, selected entities, status surfaces, and focus.

## Desktop counterproof

The browser smoke uses a real Chromium desktop viewport at `1440×900` and asserts:

- cursor-anchored wheel zoom and persisted zoom;
- horizontal trackpad pan with invariant scale;
- visible skip-link focus on the canvas;
- keyboard pan, zoom, persisted viewport, and `0` fit;
- exact viewport restoration after reload;
- invariant world center after desktop resize;
- 2D mouse `pointercancel` rollback;
- reduced-motion CSS and reduced-motion 3D controls;
- forced-colors activation and visible structural boundaries;
- 3D cluster drag ignores a foreign pointer cancellation;
- matching 3D cancellation restores canonical positions;
- camera zoom works immediately after cancellation, proving controls are not stuck.

Visual evidence:

- `previews/audit/spatial-keyboard.png`
- `previews/audit/spatial-desktop-3d-cancel.png`
- `previews/audit/forced-colors.png`
- structured results in `previews/browser-report.json`

## Validation

- JavaScript syntax: PASS
- Python compilation: PASS
- Node tests: 30/30 PASS
- Python platform/security tests: 21/21 PASS
- Schema and structural audit: PASS
- Clean package installation: PASS
- MCP and multi-harness certification: PASS
- Inline standalone build: PASS
- Browser smoke: PASS, zero console/page errors
- Feature and local-first workspace gates: PASS
- Representative latest measurements: first 3D render 92.6 ms; 3D p95 16.5 ms; scale-map 2D 515.1 ms; scale-map 3D 151.5 ms; lifecycle peak 8 textures / 12 geometries.

## Residual boundary

This pass proves desktop robustness for the current 2D and 3D interaction model. It does not claim operating-system screen-reader parity, cross-browser parity beyond the packaged Chromium smoke, or mobile product readiness.
