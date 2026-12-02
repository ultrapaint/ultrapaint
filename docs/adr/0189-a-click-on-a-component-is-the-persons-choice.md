# ADR 0189: A click on a component is the person's choice

Status: accepted, 2026-12-02. Amends 0045 (what a click in the Library does) and 0185 (Components,
one panel). Follows 0093 (the person's preferences). Story: none; asked for in a thread, the
swap by Alt-drag left to UP-340.

## Context

Since 0045 a click on a component in Components inserted it into the selection, and its board
opened from a chevron shown on hover; on a board view, where there is no page to insert into, the
click opened the board (0185). The Overview row at the top opened the Library's board, and was
drawn in muted text, so it read as a title over the list rather than a row of it, with a click
unlike every row under it.

The person browses the components to look at them more often than to place one, and a drag
already places one anywhere. They asked for the click to open a component's board by default, for
a preference that makes it insert instead, for the other action to sit at the row's far right,
shown on hover, and for a drag to show the component itself as it goes, as design tools do.

## Decision

Each surface keeps one job. **Components** is where a component is found, then opened or placed:
the click, the hover action, the menu and the drag are four ways to those two ends. **Settings ›
Appearance › Canvas** is how the canvas behaves for the person (the scroll wheel, the grid), so
what a click on a component does is chosen there, beside them.

- **Clicking a component**, a preference (`componentClick`, Settings › Appearance › Canvas):
  **Opens it**, its board, by default; or **Inserts it** into the selection, or the page, as
  before. Kept with the other preferences, in the browser and the profile.
- **The other action** sits at the row's right (the tile's foot in the grid), shown on hover and
  keyboard focus (`focus-visible`, not a click's focus), never a Tab stop: **Insert** (`+`) under
  Opens it, **Open** (the chevron) under Inserts it. The row's menu keeps both, for the keyboard.
- **On a board view** a click still opens the component's board whatever the choice, and the row
  has no other action: there is no page to insert into.
- **A drag** places a component under either choice, on a page or on the canvas, and is drawn by
  the editor rather than the browser, whose copy of the row and its hover action is not shown.
  As the drag starts, the component is drawn as it would land, in the canvas's theme
  (`drawSpecimen`, given to the drag by `showDragPicture`), and kept while the canvas, the design
  system and the components stay the same, so a second drag of it shows it at once. Over the panels the pointer carries a
  chip with its name, and its picture once drawn. Over the canvas, where it would land, the
  component itself follows the pointer at its own size and the canvas's zoom, faded and dashed
  in the selection's colour, held by its middle so that it lands on the canvas where it is drawn,
  with the line or outline saying where it lands in a page. Leaving the canvas keeps the drag and
  its picture; a drag from outside the editor still ends there.
- **The Overview** is a row like the components': the same text and hover, lit while its board is
  open, a click opening it.

## Consequences

- Under the default the whole list, Overview included, opens what it names; placing is the drag,
  the `+` or the menu.
- Recent still counts only what lands, from whichever of the three placed it.
- Until the picture is drawn, or when it cannot be, the drag looks as it did: the label of where
  it lands under the pointer.
