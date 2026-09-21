# Local and hosted handoff

## Select the boundary

- Choose **local** when the durable source must remain Markdown/YAML on the
  user's machine, when offline use matters, or when content must not reach the
  collaboration service.
- Choose **hosted** when people and agents need one shared live room and a local
  canonical workspace is not required.
- Choose **hybrid** when a validated local project should be published as an
  independent collaborative copy.

Do not publish because collaboration might be useful. Creating a room or invite
changes external shared state and requires the user's request to cover it.

## Publish a local project

1. Finish local validation and visual audit.
2. Load the canonical HexMap project represented by the workspace.
3. Call `create_room` with that project and a human-readable `displayName`.
4. Return `roomUrl` and hand the recovery key only to the responsible human.
5. If sharing was requested, create the narrowest reader or editor invitation.
6. Read the room back and record its confirmed revision.

The room is a copy. Later remote changes do not write into the local workspace,
and later local changes do not update the room.

## Recover a hosted copy locally

1. Call `read_room` with authorized room access.
2. Save or export the returned canonical project only when the user requested a
   local copy and the destination is in scope.
3. Label the result with the source room and revision.
4. Do not overwrite an existing local workspace silently; use the normal
   backup and validation path.

## Completion evidence

For hosted or hybrid delivery report the public room URL, confirmed revision,
participant authority, and any local artifact paths. Never include access keys,
invite tokens, recovery keys, cookies or raw secret-bearing URLs in logs,
commits, map content or unrelated responses.
