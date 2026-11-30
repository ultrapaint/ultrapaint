# ADR 0170: A box's border is the same on every side, or side by side

Status: accepted, 2026-11-30. Follows 0015 (design documents and their operations) and 0026 (one
node per line). Amends 0148: pasted markup keeps a border on some sides.

## Context

A border was one colour, style and width, drawn on all four sides. A designer asking for a
divider as a row's bottom rule, a sidebar's right edge or a tab's active bar could not have it.
In two weeks of usage logs, across two client projects, agents worked around it: a CSS width
string on the whole border (`"0 0 1px 0"`), a divider node of its own, an underline drawn as a
bottom border, and a review finding asking for a list's dividers that the format could not hold.
Pasting HTML left such a border out, with a warning. UP-251 asks for a border on some sides.

## Decision

- **A border is a border or its sides, as padding is a length or its sides.** `border` takes the
  one form, `{ color?, width?, style? }`, unchanged, or the sides form, `{ style?, top?, right?,
  bottom?, left? }`, each side `{ color?, width? }` (contracts' `BoxBorder`, `BorderSides`). A
  side left out has no border; a side drawn has a width of 1 and the text's colour unless it says
  otherwise, as the one form has. The sides form names at least one side, which tells the two
  apart. Every page written before reads and draws as it did.
- **One style for the box.** Tailwind has no class for a style per side, and no log asked for
  one. Pasted markup whose drawn sides differ in style is drawn in the first one's, warned.
- **Pasted markup draws a side as a browser does**: where it has a width and a line. The class
  reader gives classes Tailwind's reset, a solid line, so `border-b` alone is a solid bottom; an
  inline width with no line draws nothing, as it did.
- **Sides that all agree are written as one border** by the operations (design-document's
  `border`, `settleBorder`), on an update, at a breakpoint and in a node put in, so the common
  case reads as it does today. A sides form given a colour or a width of its own draws neither:
  `apply_operations` names it among the fields that did nothing, and the page drops it.
- **Every reader and writer follows.** The style writer declares each side drawn as its own
  width, style and colour, so a side left out draws nothing on the canvas, which has no reset.
  The Tailwind class writer writes each side's width (`border-b`, `border-b-2`, sides alike as
  one: `border-y`, `border`), the style once (`border-dashed`), then each side's colour
  (`border-b-<colour>`); the class reader reads the same classes back. A side's colour is a
  colour used (`border.bottom.color`), recoloured with the others in one update, and checked off
  the system as a border's is. The design checks take a control's edge from the side whose border
  stands out most, so an underlined field has its edge.
- **The inspector's Border section** shows one Width, Style and Colour while every side agrees,
  and a row per side (its width and its colour) with the Style below once the sides differ, split
  and joined by the sides control padding has (`EachSide`). A value set while joined is set on
  every side, which joins them again; a side's width cleared takes the side off.

## Consequences

- At a breakpoint, a border's sides lay over the sides below it, as padding's do: a bottom alone
  at `md` over a border on every side keeps the other three.
- A component look's part keeps the one form (`PartStyle.border`): its sides are its own story.
- Figma's per-side strokes are read once the importer takes them up, as its own story.
