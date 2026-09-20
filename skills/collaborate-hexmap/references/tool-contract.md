# Remote MCP tool contract

Endpoint: `https://hexmap.org-agents.work/mcp` (Streamable HTTP, authless
transport). Room authority is carried by the opaque `accessKey` returned from
`create_room` or `join_room`.

## Safe sequence

```text
join_room(invite, displayName)
read_room(accessKey, roomId)
apply_command(accessKey, roomId, expectedRevision, command, operationId?)
room_activity(accessKey, roomId)
```

Keep an `operationId` only when retrying the exact same command after a lost
response. Generate a new UUID for a different intention.

## Commands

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
