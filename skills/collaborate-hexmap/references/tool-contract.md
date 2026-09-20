# Remote MCP tool contract

Endpoint: `https://hexmap.org-agents.work/mcp` (Streamable HTTP, authless
transport). Room authority is carried by the opaque `accessKey` returned from
`create_map`, `create_room` or `join_room`.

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
apply_command(accessKey, roomId, expectedRevision, command, operationId?), for advanced edits
room_activity(accessKey, roomId)
```

Keep an `operationId` only when retrying the exact same command after a lost
response. Generate a new UUID for a different intention.

## Commands

Do not construct these commands to create a whole map. Use `create_map` or
`build_room_map`; the commands below are for bounded edits to existing work.

```json
{"name":"cells.move","viewId":"main","ids":["note-id"],"delta":{"q":1,"r":0},"autoGroup":false}
```

```json
{"name":"cells.moveAxes","viewId":"axes","ids":["note-id"],"delta":{"x":0.1,"y":-0.05}}
```

```json
{
  "name":"project.mutate",
  "label":"Atualizou a hipótese",
  "effects":[
    {"kind":"note.upsert","entity":{"id":"hypothesis","title":"Hipótese","summary":"...","bodyMarkdown":"...","tags":[],"fields":{},"visual":{"mode":"text","image":{}},"sourcePath":"notas/hypothesis.md"}}
  ]
}
```

Use entities from `read_room` as the structural reference. `note.upsert` may
need a corresponding `view.upsert` containing its position. The complete
project is validated atomically; partial invalid structures are rejected.

For all available effects and current limits, read `docs/REMOTE-MCP.md` in a
HexMap source checkout.
