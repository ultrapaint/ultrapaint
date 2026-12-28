# The editor's type is set by semantic tokens alone, in three faces, and its controls are ui-sdk's

The editor's chrome sets every text with one of a fixed set of `font-*` type tokens, each carrying
its face, size, line height, weight and tracking. Cal Sans sets the page-size headings, Allo
everything else, and Geist Mono only blocks of code. The designs on the canvas are untouched: they
draw in shadow roots with their own sheets. Its controls are ui-sdk's, wrapped in `components/ui`.

## Type is set by the `font-*` tokens and nothing else

`styles.css` defines a semantic scale, one utility per token: `font-heading-xxlarge` to
`font-heading-xxsmall`, `font-body-large`, `font-body` and `font-body-small`. Emphasis is a token,
not a weight after one (`font-body-medium`, `font-body-semibold`, `font-body-small-medium`).
A control's text has its own two tokens, 14/20: `font-control` at 500 for a button's, a tab's, a
toggle's, a segmented item's or a menu item's label, and `font-field` at 400 for the value a field, a
select or an option holds. They are the size of the text around them and stay tokens of their own,
so a control's text is set in one place. A small control's text, and a line that qualifies another,
is 12/16: `font-body-small-medium`, `font-body-small`.

A control's height is a spacing step, `h-control` (32px), with `h-control-sm` (24) and
`h-control-lg` (36), so a button, a field and a tab list on one line read one height. An inspector
is denser, since it is worked in all day and shows thirty values at once: the `dense` utility, on
the panel, makes its controls and rows 24px and their text 12/16 at weight 450, labels and values
in one size, and what opens from a field takes it with it (`components/ui/density.ts`). A dialog is
a place of its own and does not. A menu is `dense` wherever it opens: twenty lines are read at a
glance, 8px in from its edge and 8px from each divider. A row of a select or a list elsewhere is
`h-row` (28px), under a control's, so a list shows as many at once as its text allows. `cn` knows
the steps too.

The theme clears Tailwind's own type (`--text-*`, `--font-*`, `--font-weight-*`, `--leading-*`,
`--tracking-*` are `initial`), so `text-sm` or `font-medium` draw nothing; what it cannot clear
(`leading-5`, an arbitrary `text-[13px]`) `apps/web/src/typography.test.ts` keeps out. The editor's
`cn` (`apps/web/src/lib/cn.ts`) knows the tokens, so a later token drops an earlier one, and
`lib/cn.test.ts` keeps it in step with `styles.css`. A new emphasis is a new token in
`styles.css`, `cn.ts` and `DESIGN.md`, never a class beside a token.

## Cal Sans for the page-size headings, Allo for the rest

The faces are custom properties outside the theme, read only by the tokens: `--face-display`
(Cal Sans), `--face-text` (Allo), `--face-code` (Geist Mono). Cal Sans sets the headings of 20px
and up; it has one weight and is never synthesised bold (`font-synthesis: none`). Allo sets the
small headings at 600 and every body, tracked 0, since its optical size spaces it for its size. A
small heading is told from its text by weight, not face.

Allo's roundness is pinned in the file, not in CSS: `apps/web/src/fonts/AlloVariable-ROND20.woff2`
is the variable font with `ROND` instanced at 20, declared as `"Allo Variable"`, beside `OFL.txt`
and a README with the command that makes it. As a `font-variation-settings` the roundness would
either not hold in every browser or, set on an element, be inherited by designs on the canvas set
in a face with a `ROND` axis. The cost: changing the roundness or Allo's version is making the
file again. The splash in `index.html` and the boards' documentation (`UI_FONT`) take Allo too.

## Geist Mono is for blocks of code alone

`font-code` (12/20) sets a block of code's lines and nothing else: the Code tab, a diff, a
terminal's or tool's output, a log, a code block in a message, a command in its box to copy.
`apps/web/src/typography.test.ts` keeps `font-code` to the files that draw such a block, so adding
the mono anywhere is a deliberate change to its list. A `code`, `kbd`, `samp` or `pre` element takes
the face around it.

Everything else is in Allo by its place's token: a token's name and value, a tag, a version, a
slash command, a class, an error. A word marked as code in a sentence is the sentence's token in
the foreground. A token is told apart by its place, not its face.

## A path is set in the text face and cut at its start

A path, URL, route, host, file or folder name is set in a `span` in the body face, never
`font-code`: muted `font-body-small` under a name, the row's token as a row's content, the
foreground in a muted sentence. A path on one line is cut at its start (`CutPath`), so the last
folder or the file name stays in sight and the tooltip shows it whole; a remote project's `host:`
stays whole before its folder. A route keeps the end cut.

## A failed load is said in the empty state's form

A panel whose content did not load says so where the content would be, as its empty state does
(`PanelFailed`, on `PanelEmpty`, in `apps/web/src/components/panel.tsx`): a muted alert icon, the
panel's own words ("The layers didn’t load"), the reason when known, a small secondary Try again,
and `role="alert"`. It takes no red: the red box is for something the person can read and fix
(git's words under a commit, a file that is not a valid page), and a failed read is neither.
Changes keeps its red box with git's words.

## A control is ui-sdk's, behind one wrapper in `components/ui`

Every control of the editor whose behaviour a library gives (a button, a menu, a select, a dialog,
a toast) is `@ui-sdk/react`'s, wrapped once in `apps/web/src/components/ui/`, in a file and under
names that are ui-sdk's (`menu.tsx`: `Menu`, `MenuContent`, `MenuItem`). The look is the wrapper's
classes over the tokens of `theme.css`: ui-sdk's `web.css` and `--ui-*` tokens are not loaded, only
its `layer.css`. In `apps/web`, Biome refuses an import of `@ui-sdk/react` outside that folder, of
`@ui-sdk/core` outside it, `animations/`, `canvas/`, `panels/` and `lib/`. In every package it
refuses `@base-ui/*`, `@floating-ui/*` and `sonner`, the libraries ui-sdk took the place of, and
`pnpm test:guards` refuses them in a `package.json`. A page mounts one `OverlayHost`, which draws what `toast()` says.
Every ui-sdk component that draws something has its wrapper before a feature needs it, so none is
styled on the spot, and each is shown in its states on the Controls page (`docs/development.md`).
The editor's fields and pickers are among them: a number, a colour, a choice among a few, a select,
suggestions under a field, the prompt with its tokens and a drop of files run on ui-sdk's through
`components/ui`, and what is ours (steps, units, unset values, a colour's notation) is in the
component over the wrapper (`number-field.tsx`, `color-pick.tsx`). The browser's own select, number,
colour and radio are drawn nowhere (`native-fields.test.ts`).
The system components are ui-sdk's too, drawn inside their frames (ADR 0015), with wrappers and looks
of their own: the editor's controls and the designs' change apart.

Two libraries' popups are never nested: each keeps its own list of what is open, so an Escape or a
press outside would close the wrong one. That is why the editor and its frames hold one library,
whole.

What the wrappers settle over ui-sdk:

- A popup is drawn in `<body>` and in the browser's top layer, so none has a `z-index`.
- Escape over an open tooltip closes it and goes on to what is under it (`tooltip.tsx`): a comment
  card or a selection steps back on the same press.
- A menu's items act through `onSelect`, and the menu does not wait for what they started.
- A button is pending while the promise its press returned runs only where it is given a
  `pendingAnnouncement`: most presses wait on a question put to the person, which is no work to
  announce. Work several controls share, or that a store runs, is shown from its own flag.
- A question (`confirmDialog`, `promptDialog`) is drawn by the editor's `DialogHost` on ui-sdk's
  dialogs, not by the `OverlayHost`, whose own `confirm()` takes neither our look nor a prompt. The
  answer that destroys something carries `data-agent-confirm`, and a field that holds a secret
  `data-agent-secret`: an agent driving the page leaves both to the person.
- A toast goes in its time also while the window is not the one in use.
- The box around a field and its icons (`input-group.tsx`) is plain markup: ui-sdk's own takes a
  press in a popup opened from inside it for one on the box, and closes the popup.
- A number steps by our steps, not along ui-sdk's grid, which would round a typed value to it; a key
  held or a scrub is one edit, when let go. Home and End move the caret, not the value to a bound.
- A colour is held in OKLCH while it is picked, the one space ui-sdk's picker keeps wide, and
  its channels are our number fields.
- A file dragged over the canvas is the canvas's own: ui-sdk refuses, for the whole page, a file no
  drop zone of its own has taken, so the canvas keeps the drag from reaching it.
- A tree walked with the keys alone (`walkOnly`, the Layers) prevents every other key on a row, which
  is how its rows are made to leave it alone; the window's keys are told so (`data-walk-only`), and a
  tool's letter works from a row.
- A prompt longer than its field is scrolled to its caret after what ui-sdk writes in it: a new
  line, a paste, a token.
- A composition begun in a prompt just emptied has its caret placed anew (`token-input.tsx`): ui-sdk
  leaves the browser's stale, and the input method would write its text twice.
- A shortcut is written by the editor's own `lib/keys.ts`, which knows its chords, not by ui-sdk's
  key formatting.

The cost: ui-sdk is a young beta, so it is pinned to an exact version, and a new one is read
through its changelog before it is taken.
