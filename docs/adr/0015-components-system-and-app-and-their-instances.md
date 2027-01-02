# Every component is a system component or an app component, and an instance is changed where it is placed

This area covers what an instance places: the editor's own system components, a project's app
components built from them, their files, and how an instance, its layers and its main component
are changed. The canvas draws only components the editor ships or the design describes, so a
design never needs the repository's code to be drawn.

## The canvas draws the editor's own system components, never the repository's

The system components (`packages/system-components`: Button, Badge, Field, Input, Slider, Select,
Menu, NavigationMenu, Command, Pagination, Toolbar, Accordion, Progress, Carousel, Timeline, Tree,
Waterfall, Dialog, Drawer, Toast and the rest) are built on ui-sdk and run by the editor's own React in every frame. Their catalogue
(`catalogue.ts`, no React) gives each one's props, variant axes, parts by `data-slot`, slots and the
states a look can be given for. An instance names one with `from: "@ultrapaint/system"`; an app
component with `from: "#app"`. An instance naming any other origin does not read. "Primitive" means
only ui-sdk's own building blocks, in code.

Nothing of the repository runs on the canvas: no preview server, no generated entry, no sandbox.
A project designs with no code at all and a design opens without its toolchain. The cost: the
canvas shows the design, not the running application; a component the application has and the
editor lacks is redrawn from system components as an app component; a system component behaves
as ui-sdk does, which the application's library may not match. Drift between the two is the
implementation link's to report (ADR 0017).

Each frame is a viewport of its own: a popup is drawn inline in its frame's body, never in the
browser's top layer, and is placed within the frame's box, 6 px in from its edges
(`packages/system-components/src/frame.ts`), so a dialog's backdrop covers its page only and a popup
is scaled and clipped as its page is. Where the frame lacks the room, a popup lines up with its
trigger's other edge, and a popover or a tooltip opens on the other axis (`placement.ts`). While
designing, an overlay is open where the design's `open` says and the frame is inert.

ui-sdk keeps one list of what is open for the whole page, the editor's own popups included, and the
topmost takes an Escape or an outside press. So a frame's popup says what it `hears`: running, a
press in its own frame and an Escape while its frame is the active one; designed, nothing. What it
does not hear goes to the popup beneath it.

An AlertDialog on the canvas is ui-sdk's Dialog under the role `alertdialog`, opened on its Cancel
and deaf to an outside press: ui-sdk's own is always modal, which closes the whole page to the
pointer, the editor with it. The application's is ui-sdk's own.

`inline`, `boundary` and `hears` are not ui-sdk's yet: `patches/@ui-sdk__core@*.patch` and
`patches/@ui-sdk__react@*.patch` add them, and change nothing where they are not given. The first
also has a Drawer, a Carousel and an ImageCropper dragged on a zoomed canvas follow the pointer, a
NavigationMenu find the focus inside a frame, so the arrows go on into its panels, a Resizable find
its handle under the pointer there, and a TokenInput its caret, all of which the page sees only on
the frame. The first also has a Resizable read the page's own font size only for a size given in
`rem`: reading it has the browser style every frame at once (ADR 0008). They go once ui-sdk does all
of it. Rejected: a build of the popups of our own, which would lose ui-sdk's focus and keyboard
behaviour, the reason for using it.

A part keeps the name the catalogue gives it (`data-slot`), whatever ui-sdk calls its own: a design's
looks are written against those names.

## A list with sections is one flat `items`

Every list prop is typed, read and written the same way, a Menubar's menus as a Select's options: a
label that ends in a colon (`File:`) is a heading, which starts a menu, a panel or a group, and `-`
is a separator, a line between its neighbours; in a NavigationMenu, whose panels have no lines, it
ends the panel, and what follows are the bar's own links. An item with a shortcut, a link, a time or
a line under it is `{ label, shortcut }`, `{ label, href }`, `{ label, time }` or
`{ label, description }`.

The inspector shows a list as a row for each item, renamed, moved, added and taken out one at a time,
each an undo step of its own; an item keeps what it says besides its label through all of them. The
catalogue says beside the prop whether its items have headings and separators, and whether one is
inside another by its name (`form`), and which other props name an item by its label (`names`): a
Timeline's `value`, a NavigationMenu's `current`. Renaming an item renames what names it in the same
step, and taking it out clears it. A list emptied above the base is kept there as an empty one, since
a prop taken away there is the level below's again. Lists that differ between the instances selected are not edited
together. Rejected: one field of labels between commas, which could not hold a label with a comma
nor show what else an item says.

What an item says besides its label is edited in a popover its row opens, a field for each thing its
component draws and for no other: the catalogue lists them beside the prop (`details`), and a test
draws every component with and without each. A NavigationMenu's and a Toolbar's items have a link, a
Command's, a Menu's and a Menubar's their keys, a Stepper's a description, as the sections of an
Accordion have, a Timeline's a time too, a Waterfall's their times. A Menubar's items have them in
its menus alone (`detailsIn`): what comes before the first is a word of the bar. Emptied, a detail is
taken away, and an item left with its label alone is that label again. What an agent wrote that the
component does not draw is kept and not shown.

The link's field is the one a node's link has, but what it sets is an **address**, for the component
draws a link of its own that a browser follows: `/pricing`, never the file a node's link names. A
page whose route takes parameters is given them as it is picked, for `/invoices/:id` is no URL. A
page given another URL takes the addresses that led to it along, in the same undo step: each becomes
the new URL, its parameters carried by name, its query and its place kept (`addressAt`). They are
found where the catalogue says a component has one, a prop of its own or its items', at every place
an instance is given props, and in the project's components, an app component's tree and what a system
component's look puts in it, which belong to every canvas, when no page of another canvas could be
what they name. The cost: an address the new URL cannot be made of, for it
asks for a parameter the old one did not give, stays as it is, as every one does when the page's URL
is taken off, and the field says that its page is not there. Rejected: a page's file in `href`, which
would lead nowhere in the application; the file kept beside the address, a second value to keep true
that nothing drawn reads.

A list prop that names items (a ToggleGroup's `value`, a Tree's `expanded`) is picked from their
labels, one at a time where the component has `multiple` and it is off. Those that hold others are
what a Tree or a Waterfall can have open (`names: "branches"`). A name no item has any more stays listed
until it is taken out.

A Tree's item is its path: `src/lib/format.ts` makes the branches `src` and `src/lib`, in the order
they are first named, and a path that ends in `/` is a branch with nothing in it. Its selected item
and its open ones are paths too, so two items of one name stay apart. The cost: a name in a Tree
holds no `/`. Rejected: items within items, which would be a second form of list to write and read.

A Waterfall's item is a span of time, `{ label, start, duration }` in milliseconds, and `marks` are
moments, `{ label, start }`. A span named under another, `Checkout / Charge the card`, is inside it;
the slash has a space on each side, for the name of a request (`api/pages`) has slashes of its own.
`value` and `expanded` name spans whole, a second span of one name as `api/pages (2)`, and `locale`
is read as a Calendar's is.
Unlike a Tree's path, a name makes no span by itself, because each says its own times: a name that goes
through a span not listed is in the nearest one that is. The axis goes from the first moment to the
last, the marks' included. Rejected: times written in the label (`Charge 230+480`), which a product's
own names could be taken for.

In the inspector, a Tree's branch and a Waterfall's span take what is inside them along when they
are renamed, moved or taken out: a branch or a span left without its items would leave them under a
name nothing explains. A Tree's branch that no item names has no row: it is renamed through its items,
and is open or picked under its new name once the last of them has left the old one. The cost: to take a span out and keep those inside it, they are renamed
first. An agent, and a file edited by hand, change one item and nothing follows.

A TokenInput's value is one text, its input tokens written in it as ui-sdk writes them:
`[@Ada Lovelace](person:ada)`, the label, the kind and what it stands for. So the inspector edits it
in a field and an agent writes it in one prop. The list a typed `@` opens is the application's: what
it offers is its data. Rejected: a list of parts, some text and some input tokens, which no field of the
inspector shows.

An ImageCropper keeps no crop in the design: it starts from the one its `aspectRatio` gives, a
square for a circle that is given none, and what is cropped while it is tried is gone after. With no
`src` it draws a grey picture of its own, so that there is something to crop, as the application's
does; its HTML names none. A pinch over it zooms the canvas and not its picture, as over any frame
that runs.

A Checkbox, a Switch, a RadioGroup and a Select are drawn wrong by their own `invalid`, never by
that of the Field they are in: they had no such look when designs were first made with them in a
Field that is wrong, and those are drawn as they were.

## A date is drawn from the design, never from the clock

A Calendar, a DateInput, a DatePicker and a TimeInput take all they draw from their props, so a
design, its HTML and its picture are the same on any day, in any time zone and for any person:

- dates are `YYYY-MM-DD`, months `YYYY-MM`, times `HH:MM` or `HH:MM:SS` of 24 hours, and one half
  typed is no date;
- a month is the one `month` names, else that of the first day picked, else January 2027;
- no day is today unless `today` names it, with the interact tool too, where the real day only
  completes what a person writes: a part stepped from empty, a date typed without its year;
- `locale` (`en-US` when not given, or not a language `Intl` has) gives the names of the months and the days, the order a date is
  written in and the first day of the week, all from `Intl`.

In the application, where there is a real day and a reader, what is left out is theirs: the day is
today's, the month today's, the language the page's. The cost: a design that names no `today` shows
none where the application marks one. Rejected: the real day with the interact tool alone, which
would have a design change as it is tried.

Today is the day's `active` state, a day picked `checked`, one between the ends of a range
`highlighted`. A DatePicker's popup is ui-sdk's Popover around a Calendar: ui-sdk's own date popup
does not take `hears`.

## A component is one file in `components/`, of one of two origins

Every component is `components/<Name>.component.json` in the designs directory, in one envelope:
`version`, `name`, `origin` (`system` or `app`), `description`, `category`, behaviour `notes`,
`usage`, and a body of its origin's. A system component with no file draws its default look
(`packages/system-components/src/defaults.ts`, a file of the same format). No app component
is made with a system component's name; one made before the system component of its name came keeps
it and draws as it did, and is that name's component in the project: the catalogue leaves the
system one out. The server validates every file, whoever wrote it, and lists what is wrong beside
it. A layout, text or image node is an element, not a component.

## A system component's file is its look; its behavioural parts are fixed

A system component's file styles its parts (`root` or a `data-slot`) at its base, per variant
member and per state, with layout per part, `content` drawn in a slot an instance leaves empty,
optional parts left out (`hidden`, only parts the catalogue marks optional), and an `item`
template where it lists items (Select, Combobox, Autocomplete, Listbox, Menu, Menubar,
NavigationMenu, Command, TriggerMenu, Toolbar), and the role each of its colour variables points at (`colors`,
ADR 0013). `lookCss` writes it unlayered over the default layer, so it wins over the defaults
without `!important`; a portalled part is found through `data-ed-p`. What a
look cannot say (positioning, animations, a focus outline) stays written by hand in its family's
`layout.ts`.

**The structure rule**: a system component's behavioural parts (a trigger, a popup, the items, a
tab list) are fixed. A project may add or take out appearance-only variant members; anything that
adds behaviour, props, slots or text, or removes a behavioural part, is an app component built on
the system component. This keeps every look implementable on any React library, at the price of
a wrapper component where a product's component really does behave differently.

## A state can be set in one variant member

`variantStates` (per axis, member, state, part: `variantStates.variant.outline.hover.root.fill`)
sits beside the look's `states`, so a filled button's hover can differ from a ghost one's. The
more specific wins: a member's state over the state, the state over the member, the member over
the base; disabled wins over every other state, and hover and pressed show only on a component
that can be used. Hovering or pressing a component anywhere shows every part so, as a checkbox's
box is from its label; one pointed at by its parts (`pointedByPart` in its catalogue entry: Tabs,
a ToggleGroup, a Menubar, a NavigationMenu, a Pagination, a Stepper, a Toolbar, an
Accordion, a Collapsible, a Carousel, a ScrollArea, a Resizable, a Timeline, a Tree, a Waterfall,
a Calendar, a DatePicker, a TokenInput, an ImageCropper) shows only the part under the pointer. A variant or a state is drawn on every such part below the root, but for a
component that goes inside another of its own (`partsWithin`: a Carousel, a ScrollArea, a
Resizable), where it stops at the inner one: a row of panels inside a column of them is a row.
`variantStates` sits beside `states` rather than inside a member's parts
because a part named `states` and a state's record would share one record that neither the schema
nor its type can tell apart. A field's value may be any CSS over the tokens' variables (a
`color-mix()`).

## A look adds and takes out the product's own variant members

A system component's file has `members`, per axis `{ add, remove }`. Added members come after the
catalogue's; an axis the component lacks is the product's own (`shape: { add: ["default",
"pill"] }`), its first member its default. `systemMetaIn` (`catalogue.ts`) merges them into the
entry, and everything reads the merged entry: the catalogue, the drawn defaults, the file check,
the inspector, the Library, `get_component`, `list_components` and the code writer, which writes
`<Badge shape="pill">` as any prop. This exists so a product's `<Badge variant="warning">` is one
component on the canvas and in the code, not a wrapper app component nobody has.

The file check refuses what cannot mean anything (a member added twice or already there, a
removal the axis lacks, an axis left empty, an axis named like a prop, a bad name), and an added
member whose styles set anything but style fields (`notAStyle`), since decoding would drop the
field silently. A removed member is hidden from choice, never from the page: its instances keep
drawing, and Problems lists them (`removedMembersOf`) with **Move to…**. An instance that sets no
member is in the one the look starts it in (`lookPropsOf`, `restingDeclarations`). `handoff`'s
change takes `addMember` and `removeMember`; `apply_operations` warns of a member the look does
not offer.

## Members the editor adds later draw as the default look draws them

Badge has seven members: `default`, `secondary`, `outline`, `destructive`, `warning`, `success`
and `info`, the statuses filled with status roles (`STATUS_COLORS`, part of `SYSTEM_ROLES`;
ADR 0013). `destructive` keeps its name rather than gaining "danger" as a second one. A look
written before a member existed styles its base, and the base would otherwise draw the new member
in the base's colours; so members added to the built-in set are listed (`LATER_MEMBERS` in
`packages/system-components/src/defaults.ts`) and `lookOf` gives a look the default's style for each
one it does not style. Problems names a status role a placed member needs that the design system
lacks.

## A named slot is filled by children that name it, and is a part in code

An instance's child names the slot it fills (`slot`, a field of every node); the rest fill the
default slot. In the application a named slot is a part of the component (`applicationNameOf`),
as a Dialog's footer is. The Input's icon is its slot `input-icon`: the `input` part stays the
`<input>` so every look's border, height and states stay on the element with focus, and the icon
sits over its start in a box of the editor's (`data-system="input-box"`, not a part), written as
`InputIcon` in code. The cost: the icon's offset and the text's start are fixed, not the look's.

A slot's part goes once around all it holds, but for a Carousel's `carousel-item`, which goes around
each child (`wrapsEach` in the catalogue): a slide is a node placed in the Carousel, with nothing to
wrap it in first, on the canvas, in the HTML and in the application alike. Rejected: a slide as a
component of its own, which could be placed where there is no Carousel. A slide hidden everywhere
has no place. The cost: one hidden at one breakpoint only has none in a frame of that breakpoint,
while the application and the HTML, one markup for every width, keep its place there, empty.

## An app component is a tree with properties, variants and slots

An app component's file holds a `tree` (its root is the instance on the page), `properties`
(`text`, `boolean`, `image` or `choice`, each with a `default` and the `targets` it sets, a nested
instance's prop through `prop`) and `slots`. A variant is a choice's member: the nodes keep its
overrides in their `at` under `<property>=<member>`, as they keep a breakpoint's, so an edit to
the component itself lands in every variant. App components nest; one that places itself is
refused when saved and drawn as a stand-in. The renderer draws an instance with
`expandAppInstance`, laying slots out at the breakpoint and member that hold (`slotLayoutOf`), and
its layers and what fills its slots are placed as in any tree, the root as large as the instance
makes it (`parentPlaceOf`, ADR 0009). An
app component draws; it does not behave beyond its system components. One with a system
component's name takes that one's place in the project, and no look of the system component is
drawn on it.

## An instance keeps where its layer sat, at every breakpoint

Making a component of a layer splits it in two (`appComponentFrom`): where it sits (the fields of
`PLACEMENT`, such as its size, margin, `order` and `hidden`) stays on the instance, and its look
goes to the component's tree. The split takes the node's own values and each breakpoint's alike, so
the page is drawn as before at every width, and another instance takes none of the first one's
place. Several layers made one component each keep their size and order inside it.

A root may still set a size, a margin, an order or `hidden` of its own, at any breakpoint. The
canvas lays the instance's styles over the root's, each as it resolves at the breakpoint drawn, and
that is the reference. So what the instance sets from a breakpoint holds at the larger ones too,
whatever the root sets there, except where its styles leave the root's in force: a fixed width
under an instance that fills across a column or along a row that hugs, the other sides of a margin,
a root that is hidden. The copied HTML writes those same styles, and detaching (`detachedOf`) gives
the one node that comes closest to them at every breakpoint. Both read what stays of the root's off
the two styles (`leftInForce`), so no second list says which fields of `PLACEMENT` a root may hold.
Laying the two together breakpoint by breakpoint on the canvas was turned down: it would redraw
pages made before.

Leaving a node's whole `at` on one side was turned down: in the tree, it gives every other instance
the first one's size, and on the instance it takes the look's breakpoints out of the component. The
cost: a detached node has one size where the canvas had two styles. A root that fills, or has a size
along its row, under an instance that sets none there is drawn at that size and gives way in a tight
row; the node detached from it shares the row, or keeps its size, as any layer does. One that fills
across a parent that centres its children, over a root with a width of its own, is drawn at the
parent's start; the node detached from it is centred.

## A detached instance keeps its look and its layers, at every breakpoint and in every variant around it

Detaching leaves the page, or the component the instance is in, drawn as it was, as near as one set
of layers comes. `detachedOf` works the component's layers out with the property values at each
breakpoint and, inside another component, in each of that one's variants the instance sets a
property in, as the canvas and the copied HTML do, and makes one tree of them (`treeAcross`). A
field of a layer is written at a breakpoint only where it changes from the smaller width, and in a
variant only where it changes from the base, so an instance that sets neither a look nor a property
detaches into the component's own layers as they are. A layer that shows only from a breakpoint, or
in one variant, is there once, hidden elsewhere. The look the instance sets itself (its opacity,
padding, fill and the like) goes onto the root over the root's own, from the breakpoints and in the
variants where the instance sets it, as where it sits does. One copy of the layers per breakpoint or
variant, the others hidden, was turned down: every later edit would have to be made in each.

Each variant is worked out by itself, for a key of `at` names one. Where a variant meets one of
another property, or a breakpoint, a field both change has the value of the later in the canvas's
order; the later writes its value even where that is the base's, or the earlier one's would show
through. This is what the canvas draws, except where the two together give what the later alone does
not:

- the component has a shadow for a large and loud instance, and one variant around it makes it large
  and another loud: the detached layer has no shadow;
- the instance is white in one variant, and its properties in a later one make the component's root
  red: the canvas lays the instance's white over the red, and the detached layer is red;
- the instance has a least width in one variant, and in a later one fills its row, which gives a
  least width of its own: the detached layer has the later one's.

A breakpoint or a variant can replace a field, never take it away. Where the value below no longer
holds, the one that draws the same as none is written: no border, an opacity of 1, a size that hugs.
Where there is none, the value below stays:

- a text style, a tint and, under a text style, the text's own size, weight, font, line height and
  tracking;
- the line height of a text whose size is a token, under no text style;
- a text's width along a row, a width inside a group or a component, and a vector's width and height;
- a nested instance's fill, padding and corners: set to none, they would take away those its own
  component gives it. Its border and shadow are set to none all the same, and its component's go
  with them.

A column's width along a row becomes one that hugs, which does not give way where the row is too
narrow for it.

An instance's fill or corners over a root that is a vector are left out, for a vector's are its
paths'. A border by sides over the root's takes the instance's line style on every side.

## The properties around a detached instance go on setting its layers

A property of a component can set one of an instance in its tree: a card's `action` is its button's
`label`. Detaching that button leaves every instance of the card as it was, for what a page sets
there is the page's own words, pictures and choices. The layers are worked out with the property's
default over the instance's own value, as the canvas draws them, and the property names the layers
that show its value: a text's, a picture's, whether a layer shows, or the text or a property of a
component nested deeper, which stays an instance (`detachedWithin`). A slot of the card that was the
button is the button's own default slot's container, and goes where the button has none.

A choice that sets one of the instance's has no such target in the layers' look, which is no
property. Its members become variants: what each gives the layers is written under
`<property>=<member>`, where it changes from the default's. Of a component nested deeper the choice
goes on setting the property. A value the instance sets from a breakpoint still wins over the
property there, so it is written there, even where it is the property's default.

One layer can say less than an instance and its component's root did, and a property has one kind:

- of two properties that could each hide the button, one on the instance and one on its root, the
  later one is kept;
- a property that hides a button whose root is hidden below a breakpoint is let go of;
- a text made from the button's picture becomes a picture, for a text sets no image; where it sets a
  text too it stays one, and the picture is the default's.

The editor sends what moved with the operation (`PartsMoved`), and the component's tree, properties
and slots are saved together (`withPartsMoved`), one undo step. Reading it off the trees on the
server was turned down: two trees do not say which layer followed which property. So were refusing
to detach such an instance, and dropping the property with a message.

## What documents changed in a detached instance goes on with its layers

A page can change a component's nested instance for one of its own instances: other words in the
button of one card, its fill, its variant, whether it shows. Detaching that button in the card gives
its layers new ids, and every document that places the card names the old ones. So the detach takes
the instance overrides of every document with it (`overridesFollowing`): a layer's go on as they are
under the layer it became (`PartsMoved.layers`), and what one sets on the button itself, its look,
its place and its properties, is worked out as the canvas draws it, at the base and at each
breakpoint, and set on the layers it changed. A choice is a property no more, so the page keeps what
its member gave the layers.

Every document is one the designs folder holds, open or not: pages and their states, canvases,
other app components, the variations not in use, and overrides that reach through a component around
it (`card/button/mark`). Only those with such an instance override are written, in the detach's own undo
step. Where one could not follow, and would be lost, the detach is refused and names the file to
mend: the document's own, a component the override is reached through, or the design system's, which
say the breakpoints. Any other unreadable file is left alone.

One layer can say less than the instance did, and a value is written once:

- a page that swapped the button for another component keeps what it set on the layers, never the
  other component;
- a choice made on the page later changes the button's layers no more where the page had changed
  them by another;
- where the value the page took away draws as none in no way (the fields listed above), the card's
  stays.

Giving the layers the instance's ids was turned down: they are the component's own, taken twice as
soon as a card holds two buttons.

## An instance's layers are changed on the page, for that instance alone

A click steps into an instance as into a group; a double-click goes one level deeper and never
opens the main component; Layers lists the instance's layers. A change there is an **instance
override**, kept in the instance's `overrides` keyed by the layer's id in the component: any field
of a layer, never its structure. Delete hides a layer there; a field a property targets is set as
that property's value. The main component wins wherever the instance did not change it; a layer
the main deletes takes its overrides with it, and one a detach re-made keeps them (above). The inspector marks, resets, applies to the main or
turns into a property any override. The cost: a page holds values for layers that live in another
file, so a layer made again by hand in the main loses them.

## The main component is edited only when asked

"Edit main component" (the instance's component section or its menu) or the component's board
edits the main, which every instance follows. Levels stack: Escape or a click outside goes up
one, and the top of the inspector's Design tab names each level, the instance count, Done and,
for a component with choices, "Edits land on". There is no banner over the canvas. Every node of
a main component edited in place is outlined in the component colour. A click past a slot's node
goes on to what the slot holds, at the level it belongs to (`pageAt`), since it is the page's,
not the component's.

## An instance is swapped for another component in its place

`swapInstance` (`apps/web/src/lib/swap.ts`) starts from a Components drag released with Alt over an
instance (⌘ or Ctrl too for an instance layer) or **Swap component…** in an instance's menu. The new
instance keeps the old one's id (so links and comment pins hold), its placement at every
breakpoint (`placementOf`), the props the new component accepts by name and kind, and its children
when the new component has a default slot; a child naming a slot the new component lacks is dropped
rather than poured into the default slot. Overrides of the old component's layers go. A page's
instance is one `replace`; a nested instance is swapped as an instance override setting `component`
and `from`, since a nested instance's component is a field, not structure (`layOverride`).

## Components change on the server, and documents are told as the nodes that changed

Every change the editor makes to a component's file (properties, slots, a look, a note, `usage`)
is made by `ComponentService.change` on the file as it is, under the journal, so the inspector,
the Library and an agent never lose each other's changes. A property, or a choice's member, renamed
or taken out is followed inside its undo step by every instance that sets it in its own props, at
its base and at each breakpoint (`instanceOps`): on every page, in a state too, on every canvas, in
the other app components, and in the variations not in use of each (ADR 0021). An instance override
that sets a nested instance's props follows by the same rules, where the layer its key ends at is an
instance of the component. A swapped instance on the way is read through the component it was
swapped for (`layerNamed`). The variants of a choice's members follow in the component's tree and
in its own variations (`variantsFollowed`).

A property of another component that sets the nested instance's goes on setting it by its new name.
Once the nested one is taken out it no longer sets it, and the outer property itself stays
(`settersFollowed`). A choice that does so passes its own member's name on, and its words are its
component's own: a nested member renamed does not rename them. The nested instance then keeps what
the choice passed as its variants (`at["mood=loud"]`, `passedAsVariants`) and the choice no longer
targets it, so each of its members draws what it drew. Of a member taken out nothing is left to draw: the choice goes on passing its
own, and the nested instance draws its default. _Rejected:_ renaming the outer member too, which
changes a word that every page placing the outer component uses, and leaving the target, which draws
the nested default.

A document may have swapped the nested instance for another component, which the outer properties
then reach by the names the first one had. That component is not changed, so the swapped layer goes
on being given what it was: what no longer reaches it is written in the document's instance
override, and what would reach it only now is taken out there (`swapsKept`). It no longer follows
the outer property from then on.

`ApplyStep.follow` takes the change to the documents as they are in the step, and a detach reads
and writes them the same way. Only a file the change reaches is written. One that cannot be read is
left as it is and the change goes ahead, and so is an instance override reached through a component
that cannot be read: the values there of a property renamed draw the default until they are set
again.

A change to any document reaches editors as a `DocumentPatch` against the state the server last
published (`from`): the nodes new or changed (`changedNodes`), a node no one names gone. The
whole `DocumentState` goes the first time, on an id repeated, or when the change is about as big
as the tree. An editor applies a patch only at `from` (`withChangedNodes`) and reads the document
again otherwise. What it is told of the document meanwhile, a patch or the whole, waits and is taken
once that read is answered or fails: the answer may be the older of the two, and a hash does not
say which is. The canvas's documents read whole after it, or a point of the history shown, are
newer than both, and take their place. The server holds each document's last published tree to diff once.

## Agents read a component compactly and learn how the product uses it

`list_components` and the briefing give a line per component (`componentLine`), `get_component`
the detail, and every schema an agent reads is compacted (`compactSchema`). A component's `usage`
(`ComponentUsage`: `use`, `avoid` naming what instead, `defaults`) says when the product reaches
for it; `get_component` returns it so an agent reads it before placing. Agents write it with a
`setUsage` change, through `/init` or `/usage`; the inspector offers it as a prompt to send
(ADR 0002). It is as good as the agent that wrote it.

## Implementing writes the design onto the application's own components

`/implement` on a system component applies its look to the application's component in whatever
library it uses, created on ui-sdk where there is none, giving variant props the members the file
adds and keeping a removed member while code uses it. An application with a library of its own gets
no second one. On an app component it writes an
application component with a prop per property and children or a named prop per slot; each field
some instance overrides becomes a prop too, so a component can gain props in code its file never
declared (ADR 0017).

The starter application (`ultrapaint new --template starter`) begins with a **starter component** for
each system component: the same name, props, parts (`data-slot`) and variant axes, on ui-sdk where
the system component is (`packages/framework-react-vite/src/starter-components.ts`). It installs
ui-sdk at the exact release the editor runs on, as published, so a starter component uses none of
the props this workspace's patches add, and a test refuses them. A new system component comes with
its starter component; the package's tests ask for it. An application keeps the library it was
generated on.

## A system component is the same size on the canvas and in a new application

With the same props, each part has the same width, height, padding, text size and line height on
both sides. Where they differ, the side whose value is on the type scale
(`packages/system-components/src/type-scale.ts`) or among ADR 0023's sizes is right, and both are
corrected when neither is.

A look has no field for a line height, so a text takes the one its size has: its token's, or the
type scale's. It is a share of the size, so a larger text inside is not set on a smaller
one's lines; only a token whose size changes with the theme gives its own length, as a share of one
theme's size is not the other's. A line height the component's layout sets wins over it, and a size that is
neither a token nor on the scale adds none. A look the project gives a component keeps its values:
only the line height that comes with its size is added.

The default looks hold on the type scale a new application starts from; they do not follow a
project that changes that scale.

`component-sizes.test.ts` compares what the two stylesheets declare for each part, and a difference
fails it with the component, the part, the props and both sizes. It reads the declared values
because the tests have no browser; `pnpm measure:components` measures both sides in one, by hand,
for what only a layout knows. The two share a list of the differences there is a reason for
(`testing/differences.ts`), kept by hand: a difference is either corrected or named there.
