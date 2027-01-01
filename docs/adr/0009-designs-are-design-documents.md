# A design is a document of nodes that Ultrapaint owns, not the application's code

A page is a JSON tree of boxes, text, images and component instances that the editor and agents
change through one set of operations. This area covers that format: what a node holds, how a file
is written, and how its fills, words, borders, positions and transforms are said.

## A page is a tree of nodes, not source code

What a person designs is boxes in rows and columns, text, images and instances of the design
system's components; a coding agent turns that into the application's own code. So a page is a
document the tool owns, `.page.json`, whose nodes are `page`, `group` (a plain container), `row`
and `column` (flex containers), `text`, `image` (a file in the canvas's `assets/`), `vector` (SVG
paths, ADR 0027) and `instance` (a component of the design system, named by `component` and
`from`, configured by `props`, drawn with the repository's real component). Every node has a stable `id` and the same box fields
(`width` and `height` as pixels, `fill` or `hug`, bounds, `padding`, `fill`, `border`, `radius`,
`shadow`, `opacity`, `hidden`, `link`). A value is a number of pixels, plain CSS, or a token
(`"$color-primary"`, ADR 0013).

Every file carries `version`, and the schema is published to agents, a part at a time (`get_document_format`, ADR 0003): the
format is Ultrapaint's to keep compatible.

Rejected: pages as the application's TSX, edited in place by stamping source locations into
every element, walking React's fibers and editing the syntax tree. It was the least reliable part
of the tool: a computed `className` refused an edit, a component forwarding its props moved the
stamp, positions shifted after formatting, and a move between files had to carry imports. Nothing
converts a TSX page to a document.

## Every change is an operation on documents

A change is an operation (`insert`, `remove`, `move`, `update`, `setProps`, `wrap`, `unwrap`,
`duplicate`, `combine`, `flatten` (ADR 0027), …) applied by one pure implementation in `@ultrapaint/design-document`. An action
spanning several documents is one request and one undo step. Agents use the same operations over
MCP (`apply_operations`), or write the file, which the server validates and reports on. A history
dropped by a change outside the editor says so (`invalidated: { history, reason }`), and the editor
shows why on Undo's tooltip.

The application's code is written by an agent from the document, the design system and the
style system's rules (`/implement`); there is no code generator to keep in step with every
repository's conventions. The Code tab is the reference translation (ADR 0010).

## A page file is JSON written a node per line

`serialiseDocument` writes a node's own fields on its line in a fixed order (`type`, `id`, `name`,
the rest by name, `children` last), each child one level deeper on its own line. A colour changed in
the inspector is a one-line diff, and the tree can be read from the file. It is still JSON: every
reader, the schema and a file written by hand are unchanged, writing twice gives the same bytes,
and the server rewrites a file in this form the next time it changes it. The cost: a
repository-wide JSON formatter reformats page files unless the designs directory is excluded from
it; this repository excludes `docs/designs/**/*.json`.

Rejected: SVG as the saved format, which freezes `fill`, `hug` and gaps into positions and an
instance into how the component looked that day, so it cannot be read back as the design; and a
markup of Ultrapaint's own, about 20% smaller but needing a codec, a parser and a specification
agents learn.

## A PNG of every page, drawn as `get_screenshot` draws, only when it changed

The server keeps a PNG of every page, `<name>.page.png`, in the repository or on this computer
only, as the project's settings say (the next section). It is drawn as `get_screenshot` draws a picture: by an open editor's frame, else by
the server's browser (ADR 0008). Each PNG carries a key of what it was drawn from (the page's file,
the components it draws as they look, the design system, the faces and weights it could not have,
the frame's size, the theme its frame names) in a `tEXt` chunk, and only pages whose key differs
are redrawn, so an unchanged page never shows as a change in git. A PNG drawn without a face, or
one of its weights, is drawn again once it is had (ADR 0013); one drawn in all of them is kept when
one is lost, or a clone with nothing installed yet would write every PNG over in the fallback.

A PNG also says, in a `tEXt` chunk of its own, which `@font-face` rules of the repository's
stylesheets it was drawn in, by their ids (ADR 0013), and is drawn again when the rules had are
others: a face gained a weight, whichever of the rule and its file came first, or had one taken
away. One drawn in all of them is kept while a face is missing, or a rule it was drawn in is, so a
clone without all the font files writes none over; a weight gained meanwhile waits for what is
missing. Ruled out: the rules in the key, which says only that something differs, where what to do
turns on which rules are there; every PNG drawn in such a face would be drawn again on an upgrade
too.

The costs: a PNG of a version that did not say its rules is taken as drawn in those there when the
server first looks at it, on each start, so a rule written while no server runs is not seen for it
until something else of the page changes; and a rule that is not told (one naming no file of the
repository, or in a stylesheet another imports) draws no PNG again.

A PNG carrying no key of Ultrapaint's is written over or removed by nothing but Redraw all, after
the person's yes. The costs: a page changed when nothing can draw it, no editor open and no browser
to be had, keeps its old picture until one can; PNGs kept in the repository are binary files in its
history.

Each PNG also carries its picture's layer map (ADR 0008) in a `tEXt` chunk of its own, compressed.
`ultrapaint inspect <png> <x,y | node id>` answers from it with the file alone: the layers at a
point, or where a layer is. No file is written beside the PNG, which any viewer shows as before.

The PNG and the **page brief** (`pageBriefs`, ADR 0017) are a page's **companions**: files the
server keeps of a page, a brief always beside the page's own. Each is told from a file someone else put under that name by
what is written in it (the PNG's key, the brief's first line), and only the server's own are written
over or removed. A brief stays as it is while a file it says something of does not read: one written
without the notes would say there are none. One goes when its page does. Turning the setting off leaves them, as they may be
committed: the setting's row then offers to remove them together (`pages.removeCompanions`, which answers how
many went and how many could not). The history (ADR 0018) keeps none, as each is made again from the
page it restores; a file of someone else's under a brief's name it keeps as any other.

## A page's PNG is in the repository or on this computer, and an older one is redrawn when asked

The project's settings name one of three places (`pagePngsPlace`), chosen in Settings › Sources:

- **In the repository** (`pagePngs: true`): beside the page's file, so a pull request shows a
  screen.
- **On this computer** (`localPagePngs: true`): in the state directory (ADR 0004), under
  `page-pngs/`, which mirrors the designs folder. That directory ignores itself in git, so nothing
  is written in the repository and nothing is added to the person's `.gitignore`. Each clone draws
  its own.
- **Off**, neither, which is the default. The files left stay until the row's Remove.

Where both are true `pagePngs` wins, and the editor writes only one. They are two booleans because
version 1.0.0 cannot read a string in `pagePngs`, and a settings file that cannot be read stops its
server; `localPagePngs` it drops, and has the PNGs off.

**A change of place moves the PNGs.** The service that opens in one place brings there the PNGs with
Ultrapaint's key it finds in the other: each is written at its new place before the old one is
removed, unchanged, so one up to date is not drawn again, and one that could not be moved is tried
again by the next pass. Where both places have one of a page, the later drawing stays. The PNG of a
page that is gone goes once every page has one: until then it may be the only picture of a page
renamed while nothing could draw. A session not saved yet leaves the repository's where they are,
neither counted nor replaced, until it is saved, as its state directory may go with it. Ultrapaint runs no git command: committing the
removals is the person's.

**A PNG is one of four things.** Two are told from the file alone (`page-png.ts`): **from an earlier
version** (Ultrapaint's key, with an earlier drawing or no layer map) and **not saved by
Ultrapaint** (no key, under the name of a page). The others are told from its page too: **up to
date**, or **waiting to be drawn**, changed since or with no PNG yet. The drawing, `DRAWING`, is bumped when the same
page is drawn otherwise than before, and is said in a `tEXt` chunk of its own, not in the key. So
an upgrade writes no PNG over in the repository: one from an earlier version is taken as drawn from
its page as it is when the server first looks at it, on each start, and is drawn again once that
page changes. On this computer, where no one reviews them, they are drawn again by themselves.

**Redraw all** (`pages.redrawPngs`), in the row and in Problems (ADR 0016), draws every PNG that is
not up to date. It asks first about those not saved by Ultrapaint, by name; a no keeps them and
draws the others. The yes is for the files it named, as they were then (`OtherPng.seen`): one added
or changed since is left. On this computer, a file the person said yes to beside the page is removed
once the page has its own PNG there. It says how far it is (`pagePngs`), and how many it could not
draw and why; those keep their old picture. It stops at an editor that says no layers, one left
open from an earlier version: its PNGs would be from an earlier version again.

The costs: a page changed while no server ran keeps its PNG from an earlier version until Redraw
all, counted as such meanwhile; and version 1.0.0 draws a repository's PNGs again in its own way, so
a team upgrades together. Ruled out: the drawing in the key, which made every PNG of a repository a
change on the first start after an upgrade; a list of the keys earlier versions wrote; a line in
`.gitignore`, a file the person's own rules live in, for a folder that could ignore itself.

## `ultrapaint pngs` does the same from a terminal, through the project's server

`ultrapaint pngs` (`pngs-command.ts`) says how the PNGs stand and changes nothing; `--keep
repository|computer|off` is the setting, `--redraw` is Redraw all, and `--replace <file>` is the yes
for one file not saved by Ultrapaint. So an agent with a shell takes a project from no PNGs to all of
them up to date with no one in the editor. It asks nothing at a prompt: what needs a yes is listed
with the option that gives it, and no option gives it for all, so the files an agent replaces are
named in the command it ran. A name that is not one of those files is refused before anything is
drawn, and one changed since the run read it is left (`OtherPng.seen`).

**The server does the work, and the command prints what it says.** It reaches the project's server as
`ultrapaint check` does (ADR 0003), so the rules, the counts and the browser are the ones the editor
has, and an open editor shows the new place and the redrawing as they happen. The run
(`pngs-run.ts`) saves the settings as the editor does, waits until the PNGs are moved before it draws or
answers, and lists the files it wrote, moved or removed by comparing them before and after. It runs
no git command: the list is what to commit.

**It asks over a route of its own**, `POST /api/pngs`, whose answer is a line of JSON for each step.
The route takes the project's token, as the MCP route does, and refuses any request with an `Origin`,
so no page in a browser reaches it. Stopping the command closes the connection, which stops the run
with every file whole. Ruled out: the editor's `/ws`, which a command would have to follow as an editor does
to know when a move is done; and a tool over MCP, whose text every agent pays for in every chat.

**A server the command starts is quiet** (`ServerConfig.quiet`): it neither moves nor draws a PNG of
its own accord, so a run that only reads changes nothing, and it stops with the command. It stays
for as long as another command uses it.

**It exits** 0 with nothing left to draw, 1 with some PNG still old, waiting or not drawn, and 2 when
it could not do its work: no project, settings that do not read or cannot be written, a name that is
none of the files, an option there is not. Off is 0. A file not saved by Ultrapaint is listed and is
not counted as left, since leaving it may be the person's choice.

The costs: an editor left open from a version without the route must be closed first, which the
command says; a PNG git ignores is listed to commit like the others; and a `--keep` while another
command redraws ends that redraw, whose command exits 1 or 2, to be run again.

## A fill is one CSS background, read as layers

`fill` stays one CSS background string, so an agent may write any CSS. A pure codec
(design-document's `fill`) reads it as layers, the top one first: colours, linear, radial and
conic gradients (shape, stops, angle, `geometry`, colour space as `interpolation`), and images (a
file in `assets/` or a URL, and a fit: cover, contain or fill, drawn once and centred). It writes
them back as CSS paints them. Anything it cannot read (a tiled or placed picture, a fill that is one
`var()`, unknown CSS) is one layer written back as it was, so no page changes until a layer is
edited.

Tokens are read anywhere inside a fill, never inside a comment, `url(…)` or string
(`TokenResolver.fill`, `tokensIn`, `TOKENS_INSIDE`); every other field names a token only at its
start, so "Save $20" names none. A fill is on the system when each colour in it is a token or
`transparent`; an image is no colour. The editor writes a new gradient `in oklab`, which mixes
without the grey of sRGB and is Tailwind's plain utilities; a gradient written otherwise keeps its
space. A stop placed in a length cannot be moved on the bar, since a percentage needs the box. A
system component's look and a canvas's page defaults keep colour fields: their fields are written
as the component's classes, and layers there would be a second writer.

## A text holds runs of its words that link or are underlined

A text may have `runs`, `[{ text, link?, underline? }]` (`TextRun`), its words in order. A list of
strings rather than ranges over `text`, because a hand edit or an agent setting `text` would leave
ranges over the wrong words. `text` is always the runs' words joined, so a reader that knows no runs
(an older Ultrapaint, `read_page`'s match, the checks) still reads the words; when the two differ,
`runs` win. The operations settle runs (`settleRuns`), and setting `text` alone to other words
drops them, which `apply_operations` warns of (`runsDropped`).

A text links as a whole or by its runs, never both, since an anchor holds no other. Runs are the
same at every breakpoint. A run's link is a link as any other (ADR 0011). Editing in place maps each
edit onto the runs from what changed and where the caret is (`spliceRuns`), never from the elements
the browser left; typing on after a link writes plain words.

Rejected: a text node per run in a row, which wraps as boxes rather than as a line of words; and
every inline style, each of which the code writer, editing in place and the paste must keep. Runs
take a link and an underline only, and can take a field later without a format change.

## A border is the same on every side, or side by side

`border` is one form, `{ color?, width?, style? }`, or a sides form, `{ style?, top?, right?,
bottom?, left? }` with each side's colour and width (`BoxBorder`, `BorderSides`), as padding is a
length or its sides. A side left out draws nothing. One style per box, because Tailwind has no
class for a style per side. The operations write sides that all agree as one border
(`settleBorder`). At a breakpoint, sides lay over the sides below, as padding's do. A component
look's part keeps the one form.

## A group places its children at their own positions

A group places a child that has an `x` and a `y` at that point from its top left, inside its
border, and keeps the size it is given: placed children do not size it. A child without a position
stacks. Only a group places (`isPlaced`); under a row, a column or a page a node has no position,
and on the canvas's top level every node keeps its place. The operations keep or clear a position
by where a node lands (`place` in `ops`). As CSS the group is `position: relative` and the child
`absolute`. A position is the same at every width, and is from the top left only: no constraints.

In the editor whatever lands in a group is placed where it is let go, the group keeping the height
it was drawn at (`placingIn`, `keepsDrawnHeight`). Rejected: reordering with a drop line unless
the group already holds a placed child, which makes one gesture do two things.

## A child's place across its parent is the parent's

A row or a column places its children across it by its `crossAlign`: at the start, in the middle,
at the end, on one baseline, or stretched, which is what it does left out. A child's own size says
how large it is, never where it is. One that hugs goes where its parent puts it, and starts at the
start of one that stretches. One that fills takes the whole room, and where its maximum
(`maxWidth`, `maxHeight`) stops it short, a parent that centres or aligns to the end places it as
it does any other. So a column that fills a page up to 768 px is centred by the page.

One place turns a size into declarations (design-document's `sizeDeclared`), given where the node
sits (`ParentPlace`: its parent's layout and `crossAlign`, whether its height is its own, whether
it wraps). The canvas, the screenshots, the presentation, the Code tab and the classes all take it
from there. A node whose code is written on its own is given its place with it, and the place it
has instead from each breakpoint that changes it (`parentPlaceOf`). A filling child with a maximum is the parent's `100%` less its own margins, which
leaves its place to the parent; every other one stretches.

The cost: `100%` is the room a child has only where its parent has a size of its own. In a row
whose height follows its content, in a parent that wraps, beside an `auto` margin, and in a row
beside a margin above or below in `%`, which is of the parent's width, a child that fills up to a
maximum still stretches, and starts at the start. No field gives a child an
alignment of its own.

## A box can be turned, scaled and clipped

Every box takes `rotate` (degrees clockwise), `scale`, `origin` (`center`, a side or a corner) and
`clip` (`overflow: hidden`), at a breakpoint as any style field. They change how the box is drawn,
never its place in the layout. The canvas draws an origin as Tailwind's `origin-*` writes it
(`ORIGIN_CSS`), so canvas and code agree. An animation's `rotate` and `scale` are the same
properties (ADR 0012), turning about `origin`. A clip is part of a box's look and is pasted with it;
a turn is not.
