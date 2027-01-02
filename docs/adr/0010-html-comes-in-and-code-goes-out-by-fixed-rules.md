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

An inline SVG becomes vectors (`inline-svg.ts`, ADR 0027) as the page draws it: its size is its
style's, else its own `width` and `height`, an axis left `auto` following the other, and it fills
its room on both axes or neither (warned), since on one it would be stretched; its style's paint
stands over its attributes; and `currentColor` is the colour of the text around it, written out,
since that text's colour is on the text's layer alone. One that says no fill but has a class the
rules do not read is filled with that colour too: an icon set colours its icons that way, and black
would hide them on a dark page.

JSX makes no layers (`isJsx`): its expressions and components would need rules of their own.

## What HTML names comes in as its system component

Where an element says which control it is, and so how it behaves, it becomes that system component
(ADR 0015): a form control or a measure (`controls.ts`, `radios.ts`), one the page draws itself
(`drawn-controls.ts`, `drawn-pairs.ts`), a menu or a bar (`navigation.ts`), an alert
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
| `<input>` for text, an email, a search, a phone number or a web address, or of a type HTML does not know | Input, with its `name` |
| an input for words with a `<datalist>` | Autocomplete |
| `<textarea>` | Textarea, with its `name` |
| `<input type="checkbox">` | Checkbox, with its `name`; Switch where its `role` is `switch` |
| the radios of one question, with their labels | one RadioGroup, with their `name` |
| `<select>` | Select, with its `name`, a first option that only asks for a choice its placeholder |
| `<select multiple>` | Listbox |
| a hidden checkbox and its one drawing | Switch where the drawing is at least half again as wide as it is tall, or the checkbox's `role` is `switch`; else Checkbox |
| the hidden radios of one question, each with its one drawing | one RadioGroup |
| `role="switch"`, `role="checkbox"` | Switch, Checkbox, on or ticked where `aria-checked` says so |
| `role="radiogroup"`, with the `role="radio"` in it | one RadioGroup |
| `role="combobox"` with a hidden `<select>` in it or beside it | Select, with that select's options, value and `name` |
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
disabled; that one radio of a group is disabled; and, of a list of options, the names of its groups
and the options that cannot be chosen. A list of pages that marks none is put on its first, and warned. A control with no row here is left out and warned. A
`button` never becomes the system component Button: markup calls anything pressed a button, a card
or an icon, so one with no `role` here stays the boxes it is drawn with. Where an app component of the project has the
system component's name, the markup is handled as if it had no row here: the editor answers so
from the project's catalogue (`has`).

A value that may be a secret never comes into a design, which is a file of the repository: a
password's; that of a field whose `autocomplete` asks for a password, a one-time code or a card's
number or code; and a hidden field, which makes no layer and no warning, since a page shows none.

Radios are one RadioGroup when they share a `name` and one element holds them and their labels, a
line of words each, and nothing else. A `<fieldset>` holding only them gives its `<legend>` as the
group's label. A picture or a colour's swatch in one is more than its words. Any other radio is left
out and warned, its words kept as its Label.

A select's value is what a browser shows of it: the last option marked selected, else the first that
can be chosen. Its first option is its placeholder when its value is empty, or when it is the one
shown and is disabled or hidden.

A page that draws its own control hides the browser's: it shows nothing, is see-through, is a pixel
large, or is kept from screen readers (`aria-hidden`), as the one a form sends for a drawn one is.
The **drawing** of a hidden checkbox or radio is the one element beside it, in its label or in the
element that holds both, that has a width, a height and a fill or a border, and holds no words,
field, link or image; one `svg` in it, or placed over it and no larger, is its tick, but alone in a
box as long as a track it is a picture. It is at most 48 pixels tall and four times as wide:
anything larger is a picture or a bar. One placed at the four edges of the box around it is as large
as that one.

Two boxes next to each other are one drawing where one is placed over the other. The wider is the
**base**; the narrower, placed (`absolute`) and at most 48 pixels tall, is its **mark**, as a thumb
is over its track and a dot over its ring. It is over the base where its centre is: a thumb is often
taller than its track, so the edges do not tell. Its place is read from the left and the top, or
from the other side where the width or the height around it is said, and on an axis the page gives
none, it is where the flow leaves it. Two things are taken as over the base though the page does not
say how tall what is around them is: a mark halfway along what centres its items, and one placed at
least a line down where the base stands under something else, no further than what is above it could
reach. Where no style says where one of the two is, they are one drawing only where nothing else
shows in the element with them. So a mark placed from the right or the bottom of a box of no said
size stays a box beside words, and so do several pairs along one row, whose bases after the first
are at no known place. Where there is a box for each hidden control, each has its own. A mark is a plain box: with words, a
field, a link or a picture in it, or with a third box, all of them stay boxes. The base alone gives
the shape. The mark comes in with it, and where it is drawn says nothing of the state, which is the
hidden control's. Two boxes only side by side are two drawings, since taking any two would make a
control of a box and the swatch beside it.

A drawing is of the control in the innermost element that holds both, and several in
one element are each of the control next to it, where the two come in turn. A drawn control stands where its drawing does, its props
read from the hidden one by the same rows as a shown one's, its label the words around it; the
drawing's own look is left out and warned, as any control's is, and so is its width for a Checkbox
or a Switch, which each have one of their own. With no drawing, or more than one, the hidden control
is left out and warned, and the rest stays the boxes it is. The shape says which component it is,
and never a class: a class that is called a switch is only a name.

A drawn control comes in only if its component says all that is there. A label that is a card, with
a second line, an icon or a picture, stays its boxes for a checkbox or a radio, while a drawn switch
beside such lines comes in and the lines stay. Radios drawn each in its own colour, with its own
picture or with a mark in its own place or size are that to choose, and stay too, as does a question with an option that has no drawing, and
any control drawn in a link, which no control could follow. An element whose `role` says it is a control holds one line of words at most,
which is its label, and one box beside them, or boxes and no words. It says its own state, and its **twin**, the hidden
control its form sends, gives its `name` and what it does not say: the one in it, or beside it or
the box around it alone, the first of several the first's. A hidden control beside it that is read by
screen readers and has a drawing, or a label with other words, of its own is another control. `aria-checked="mixed"` is unticked,
and warned as a look. The words a `combobox` shows are its Select's value where they are an option,
else its placeholder; with no hidden select, its options are not known, and it stays its boxes, as
it does where the option its select has chosen is not the one it shows. A menu, a bar, a dialog or a
section that opens stays its boxes where it holds such a checkbox, radio or switch, as with a field.

A name written for screen readers alone (`aria-label`, a hidden label) names the control's layer:
its component would show a `label` as words the page does not have. What a field in it holds is no
part of the name: it may be a secret. No label of a component keeps a
link: around a checkbox or a switch, a label with one, or with a second line, is a row of the
control and its words; around any other control its words are the label, and the link lost is
warned.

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
layers with its properties and overrides applied (`instanceLayers`), in the styles the canvas
draws it with (ADR 0015). A system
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

The element's menu holds **Copy as**, one submenu in three groups: its code (**JSX** or **HTML**
with Tailwind classes, **SVG** for a vector), **PNG 1×**, **2×**, **3×** and **4×** (`PNG_SCALES`),
and its **Style**, a **Link** to it and its **Element ID**. A page's holds the PNGs and what finds
the page. Code is not on a board's generated node or an instance's layer; PNG is on everything
drawn. The picture is the frame's own on the canvas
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
