# Accessibility

What focus, the keyboard, a screen reader, low vision and large text need beyond the core's
Accessibility rules. These are requirements: when DESIGN.md or a request conflicts with one, tell
the user what fails.

## Contrast

Muted and placeholder text fail first, then a field's border on a tinted surface: compute those
pairs before any other. A border held to `3:1` is one that alone shows a field or a button is
there; one beside a fill, a value, a label or a chevron is a quiet line.

## A second signal beside colour

A link in running text is underlined; a chart's series differ by shape or label as well as hue.

## Focus

The focus ring is `2px` in the ring colour, `2px` off the edge, at full opacity and `3:1` against
what it sits on. Draw the focused state of every control you design yourself.

## Keyboard

- Everything clickable is reached with Tab in reading order; inside one composite control (tabs,
  a menu, a radio group, a list box, a grid) the arrow keys move and Tab leaves it.
- Enter or Space acts; Escape closes the open overlay and returns focus to what opened it.
- A dialog keeps focus inside it while it is open and puts it on its first field or its primary.
- Focus that has to move never falls back to the top of the page; a message it moves to takes
  `tabindex="-1"` so it can hold it.
- A message that stops the person carries its way on (Try another card); a live region is only for
  what doesn't block.
- Typing, ticking or picking never moves focus or submits on its own. A code split into cells is
  the exception: a filled cell moves focus to the next, Backspace in an empty one goes back, and a
  pasted code fills every cell. A date's day, month and year fields wait for Tab.
- A bar fixed to the top pads with `scroll-padding-top`, one at the bottom with
  `scroll-padding-bottom`; the content starts below a top bar, not under it.

## Targets

On desktop, `40×40px` where the density allows; `24×24px` is the floor, not the aim.

## Labels

A placeholder is only an example. Two fields need no label of their own: a search field with its
magnifier, and a field whose row label names it. An error is tied to its field. Mark whichever of
required or optional is rarer, and say what the mark means.

## Structure

One level-1 heading per page. Lists are lists, tabular data is a table, buttons act and links
navigate. A header, a navigation and a main region frame the page. In code, native elements come
before ARIA; a custom control states its role and its state (expanded, selected, pressed,
checked). A live region announces politely; a result count waits until typing pauses, and a line
that only ages ("40 seconds ago") is not announced.

## Names for what has no words

An image that carries meaning has `alt` text saying the meaning; a decorative one has an empty
`alt`. An icon button is named for its action: "Search", not "magnifying glass".

## Text can grow

The layout survives `200%` text size and a `320px` viewport with nothing hidden or overlapping.

## Check

| You see | Fix |
| --- | --- |
| A focus ring at low opacity, or flush with the edge | `2px`, the ring colour, `2px` off, `3:1` |
| A control reached by the pointer only | Reachable by Tab, in reading order |
| An overlay that Escape leaves open, or that drops focus on close | Escape closes it; focus returns to its trigger |
| A custom toggle or disclosure with no state for a screen reader | Its role and its state |
| A toast or "Saved" that a screen reader never hears | A live region |
| Focus shown only by a fill, under `3:1` against the resting one | The ring |
| Text a person needs (a cut name, why a button is disabled) only in a tooltip | On the page: wrapped, or whole where it is opened; a tooltip only repeats or adds, and sits on a focusable element |
| A decorative image with descriptive `alt` | An empty `alt` |
