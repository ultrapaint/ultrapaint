# ADR 0185: One rail, the way back on the canvas, and the prototype behind Play

Status: accepted, 2026-12-02. Supersedes 0053 (two modes). Amends 0045 (the rail and the way to the
boards), 0058 (the place switch), 0075 (how the prototype is entered), 0106 (Problems on the one
rail, no switch to carry its sign) and 0127 (what the right panel's top row holds). Follows 0102
(the editor designed with the design skill). Story: UP-321.

> Amended by [0189](0189-a-click-on-a-component-is-the-persons-choice.md), 2026-12-02: a click
> on a component on the page canvas opens its board by default, or inserts it as the person
> chooses; the Overview is a row like the components'.

> Amended by [0200](0200-the-prototype-is-named-the-presentation.md), 2026-12-03: the prototype
> is named the presentation. Amended by [0201](0201-the-prototype-is-where-motion-is-designed.md),
> 2026-12-03: the rail's Prototype place docks a timeline at the canvas's foot.

## Context

A switch at the top of the canvas held three places: **Canvas**, **Design system** and
**Prototype** (0058). The first two were modes (0053), each with a rail of its own: Canvas had
Agents, Layers, Components (the list placed from) and Changes; Design System had Agents,
Foundations, Components (the components' boards) and Changes. The prototype had no rail at all.
The same Components item meant two things, Layers went away when a colour was opened, and looking
at the design system changed the whole left side under the person. They asked for the canvas to
stay where it is, the design system's boards shown over it from the same rail with a floating way
back, and the prototype one press away at the top right.

## Decision

- **One rail.** Agents, Layers, Components, Design system and Comments, then Problems while there
  is something to fix (0106) and Changes at its foot, the same on the page canvas and on a board
  view (`railTabs`; `railTabsFor` and the surface's rail go). Opening a place never changes the
  main area: a board stays shown whichever panel opens next, until the way back. The command
  palette offers every panel everywhere. "Foundations" on screen is now **Design system**.
- **No modes.** `EditorMode`, `useEditorMode`, `showMode` and the place switch
  (`components/place-switch.tsx`) go. The page canvas is what the editor opens on and what it
  comes back to.
- **Boards over the page canvas.** A foundation or guideline from the Design system panel, or a
  component (its chevron, its menu's Open board, the Overview at the top) from Components, shows
  its board in the page canvas's place (0045's surface, unchanged); the panel and its rail item
  stay where they were, and the board open is lit in its panel. Leaving a board keeps the panel
  open, rather than restoring the one the page had.
- **Components is one panel**: the placing list on both surfaces, under an Overview row. On a
  board view, where there is no page to insert into, a click on a component opens its board; a
  drag still carries it. Layers on a board with no tree says so (**No layers on this board**)
  rather than listing the pages behind it; an app component's board lists its tree, as before.
- **Back to canvas**, a floating button at the top left of the part of the canvas the cards leave
  (under the project's row when the left panel is put away), drawn while a board view is shown,
  takes the page canvas back as it was left, its camera and its selection (`showPageCanvas`,
  `toPageCanvas`). Escape does the same on a board with nothing picked and nothing selected (the
  board surface's `escape`). Picking a canvas, the one shown too, and the browser's back still do.
  This brings back one piece of 0052, the way back, on the canvas rather than in a panel.
- **Play** (named Play prototype), beside the right panel's toggle, opens the prototype (`workspace`
  to `prototype`), drawn wherever the toggle is (the tabs' row, the board inspector's header, the
  row put away) and, with no right panel drawn, alone in a card at the same corner (`PlayCorner`).
  In the prototype that corner holds **× Close prototype**, back to the page canvas as it was left.
  Its tooltip names `workspace:prototype`'s keys; `workspace:design` now takes the page canvas back
  from a board view too.
- **The Prototype tab**, the right panel's third tab beside Design and Code (`RightTab`
  `"prototype"`, `panels/inspector-prototype.tsx`), holds what the prototype follows for the
  selection: a page's frame, its route (with the draft's hint, `editPageUrl`); elements of a page,
  **Goes to**, mixed for a mixed selection. The Design tab no longer has its Prototype section nor
  the Page section's Route. With nothing the prototype follows selected (nothing, a node beside
  the pages, a part of a variation) it says what the tab is for and what to select. The row put
  away keeps all three tabs. A board view's right panel, its inspector with no tabs, is unchanged.
- The prototype is otherwise as it was: its routes in the left panel, the page centred, its bar
  at the bottom, the room at the top kept for Close prototype. `?mode=prototype` and a link that
  names a board open where they name.

## Consequences

- Where the person is reads from the main area itself, a board's tinted canvas with Back to
  canvas over it, rather than from a switch.
- The sync's waits have no dot of their own on Design system: they are Problems' (0106), whose
  item is on the rail from every surface.
- A board opened from outside its panel (a link, a menu's Open board) shows its panel, as before,
  so the board open is lit there.
