# Remote MCP tool contract

Endpoint: `https://hexmap.org-agents.work/mcp` (Streamable HTTP, authless
transport). Room authority is carried by the opaque `accessKey` returned from
`create_map`, `create_room` or `join_room`.

## Interactive ChatGPT maps

In ChatGPT call `create_canvas` to create and display an editable map without a code. It takes the same map fields as `create_map`. The user owns the original canvas and the agent receives an editor accessKey. Do not display credentials. Call `open_canvas` with roomId and accessKey to reopen with current permissions. Headless clients should continue to use `create_map`.

## Create a new map

Use `create_map` for an idea, explanation or outline. Supply stable lowercase
keys, titles and optional descriptions/body text:

```json
{
  "displayName":"Agent name",
  "title":"Map title",
  "territories":[{
    "key":"causes",
    "title":"Causes",
    "units":[{"key":"cause-a","title":"Cause A"}]
  }],
  "relations":[{"from":"cause-a","to":"causes","label":"belongs to"}]
}
```

The server generates canonical IDs, files, colors and coordinates. Use
`create_room` only when the desired result is an empty room or the caller
already has a valid canonical HexMap project.

## Safe sequence

```text
join_room(invite, displayName)
read_room(accessKey, roomId)
build_room_map(accessKey, roomId, expectedRevision, ...), if empty
edit_map / move_units / organize_territory / connect_items / design_map
read_room(accessKey, roomId)
room_activity(accessKey, roomId)
```

Every write takes the exact `expectedRevision` returned by the latest
`read_room` or accepted write. On `VERSION_CONFLICT`, read again and reconstruct
the intended change against the current project.

## Tool routing

| Intention | Tool |
|---|---|
| Discover the public editor, MCP endpoint and creation mode | `server_info` |
| Learn the model or choose a visual grammar | `get_map_guide` |
| Create a complete new hosted map | `create_map` |
| Create an empty room or publish a canonical local project | `create_room` |
| Fill an invited empty room | `build_room_map` |
| Join a room from a reader or editor invitation | `join_room` |
| List rooms already available to one identity | `list_rooms` |
| Change title/description, units or annotations | `edit_map` |
| Move one or more units in one reading | `move_units` |
| Create, assign, detach, edit or dissolve a territory | `organize_territory` |
| Create, edit or remove a directional relation | `connect_items` |
| Create/configure readings; style; fields; visual rules | `design_map` |
| Inspect canonical state | `read_room` |
| Invite a reader or editor as the room owner | `create_invite` |
| Inspect accepted authorship | `room_activity` |
| Unsupported low-level operation | `apply_command` |

`server_info` needs no key. `list_rooms` uses only `accessKey`.
`create_invite` requires the room owner's identity and returns a bearer URL;
choose the narrowest role requested and never put the URL into map content.

## Bounded examples

Add content atomically:

```json
{
  "accessKey":"<secret>",
  "roomId":"room_...",
  "expectedRevision":4,
  "operations":[
    {"type":"add_unit","title":"New synthesis","summary":"Connects the evidence.","position":{"q":4,"r":1}},
    {"type":"add_annotation","title":"How to read","body":"Start at the center.","x":240,"y":80}
  ]
}
```

Move units without changing their territory:

```json
{"accessKey":"<secret>","roomId":"room_...","expectedRevision":5,"viewId":"v-main","unitIds":["n-a","n-b"],"delta":{"q":1,"r":0},"autoGroup":false}
```

Create a semantic territory:

```json
{"accessKey":"<secret>","roomId":"room_...","expectedRevision":6,"action":"create","title":"Interventions","unitIds":["n-a","n-b"],"color":"#9BB4B1"}
```

Create another reading, then configure it with a later revision:

```json
{"accessKey":"<secret>","roomId":"room_...","expectedRevision":7,"action":"create_view","fromViewId":"v-main","title":"Impact × feasibility","grammar":"axes"}
```

`design_map` also supports `update_view`, `remove_view`, `style`,
`define_fields` and `set_visual_rules`. In `style`, unit, relation, territory
title and annotation placement are scoped to one reading.

## Advanced fallback

`apply_command` exposes `project.mutate`, `cells.move` and `cells.moveAxes` for
backward compatibility. Prefer semantic tools: they generate validated entities
and effects, and do not require the model to reproduce the canonical schema.

If `apply_command` is unavoidable, keep an `operationId` only when retrying the
exact same command after a lost response. Generate a new UUID for a different
intention. Use entities from `read_room` as the structural reference. The
complete project is validated atomically; partial invalid structures are
rejected.

For all available effects and current limits, read `docs/REMOTE-MCP.md` in a
HexMap source checkout.
