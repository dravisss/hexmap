---
name: compose-hexmap
description: Arrange, style, and route a HexaMap Studio JSON map after its semantic content exists. Use when the user asks to organize hexagons into honeycombs, position or move clusters, choose free-canvas or X/Y axes, establish visual hierarchy, add images, color by fields, place annotations, or improve arrow routing.
---

# Compose HexaMap

Turn a valid semantic map into a legible spatial composition.

## Workflow

1. Validate the input before changing layout.
2. Choose one template:
   - `free` for exploratory grouping and recombination;
   - `axes` when X and Y encode explicit variables.
3. In free layout, keep every initial cluster topologically connected unless separation is deliberate.
4. Give clusters enough negative space for editorial labels and outward arrows.
5. Prefer compact honeycombs over long arbitrary chains.
6. Keep `routing.mode = auto` by default. The renderer evaluates both curve directions, obstacles, labels, crossings, and map interior. Use assisted offsets only for a deliberate override.
7. Use images selectively and preserve text contrast.
8. Use field-based coloring only when the field has analytical meaning.
9. Fit the viewport around the complete composition, including annotations.
10. Revalidate and audit after layout.

## Deterministic helpers

Use `scripts/layout_map.py` to apply free or axes layouts and `scripts/reset_routes.py` to return all relations to automatic routing.

Read `references/layout-grammar.md` and `references/routing-guide.md` before making manual placement decisions.
