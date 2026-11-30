# ADR 0178: A page has a theme of its own, and views in another

Status: accepted, 2026-11-30. Amends 0036 (a view is another width). Follows 0028 (a token
holds a value per theme, drawn under the theme's selector). Story: UP-307.

## Context

A design system can hold themes, the default first, and a token keeps a value per theme
(contracts' `themes.ts`). The Library's boards switch between the first two. A page could not:
the only theme it was drawn in was its canvas's (`canvas.json`'s `defaults.theme`), for every
page at once, and its views (0036) were other widths only. A designer who wanted a screen in
dark switched the whole canvas, or drew a second page dark by hand, with values that were not
the design system's dark ones, which drifted from the first.

## Decision

**A page has a theme of its own.** `FrameLayout` gains an optional `theme`, over the canvas's
`defaults.theme`. A page with none is drawn as before: in its canvas's theme, else in none, the
stylesheet's default.

**A view can be in another theme.** `FrameView` gains an optional `theme`: a view is another
width, another theme, or both, and one with no theme is drawn in its page's, so it follows the
page's changes, while one set to a theme keeps it whatever the page is switched to. A view's id
names its theme: `w390-dark` beside `w390`, and the theme's word alone (`dark`) for a view at
the page's own width (`viewIdFor`). It is the same page drawn again, not a copy: an edit in any
view changes the one document, and the code is the same in every theme, since the theme switches
the tokens' values and not the tree.

**One function answers a frame's theme** (`frameThemeOf` in `canvas-layout.ts`): the view's,
else the page's, else the canvas's; given the design system's themes, a view or a page set to one
it does not have is drawn in its default, the first. The canvas's own theme is drawn as it is
named, as it always was, whatever the design system lists. The canvas's frames, the prototype, a page's variations beside
it and Copy as PNG (which pictures the frame as drawn) ask through it, so a frame is in one theme
wherever it is drawn. Each frame puts its theme on its body as the canvas's was (class and
`data-theme`, `themeWord`), through the defaults its request carries.

**A view in a theme at the page's width does not make the page "drawn in views"** for where an
edit lands (0036): that is a page drawn at more than one width (`drawnAtWidths`), so a page with
only a dark view is still edited at the base, as a page without views is. The header's
breakpoint badge follows the same rule.

**The editor offers themes only where the design system has two or more.** The inspector's Page
section has a Theme select listing them; picking the canvas's theme takes the page's own off, so
it follows the canvas again. The Views menu adds, under "In another theme", each other theme at
the page's width and at each width its views are drawn at. A page's header names its theme when
it is not the default, and a view's names its theme when it is not its page's, beside the
breakpoint. A page or a view set to a theme the design system no longer has is drawn in the
default, its header names the theme struck through (`goneThemeOf`), and a page's Theme select is
shown (even with one theme left) saying the theme is not in the design system.

**Views given as widths alone leave the views in a theme as they are** (`sizeFrame`): a caller
that knows nothing of themes, as `set_frame`'s `views` of widths, sets the views at widths and
takes none in a theme away; a list that names a view in a theme sets them all.

## Consequences

- Nothing drawn before changes: a page without a theme and views without one draw as they did.
- A view at the page's width only in another theme used to be meaningless and now is the way to
  see light and dark side by side.
- Agents (`set_frame`, `get_screenshot`, `read_page`), the page PNGs and the review's pictures
  take a page's and a view's theme in the story's second stage; DESIGN.md's line on the themes a
  product ships in its third.
