# The editor's type is set by semantic tokens alone, in three faces

The editor's chrome sets every text with one of a fixed set of `font-*` type tokens, each carrying
its face, size, line height, weight and tracking. Cal Sans sets the page-size headings, Allo
everything else, and Geist Mono only blocks of code. The designs on the canvas are untouched: they
draw in shadow roots with their own sheets.

## Type is set by the `font-*` tokens and nothing else

`styles.css` defines a semantic scale, one utility per token: `font-heading-xxlarge` to
`font-heading-xxsmall`, `font-body-large`, `font-body` and `font-body-small`. Emphasis is a token,
not a weight after one (`font-body-medium`, `font-body-semibold`, `font-body-small-medium`).
A control's text has its own two tokens, 13/18: `font-control` at 500 for a button's, a tab's, a
toggle's, a segmented item's or a menu item's label, and `font-field` at 400 for the value a field, a
select or an option holds. They are the only 13px; a line that qualifies another is
`font-body-small`, 12/16. A control's height is a spacing step, `h-control` (28px), with
`h-control-sm` (24) and `h-control-lg` (32), so a button, a field, a tab list and a menu row read one
height.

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
