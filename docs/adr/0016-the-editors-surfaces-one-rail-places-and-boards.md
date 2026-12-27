# The editor is one canvas under floating cards, with one rail and boards shown in its place

The editor's shell is the page canvas filling the window, with the panels, the tools and the
actions floating over it in cards. One rail lists every place in one order on every surface;
the design system and the components are shown on boards in the page canvas's place, never in a
mode of their own.

## The canvas fills the window and everything else floats over it

There is one workspace for designing: the page canvas, with a left and a right panel each put
away on its own, plus the presentation (ADR 0012). Around the canvas the editor draws cards: the
left card (the project's name over its branch, search, the canvas shown, the rail and the left
panel), the right card (the right panel with Play beside its toggle), and the tools in one row at
the bottom centre with the zoom at their end. The tools are centred on the window rather than on
the space between the cards, so they stay put as a panel comes and goes. What fits or centres
itself on the canvas keeps to the part the cards leave.

What is one bar tall over the canvas (the tools, the Actions field, a banner, the presentation's
and the window's bars) is **glass** (`glass` in `styles.css`): the card's colour let through a
little and what is under it blurred. Glass is paid for by its area on every frame of a pan (ADR
0008), so the panels, the menus and every list stay solid. The left card's frame and the settings'
navigation carry a **grain**, a faint noise tile that never lies under a field or a row. High
contrast draws both solid; reduced transparency and forced colours draw the glass solid.

On a Mac the desktop window draws no title bar: its buttons sit inside the left card, which with
the other cards and the strip above the canvas drags the window; full screen gives the room back.
The editor learns where the buttons are through `Platform.windowControls`, which a shell that
draws its own frame elsewhere fills in. Linux keeps the system's frame.

The theme follows the system's unless the person picks Light or Dark; it colours the chrome only,
since designs keep their own themes. The editor's look is its `DESIGN.md` (ADR 0014), its type
ADR 0023's.

## One rail, the same on every surface

The rail is `railTabs`: Agents, Layers, Components, Design system, Animations, Comments, then
Problems while there is something to fix and Changes at its foot, with Settings and who the user
is below. It is the same on the page canvas and on every board view; the presentation has no
rail, its left panel being its pages. Opening a place never changes the main area: a board stays
shown whichever panel opens next. Comments are a rail place, not a right-panel tab, because they
are the canvas's, not the selection's.

There are no modes and no place switch. A rail of its own per surface is ruled out: the same item
would mean two things, and looking at the design system would swap the whole left side under the
person.

A click on the open panel's rail item takes it back to where it starts (`showLeftPanelStart`):
the chat's list from a thread, Changes' lists from a diff, the foundations from the Sync. It never
puts the panel away, which is the left panel's own command. A view in place of a panel's lists
that the rail should lead back from is added to `showLeftPanelStart` as it is made.

## A board view shows one item on its own canvas, in the page canvas's place

Opening a foundation or guideline from Design system, or a component from Components, shows its
**board view**: the canvas's pan and zoom over the item's boards on a blue-tinted dark ground with
a dot grid, so it is never taken for the page canvas, with a camera of its own. A board is a
**generated document drawn as a frame** by the renderer that draws pages, so nothing has a second
renderer and a board cannot drift from the data it is generated from. A board's nodes are named
for what they stand for (a swatch for its token, a cell for its variant and state), so a click
picks it. The main area is a `Surface` with three adapters, the page canvas, a board view and an
animation's Stage (ADR 0012), which draws real page frames where a board draws generated
documents (ADR 0001).

**A component that opens is drawn open, in a frame of its own.** What its catalogue entry declares
says which (`opensOf`), never a list of names: with an `open` prop and no `focus` state it has no
control of its own, is blank closed, and is open in every cell and on the Overview; with both it is
a control, open under **Open** and in the states its entry says are of what it opens alone
(`openedStates`: a Select's highlighted item, a DatePicker's checked day), which closed would look
like its default, and closed in every other, hover included where what it opens has one too. One
that opens in the page's flow (`opensInPlace`) is open there with no frame. The board gives the
props that open it, whatever the catalogue's example does, and plain words to a trigger, or to what
opens beside it or in place, that has none. Each cell is the frame its popup is placed in and cut to
(`Board.frames`), laid out by the board's stylesheet (`openedCss`): over a page as wide as the
entry's `boardWidth`, or beside its trigger, each cell as big as what it holds. It is at rest there
even while frames run: it takes no focus, hears no key or press outside, and leaves the rest of the
board as it was. None of this is on a page, where a popup is over the page (ADR 0015).

The **Overview** draws a system component at its own size and scales it to its tile, by the width
and height it measured, so it is seen whole; an app component, which can be a page tall, is scaled
by its width and shown from its top. A system component is scaled with a transform and never
`zoom`: `zoom` lays it out again, so what is measured would follow the scale it gives and not
settle. A board's nodes have the same ids each time it is made, so an edit draws what is open
again in place, without mounting it anew.

**Back to canvas**, floating at the top left of the canvas while a board or a Stage is shown,
takes the page canvas back as it was left, camera and selection (`showPageCanvas`,
`toPageCanvas`); so do Escape on a board with nothing picked (on a Stage, nothing selected),
picking a canvas, and the browser's back. Leaving a board keeps the panel that was open. The URL
names the board or the Stage (`?view=…&item=…`), so a reload or a link lands on it again.

What is picked on a board reaches agents as a prompt attachment of its own, `board` (what it is,
its value, its file, said in a sentence by the server), so no MCP tool is added. On a board the
right panel is the item's inspector; edits there are live, one undo step each, with no draft and
no Save (ADR 0013, ADR 0015).

## The right panel is drawn only while it has something to show

The right panel is the selection's: **Design**, **Code** and **Presentation** tabs (`RightTab`),
the last holding what the presentation follows for the selection (ADR 0012). Design and
Presentation open with the same header: the selection's name, typed over in place, and its ⋯.
On a board view it is the item's inspector, with no tabs. It is drawn only while a layer or a page
is selected, frames are picked, or a board is shown; with nothing selected the canvas has the
whole width.

A panel put away is its top row alone: the left card its project's row, the right card its tabs,
none open, with Play and the toggle at the row's end (on a board, the toggle alone). Each tab
brings the panel back on itself, the toggle on the tab it had, and the focus moves to the control
now in that place. With no right panel drawn, Play sits alone at the same corner (`PlayCorner`).
The cost: the closed card is as wide as its tabs.

A panel is resized and a layer moved with the keyboard as with the pointer, on ui-sdk's Tree and
Resizable (ADR 0023): the handle at a side panel's inner edge widens and narrows it with the arrows
and puts it away and back with Enter; in Layers, Alt with an arrow moves the focused layer up, down,
into the one above it or out of its parent, by the rules of a drag, within its page or among the
nodes on the canvas. From a page to another, or to the canvas and back, it is dragged.

## Every command is in one list, with its key

`apps/web/src/lib/commands.ts` declares every command with its chord (`mod+shift+z`) and the scope
it works in (anywhere, outside text fields, on the canvas, a focused Layers row). The one key
handler, the Actions bar (⌘K), the shortcut sheet, the menus and the tooltips read it, so a key
shown is a key that works. The Actions bar also offers what depends on the moment: the selection's
context menu item by item, the canvas's pages, the other canvases and the chats; an item added to a
menu is in the bar too. The bar offers every panel from every surface. Enter on a button, a link or a
tab reached with the keyboard presses it, whatever the canvas's own Enter would do; after a click,
Enter is the canvas's.

## A menu is words in groups, the frequent first

A context menu holds words, their keys and dividers: no icon, no heading over a group, no line
under an item. A divider says where one kind of action ends, so a group is what a person looks for
together. An item that never applies to the kind of thing clicked is left out; one that applies but
not now (Paste with nothing copied, Move up on the first) is disabled in its place, but for Paste
style, there only once a style is copied. An element's groups are the clipboard (Copy, Copy as,
Paste, Duplicate), its name and content, its structure, its component, what is asked or said of it
(a chat, variations, a comment), where it stands (its parent, the layers under the pointer, its
code), its switches (Hide, Lock), and Delete alone at the end. What is alike sits together: Copy as
follows Copy. A page's go in the same order: the clipboard, what is its own (name, route,
viewport), what is drawn again from it, a chat, going to it, and what sends it elsewhere (another
canvas, a file, code). With several pages picked, only what acts on all of them is there. A set of
like choices is a submenu (Copy as, Wrap in, Arrange), one level deep; a submenu left with one
choice is that choice.

**A page or an element has the same controls wherever it is shown.** Its ⋯ (`TargetMenuButton`), in
a row of Layers, Routes or Animations, over its frame and in the inspector's header, opens the menu
a right-click there opens (`lib/menu-model.ts`), so there is one order to learn. Its name is typed
over in place by a double-click in Layers and over the frame, and in the inspector's header; a page
in a state has its page's name and is not renamed. The inspector's **Page** section (route,
viewport, theme, views) is one, in Design as in Presentation.

What acts on the whole document rather than on what was clicked is not in its menu: the tools are
in the tools' row, and every command is in the Actions bar. The empty canvas's own menu holds what
is the canvas's: pasting and commenting there, a new page, how much of it is in view, and whether
its comments and its grid show.

## Search and ask are one field, in the tools' place

⌘K, the tools' **Actions** button and the title bar's search turn the tools' row into the Actions
bar (`apps/web/src/canvas/actions-bar.tsx`), as Figma's actions do: one field, the list floating
over it, and the tools back on Escape, a run, an ask or a click elsewhere. The list has two tabs
(`apps/web/src/lib/action-rows.ts`). **All**, before anything is typed, leads with the commands the
person ran last (`apps/web/src/state/actions.ts`, kept in the browser), then **Agent suggestions**,
a few prompts naming what is selected (`apps/web/src/lib/agent-suggestions.ts`; none with nothing
attached), then every command in its group; typed, it lists the commands found and the first
components found. **Assets** lists the Library's components as Components does, Recent first;
picked, one is inserted where the Library's click inserts it, or its board opens on a board view or
with nowhere to put it. Typed, either tab ends on **Ask an agent**, the only row when nothing is
found: Enter picks the active row and ⌘↵ always asks. A suggestion picked only fills the field, for
the person to change and send; the editor sends none (ADR 0002).

From the keyboard the field and its buttons are one stop of Tab: → from the end of what is typed
goes to them, and ← back. The two tabs are another stop, and so is the × that takes the selection
off the ask. The list has none: ↑ and ↓ move its active row while the field keeps the focus. A tab
clicked with the pointer leaves the focus in the field too.

An ask goes to a new chat, which opens in the left panel. While a chat is open there, a control
beside the send button sends it to that chat instead, for this ask only: each time the bar opens,
it starts on a new chat, so an ask never lands in a conversation the person did not choose. The
selection, or a board's pick, is attached as one chip the person can take off; they typed and
sent it, so it runs (ADR 0002). In the presentation, which has no tools, the bar opens alone in
their place. The cost: the field is as wide as a prompt, wider than the tools, so the canvas's
bottom centre is covered while it is open.

## Problems lists everything that needs fixing, each with its fix

Problems (`problems`, `apps/web/src/panels/problems.tsx`) gathers the sync's waiting steps, design
system files that do not read, what `design.tokens.json` left out, DESIGN.md's linter warnings
and errors (`@google/design.md`; information is not listed), and the pages' PNGs in the repository
from an earlier version, or not saved by Ultrapaint in either place (ADR 0009). The linter is said again in
Ultrapaint's words (`apps/web/src/lib/problems.ts`, `findingWords`); a message it does not know is
kept as written. A sync step's fix is **Review** and the PNGs' is **Redraw all**, as in Settings ›
Sources; every other one's is **Fix with agent**, a chat
drafted for the person to send (ADR 0002), with **Fix all with agent** for several.

**Show in file** opens the file at the line in the person's code editor on the server's machine
(`files.open`, `CodeEditor`, through `launch-editor`); an editor that runs in a terminal is
refused, as the server has none to give it. A warning can be ignored **for me**
(`ignoredProblems:<repository>` in the profile) or **for the project** (`ignoredProblems` in
`ultrapaint.config.json`); errors and sync steps cannot. A problem is ignored by an id that holds
its words, so one whose words change is listed again; the PNGs' two hold no count, which changes with
every page edited. Settings › Design system lists what is
ignored, and Show again.

## Components is found, opened or placed, and a click is the person's choice

Components is one panel on every surface: the components under an Overview row, which opens the
Library's board like any row. The elements (Row, Column, Text, Image) are offered by the tools'
**Insert** menu, not the panel. What a click on a component does is a preference
(`componentClick`, Settings › Canvas): **Opens it**, its board, by default, or
**Inserts it** into the selection or the page. The other action sits at the row's right, shown on
hover and keyboard focus, never a Tab stop; the row's menu keeps both. On a board view a click
always opens, as there is no page to insert into.

A drag places a component under either choice and is drawn by the editor, not the browser: the
component is drawn as it would land (`drawSpecimen`, given to the drag by `showDragPicture`) and
follows the pointer over the canvas at its own size and the canvas's zoom. Until that picture is
drawn, the drag shows only where it lands.
