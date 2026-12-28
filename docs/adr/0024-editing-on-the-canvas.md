# The canvas shows the selection, and the inspector edits it

Editing on the page canvas covers how the selection is drawn, how a press, a drag and a key are
read, and what the canvas measures. The inspector is the one place a selection's fields are
edited; the canvas draws the selection, measures it, and drags the few values a pointer sets
better than a field.

## The inspector is the one place a selection's fields are edited

There is no element toolbar: every field of a selection, a page's views and its behaviour notes
included, is the inspector's, so no value is said and edited twice. With the right panel put away
nothing edits a value; the panel comes back with the selection or by its toggle. The canvas edits
only by direct manipulation: an element's corner gives it a fixed width and height at the view's
breakpoint (its **held size**, `node-sizing`, saved as one "Resize" edit; Fill and Hug are set
back in the inspector, and edges do not resize), and a stack's spacing bands drag its gap and
padding (below). A vector opened for its points drags them on the canvas, and the inspector
edits the selected points (ADR 0027).

Its header is what is selected, with the breakpoint edited when it is not the base, an eye that
hides it and a ⋯ that opens its menu (ADR 0016).

A field shows what is in effect, never that it is unset. A value the design sets is in the
foreground. One it does not is a step under it: the default (`0`, `100%`), the size the canvas
measured, with Auto, Hug or Fill at the field's end, or the type the text is drawn in, its
inherited face, size, weight, line height and tracking (`drawn-type.ts`). Only a word for nothing
(None, Mixed) is muted, as is the title of a section with nothing in it, beside its +. The values
of a column line up: an icon, a letter or a swatch before one is centred in a square of the
field's height.

A click in a field selects the whole of its value, to type over or to edit; only a word for nothing
(Default) is a placeholder instead. A sum is worked out (`125*2`, `100%/3`: `lib/sum.ts`). Enter sets
what is typed and gives the keys back to the canvas, Tab sets it and selects the next field's, and a
press elsewhere sets it too. A word half typed, which is no value, is dropped, and Escape drops
whatever was typed.

## The chrome names nothing on the canvas but a page

`selection-chrome` draws the outline, the corner handles and the size under it ("52 Hug × 15
Hug", as the inspector names each axis), outside the page's clip and at its size on screen at any
zoom, through a zoom gesture too (`useExactInv`). No element is named on the canvas: Layers and
the inspector do that. A page's frame header is its name, the breakpoint at its right edge while
the page has views (ADR 0011), and an agent's label while one works on it; the route and the size
are the inspector's, so a drag meant for the frame never catches a route button.

The agent's ✦ sits against the selection's left edge, shown only while the pointer is over what is
selected. It opens a popover with the composer's field ("Ask for a change to Hero") and a
Variations control; Enter sends it in a new chat with the selection attached, so the person sent
the prompt (ADR 0002).

## A comment is drawn in exactly one place, anywhere on the canvas

A comment can be left on a page's frame, a view of it, a node placed beside the pages (pinned on
that node, in its frame's pixels, so it moves with it) or the bare canvas. A canvas comment has
`page` null and is never a behaviour note, since the canvas is implemented as no page; the server
keeps it a comment whatever it is asked. Each comment is drawn in one frame (`commentFrame`): a
page's in the view it was left in (`view`), else the page's own frame; a canvas comment in its
node's frame, else on the canvas. Only the frame holding the open card is lifted over the others
(`CARD_LIFT`). The cost: a comment left in a view is not seen in the page's own frame.

A comment at 0 0 was written through a tool and never placed (`hasSpot`): it is the page's own,
not pinned, and drawn only while its card is open. Behaviour notes are listed in the inspector's
Behaviour section for the page or element selected.

## A pointer gesture is followed on the window, from press to release

Every gesture a press begins on the canvas (a marquee, a node drag, a frame moved or sized, a node
sized, a group or text drawn, a link drawn out, a pan) is followed by `apps/web/src/canvas/pointer-gesture.ts`
(`followPointer`): on the window, in the capture phase, for the `pointerId` that pressed. It ends on
that pointer's release, or at its first move with no button held. It is put back (`putBackGesture`)
when the browser cancels the pointer, the window loses the focus, by Escape and by the next press:
what it moved or picked is as it was, and a pan keeps its view. One gesture is followed at a time.
An element may still take pointer capture, only to suppress hover; nothing ends on it.

### Considered options

- **Each element's capture, ending on `lostpointercapture`, or keeping the select layer while a
  press lasts.** An element taken away mid-drag (Space removes the select layer) ends or orphans
  the gesture, and a release outside the window is never heard.

## A drag on what is selected moves the selection

A press inside something selected, once it travels, moves the selection; a press on anything not
selected selects, drags what is under it, or draws a marquee. Frames picked together move
together, pressed inside any of them (`movesFrames`, one gesture with a move by a page's name). A
page selected as a whole moves its frame, snapped and saved as a move by its name; a press that
does not travel still steps into the page (ADR 0011). Several nodes selected in a frame travel
together and land in one edit (`moveNodes`), in their tree order. The cost: to drag inside a
selected page, click into it first.

## Frames picked together are inspected as their roots, once let go

A marquee over the canvas's ground (`canvas-picks`) only outlines the frames while it is drawn.
Let go, several frames are inspected as their roots, as several nodes are: "N frames", shared
fields, `MIXED` where they differ, an edit changing each root in its own document (`actedOn`), one
undo step. Shift or ⌘/Ctrl on a frame's name, or inside a frame while frames are picked as
wholes, adds or removes it; inside the one frame selected, those keys keep their meaning there
(ADR 0015). A press that opens the context menu, the right button's or Ctrl's on a Mac, neither
moves nor picks a frame by its name: the move would hold the pointer for the canvas, which would
take the menu's event and open its own menu in place of the frame's. Nor does it resize anything
by a corner's handle: a right-click on a single frame's opens the frame's menu as its name's does,
and the box's around several, being no one frame's, open none.

## Space held pans, and while it pans the key is the pan's alone

`useSpacePan` takes Space on the window before what has the focus: the press, its repeats and the
release are prevented, so a focused control, which acts on Space, never clicks
itself. Space is not the pan's while typing (`isTyping`, a frame's page included), while the focus
is in the timeline, where it plays and pauses (ADR 0012, `data-space-plays`), while a text just
placed holds the keys (below), or while a dialog, menu or the settings are open (`windowScopes`).
The pan ends on release wherever the focus went, and when the window loses the focus or the page is
hidden. H picks the Pan tool for good; Space pans with any tool, the Comment tool included.

The canvas's tools never take the focus: a press on one is prevented and lets go of whatever had
the focus, and Space pressed over them is stopped before a tool hears it. A tool picked by the
mouse is then never pressed again by Space where Space does not pan (a dialog open), and a field
left focused never takes the canvas's keys. The menus the tools open keep their own presses and
Space, which pick their items.

From the keyboard the tools are one stop of Tab: the arrows go between them and Enter presses one.
Undo and Redo keep their place in the row when there is nothing to step to. A menu opened with a key
gives its button the focus back as it closes. One opened by a press leaves nothing focused, so the
arrows stay the canvas's.

## Select, Pan and Interact are one tool with a menu

The pointer tools share one button with a caret beside it, as the shapes do: the button is the
tool in use, else the one last used, and the menu picks another. Their keys (V, H, I) pick them as
before. Two buttons fewer keep the tools short, and the tool in use is still the one shown.

## Escape steps back, the tool last

Escape puts away one thing at a time, the first that has something (`stepBack`): what the pointer
is doing, an open comment or one being written, the selection's parent, and, once nothing is
left, the tool: another tool than Select goes back to Select. A pan that goes on after it was let go
of (`throwView`) is stopped before any of these, and before a field with the focus hears the key. A
tooltip open when Escape is pressed closes and lets the key go on, so it never takes the press meant
for the card or the selection under it.

## A text has the keyboard from the press that places it

A text placed with the Text tool opens for typing once its frame has drawn it, which on the canvas
means a frame of its own has loaded. The keys are the text's from the press, not from the opening
(`canvas/placed-text.ts`): what is typed meanwhile runs no shortcut, is held in order, and is typed
over the placeholder as the text opens, one edit with the typing that follows. Backspace and
Shift+Enter do to the held words what they do in an open text.

The keys are given back without the text opening when the person goes elsewhere: Escape or Enter, a
press anywhere, another tool, selection, canvas or workspace, the window left, a field, dialog or
menu that takes the keys. So are they when the text could not be placed or is taken away (an undo),
and 3 seconds after the press is let go, or after the text is in its document, so the keyboard is
never stuck. A text that is still there keeps the words typed so far, or its placeholder when there
are none.

Two things typed in that moment are not held. A key with Ctrl, Cmd or Alt is a shortcut, as it is
everywhere on the canvas, so a character a Mac types with ⌥ is lost; AltGr's are held. And nothing
is composed before there is a text to compose in, so a dead key or an input method's is lost too.
A hidden field focused from the press would take both, and was left out: a second place to type in,
to be kept in step with the text, for the moment before it opens.

## Zoom reaches single pixels, and a pixel grid shows them

The canvas zooms from 5% to 25600%. From 400% a grid of the canvas's pixels is drawn over it,
fading in until 1600%, one cell a pixel, in `--pixel-grid`. Zoom to fit and zoom to the selection
stop at 400%, so they never jump into single pixels.

## The viewport's numbers are ui-sdk's, its gestures ours

Where the canvas is looked at from is worked out by ui-sdk's viewport (`lib/viewport.ts`): the zoom
kept between its limits, a zoom about a point, a pan, a fit, a point of the window on the canvas
and back, the part of the canvas shown. So are the speed a pan is let go of at and how far that
takes it, the scrolling of a list under a drag near its edge, and the announcements. The camera
(`state/camera.ts`) holds the view, takes it once a frame and flies; `canvas/camera.ts` writes the
layer's transform, outside React.

The editor drives the viewport by its functions and uses none of its handlers:

- **A press** is followed by `followPointer`, since ui-sdk's own following ends with the element
  that captured the pointer, and the gesture rule above does not.
- **The wheel** tells a mouse's notches, which glide, from a trackpad's stream, and follows the
  person's choice of what a wheel does.
- **The keys** are the command list's, which a person may change (ADR 0004).
- **Both marquees**, the ground's and a page's, are ours whole: ui-sdk's lasso starts from its own
  press on the elements it is given, and cannot be driven. The canvas picks frames that are not
  drawn, nodes behind a shadow root, and under a view that moves while the marquee is drawn.
- **The transform** is ours: ui-sdk's would write the zoom where every element of the layer is
  styled again, at each frame.

## A pan goes on when it is thrown, and arrows pan

A pan let go of at half a pixel a millisecond or more goes on the way it went, slowing to a stop in
about a second (`throwView`). The speed is ui-sdk's, a curve fitted to the last moves, which reads a
pan braked hard as one going back, and a click that jitters as fast: so it counts only when the
pointer went that way as fast over its last twentieth of a second (`throwOf`). The next press, wheel, key or zoom stops it where it is, as leaving
the window does; Escape stops it and does nothing else. The repeats of a key held since before the
release are no news to it. A slow release, and a wheel, whose trackpad has a momentum of its own,
are never a throw, and there is none with motion reduced. The frames where it will stop load first,
as a glide's do.

With nothing selected or picked and the focus on the canvas, an arrow pans the way it scrolls a page
(`panByKey`): 40 pixels of the screen, and ten times that with Shift, as Shift moves a vector's
points ten times as far. With something selected as a whole on the canvas the arrows move it, inside
a page they walk the tree (below), and in a panel, a toolbar, the timeline, a field or a comment's
replies, which scroll, they are its own.

## The arrows move and size what is selected, a held key one step

An arrow moves a page's frame, a node on the canvas or the frames picked together by a pixel of the
canvas, and by ten with Shift (`moveByKey`). It keeps off the grid and lines up with nothing, since
nothing is aimed. An element inside a page is placed by its page's layout, so there the arrows walk
the tree, and Enter steps into what is selected as a whole. A frame is a thing to place before it
is the root of a tree: that is why the arrows are its place, and Enter its children.

Each corner's handle is a button, and an arrow pressed on it takes the corner that way, the opposite
one staying (`sizeByKey`). Tab stops at the four of what is selected alone, in the view it was
selected in, right after what was clicked; every other frame's are no stop and are not read out. A
press on the canvas, on a handle too, takes the focus from them, and so does letting go of what
they size, so the arrows after either are the canvas's.

Frames picked together have one box around them (`picks-box`), its four handles in place of each
frame's own and the first stops on the canvas, so Tab after a marquee reaches them. Sized by one, by
the pointer (`beginPicksResize`) or the arrows, each frame keeps its share of the box: its place, its
width and its height, never what is inside it, and a page so sized is `custom`. Three rules follow:

- **The box is around what it sizes.** A locked node is outside it, and a page's views, which follow
  their page, do not widen it. It stops where the first thing in it reaches the least size it has
  alone.
- **Edges are rounded, not sizes.** Two frames that touch still touch, at the price of a pixel
  between two widths that were equal. Brought back to where it began, the box puts back the very
  numbers it started from and saves nothing. A corner of a single frame rounds its edges too, so
  the opposite one stays.
- **It lines up with the frames around it.** While the grid is shown the dragged corner lands on it;
  otherwise its edges snap to those of the pages, their views and the canvas nodes not picked, with
  the lines a moved page draws. A single frame's corner snaps to the grid alone, and a page moved
  by its name lines up with pages alone.

The box is drawn once the marquee is let go. It is not drawn in Interact mode, where a press is the
page's, nor while variations are open, which moves the pages aside; each frame has its own handles
then.

What the keys do is what the pointer's gestures do: `carryFrame` and its siblings draw it as it goes
and save it as a drag is saved. A key held saves once and so does each tap; Escape while it is held
puts it back and does nothing else. A move or a size is said when it rests, whichever way it was made
("Home moved to 120, 40.").

**What is picked together is saved together.** Pages are placed in the layout and nodes in their
document, yet a move or a size of both is one step of Undo and of Redo, sent as one request
(`canvas.place`) that is saved whole or not at all. Two requests would be two steps, one of which
could fail alone, and two steps joined afterwards would leave a moment in which half is saved. The
request says each page's place and size and each node's changed fields, at the breakpoint each lands
at (ADR 0011), written over what is saved when it runs, so a node's text or a page's theme changed
meanwhile is kept. A page or a node deleted meanwhile is left out and the rest is saved; any other
edit of a node that is gone is refused. A save that is refused is told once, and pages and nodes are
drawn where they are saved. A gesture that ends where it began saves nothing.

ui-sdk works out what a key does to a box (`createResize`), which page an arrow goes to when a link
is made (ADR 0012), and says the announcements. The rest is ours:

- **Moving, sizing, drawing, linking and dropping by the pointer.** Each of ui-sdk's runs through a
  drag session of its own, which `followPointer` cannot drive and the gesture rule above excludes.
  The snap lines, the landing in a stack and the drag from the Library stay as they are with it.
- **Moving by the keys.** ui-sdk's ask for ⌥, which measures here.
- **What is drawn under a drag from the Library.** ui-sdk's preview adds nothing to it.

## Find in page pans to what it finds

The browser's find in page looks in no `inert` element, and scrolls what holds the text it found.
So once the window loses the focus to the find field, within a second of ⌘F or F3, and until it has it
back, the frames are findable (ADR 0008) and the layer's pane scrolls, and what it scrolls becomes a
pan. While the window has the focus the pane never scrolls, so no key, focus or wheel moves the
canvas a second way. The focus lost any other way changes nothing: styling every frame anew takes a
tenth of a second with fifty of them, too much for each change of window. So a find opened from the
browser's menu finds nothing in the frames, nor does any in a frame far off, which is not drawn.

## ⌥ measures, and measurements have a colour of their own

With something selected, ⌥ held over another element in the same frame draws the distances from
the selection's edges to it (the pure `measure`); pointing at the parent or the selection itself
gives the insets in the parent, read through `frameOf(id).measure`. It is chrome
(`measure-overlay`), drawn only in the frame the selection was made in. Holding ⌥ is a modifier,
not a command, so Settings › Shortcuts does not list it. A page's frame moved by its name snaps to
the nearest edge of the frames around it (`snapToEdges`) and draws the line it lined up with and
the space to the nearest frame on it (`SnapGuide`, `snap-overlay`), as the box around the frames
picked together does when it is sized (`snapBoxToEdges`).

Both are drawn in `--measure`, a fourth canvas colour beside `--selection`, `--component` and
`--agent`: an orange-red the same in both themes, its hue away from `--destructive`'s so a
measurement never reads as a failure. Nothing else is drawn in it.

## A right-click lists the layers under the pointer

The element's menu has Select layer right after Select parent, in one group: the hit test's chain at the point
through `hitUnlocked` (`layersUnder`), the deepest first, locked and hidden layers left out. A
pick selects that layer alone in the frame right-clicked in (`selectLayerUnder`), so a view's
breakpoint stays. Siblings drawn over each other are not both listed: that would be a change of
hit testing.

## A stack's gap and padding are dragged on the canvas

With one row, column or page selected, as its view draws it, the chrome carries a spacing band
per gap and per padding side (`spacing-bands`, pure, from the frame's measured boxes); no gap band
where the alignment spreads the children. A drag (`beginSpacingDrag`) snaps to the spacing scale's
steps and the design system's named spacings (`spacing-gutter`), ⌘/Ctrl to the pixel, Shift for
both sides of an axis. It draws live and saves one edit through the inspector's node actions, at
the view's breakpoint, a step written as pixels and a named spacing as its token. The cost: a
press on a padding band drags the spacing rather than the selection. The bands are drawn with the
Select tool alone: another tool's press beside an edge is its own, the page's in Interact mode.
There an element has no corner and link handles either, which would be over the controls next to it.

## A colour field opens on Tokens, Palettes and Custom

A colour field's popup is three tabs with one field to type in over them: **Tokens**, the design
system's named colours; **Palettes**, a row of swatches per palette; and **Custom**, the picker
(`color-tabs.tsx`). It opens on the tab that holds the value, a tab with nothing to offer is left
out, and typing searches the tokens and the palettes together, so a tab never hides a match. A
colour dragged in Custom is drawn on the canvas as it moves and saved as one edit when it is let go.

A group is a palette when `isRamp` finds it (three or more shades, each at a distinct step), in
design-document's `ramp`; groups carry no type of their own. `tokenOptions(…, "color")` marks a
palette's option with its `shade`, so every colour field gets the tabs with no caller change. A
shade stands at its place among the eleven `RAMP_STEPS`, so a column is one step
(`splitPalettes`). To the combobox the swatches are options one after another, so the field moves
its highlight itself: the arrows go along a row and by a column (`style-combobox.tsx`). The cost: a
role group named like a ramp is drawn as a palette.

An item in any field's list says its name, and the value it stands for only where the name does not
tell it (a size, a font). The class it writes, its step's other name and its description are
searched and never shown. Lengths are listed from the smallest. While the design system has no text
sizes or weights of its own, their fields list the usual ones, which stand for plain values.
