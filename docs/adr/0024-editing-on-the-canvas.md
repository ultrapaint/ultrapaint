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
sized, a group or text drawn, a pan) is followed by `apps/web/src/canvas/pointer-gesture.ts`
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
take the menu's event and open its own menu in place of the frame's. Nor does it resize a frame
by a corner's handle, whose right-click opens the frame's menu as its name's does.

## Space held pans, and while it pans the key is the pan's alone

`useSpacePan` takes Space on the window before what has the focus: the press, its repeats and the
release are prevented, so a focused control, which acts on Space, never clicks
itself. Space is not the pan's while typing (`isTyping`, a frame's page included), while the focus
is in the timeline, where it plays and pauses (ADR 0012, `data-space-plays`), or while a dialog,
menu or the settings are open (`windowScopes`). The pan ends on release wherever the
focus went, and when the window loses the focus or the page is hidden. H picks the Pan tool for
good; Space pans with any tool, the Comment tool included.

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
left, the tool: another tool than Select goes back to Select. A tooltip open when Escape is
pressed closes and lets the key go on, so it never takes the press meant for the card or the
selection under it.

## Zoom reaches single pixels, and a pixel grid shows them

The canvas zooms from 5% to 25600%. From 400% a grid of the canvas's pixels is drawn over it,
fading in until 1600%, one cell a pixel, in `--pixel-grid`. Zoom to fit and zoom to the selection
stop at 400%, so they never jump into single pixels.

## ⌥ measures, and measurements have a colour of their own

With something selected, ⌥ held over another element in the same frame draws the distances from
the selection's edges to it (the pure `measure`); pointing at the parent or the selection itself
gives the insets in the parent, read through `frameOf(id).measure`. It is chrome
(`measure-overlay`), drawn only in the frame the selection was made in. Holding ⌥ is a modifier,
not a command, so Settings › Shortcuts does not list it. A page's frame moved by its name snaps to
the nearest edge of the frames around it (`snapToEdges`) and draws the line it lined up with and
the space to the nearest frame on it (`SnapGuide`, `snap-overlay`).

Both are drawn in `--measure`, a fourth canvas colour beside `--selection`, `--component` and
`--agent`: an orange-red the same in both themes, its hue away from `--destructive`'s so a
measurement never reads as a failure. Nothing else is drawn in it.

## A right-click lists the layers under the pointer

The element's menu has Select layer beside Select parent: the hit test's chain at the point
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
press on a padding band drags the spacing rather than the selection.

## A colour field draws its palettes as swatches

A group is a palette when `isRamp` finds it (three or more shades, each at a distinct step), in
design-document's `ramp`; groups carry no type of their own. `tokenOptions(…, "color")` marks a
palette's option with its `shade`, so every colour field gets the grid with no caller change.
With nothing typed the combobox draws the other colours first, then a row per palette, each shade
at its place among the eleven `RAMP_STEPS` so a column is one step (`splitPalettes`). To the
combobox the swatches are options one after another, so the field moves its highlight itself: the
arrows go along a row and by a column (`style-combobox.tsx`). The picker a colour field's swatch opens
offers the same rows under its area and sliders (`color-pick.tsx`), on ui-sdk's swatches, each drawn
as it is in the theme on show. The cost: a role group named like a
ramp is drawn as a palette.
