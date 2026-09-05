# HexMap scale and failure hardening — 2026-09-05

## Verdict

**ACCEPT for the exercised envelope.** The 2D and 3D editors, search, drawer,
import, export, browser persistence, recovery, and responsive navigation were
exercised with a synthetic map containing 192 hexagons, 24 clusters, 24
relations, long unbroken content, malformed input, and corrupt local storage.
No P0 or P1 defect remains reproducible inside that envelope.

This verdict is deliberately bounded. It does not claim unlimited map size,
durability after the user clears all browser data, or parity on WebGL hardware
that was not exercised by the Chromium gate.

## Problems found and corrected

- **Corrupt local state could be silently replaced by the demo map.** Loading
  now fails closed, preserves the unreadable bytes, names the recovery state,
  offers an exact raw download, and only writes a new map after a backup exists.
- **A second corrupt incident could replace an older raw backup.** An existing
  backup is retained; the new incident is isolated separately before any
  replacement is allowed.
- **Search stopped after an unexplained 80 results and required accents to
  match accents.** Search now normalizes diacritics, announces its current
  window, and progressively exposes all results in batches of 80.
- **The old 2D fit floor made a large map escape the viewport.** Dense maps can
  fit below the legacy floor and switch to a semantic overview: internal labels
  disappear, territory titles become stable compact targets, and paths retain
  screen-readable strokes.
- **Extreme titles overwhelmed the mobile drawer.** Non-focus drawer headings
  are visually clamped while retaining the full accessible text and edit value.
- **The 3D presentation assumed at most six clusters.** Large maps now receive
  deterministic scalable slots.
- **Large 3D overviews rendered every cell and relation label.** A semantic LOD
  retains every cluster, one priority cell per cluster, selected content, and a
  bounded subset of relation labels.
- **Projected cluster labels could overlap or leave the viewport.** Labels now
  have bounded widths, viewport clamps, and deterministic collision resolution.
- **The large mobile 3D cluster title covered the cells it named.** Focal mode
  pins the active territory title in a dedicated readable plate.
- **`firstRenderMs` included time spent in the 2D editor before 3D activation.**
  The metric now starts at actual activation and includes the synchronous scene
  rebuild plus the first frame; rebuild duration is exposed separately.

## Counterproof performed

- 192 hexagons, 24 clusters, and 24 relations rendered and persisted.
- 2D full-map render: **528.0 ms**; every territory remained between the header
  and status bar.
- Search windows: **80 → 160 → 192**; accentless `vigilancia` found
  `Vigilância` exactly once.
- JSON export retained all **192 / 24 / 24** records.
- A malformed import preserved the active 192-node map and surfaced failure.
- Corrupt local bytes were not overwritten, a prior backup remained intact,
  the new backup was preserved, and the downloaded bytes matched exactly.
- 3D activation on the scale fixture: **155.4 ms**.
- All 24 3D cluster labels stayed inside the viewport without pairwise overlap.
- Large 3D overview exposed a bounded priority-label set; mobile Search reframed
  from cluster 1 to cluster 24 and the pinned title did not cover any cell label.
- Baseline 3D first render: **97.6 ms**; render p95: **16.4 ms**.
- 20 create/render/dispose cycles peaked at **8 textures** and **11 geometries**.
- Browser console and page error collection remained empty.

## Evidence

- `previews/browser-report.json`
- `previews/audit/scale-2d-192.png`
- `previews/audit/scale-long-content-drawer-390x844.png`
- `previews/audit/scale-3d-192.png`
- `previews/audit/scale-3d-mobile-search-390x844.png`
- `previews/audit/corrupt-storage-recovery-390x844.png`

## Validation

`HEXMAP_RUN_BROWSER=1 npm run validate` passed end to end:

- 30/30 JavaScript tests;
- 21/21 Python platform and release-security tests;
- schema and structural audits;
- clean package installation;
- MCP and multi-harness certification;
- standalone inline build;
- browser smoke, preview evidence, feature gates, and local-first fixtures.

The npm launcher emitted a Node/npm version compatibility warning (npm 12 on
Node 20.2.0); the full validation still completed successfully. This is an
environment maintenance warning, not a HexMap runtime failure.
