# Design documents

A design is not code. It is a small tree of nodes, the way a design tool sees it:

| Node | What it is |
|---|---|
| `page` | A screen at a route; it lays its children out in a column |
| `row`, `column` | A flex container, horizontal or vertical: gap, alignment, padding, wrap |
| `group` | A plain container that only holds and styles its children |
| `text` | A heading (level 1–6) or a paragraph |
| `image` | A picture from the designs directory's `assets/`, or the canvas's own |
| `instance` | A component, a system one of Ultrapaint's or an app one of yours, with its props; its children fill its slots |

Sizes are `fill`, `hug` or pixels, and every colour, radius, shadow, spacing and type setting can
be a token of your design system (`"$color-primary"`, `"$text-lg"`, `"$spacing-4"`), so the
design follows the theme when it changes. `get_document_format`, on the editor's MCP server,
gives an agent the format's rules and the list of its parts, and the JSON Schema of each part it asks for.

A page file is JSON written one node per line: a node's own fields on its line, its children
indented below it. A change in the inspector is a change to one line, and a reviewer reads the tree
from the indentation. Ultrapaint can also keep [a PNG of every page](#a-png-of-every-design).

**Settings** › **Sources** › **Move…**, on the designs, moves them somewhere else, and the
project file goes with them. Choose a folder inside the project, and only the designs move.
Choose a folder in another git repository, and the file goes to its root: everyone who clones the
repository gets the project once you commit it. Choose a folder anywhere else, or your Ultrapaint
folder, and only this computer has it. The designs' history moves with
them, the project opens at its new place, and the old folder is kept until you remove it.

The **Layers** panel shows the whole canvas at once, as a design tool does: every page with its
tree, and the nodes placed on the canvas beside them. A node inside a page follows the page's
layout; a node on the canvas has its own position. Drag one from one to the other, in the layers
or on the canvas. In the layers, and on the canvas inside a page, the tree is walked with the arrow
keys; in the layers they move the layer itself with Alt: up and down among its siblings, right into
the layer above it, left out of its parent. A layer is renamed with a double-click or Enter,
selected from the keyboard with ⌘Enter (Ctrl+Enter), hidden with its eye and locked with its lock,
so a click on the canvas passes it by; the field at the top finds layers by name, text or component.
A page is renamed the same way, there, by its name on the canvas or at the top of the right panel.
A canvas is renamed in the list of canvases the same way.

Dragging on the empty canvas draws a selection box, as in Figma: the pages and the nodes placed on
the canvas it touches are picked together (Shift adds to what is picked), moved together by
dragging any one's name, deleted together with Delete, and a page's menu acts on every page
picked. The box around them has a handle on each corner: drag one and they are all sized as one,
each keeping its share of the box, with Shift keeping the box's proportions. What is inside a page
is laid out again at its new width, not scaled. A box drawn from inside a page selects that page's
elements instead.

The arrow keys move the page, the canvas node or everything picked by a pixel, and by ten with
Shift; Enter steps into a page. Tab goes to the handles on the corners of what is selected, where
the arrow keys resize it, by ten with Shift. However long a key is held, undo takes the page back in
one step, and Escape before it is let go puts it back.

A click in a field of the inspector selects its value, to type over or to edit. Enter or Tab sets
what you typed, Tab going on to the next field, and Escape drops it. A sum works too: `125*2`,
`100%/3`.

Several elements selected at once are changed together everywhere, in the inspector (where the
fields they differ on say "Mixed"), the menus, the selection's bar and the keys, as one undo step.
A side panel is as wide as you drag its inner edge, or as the arrow keys make it once the edge has
the focus. Dragged past half its least width, or with Enter on the edge, it is put away, and Enter
or a double-click there brings it back; a double-click while it is out gives it its first width.
⌘\ (Ctrl+\) puts the panels away, and `?` lists every shortcut, written as your platform writes
them. ⌘K (Ctrl+K) finds any command by its name: a panel, a tool, a zoom, what the selection's
right-click menu offers, a page, a canvas or a chat.

The editor is cards floating over the canvas. At the top left, one card holds the project (its
name over its branch, **Search** and the left panel's toggle), the canvas shown, and the rail of
panels beside the left panel: **Agents**, **Layers**, **Components**, **Design system**,
**Comments** and **Changes**, the same whatever the canvas shows, with **Settings** and who you are
at its foot. At the top right, **Play** opens the presentation, beside the right panel's toggle; in
the presentation it is **Close presentation**. At the bottom centre are the
tools in one row: **Insert** (+, a row, a column, a text or an image), the tools, **Undo** and
**Redo**, and the zoom. While something is selected, its bar sits above the tools: what your
design system offers for it, a link, and its menu (**More**). On the canvas the selection keeps
only its tag: its name, and the agent's ✦ button.

At the top right, the right card holds **Design** (the inspector) and **Code**. It is there only
while something is selected; put away, it is its row of tabs alone: click **Design** or **Code**
to bring it back on that tab, or the button at its end. Each side panel is put away on its own: with the right one away the canvas is the
agent's, with the chat beside it. ⌃1 is the canvas and ⌃2 the presentation on a Mac, Alt+1 and Alt+2
elsewhere. In the desktop app on a Mac the window's buttons sit in the project's card, and
dragging the top of the window between the cards moves it.

**Undo** and **Redo** name in their tooltip the step they would take. When a step cannot be taken
because a file it touched changed outside the editor, the history past it is dropped, and the
button's tooltip says why ("Nothing to undo: … changed outside the editor") until there is
something to step to again.

When a page is ready, **Implement** in the **Code** tab's **Implementation** section (or **Implement with an
agent** in the page's menu, or `/implement <url or file>` in a chat) asks an agent to write it in
your application with your own components and conventions: the tokens become the matching
Tailwind v4 classes, each system component your application's own component for it (written in
its library's way where it has none). The right card's **Code** tab shows the same translation
for the selected element, written by the server through the project's style system.

## A PNG of every design

Ultrapaint can keep a picture of every page, `orders.page.png`. Choose where in **Settings** ›
**Sources** › **PNG of every design**:

- **In the repository**: beside each design. Anyone browsing the repository sees the screens, and a
  pull request shows them as image diffs.
- **On this computer**: in Ultrapaint's own folder, which git ignores, so your repository gets no
  images. Your agents read them there, and each clone of the project draws its own.
- **Off**, the default.

The choice is the project's, saved in its settings file. When you change it, the PNGs Ultrapaint
saved move to the new place without being drawn again; when they leave the repository, commit the
removals yourself. Turned off, the files stay, and the row offers **Remove 12 PNGs**.

A page is drawn at the size of its frame by the editor's preview, or by the server's browser when no
editor is open. It is drawn again only when the page, its frame, a component on it or the design
system changes. In the desktop app, that browser is a hidden window of the app's own. Otherwise it is
your Chrome or Chromium; with neither installed, the first picture downloads a headless Chrome of
about 130 MB, once. Without one, a page changed while no editor is open keeps its old picture until
one opens.

### Bring older PNGs up to date

A new version of Ultrapaint may draw a page a little differently, or save more in its PNG. The PNGs in
your repository don't change when you upgrade: each is redrawn when its page changes, so a pull
request shows only what you worked on. To bring them all up to date in one change:

1. Open **Settings** › **Sources**. Under **PNG of every design** are the PNGs up to date, those from
   an earlier version and those not saved by Ultrapaint, such as a screenshot you put under a page's
   name.
2. Press **Redraw all**, there or in **Problems**. If some were not saved by Ultrapaint, it lists them
   and asks before it replaces them. **Keep them** leaves those as they are and redraws the others.
3. Commit the PNGs.

A page nothing could draw keeps its old PNG, and the row says how many and why. To leave the older
ones as they are, ignore them in **Problems**. PNGs on this computer are redrawn after an upgrade by
themselves. Upgrade everyone on the project together: version 1.0.0 redraws the repository's PNGs in
its own way.

### From a terminal, or by an agent

`ultrapaint pngs`, run in the project's folder, does the same with the editor open or not. So you can
ask any agent that runs commands, in the editor or outside it:

> Bring this project's design PNGs up to date in the repository with `ultrapaint pngs`, and commit
> what it lists.

Alone, the command changes nothing: it says where the PNGs are kept, how many are up to date, from an
earlier version or waiting to be drawn, and names those not saved by Ultrapaint. Its options change
that:

| Option | What it does |
| --- | --- |
| `--keep repository`, `--keep computer`, `--keep off` | Sets where they are kept, as **PNG of every design** does: the PNGs Ultrapaint saved move there, and a page without one gets it |
| `--redraw` | Does what **Redraw all** does, and leaves those not saved by Ultrapaint as they are |
| `--replace <file>` | With `--redraw`, replaces that PNG though Ultrapaint did not save it. Give it once for each file: there is no option for all of them |

From no PNGs, or old ones, to all of them up to date in the repository:

```console
$ ultrapaint pngs --keep repository --redraw
[ultrapaint] Drawing 3 PNGs in a browser of Ultrapaint's own, as no editor is open. The first time can take a while.
PNGs are kept in the repository, beside each page's file in docs/designs.
All 3 PNGs are up to date.

Changed in the repository, for you to commit (4):
- docs/designs/shop/basket.page.png (new)
- docs/designs/shop/index.page.png (new)
- docs/designs/shop/orders.page.png (new)
- ultrapaint.config.json (changed)
```

Run again, it changes no file. It commits nothing itself, and the `.page.json` files stay the
designs. It exits 0 when nothing is left to draw, 1 when some PNGs are still old or could not be
drawn, and 2 when it could not do its work, such as in a folder that is no project.

### Find a layer in a PNG

Each PNG also knows which layer is where. `ultrapaint inspect <png> <x,y>` prints the layers at a
point of it, in the picture's own pixels, the deepest first; with a layer's id in place of the
point, it prints where that layer is. It reads the file alone, so it needs no editor and no server
running:

```console
$ ultrapaint inspect docs/designs/shop/orders.page.png 120,40
At 120,40 of /orders at 1440px wide (1440×900 px), deepest first:
- save Button "Save", instance of Button, 80×36: variant=default; fill $color-primary; radius $radius-md; text 0.875rem 500 $color-primary-foreground
- orders Orders, page, 1440×900
```

A PNG from an earlier version may not know its layers: **Redraw all**, or
`ultrapaint pngs --redraw`, gives it them.

## A brief of every design

For agents that work without Ultrapaint, **Save a brief of every design** (`pageBriefs`, off by
default) keeps a page in words beside its file, `orders.page.md`: its picture when its PNG is in
the repository, with the width and theme it shows, its widths and states, its behaviour notes and open
comments, the tokens it uses with their value in each theme, its components, its links and its
outline. It also names your `DESIGN.md`, if you have one. It changes when one of them does, so a
new value for a color changes the brief of every page that uses it. Turning the switch off leaves the
files, as you may have committed them; its row then has **Remove 12 briefs**. Only the files
Ultrapaint wrote are removed, as with the PNGs.

## Designs and the code that implements them

The design is what the UI looks like and which states it has; the code is what it does
([ADR 0017](../adr/0017-a-design-is-linked-to-its-code.md)). The editor never runs your application
(it only reads one when asked to check it), but it keeps the link between the two:

- **Status.** A page is a draft, ready (**Mark ready to implement**, in the Code tab's ⋯ menu or under
  **Code** in the page's), implemented, or changed since: the design, the code or both. The
  Pages panel shows it as a dot, and the Code tab's **Implementation** section says which files implement
  the page and lists what changed in the design.
  `implementation.json` and the designs as they were implemented (`_implemented/`) live in the
  designs directory and are committed. A page renamed, or moved to another canvas, keeps its
  link; a copy is a new design and starts as a draft.
- **Tokens waiting for the code.** A token changed in the design and not exported yet is not in
  the application: a page that uses one, the font its text is set in included, says so ("Implemented · tokens wait for the code"), the
  inspector names them with an **Export** button, and `/implement` brings them over before
  writing the page. An agent cannot mark a page implemented while one of its tokens waits.
- **Implement what changed.** An implement chat is told the changes since the page was
  implemented, its behaviour notes, its states and the tokens it waits on, then the whole
  design with a picture of it at each of its widths and in each of its states. Once the page is
  written, the agent runs your application, checks the build against the design and fixes what
  differs, up to three times. It leaves a comment where the build still departs from the design,
  and marks the page implemented with the files it wrote. If it cannot run the application, it
  says so in its summary.
- **Behaviour notes.** A comment can be a behaviour note: what the code must do that a design
  cannot show ("only admins can delete", "disabled until the form is valid"): **Make it a
  behaviour note** in the comment's menu. It is pinned to its element and goes to the code with
  the page. A component has its own, in its file (**Behaviour notes**, in its board's
  inspector), and they go to the code when it is implemented.
- **Bringing a project in.** Pages built before the project came into the editor start as
  drafts. Pick several on the canvas and their menu marks them all ready to implement, or finds
  their code with an agent (`/implement --adopt`; a canvas's menu has **Mark every page ready**
  and **Find their code with an agent** under **Code**): an agent finds the files that already
  draw each page and links them, changing no code.
- **States.** **Draw a state** (in a page's menu) draws the page again in a state, empty,
  loading, with an error or a dialog open (`orders@empty.page.json`; **New state…** names a new
  one); a link can open it, and implementing the page implements it as that state of the same
  screen.
- **Design and implement chats.** A chat designs: its agent may write the designs directory
  only, and a request about behaviour becomes a behaviour note. A chat started with
  `/implement` (the **Implement** button) implements, and may write the whole repository.
- **Checking a build against its design.** An agent that built a page checks it with
  `handoff`'s `check`, giving the page and the address the build runs at; from a terminal or CI,
  `ultrapaint check <link> --url http://localhost:5173/orders` does the same (`--width` and
  `--theme` pick one view). It lists every difference by the design's layer (`*Search* (c_4):
  inset left 8 → 2`, `*Pink dot* (c_9) is missing`) and, on the layer around it, a box or a picture
  only the build draws (`*Row* (c_7): a box in it, 8×8 at 232, 14, fill #dc2626, is not in the
  design`), what followed from each under it, and a picture of the two side by side, numbered on
  both. Other tags, extra wrappers, margins for gaps and a slightly different face are not
  differences. The command exits 1 on any difference, 0 on none, 2 when the check could not be
  made. A build behind a login: run `ultrapaint login <url>` once and sign in in the window it
  opens; later checks use that session. Or hand the agent's picture of the build in as the URL (a
  PNG file): the check then compares the pictures only, and says so.
- **Agents outside the editor.** Connected through `claude mcp add` (**Connect** in **Settings** ›
  **Connections**), an agent is told how to use `handoff`: what there is to implement, drafts
  included, the task for one, marking it implemented, writing a behaviour note on a page or a
  component, and exporting the design's token values to the code (or importing the code's).
- **Agents with only a shell.** Setting a project up adds a paragraph to its `AGENTS.md` (or the
  `CLAUDE.md` it has, or both) that says how its designs are built, once. Reword it as you like and
  keep the words `ultrapaint check` in it: setup knows by them that the file has it. Move the
  designs to another folder, and change the folder it names.
  An agent with no connection to Ultrapaint reads the page's brief and its picture, builds the
  page, and runs `ultrapaint check docs/designs/orders.page.json --url <address>` until it exits 0.
  The editor need not be open. For it, turn on **Save a brief of every design**, keep the **PNG of
  every design** in the repository, and commit them.
