# Layout grammar

## Free canvas

- Each hexagon uses axial `q` and `r` coordinates.
- Hexagons with the same `clusterId` should usually form one connected component.
- Cluster position emerges from member coordinates; there is no separate absolute cluster origin.
- Moving a cluster means applying the same axial delta to all its members.
- An ungrouped hexagon uses `clusterId: null`.

## Axes

- `axisPosition.x` and `axisPosition.y` are normalized from 0 to 1.
- Semantic axis values belong in custom fields.
- `layout.axes` stores labels, ranges, and drawing frame.
- Cluster membership remains visible through border color and the editorial key; giant enclosing hulls are intentionally suppressed.

## Editorial cluster labels

Labels are placed automatically around the hull using collision-aware candidates. Keep titles short enough to scan. The label is also the handle for moving the entire cluster.

## Text annotations

Use annotations for framing and interpretation, not for entities that should participate in the topology.
