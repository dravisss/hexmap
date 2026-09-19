# HexMap Collaboration — E0 repository audit

Date: 2026-09-19

## Git and workspace boundary

- Source repository: `/Users/Ravi/Documents/2ndBrain/10 Projetos/🌿 Cultivo/HexMap`
- Audited commit: `8244d59` (`feat: integrate HexMap Studio V2 UI`)
- Implementation worktree: `/Users/Ravi/.codex/worktrees/hexmap-collaboration/HexMap`
- Implementation branch: `codex/hexmap-collaboration`
- The source checkout had two untracked paths before the worktree was created:
  `_incoming/` and `qa/HEXMAP-DESKTOP-DISCOVERY-HIERARCHY-2026-09-05.md`.
  Neither path is present in or modified by this worktree.

The old V10 implementation remains in root-level files such as `app.js` and
`workspace.js`. The shipped Studio V2 source is `ui-v2/src/`; `index.html` is a
generated artifact. Collaboration work must target Studio V2 source and its
build, while the old compatibility tests remain regression coverage.

## Toolchain and clean baseline

- Node: `v22.22.3`
- npm: `12.0.2`
- Root package: `hexmap-studio@0.10.2`, Node `>=20`
- Studio V2 package: `hexmap-studio@0.10.2`, Node `>=22`
- `npm test`: 35/35 passing
- `npm --prefix ui-v2 test`: 5/5 passing
- `npm --prefix ui-v2 run build`: passing, generated `index.html` without a diff

Existing scripts:

| Scope | Commands |
|---|---|
| Root | `npm test`, `npm run smoke`, `npm run validate`, `npm run build:inline` |
| Studio V2 | `npm --prefix ui-v2 test`, `npm --prefix ui-v2 run test:ui`, `npm --prefix ui-v2 run build` |
| Release | `npm run release:build`, `npm run release:check` |

## Specification compatibility

### Reusable without replacement

- `ui-v2/src/core.js` already provides a pure domain model, full-project
  validation, isolated transactional commits and deterministic portable limits.
- `ui-v2/src/files.js` already owns Markdown/YAML/project ZIP serialization and
  hostile-path validation.
- `ui-v2/src/compat.js` preserves the public 0.10.2 contract.
- 2D and 3D use one project and the same view positions.
- External images remain inert unless deliberately incorporated.

### Relevant incompatibilities

1. `project.activeView` currently means both the persisted default view and the
   current browser's navigation. Room navigation must move to UI state.
2. `Store.commit(label, callback)` accepts arbitrary callbacks. The room service
   cannot authorize, derive resource stamps or safely invert arbitrary code.
3. `applyOperation()` covers only add/update note, move, group, dissolve,
   connect, annotate, delete and duplicate-view. It omits editing relations,
   annotations, clusters, membership, views, presentation, assets and project
   metadata.
4. `move` and relation adjacency use the implicit active view in some paths.
   Room commands require an explicit `viewId`.
5. local undo/redo restores whole-project snapshots. It must remain local-only;
   room undo is a new validated command derived from accepted effects.
6. The current server is static and loopback-only. There is no authentication,
   room isolation, WebSocket, SQLite, receipt or lease implementation.
7. Current browser persistence uses one local session namespace. Room state and
   drafts require separate namespaces and must never overwrite the local map.
8. The source build currently emits a single standalone HTML. Hosted output and
   the collaboration service need a separate build artifact without making the
   standalone build depend on the service.

## Mutation matrix before collaboration

| UI/action source | Current mutation | Validation | Persistence | Undo today | Required command family |
|---|---|---|---|---|---|
| 2D/3D drag, keyboard move | `moveCells` / `moveOnAxes` inside `mutate` | full `assertProject` after callback | browser/folder after commit | project snapshot | `cells.move`, `cells.moveAxes` with explicit `viewId` |
| Canvas create | `createNote` / `createAnnotation` | full project | local session | snapshot | `notes.create`, `annotations.create` |
| Connector tool | `createRelation` | endpoint/adjacency plus full project | local session | snapshot | `relations.create` with explicit `viewId` |
| Inspector content | direct entity field assignment | full project | local session/folder | snapshot | typed entity update commands |
| Inspector fields | direct `fields` replacement | full project | local session/folder | snapshot | `entities.fields.update` |
| Inspector appearance | direct view/style mutation | full project | local session | snapshot | `presentation.update` with `viewId` |
| Delete/dissolve | `deleteEntity` / `dissolveCluster` | full project | local session/folder | snapshot | entity delete/dissolve with derived effects |
| Membership/group | direct membership / `createCluster` | full project | local session | snapshot | membership and cluster commands |
| View management | direct view mutation / `duplicateView` | full project | local session/folder | snapshot | view create/update/delete/default commands |
| Project fields/rules/meta | direct arrays/metadata mutation | full project | local session/folder | snapshot | project metadata/schema/rule commands |
| Asset incorporation | direct `assets` and view-style mutation | size/MIME plus full project | local session/folder | snapshot | staged asset plus atomic attach command |
| Markdown import | batch `createNote` callback | parse plus full project | local session/folder | one snapshot | semantic batch command |
| Wikilink conversion | callback may create many relations | full project | local session | snapshot | semantic batch command |
| Automation API / CLI | `applyOperation` through `Store.commit` | full project | caller-controlled | one snapshot | same command executor as UI/server |
| Folder open/reload/import | project replacement | parser plus full project | explicit source change | history reset | remains an adapter boundary, not a room command |

## Execution decision

The implementation will preserve `Store` and local snapshots for the local
adapter. A new pure command executor will first cover movement end-to-end with
explicit view context (E1), then become the only persistent mutation path in a
room. Server code will import that executor; it will not duplicate domain rules.

`hexmap.org-agents.work` is the production origin. VPS inspection and deployment
remain E6, after local P0 behavior and recovery are proven.
