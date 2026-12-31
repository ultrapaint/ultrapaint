---
colors:
  background: oklch(0.99 0.002 75)
  foreground: oklch(0.25 0.002 75)
  base-foreground: oklch(0.368 0.002 75)
  muted-foreground: oklch(0.492 0.002 75)
  faint-foreground: oklch(0.616 0.002 75)
  primary: oklch(0.53 0.21 263)
  primary-foreground: oklch(1 0 0)
  brand: oklch(0.53 0.21 263)
  brand-foreground: oklch(1 0 0)
  secondary: oklch(0.945 0.002 75)
  secondary-foreground: oklch(0.25 0.002 75)
  muted: oklch(0.945 0.002 75)
  accent: oklch(0.925 0.002 75)
  accent-foreground: oklch(0.25 0.002 75)
  card: oklch(1 0 0)
  popover: oklch(1 0 0)
  border: oklch(0.89 0.002 75)
  input: oklch(0.89 0.002 75)
  input-hover: oklch(0.83 0.002 75)
  ring: oklch(0.53 0.21 263)
  destructive: oklch(0.55 0.21 27)
  success: oklch(0.514 0.142 150)
  warning: oklch(0.548 0.114 80)
  canvas: oklch(0.945 0.004 80)
  board: oklch(0.95 0.012 262)
  blueprint: oklch(0.95 0.025 250)
  blueprint-ink: oklch(0.5 0.13 255 / 14%)
  blueprint-line: oklch(0.47 0.15 258 / 85%)
  specimen: oklch(0.965 0.003 80)
  specimen-dark: oklch(0.24 0.003 80)
  sidebar: oklch(1 0 0)
  rail: oklch(0.965 0.002 75)
  selection: "#3d7bff"
  component: "#8b5cf6"
  agent: oklch(0.53 0.21 263)
  measure: oklch(0.58 0.18 40)
typography:
  heading-xxlarge:
    fontFamily: Cal Sans
    fontSize: 2rem
    fontWeight: 400
    lineHeight: 2.25rem
  heading-xlarge:
    fontFamily: Cal Sans
    fontSize: 1.75rem
    fontWeight: 400
    lineHeight: 2rem
  heading-large:
    fontFamily: Cal Sans
    fontSize: 1.5rem
    fontWeight: 400
    lineHeight: 1.75rem
  heading-medium:
    fontFamily: Cal Sans
    fontSize: 1.25rem
    fontWeight: 400
    lineHeight: 1.5rem
    letterSpacing: 0.01em
  heading-small:
    fontFamily: Allo Variable
    fontSize: 1rem
    fontWeight: 600
    lineHeight: 1.25rem
  heading-xsmall:
    fontFamily: Allo Variable
    fontSize: 0.875rem
    fontWeight: 600
    lineHeight: 1.25rem
  heading-xxsmall:
    fontFamily: Allo Variable
    fontSize: 0.75rem
    fontWeight: 600
    lineHeight: 1rem
  body-large:
    fontFamily: Allo Variable
    fontSize: 1rem
    fontWeight: 400
    lineHeight: 1.5rem
  body:
    fontFamily: Allo Variable
    fontSize: 0.875rem
    fontWeight: 400
    lineHeight: 1.25rem
  body-medium:
    fontFamily: Allo Variable
    fontSize: 0.875rem
    fontWeight: 500
    lineHeight: 1.25rem
  body-semibold:
    fontFamily: Allo Variable
    fontSize: 0.875rem
    fontWeight: 600
    lineHeight: 1.25rem
  body-small:
    fontFamily: Allo Variable
    fontSize: 0.75rem
    fontWeight: 400
    lineHeight: 1rem
  body-small-medium:
    fontFamily: Allo Variable
    fontSize: 0.75rem
    fontWeight: 500
    lineHeight: 1rem
  code:
    fontFamily: Geist Mono Variable
    fontSize: 0.75rem
    fontWeight: 400
    lineHeight: 1.25rem
rounded:
  sm: 0.25rem
  md: 0.375rem
  lg: 0.625rem
  xl: 0.75rem
  2xl: 1rem
spacing:
  base: 0.25rem
---

## Overview

Ultrapaint is a design tool that lives in a code repository: designers and developers draw pages
on a canvas with their product's own components and tokens, beside the coding agents that read and
write them. People sit in it for hours, so it is compact and quiet, and the design on the canvas is
always the loudest thing on the screen.

The feel is a drafting table under a lamp: warm graphite instruments around paper-white work. It is
technical and exact, made a little warmer by its neutrals and by a face with round, geometric forms.
One colour, ultramarine (the pigment in the name), marks what the user acts on: the primary action,
a checked control, the tool in hand, the focus ring. References: Figma UI3's floating panels and
bottom toolbar, a quiet restraint.

Dials: warm temperature, compact density, soft shape (6px controls, 12px cards), restrained accent,
geometric type voice, no imagery, terse tone.

The editor has two themes on one set of roles, light (warm paper) and dark (warm graphite).

### Beliefs

- Undo over asking first: what can be taken back happens at once, and a toast offers Undo.
- The design over the chrome: the canvas is the loudest thing on the screen; panels recede.
- Dense over airy: people work in it for hours, so more fits in view before anything scrolls.
- The person's go over automation: an agent runs only on what the person sends; the editor drafts.
- Plain words over clever ones: one name for each thing, the same on every screen.

## Colors

- Neutrals are warm graphite (hue 70 to 80, chroma under 0.006). In dark the panels, cards
  and popovers are lighter than the canvas under them. In light they are white over a paper-grey
  canvas.
- Four levels of text, each plainly apart from the next. {colors.foreground} for what is read first
  (titles, a page's name, the current item, a value someone set, labels of actions);
  {colors.base-foreground} for the running text and the names under a title (a layer, an agent's
  answer), about 10:1; {colors.muted-foreground} for what qualifies it (an inspector row's label, a
  value nobody set, a hint, an idle icon), about 6:1; {colors.faint-foreground} for what is found
  only when looked for (an age, a count, a shortcut, a placeholder, a layer's icon), about 3.7:1.
- The default contrast is 30 in light and in dark; High draws every colour preset at
  70 or more, and System follows the computer. A person's own Custom keeps the contrast they set.
- {colors.primary} (ultramarine) is the one colour of the chrome: the one primary button of a view,
  a checked switch or checkbox, a chosen day, the filled part of a slider, a meter or a progress
  bar, the current step, the line at a navigation's open name, the active tool, the focus ring.
  Never on headings, icons or rows.
  Ultramarine is the default accent; the person may pick another in Settings › Appearance (teal,
  green, orange or graphite), which takes its place in every role above and nowhere else.
- Selected and hovered rows, the active tab, the current rail item: a neutral fill
  ({colors.accent}), never a wash of blue.
- {colors.destructive} for deleting and errors: red text on a 10–15% tint. {colors.success} and
  {colors.warning} are status dots and icons beside a word, never fills.
- {colors.specimen} is the paper a component's picture lies on (the Library's tiles): a dimmed
  paper in both themes, `oklch(0.965 0.003 80)` in light and `oklch(0.9 0.003 80)` in dark, so a
  tile is never the brightest thing in the chrome. A picture in one of the design's dark themes lies
  on {colors.specimen-dark} instead: the paper follows the picture's theme, never the editor's.
- {colors.blueprint}, {colors.blueprint-ink} and {colors.blueprint-line} are Ultrapaint Dev's look
  (ADR 0005): blueprint paper and its grid under the whole tab strip from the window's left edge,
  fading out towards the right, its drawn lines in the room past the +, and a line of its blue along
  the window's top: `oklch(0.22 0.06 257)`, `oklch(0.85 0.06 245 / 12%)` and `oklch(0.88 0.07 245 /
  80%)` in dark. It stays under what sits on it: its papers keep the tabs' muted names at least as
  readable as the plain strip (5.6:1 in light, 6.1:1 in dark), its grid is faint and its drawing at
  half strength. Never anywhere else, nor in the release; nothing in it moves.
- The canvas's own language: {colors.selection} on a plain element, {colors.component} on a
  component instance, the person's accent on an agent's work, and
  {colors.measure} on a distance measured with ⌥ and the line a frame moved by its name snaps to,
  the same in both themes and never an error (ADR 0024). These stay off the panels' chrome otherwise; the one bar that says a component is edited
  in place is edged in {colors.component}, the instance's own outline.

## Typography

Atlassian's semantic type tokens: seven headings and three bodies, each carrying the face, size,
line height, weight and tracking, and the only way the editor sets type. The page-size headings,
20px and up, are Cal Sans; the small headings and the bodies Allo; blocks of code Geist Mono. A
path, URL, route or file name is words, in Allo; a path alone on its line is cut at its start, so
its file name stays (a route, a list of files and a sentence keep the end cut).
Cal Sans has one weight, its 400, never made bold. Allo is the variable font with its
roundness pinned at 20 in the file; its optical size spaces it for its size, so its
tokens are tracked 0, and a small heading is set apart from the text by weight, 600.

- `font-heading-xxlarge` 32/36, `-xlarge` 28/32, `-large` 24/28, `-medium` 20/24: for a page
  of the editor's own that needs them (a settings page's title is `-medium`); its panels and
  dialogs use the two below.
- `font-heading-small` 16/20 at 600: a dialog's or a page's title.
- `font-heading-xsmall` 14/20 at 600: a panel's, a section's or a card's title, a field's label.
- `font-heading-xxsmall` 12/16 at 600.
- `font-body-large` 16/24: a page's lead, where there is one.
- `font-body` 14/20: everything read.
- `font-control` 14/20 at 500: control text (a button's, a tab's, a toggle's, a segmented
  item's, a menu item's, a heading typed among a list's items). `font-field` 14/20 at 400: the
  value a field, a select or an option holds. In a small control they are `font-body-small-medium`
  and `font-body-small`.
- `font-body-medium` 14/20 at 500: names in a list, a word set apart in running text.
- `font-body-semibold` 14/20 at 600: bold in running text, a table's header.
- `font-body-small` 12/16: what qualifies its neighbour: a size, a route, a time, a hint, a
  description, an inspector row's label, a menu's group label.
- `font-body-small-medium` 12/16 at 500: keys, counts, badges, avatars' initials.
- `font-code` 12/20 mono: a value or a command on its row, or a block of lines; never a path,
  URL or file name.

Emphasis is a token of its own, a body at Atlassian's `font.weight.medium` or `semibold`, never a
weight added to a token.

An inspector's section title is `font-heading-xxsmall` in the foreground; the rows under it carry
their label in `font-body-small` muted and their value at the same size in the foreground, a step
under it (`text-base-foreground`) while it is only what is in effect, and muted for a word for
nothing (None, Mixed). A section that holds nothing yet has a muted title. A group's name over a list of
names is `font-body-small` muted, quieter than the names it groups.

## Layout

A 4px scale. Controls 32px (24 small, 36 large: `h-control`, `h-control-sm`, `h-control-lg`), a
list's rows 28px (`h-row`), a line in a chat 32px, panel headers 44px. An inspector, what opens from
it and every menu are `dense`: controls and rows 24px, their text 12px; 8px between an inspector's
rows, and around a menu's rows and dividers.
At a side panel's narrowest, its controls keep their size: their gaps and padding give first, then a
label is cut, with the whole of it in its tooltip. An agent's permission card is the exception: its
answers are read whole before one is picked, so a long one wraps and its button grows.
The main controls around the canvas are larger: the rail's items 40px with a 20px icon on a 48px
rail, the canvas's tools 36px with an 18px icon.
Panel padding 8px around rows, 16px for text: a panel's title starts on its rows' text edge. A
section's title stands 24px further from the group above it than rows do from each other. A divider
in a bar is a short rule centred on the bar's line. The Components panel's groups, whose titles
share their noun, have a hairline on the text edge midway between them. The editor fills the window: the canvas with
three floating cards over it, 8px from the window's edge and from each other. Dialogs are 28rem
wide by default, 20px padding. A list's last row keeps the panel's padding under it.

## Elevation & Depth

The canvas is the ground. The left card, the right card, Back to canvas, Play and the tools float
over it: {colors.sidebar}, a hairline border, `shadow-floating`. The small ones (the tools, the
Actions bar's field, a banner, Play and Present's bar) are glass: the design under them shows
through as soft colour, pulled towards the bar's own lightness, so its words keep about 4.5:1 over a
black page and a white one. A card that fills the window's height, a menu and a list stay solid. The
frame of the left card and of Settings has a paper grain, still and barely there. With a high
contrast, or a computer that asks for less transparency, the glass is solid; at a high contrast
the grain goes too. The left card has two levels: its
frame (the project, the canvas picker, the rail) on {colors.rail}, a step down in both themes, and the panel raised
inside it on {colors.sidebar}, flush with the card's edges, a hairline and a 10px corner only where
it meets the frame. A dialog with a list of its own sections takes the same two levels. The current
item of such a list is raised the same way, so it reads as the panel it opens. Menus, popovers and
tooltips sit above with `shadow-overlay` and a hairline ring; dialogs with `shadow-overlay` over a
30% (light) or 60% (dark) black backdrop, no blur. Inside a card, depth is a filled field or a
hairline, never a shadow; a group of rows on a panel is drawn by its hairline alone, and a field or
a track ({colors.muted}) sits a full step over the panel.

## Shapes

{rounded.md} (6px) for controls: buttons, fields, rows, menu items, tabs. {rounded.sm} for keys and
checkboxes. {rounded.lg} (10px) for popovers and inner cards, and for the rail's items and
the canvas's tools, the larger controls. {rounded.xl} (12px) for the
floating cards and menus. {rounded.2xl} (16px) for dialogs. Avatars, badges and switches are fully round.

## Components

How the product behaves where a situation comes back (what asks first, which surface a task opens
in, an empty or failed panel, a row's actions and errors, work that takes time) is in its patterns,
`docs/designs/patterns/`.

- Button: `default` (ultramarine) for the one action a view is for; `secondary` for a quieter filled
  action; `outline` beside a primary; `ghost` for toolbar and panel actions (the most common);
  `destructive` for delete, apart from the others.
- What is typed in (a text field, a text area, a number field, a field with a list) is filled
  ({colors.muted}) with no edge at rest. What is chosen from (a select, a button that opens one) is
  outlined in {colors.border} with no fill, its chevron always shown. In the inspector, a
  field typed into shows its chevron only under the pointer or the focus; one picked by name (a
  font, a weight) shows it always. On hover
  a quiet edge in {colors.input-hover} (about 1.5:1); on focus a 2px solid edge in {colors.ring} (the
  border and a 1px ring), 1px in the inspector, where thirty stand close. A composer's box (a chat's, the start
  screen's prompt, the selection's ask) is the exception: it keeps a quiet edge in {colors.border}
  at rest, since its fill is barely a step off the panel and a
  placeholder is all it holds when empty.
- Keyboard focus is a 2px solid ring in {colors.ring} on every other control, never a tint of it nor a
  fill alone. Around a control filled with a strong colour (the primary button, a switch, the active
  tool, an open comment's pin) it stands 2px off, or it would be lost in the fill; a destructive
  button's is {colors.destructive}. In a menu or a list that opens, where the pointer and the keys
  move one highlight, the highlight is the row's fill.
- A context menu is words in groups: no icons, no headings, a hairline between groups, the keys
  faint at the end of the row, Delete last and alone. A row's ⋯ opens the same menu.
- A list a field opens says each option once, by its name: a value beside it only where the name
  does not tell it, never a description. A colour's has Tokens, Palettes and Custom as tabs.
- Tabs: a segmented control (muted track, raised chip) to switch views inside a card.
- Tooltips: a short name and the keys. One that has more to say than a name (why a control is
  off, where a value comes from, what a status means) says it in a sentence or two, the
  name first when there is one. No arrows.
- List rows sit 2px apart, so their fills never touch; a row's keyboard focus is the 2px ring
  around the whole row. Checkboxes and off switches are edged in {colors.muted-foreground}; a
  checkbox's focus is a 2px ring 2px off it.
- A diff's added lines are the foreground on {colors.accent}; removed ones {colors.destructive} on
  its 10% tint; context muted.
- A select in a form row is the default select, filled as a field, never a quiet value
  and chevron; it and a field there are 13rem wide, on the row's right edge. A path, or a list of
  paths (one field each, with its remove and an Add after them), fills the row's control column.
- A settings dialog lists its sections under small muted labels of whose they are (You, the
  project, This computer), a search over them; a page is one centred column under its title, its
  rows in hairlined groups. A line under a setting's name only where the person would otherwise get
  it wrong. A setting changed from its default has a reset arrow after its name.
- A chat is text on the panel. A person's message is a filled bubble, without a face; an agent's
  answer has no box. A box with an edge is something the person is asked: a question or a permission.
  What waits to be sent docks on the composer's top edge. Work in progress is one line, the painted squiggle and a light passing through its
  words. The time and the actions of a message show under it on hover or focus.
- A group's title is `font-heading-xsmall` in the foreground, its note under the title, at most
  28rem wide.

## Motion

Hover and press change colour in 100–150ms. Menus and popovers enter from 95% scale and transparent
in 150ms on `--ease-enter`; dialogs in 150–200ms. 

An agent at work is paint in the person's accent, laid by the brush of the mark, everywhere: stroke
after stroke across what it changes on the canvas and across the message box, wet at the front and
drying behind, and a squiggle painted over and over as its icon. Sending a message and a change that
lands are one stroke each. At rest nothing moves, nor under the pointer; under Calm or reduced
motion the paint lies still.

## Content

Terse and plain: the noun and the number ("Design system", "New chat", "3 pages"). No
exclamation marks.

## Do's and Don'ts

- Do keep every text in a role; never `text-xs` or `text-[11px]`.
- Do keep the chrome quieter than the design: no colour but ultramarine for what is acted on.
- Do use a neutral fill for selection in lists, menus, rails and tabs.
- Do reuse the inspector's fields in a plain popover rather than drawing a bespoke diagram.
- Don't put a shadow on anything inside a card.
- Don't use the canvas's selection or component colours on the chrome; the bar of a
  component edited in place is the one exception.
- Don't draw a tree's guide lines across a row's fill.
- Don't put an icon in a context menu, nor glass on anything taller than a bar.
- Don't use the browser's `title` for a tooltip: the system Tooltip.
