---
name: orchestrate-hexmap
description: Operate an entire HexMap project locally, in a shared hosted room, or through an explicit handoff between both. Use when the user wants a complete agent-driven workflow from source material through modeling, composition, QA, collaboration, and portable delivery.
---

# Orchestrate HexMap

Deliver a complete, evidence-backed HexMap project while preserving the chosen
local, hosted or hybrid data boundary.

## Preconditions

1. Choose the operating mode from the user's outcome:
   - **local** for offline work, canonical Markdown/YAML files or maximum privacy;
   - **hosted** for immediate collaboration between people and agents;
   - **hybrid** for a local canonical project plus an explicitly published copy.
2. In local or hybrid mode, locate `hexmap` on `PATH` or use `HEXMAP_HOME`, run
   `hexmap doctor --json`, and treat Markdown/YAML as canonical content.
3. In hosted or hybrid mode, use `collaborate-hexmap` and the public Remote MCP.
4. Never imply bidirectional synchronization: publication and recovery are
   explicit copies in either direction.

## Workflow

1. Inspect source material and declare the unit of analysis.
2. For local work, use `build-hexmap`, `compose-hexmap` and `audit-hexmap`, then
   validate, render and export the portable workspace.
3. For hosted work, use the semantic MCP tools through `collaborate-hexmap`,
   finish with `read_room`, `room_activity` and the returned `roomUrl`.
4. For hybrid work, complete the local quality gates before calling
   `create_room` with the validated canonical project. Publishing changes
   external shared state and requires the user's authorization at that point.
5. Correct every P0/P1; retain P2 only with an explicit known-gap note.
6. Deliver artifacts for the chosen mode without claiming an unperformed sync.

## Required outputs

- **Local:** valid workspace, visual state, preview, screenshots, audit report,
  portable bundle and provenance note.
- **Hosted:** `roomUrl`, final revision, activity evidence and authority used;
  never expose `accessKey`, invite tokens or recovery keys in the map.
- **Hybrid:** both sets plus a statement identifying which copy is canonical
  and that later changes do not synchronize automatically.

## Completion gate

Do not claim local visual completion unless schema, structural audit, render,
screenshots and visual audit ran against the delivered project. Do not claim
hosted completion unless the final revision was read back and the room URL was
returned. Operation envelopes must contain no errors.

Read `references/collaboration-handoff.md` when choosing hosted or hybrid mode,
and `references/handoff-contract.md` before delivery. Use the wrapper script for
the local pipeline whether HexMap is installed or referenced through
`HEXMAP_HOME`.
