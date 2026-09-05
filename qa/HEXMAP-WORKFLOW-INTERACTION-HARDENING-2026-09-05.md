# HexMap workflow and interaction hardening — 2026-09-05

## Verdict

**ACCEPT for the exercised workflow envelope.** Creation, 3D multi-selection,
cluster formation, cluster and hexagon connections, drawer navigation,
Delete/Backspace, undo/redo, presentation mode, keyboard feedback, responsive
labels, and viewport-bound tooltips were exercised in isolated browser state.
No P0 or P1 defect remains reproducible in these journeys.

This verdict is bounded to the current demo and scale fixtures in Chromium. It
does not claim identical WebGL rendering on untested GPUs or unlimited content
length.

## Mediocrity found and corrected

- **3D behaved like a viewer during multi-selection and connection work.** Its
  callbacks now use the same interaction commands as 2D, including Shift-click,
  Shift+Enter, connect-source feedback, relation creation, and return to Move.
- **A 3D multi-selection had no unmistakable canvas state.** Selected cells now
  receive persistent instanced outline rings, matching pressed-state semantics
  in the projected labels. The selection count is a polite atomic live region.
- **Escape left a multi-selection active.** It now clears that transient state
  before closing unrelated UI.
- **Delete/Backspace silently failed from the default Content tab.** Deletion is
  now an application command rather than a synthetic click on a button that
  only exists in the Relations or Appearance tab.
- **Deleting a hexagon could leave relations pointing to a missing endpoint.**
  Hexagon deletion now removes every linked relation, reconciles clusters, and
  produces a reversible history entry. Its feedback states what was removed and
  explicitly names Undo.
- **Cluster titles could break in the middle of ordinary words.** Normal titles
  retain word boundaries; only genuinely long unbroken tokens may wrap anywhere.
- **Tablet presentation preferred side placements that pushed editorial titles
  outside the viewport.** Narrow-canvas placement now prefers lower positions,
  and presentation titles use a screen-stabilized scale with the drag grip
  removed.
- **Hover cards could be clipped at the right or bottom edge.** Tooltips now flip
  around the pointer and clamp to all viewport edges, with a mobile-safe width.

## Counterproof performed

- 3D keyboard selection via Shift+Enter selected two cells and exposed two
  visible outline rings, two `aria-pressed` states, and an announced count.
- Escape cleared both the toolbar and 3D selection markers.
- 3D Shift-click formed a two-cell cluster; Undo restored the previous map.
- 3D cluster-to-cluster connection exposed destination feedback, created one
  relation, returned to Move, and survived Undo then Redo.
- 3D hexagon-to-hexagon connection created a typed relation. Selecting the
  source in its default Content tab and pressing Delete removed the hexagon and
  linked relation with no dangling endpoints; Undo restored both and the exact
  relation count.
- Tablet presentation kept all six cluster labels inside the viewport, retained
  complete ordinary words within two lines, and kept a forced right-edge tooltip
  fully visible.
- Browser console and page error collection remained empty.
- Baseline 3D first render was **96.9 ms** with render p95 **17.2 ms**.
- The 192-hexagon fixture rendered in **540.0 ms** in 2D and activated in
  **160.7 ms** in 3D. Twenty 3D lifecycle cycles peaked at **8 textures** and
  **12 geometries**, within the existing gate.

## Evidence

- `previews/browser-report.json`
- `previews/audit/workflow-3d-multiselect.png`
- `previews/audit/workflow-3d-cluster.png`
- `previews/audit/workflow-3d-connect.png`
- `previews/audit/workflow-delete-undo.png`
- `previews/audit/presentation-tablet.png`

## Validation

`HEXMAP_RUN_BROWSER=1 npm run validate` passed end to end:

- 30/30 JavaScript tests;
- 21/21 Python platform and release-security tests;
- schema and structural audits;
- clean package installation;
- MCP and multi-harness protocol certification;
- standalone inline build;
- browser smoke, preview evidence, feature gates, and local-first fixtures.

The npm launcher emitted its existing compatibility warning (npm 12 on Node
20.2.0). The complete validation passed, so this remains an environment
maintenance warning rather than a HexMap runtime failure.
