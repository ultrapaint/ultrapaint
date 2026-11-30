# ADR 0176: A group places its children at their own positions

Status: accepted, 2026-11-30. Amends 0015 (a node's position is its parent's to decide, and only
the canvas gave one), 0016 (a free-layout frame was stacked in reading order) and 0148 (pasted
children positioned absolutely were stacked in reading order).

## Context

A designer could not place a layer at a point inside a page. Only a node on the canvas's top
level kept an `x` and a `y`: inserting or moving a node anywhere else cleared them (`place` in
`ops`), and a group was drawn as a plain `div` whose children follow one another. Both importers
met layouts drawn that way and lost them: the Figma import stacked a frame that places its layers
freely in reading order, and pasted HTML did the same with children positioned absolutely. A
badge in a card's corner, an avatar over a cover or a hand-placed illustration came across as a
pile. UP-202 asks for a group's children at their own positions.

## Decision

- **A group places a child that has an `x` and a `y`** at that point, in pixels from the group's
  top left, and the group keeps the size it is given: placed children do not size it. A child
  without a position stacks as it did, so every page written before draws as it did. A **placed
  layer** is a group's child with a position (design-document's `isPlaced`).
- **Only a group places.** A row, a column and a page lay their children out, so under them a node
  has no position. An instance's children are its component's to lay out. On the canvas's top
  level every node keeps its place, as before.
- **The operations keep a position where a group places it** (`place` in `ops`): an insert or a
  move into a group keeps the node's own `x` and `y`, and leaves one given none stacked; into a
  row, a column or a page clears them. A node moved between the canvas's top level and a group
  drops its place, which meant a place in what held it. A replace puts the new node where the old
  was placed, unless it gives its own. A wrap places the new container at the top left of the
  placed nodes it wraps, and they stack in it; an unwrap puts a group's children where they were
  drawn, a placed child at the group's place plus its own, the others cascading from the group's
  place where it had one. An `update` that makes a group a row or a column clears its children's
  positions.
- **As CSS** (`declarationsOf`, ADR 0024): a group holding a placed child is `position: relative`;
  the child is `position: absolute` at its `left` and `top`. How a parent lays out its children
  gains `group` (`ParentLayout`), which stacks as a block does and places, so a child is placed
  only where its parent is a group. The canvas draws it so, and the Tailwind class writer writes
  `relative`, and `absolute` with `left-*` and `top-*` on the spacing scale (`-top-2`,
  `left-[13px]` off it), which the class reader reads back.
- **A position is the same at every width.** `x` and `y` are fixed fields, and a group has no
  type at a breakpoint, so a breakpoint never makes a placed layer's group a stack. A position at
  a breakpoint is left for later.
- **The importers keep places.** A Figma frame that places its layers freely is a group placing
  each layer at its place in the frame, in the frame's order (the order they are drawn in), with
  the frame's size; a free frame that becomes a page's one child keeps its height. Pasted HTML
  whose children are all positioned absolutely is a group placing each at its `left` and `top` in
  pixels, in their order, with the box's own size; a position in another unit, or from the right
  or the bottom, is put at the group's top left and warned. A block with only some children
  positioned absolutely is still a column, those children in the flow and warned.
- **Agents are told.** The page schema says what `x` and `y` mean, the code rules say how a
  placed layer is written, and `apply_operations` names an `x` or a `y` set where no group places
  it as inert ("only a group places a node at x and y"). The MCP tools' descriptions are
  unchanged.
- **In the editor, a group places what lands in it** (the owner's call, 2026-11-30). Whatever
  lands in a group on the canvas is placed where it is let go: a layer dragged inside or into it,
  one copied with Alt, one from the Library, a group or text drawn in it, a paste at the pointer
  (`placingIn` in `canvas/drag.ts`, `Place`'s `at` in `node-actions`). The drop outlines the
  group and draws no line between its children; a layer moved within its group keeps its place
  among them, which is the order they are drawn in, and one that comes in goes on top. The move
  and the position are one step, with the group's height where it has none and holds no placed
  layer yet (`keepsDrawnHeight`): the height it was drawn at, so it does not collapse. Children
  nobody drags stay stacked. Rejected: reordering with the drop line unless the group already
  holds a placed child, which would make one gesture do two things.
- **The inspector's Position** (`PositionSection`) shows X and Y for layers whose parent is a
  group, Auto while they stack. Typing one places the layer, its other axis where it is drawn,
  the group keeping its height as a drag does; clearing it, or the section's −, stacks it again.
  Its fields are pixels no token stands for, so none is marked outside the design system (ADR
  0136 marks a field that takes tokens).
- **A position starts inside the group's border**, as CSS places it: a drop and Position measure
  from inside the left and top border (`groupInset`; a border width a token gives counts as
  none).

## Consequences

- A group that only holds placed children has the height it is given, and none when it is given
  none: the importers write the source's size, and the editor's drag and Position give the group
  the height it was drawn at. A layer the Layers panel moves into a group keeps the place it had
  in a group, or stacks: the panel orders, and measures nothing to keep a height by.
- Constraints (pinning to the right or the bottom, scaling with the group) are not part of the
  format: a position is from the top left only.
