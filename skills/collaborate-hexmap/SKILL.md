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
- Without an invite, call `create_room`; provide either a canonical project or
  a title for an empty atlas.
- Treat the returned `accessKey`, invite and recovery key as secrets. Never put
  them in map content, source control, logs or a response to an unrelated user.
- Give the recovery key to the responsible human after room creation.

## Read and edit

1. Call `read_room` before reasoning about a change.
2. Preserve the distinction between source facts and agent interpretation.
3. Submit one bounded semantic intention with `apply_command`, passing exactly
   the revision just read as `expectedRevision`.
4. On `VERSION_CONFLICT` or `LEASE_DENIED`, read again and reconsider the
   change. Do not retry blindly.
5. Use `room_activity` to verify the accepted revision and actor.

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
