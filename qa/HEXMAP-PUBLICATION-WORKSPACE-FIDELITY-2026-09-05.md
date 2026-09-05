# HexMap publication and workspace fidelity — 2026-09-05

## Verdict

**ACCEPT for the exercised fidelity envelope.** The same authored content can
now move through JSON import, a multi-view local-first workspace, portable
bundle export/reimport, standalone HTML, and standalone SVG without losing the
tested Markdown content, view-specific layout, viewport, entity imagery, or
annotations. Dirty-state guards prevent replacing an unexported workspace.

This verdict is bounded to the current Chromium journeys and the repository's
directory-handle test doubles. External image URLs remain network-dependent by
definition; the publication UI now states that limitation before export.

## Mediocrity found and corrected

- **Switching views could overwrite shared editorial changes.** Workspace notes
  are synchronized from the current map before a view switch, while appearance
  remains view-specific.
- **Saving one view could omit edits to inactive view manifests.** Directory
  saves now transactionally write every view manifest with one shared catalog.
- **New views shared nested layout objects with the prior view.** Manifests now
  deep-clone layout, fields, style rules, coordinates, visuals, clusters,
  relations, and annotations.
- **View switching pushed an object into JSON undo history.** The transition now
  records the same serialized snapshot contract used by undo/redo elsewhere.
- **Imported viewports were immediately discarded by `fitMap`.** JSON, bundle,
  folder-open, and folder-refresh journeys now restore the authored viewport.
- **Portable workspaces could be replaced with unexported changes.** New map,
  reset, detach, JSON import, bundle import, and folder replacement now stop and
  explain that the updated bundle must be exported first.
- **A bundle export did not become the new clean baseline.** Successful normal
  exports now mark portable workspaces clean; backup exports intentionally do
  not.
- **Project and view names collapsed into one title.** Manifest capture preserves
  the named view, including older manifests whose correct name only survives in
  the nested catalog, while the drawer keeps the project title.
- **The workspace drawer briefly claimed clean imports were dirty.** It now
  rerenders after the clean baseline is established.
- **An accessibility-only label leaked into the visible grid.** The shared
  visually-hidden utility now gives it the intended screen-reader-only layout.
- **Published SVG omitted authored image modes and annotations.** SVG and HTML
  publication now preserve embedded or external entity images, fit/position,
  overlays, captions, and annotations. The SVG output exposes useful entity
  labels rather than decorative-only geometry.
- **The product implied every publication was fully offline.** A warning now
  distinguishes embedded uploads from external image URLs.

## Counterproof performed

- Created a second reading, changed it to mosaic, edited a Markdown-backed
  entity, switched to the default territories view and back, and confirmed the
  shared text plus both independent visual layouts survived.
- Attempted JSON import, reset, and workspace detach while the portable bundle
  was dirty; all three replacements were blocked and the authored state stayed
  connected.
- Exported the two-view bundle, opened it in a fresh HTTPS origin, and confirmed
  the active view, `Leitura 2` name, `Exemplo Local-first` project title,
  Markdown content, mosaic layout, and clean status.
- Imported JSON with a non-default viewport and confirmed exact x/y/zoom
  preservation.
- Published an entity with an embedded image and a map annotation to SVG and
  HTML, then opened the generated HTML in a separate page and verified both
  assets visibly rendered.
- Browser console and page error collection remained empty.
- Baseline 3D first render was **78.0 ms** with render p95 **14.1 ms**.
- The 192-hexagon fixture rendered in **508.9 ms** in 2D and activated in
  **145.8 ms** in 3D. Twenty 3D lifecycle cycles peaked at **8 textures** and
  **12 geometries**.

## Evidence

- `previews/browser-report.json`
- `previews/audit/publication-fidelity.png`
- `previews/audit/workspace-multiview-roundtrip.png`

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
