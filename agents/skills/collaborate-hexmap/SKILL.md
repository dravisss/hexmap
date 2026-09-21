---
name: collaborate-hexmap
description: Connect people and agents to public HexMap collaboration rooms through the hosted Remote MCP. Use to create, join, inspect, edit, invite, or audit activity in a shared room; do not use for a purely local workspace.
---

# Collaborate with HexMap

Use the public Streamable HTTP endpoint:

```text
https://hexmap.org-agents.work/mcp
```

The local Markdown workspace remains independent. A room is an explicit copy,
and remote changes never overwrite a local folder automatically.

## Enter a room

- Call `server_info` when the client needs to discover the public editor,
  endpoint or room-creation mode instead of assuming a deployment.
- With an invite, call `join_room` using a distinct, human-readable agent name.
- When the user asks for a new map, call `create_map` with semantic territories,
  units and relations. Do not manufacture canonical IDs, files or positions.
- Use `create_room` only for an intentionally empty room or a canonical project
  that already exists.
- Treat the returned `accessKey`, invite and recovery key as secrets. Never put
  them in map content, source control, logs or a response to an unrelated user.
- Give the recovery key to the responsible human after room creation.

## Discover and share

- Use `list_rooms` to recover the rooms already available to the current
  identity instead of asking the user to resend identifiers unnecessarily.
- Use `create_invite` only when the current identity owns the room and the user
  has asked to share it. Choose `reader` or `editor` from the requested
  authority; do not silently broaden access.
- Treat invite URLs as revocable bearer secrets. Return them only to the user
  who requested the invitation.

## Read and edit

1. Call `read_room` before reasoning about a change.
2. Preserve the distinction between source facts and agent interpretation.
3. If the invited room is empty and the user asked for a complete map, use
   `build_room_map`, passing exactly the revision just read.
4. Choose the smallest semantic tool that expresses the intention:
   - `edit_map`: metadata, units and editorial annotations;
   - `move_units`: spatial position in one reading;
   - `organize_territory`: membership and territory content;
   - `connect_items`: directional relations;
   - `design_map`: readings, axes, fields, visual rules and per-reading style.
5. Use `apply_command` only as a compatibility escape hatch for a capability the
   semantic tools do not expose.
6. On `VERSION_CONFLICT` or `LEASE_DENIED`, read again and reconsider the
   change. Do not retry blindly.
7. Use `room_activity` and a final `read_room` to verify the accepted revision,
   actor and visible result.

Use `get_map_guide` when the visual grammar is unclear. Read
`references/visual-composition.md` before composing or substantially redesigning
a map. Read `references/tool-contract.md` for exact tool routing and examples.

## Compose deliberately

- Keep content, territory membership, position, relations and appearance as
  separate decisions. Proximity does not imply membership; color does not imply
  causality.
- Build a coherent first map with `create_map`, then refine it from the returned
  IDs. Do not manually guess IDs or coordinates.
- Prefer a second reading when the same content needs another spatial argument.
- Use annotations for framing and instructions, fields for structured meaning,
  and visual rules for systematic emphasis.
- Make small, reviewable mutations. After each accepted revision, continue from
  that new revision.

The service validates the complete project, acquires the same leases as the UI,
persists a receipt and broadcasts accepted effects to connected people and
agents.

## Authority

Reading a room is allowed by the invitation role. Creating invitations, rooms,
or edits changes external shared state: ensure the user's request authorizes the
specific action immediately before calling the tool. Only an owner can create
invites. Never use a recovery key unless the user explicitly asks to transfer
room responsibility.

The local Markdown workspace remains canonical when the user is working locally.
Remote changes never silently write back into it.
