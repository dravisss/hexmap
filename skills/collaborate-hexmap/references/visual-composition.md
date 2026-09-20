# Visual composition guide

Use this guide when a person asks the agent to create, beautify, reorganize or
explain a HexMap. The goal is a legible argument, not decoration for its own
sake.

## Five independent layers

1. **Content** — unit and territory titles, summaries, Markdown, tags and
   fields. Keep unit titles short; move explanation into summary and body.
2. **Membership** — territories say what belongs together semantically. Moving
   two pieces next to each other does not group them.
3. **Position** — each reading places the same units independently. Avoid
   collisions and keep members of a territory spatially coherent when using
   the territories grammar.
4. **Relation** — explicit directed meaning between units or territories. Use
   sparse relations with short verbal labels such as “enables”, “constrains” or
   “depends on”.
5. **Appearance** — per-reading color, icon, image, labels and routing. Color is
   a visual cue, never the only carrier of meaning.

## Choose the reading grammar

- `territories`: the default for semantic clusters and visible group hulls.
- `mosaic`: a free editorial composition when territorial membranes would add
  noise.
- `axes`: a comparative reading with two explicit dimensions. Define numerical
  fields first when position or 3D height must represent data.

Create another reading instead of duplicating content when the user wants a
different perspective on the same material. Content, territories and relations
remain shared; position and appearance can change per reading.

## A reliable composition pass

1. Use `get_map_guide` if the grammar is uncertain.
2. Create the semantic base with `create_map` or `build_room_map`.
3. Read the room and identify canonical unit, territory, relation and view IDs.
4. Improve the argument with `edit_map`; add a short editorial annotation when
   the viewer needs orientation.
5. Use `organize_territory` for belonging and `move_units` for spatial rhythm.
6. Add only relations that communicate something the layout cannot.
7. Use `design_map` for a second reading, fields, visual rules and selective
   emphasis. Prefer one dominant palette plus a few meaningful highlights.
8. Read the result again and inspect activity. If possible, open `roomUrl` for a
   visual review before declaring the map finished.

## Editorial and epistemic care

- Do not invent source claims. Mark hypotheses, interpretations and questions
  as such in titles, summaries or annotations.
- Preserve the user's vocabulary unless a clearer label is explicitly needed.
- Do not encode a claim only through distance, color or 3D height. Name the
  field, axis, territory or relation that gives it meaning.
- Prefer a smaller coherent map to a dense map whose labels, relations and
  territories compete for attention.
