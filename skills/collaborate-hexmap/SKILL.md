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

- With an invite, call `join_room` using a distinct, human-readable agent name.
- When the user asks for a new map, call `create_map` with semantic territories,
  units and relations. Do not manufacture canonical IDs, files or positions.
- Use `create_room` only for an intentionally empty room or a canonical project
  that already exists.
- Treat the returned `accessKey`, invite and recovery key as secrets. Never put
  them in map content, source control, logs or a response to an unrelated user.
- Give the recovery key to the responsible human after room creation.

## Read and edit

1. Call `read_room` before reasoning about a change.
2. Preserve the distinction between source facts and agent interpretation.
3. If the invited room is empty and the user asked for a complete map, use
   `build_room_map`, passing exactly the revision just read.
4. For a bounded change to existing content, use `apply_command` with that same
   `expectedRevision`.
5. On `VERSION_CONFLICT` or `LEASE_DENIED`, read again and reconsider the
   change. Do not retry blindly.
6. Use `room_activity` to verify the accepted revision and actor.

Prefer `project.mutate` for semantic content and structure. Use `cells.move` or
`cells.moveAxes` only for an explicit spatial intention. The service validates
the complete project, acquires the same leases as the UI, persists a receipt and
broadcasts accepted effects to connected people and agents.

## Authority

Reading a room is allowed by the invitation role. Creating invitations, rooms,
or edits changes external shared state: ensure the user's request authorizes the
specific action immediately before calling the tool. Only an owner can create
invites. Never use a recovery key unless the user explicitly asks to transfer
room responsibility.

Read `references/tool-contract.md` when constructing commands or connecting a
new MCP client.
