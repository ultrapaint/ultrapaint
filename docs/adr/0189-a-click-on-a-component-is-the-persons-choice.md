# ADR 0189: A click on a component is the person's choice

Status: accepted, 2026-12-02. Amends 0045 (what a click in the Library does) and 0185 (Components,
one panel). Follows 0093 (the person's preferences), 0102 (the editor designed with the design
skill).

## Context

Since 0045 a click on a component in Components inserted it into the selection, and its board
opened from a chevron shown on hover; on a board view, where there is no page to insert into, the
click opened the board (0185). The Overview row at the top opened the Library's board, and was
drawn in muted text, so it read as a title over the list rather than a row of it, with a click
unlike every row under it.

The person browses the components to look at them more often than to place one, and a drag
already places one anywhere. They asked for the click to open a component's board by default, for
a preference that makes it insert instead, and for the other action to sit at the row's far right,
shown on hover.

## Decision

- **Clicking a component**, a preference (`componentClick`, Settings › Appearance › Canvas):
  **Opens it**, its board, by default; or **Inserts it** into the selection, or the page, as
  before. Kept with the other preferences, in the browser and the profile.
- **The other action** sits at the row's right (the tile's foot in the grid), shown on hover and
  focus, never a Tab stop: **Insert** (`+`) under Opens it, **Open** (the chevron) under Inserts
  it. The row's menu keeps both, for the keyboard.
- **On a board view** a click still opens the component's board whatever the choice, and the row
  has no other action: there is no page to insert into.
- **A drag** places a component under either choice, on a page or on the canvas. What the pointer
  carries is a chip with the component's name, over its picture when the grid drew one, rather
  than a picture of the whole row and its hover action.
- **The Overview** is a row like the components': the same text and hover, lit while its board is
  open, a click opening it.

## Consequences

- Under the default the whole list, Overview included, opens what it names; placing is the drag,
  the `+` or the menu.
- Recent still counts only what lands, from whichever of the three placed it.
