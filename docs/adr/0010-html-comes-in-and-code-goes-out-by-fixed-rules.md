# HTML comes in and code goes out by fixed rules

Markup pasted on the canvas becomes layers, and an element goes out as JSX, HTML or a PNG, by fixed
rules rather than by an agent. The application's own code is still an agent's (ADR 0009).

## Pasted HTML becomes layers in a package of its own

`html-import`'s `convertHtml(document, { classes, designSystem, has, next })` turns any DOM
`Document` into design nodes and counted warnings. It is not `design-document`, which has no DOM and never
reads classes, nor `figma-import`, whose rules are Figma's. An element's style is its inline style
over its classes, field by field; the classes are read by a `ClassReader` (ADR 0013), Tailwind's
whatever the project's style system, since markup on the web is written with it. A `<style>` block
or a linked stylesheet is not read: that needs a cascade the rules do not run.

A flex becomes a row or a column, a grid a column (warned), other blocks a column, and a box whose
children are all positioned absolutely a group placing each at its `left` and `top` in pixels. Words
become a text, links and underlines its runs; other inline styles are flattened and warned. Media
and `data:` images are left out and warned. A value is written as the design system's token where one
holds it (`tokensByValue`, a spacing as its step first), else as it is, and shows as off the system.
Classes with a variant (`md:`, `hover:`) are warned, not carried.

JSX makes no layers (`isJsx`): its expressions and components would need rules of their own.

## What HTML names comes in as its system component

Where an element says which control it is, and so how it behaves, it becomes that system component
(ADR 0015): a form control or a measure (`controls.ts`), a menu or a bar (`navigation.ts`), an alert
dialog (`alert-dialog.ts`), a section that opens and closes (`disclosure.ts`).

| Markup | System component |
| --- | --- |
| `<input type="range">` | Slider |
| `<input type="number">` | NumberInput |
| `<input type="password">` | PasswordInput, never with its value |
| `<input type="file">` | FileInput |
| `<input type="color">` | ColorPicker, a `<datalist>` its swatches |
| `<input type="date">` | DatePicker, with its `name` |
| `<input type="time">` | TimeInput, with its `name`, its seconds shown where a browser shows them |
| an input for words with a `<datalist>` | Autocomplete |
| `<select multiple>` | Listbox |
| `<progress>` | Progress, indeterminate without a value |
| `<meter>` | Meter, its variant what `low`, `high` and `optimum` make of its value |
| `<label>` | Label, or the label of the one control it is around |
| `role="alertdialog"`, with a title and one or two answers | AlertDialog, open, what else it holds inside it |
| `<details>` | Collapsible, what it holds inside it, closed or open |
| several `<details>` one under the other | one Accordion |
| a `<nav>` whose `aria-label` says pagination, its pages numbered | Pagination |
| `role="menubar"` | Menubar, its closed menus included |
| `role="toolbar"`, holding only buttons, links and lines | Toolbar |
| a list in a `<nav>`, some of its items opening a list of links | NavigationMenu |

Its attributes become the component's props, and it keeps its place: width, margins, position; an
alert dialog, open over its frame, has none. Its
own look (border, padding, height, type) is left out and warned, since a control is drawn by its
component's file, as every other of its kind. So are, of a menu's or a bar's item, its icon, a
second line, where it goes when its component's items go nowhere, and that it is pressed, ticked or
disabled. A list of pages that marks none is put on its first, and warned. A control with no row here is left out and warned. A
`button` never becomes the system component Button: markup calls anything pressed a button, a card
or an icon, so it stays the boxes it is drawn with. Where an app component of the project has the
system component's name, the markup is handled as if it had no row here: the editor answers so
from the project's catalogue (`has`).

A menu or a bar holding more than its component's items can say stays its boxes too, so that no
words, picture or field are lost: a menu in a menu, a panel with a heading, a line beside the pages,
a last page that is not said. So do an alert dialog with no title or with more than two answers, and
a plain `<dialog>`. An alert dialog's answers are its last button and those right beside it.

A closed `<details>` hides what it holds without saying so, and none of it is lost. An Accordion says
one line of words a section, and holds children in one alone, the section that is open or else the
first; several that need more than that are a Collapsible each, as are two of one name. One whose
summary holds more than a line of words (a field, a link, a second line) stays its boxes, all of it
shown, and is warned. An arrow at a summary's end is the component's own.

A list in a `<nav>` is a NavigationMenu only when its inner lists open: placed over the page, behind
the `aria-haspopup` of what names the item, or hidden at every width in a bar laid out in a row. A
header's links, a footer's columns and a sidebar's lists within lists show all they hold and keep
their look.

## The paste reads the clipboard in a fixed order

The editor's own copied nodes come first, then image files, which the canvas places; then
`text/plain` that parses as markup, since a code editor's HTML beside it is only its highlighting;
else `text/html`, where a browser's copy of words alone pastes as a text layer. The layers land as
pasted nodes do, one undo step, and a toast says what was not carried.

## One code writer, two printers

design-document's code module walks a node once, with the style system's `ClassWriter`, and prints
it as JSX (`toCode`) or as HTML (`toHtml`), so a node's classes are the same in both. HTML stands
on its own, needing nothing of the application. An app component's instance is written as its
layers with its properties and overrides applied (`instanceLayers`), as Detach leaves it. A system
component's instance is the markup its own view renders at rest: the server renders it with
`react-dom/server` (`restingMarkupOf`) and puts each part's resting look on it
(`restingDeclarations`). `code.write` is the one place code is written for any client, and takes
`format: "tsx" | "html"`. The Code tab shows the selected node through it as JSX: the reference
translation of the rules agents are told (`codeRules`), for reading a design as code, never written
to the repository; the rules and the translation change together. The components it names are the
application's own: on whatever library they are written with, and on ui-sdk where Ultrapaint starts
the application or its first component (ADR 0015).

The costs: the server depends on `react` and `react-dom` and its bundle carries ui-sdk. At rest
means what the canvas shows before anything happens, so an overlay is its trigger alone and hover,
focus and open are left to the JSX component. What opens in its page (`opensInPlace`, a Collapsible;
the sections of an Accordion, the branches of a Tree, the spans of a Waterfall) is as open as the design has it, and what it hides is in the markup,
hidden. Layout the default look's stylesheet gives the parts is CSS, not data, and is not written.

Rejected: a hand-written HTML template per system component, which drifts from the views the canvas
draws; and rendering in the editor, which would need the server's style system anyway.

## An element is copied from its menu, as code or as the PNG the canvas drew

The element's menu holds **Copy as**, with a **Code** submenu (JSX or HTML with Tailwind classes)
and **PNG 1×**, **2×**, **3×** and **4×** (`PNG_SCALES`); a page's menu holds the PNGs alone,
wherever it opens on the canvas. Code is not on a board's generated node or an instance's layer;
PNG is on everything drawn. The picture is the frame's own on the canvas
(`FrameRuntime.screenshot`) at the scale chosen, never redrawn in the frame nobody sees, which
would rebuild what the canvas drew and could differ. Several elements are one crop of the
smallest box holding them, inside the page; a hidden one is left out. A page's picture larger
than a browser's canvas holds (32,767 pixels a side, 16,384² in all; less in Safari) is drawn
smaller than asked, and an element's crop is cut at the scale it was drawn at (`picture-size`).
Each PNG item shows at its end the size the picture comes out at (`2880 × 1800`), measured in
the frame as the menu opens, that shrink counted; none while the frame has not drawn it. The
toast says the size the picture came out at.

The clipboard's write opens with the click, its content a promise (`putOnClipboard`), so a browser
that asks for the gesture keeps it. A PNG's bytes are decoded in the editor (`pngBytesOf`), never
with `fetch(dataUrl)`, which the desktop app's connect policy refuses. Agents get nothing new:
`get_screenshot` already pictures a node, and the tool budget is full.

Rejected: one picture per selected element, since the clipboard holds one image and a group picked
means its area; an SVG wrapping the picture, which pastes as an image, not vectors; and the scales
in a submenu of PNG, a third level for a page's one picture.
