# A vector is SVG paths in the document, drawn, edited and combined by the editor

A logo, an icon or a drawn shape is a **vector** node: paths in SVG path data that the editor,
the code a design gives and agents all read and write. This area covers what a vector holds, how
it is drawn and edited on the canvas, how vectors are combined, and how SVG comes in and goes out.

## A vector holds SVG path data, scaled from its view box into its box

A vector (contracts' `VectorNode`) holds `paths`, each an SVG `d` with paint of its own over the
vector's (`fill`, `fillRule`, `stroke`, `strokeWidth`), and a `viewBox` the paths are drawn in,
scaled into the box's width and height. The box sizes like any other (ADR 0009); the paths follow
it, and the stroke keeps its width as they scale (`vector-effect: non-scaling-stroke`), so a 2px
outline stays 2px on a logo drawn twice as large. `fill` is the paint of the paths, not a
background. Paint takes tokens as any other field does.

Path data is the format because it is what every SVG, every icon set and every agent already
writes; a node of points in a format of our own would need a translation at each of those edges.
The cost is that every edit parses and writes `d` (`vector-path`), and a path the parser cannot
read is kept as written and drawn, but not edited.

## A shape stays a shape until its points are edited

A rectangle, ellipse, line, polygon or star drawn with its tool is a vector with a `shape` (its
kind, a polygon's sides, a star's points and ratio) and no `paths`: it is drawn from its box, so
resizing it keeps it a rectangle and the inspector edits its sides or points. Moving one of its
points makes it its paths, for good. `radius` rounds every corner of a vector between two
straight segments; a path's `corners` sets one point's radius over it, by the point's index in `d`
counted across subpaths. A point next to a curve is drawn as it is, so its corner is never rounded
twice, and the radius stays round when the vector is resized. Flattening a rounded corner writes it
as a curve; the editor never turns curves back into corners on its own, so a vector drawn before
keeps its look.

## Combining keeps its shapes, and flattening makes them paths

`combine` (union, subtract, intersect, exclude) makes a new vector whose `children` are the
vectors combined, placed by their x, y, width and height in its view box, drawn as one shape in
the first one's paint. The children stay editable, so a logo's cut-out can still be moved after
it was cut. `flatten` replaces a vector by one vector of the paths it draws: a combined one's
result, a shape's paths. The geometry is `path-bool`'s, in `vector-draw`, run where the vector is
drawn; a result is never saved. It is combined in its view box's units and kept by what it
combined, so drawing it again, moving or resizing it does not combine again; moving one of its
shapes does, within a frame: about 8 ms for two paths of 200 curves, 4 ms for lines. For that,
`path-bool` is patched (`patches/`) to rule out two segments that meet at a shared end before its
curve–curve test, when a line through that end has every other control point of one on one side
and of the other on the other side: a curve lies within its control points, so the two meet
nowhere else. A pair it cannot rule out goes to the full test, and a combination comes out as the
unpatched engine draws it, within half a pixel. On the canvas each shape is found where it is, though only the result
is drawn: a click selects the combined vector and a second click the shape under the pointer, as
in a group. The shape then moves and resizes like any vector, placed in the combined vector as a
group places its layers, and a double-click opens it for its points. Only vectors are dropped among
its shapes.

## A vector is edited on the canvas, its fields in the inspector

A double-click on a vector, or Enter, opens it for its points (`vector-edit`): every point of its
paths is shown, the tool strip becomes the edit's tools (Move, Pen, Bend, Cut, Paint bucket) and
Done, and the selected points' position, corner radius and type (corner or smooth) are edited in
the inspector, as every other field is (ADR 0024). A selected point shows its handles, and the
neighbours' handles into its segments faintly. Its handles are None, Mirror, Angle or Free: the
first three read from the geometry, Free kept for the points set so until the edit ends, as Alt
held while dragging a handle frees it once. Dragging a segment bends it. The Paint bucket fills a
path that has no fill, and on a filled one fills or empties the area under the pointer, where its
subpaths overlap, as one change to its paths. Each gesture is one undo step. Enter, Escape, Done, a
click outside or another selection leaves. The Pen tool draws a new vector anywhere on the canvas
or in a frame: a click a corner, a drag a smooth point, the first point closing it into a filled
shape.

In edit mode every rounded corner shows its radius on the canvas, out from the corner; where two
labels would overlap, the selected corner's stays. The Radius field is off on a point next to a
curve, the reason on hover; on corners of mixed radii it sets one radius as one undo step. *Select
corners with this radius* selects the corners within half a pixel of a selected corner's radius,
and *Select rounded corners* every rounded one. *Turn into rounded corners* turns the curves that
draw a rounded corner (the selected points', else the whole vector's) back into a corner point with
its radius, only where the drawing moves less than half a pixel, as one undo step, and says how
many it turned; the inspector shows it under Radius only when it would turn one. The three are in
edit mode's context menu and the command palette, not in the toolbar.

## SVG comes in as vectors, or stays a picture and says why

An SVG image becomes vectors by *Edit as vector*, fitted to the image's box as the image drew it,
the image's own fill and radius left behind; an image it cannot read keeps the button off, its
reason on hover. SVG markup pasted, from a file or another design tool, or an `.svg` file dropped,
lands as a vector at once, where the pointer is when nothing is selected; inline SVG in imported HTML does too. `svg-import` reads paths, basic
shapes, groups, transforms, classes and paint, and scales strokes and dashes to the size the drawing
lands at, since a vector's keep their width whatever its size; a group at the SVG's top level becomes a vector of
its own in a group. What a vector cannot hold (gradients, masks, filters, patterns, text,
embedded pictures, shapes drawn by reference) refuses the whole import with the reason, and the
image stays as it was, rather than becoming a vector that looks different.

## SVG goes out with its tokens resolved, code with its tokens kept

*Copy as SVG* and *Save as SVG…* write a standalone file whose tokens are their values, because
it goes somewhere the design system is not. The code a design gives writes a vector as an inline
`<svg>` with its tokens as the code's own, so a logo follows a theme.

## Agents write vectors through the document's operations

There is no tool for vectors: an agent inserts a vector with its path data through
`apply_operations`, and uses `combine` and `flatten` like any other operation, as its description
lists them and the document format describes the vector. `cornersFromCurves` turns a flattened
vector's corners drawn as curves back into points with a radius, as *Turn into rounded corners*
does, on the points it names or every one; the document format describes it with `corners`. An
ask made while points are selected carries them, by path and index, so "round this corner" names
the point.
