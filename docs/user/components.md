# Components

Everything you place is a component ([ADR 0015](../adr/0015-components-system-and-app-and-their-instances.md)), of
two origins, each kept as a file of the designs directory, `components/<Name>.component.json`:

- **System components** are Ultrapaint's own, on ui-sdk
  ([ADR 0015](../adr/0015-components-system-and-app-and-their-instances.md)): Button, Badge, Spinner, Avatar, Card,
  Separator, Label, Field, Input, NumberInput, PasswordInput, OTPInput, FileInput, Textarea,
  Checkbox, Switch, RadioGroup, Toggle, ToggleGroup, SegmentedControl, Slider, Rating, Tabs, Select,
  Combobox, Autocomplete, Listbox, ColorPicker, Calendar, DateInput, DatePicker, TimeInput,
  TokenInput, Menu, Menubar, NavigationMenu, Pagination, Stepper, Toolbar, Command, TriggerMenu,
  Accordion, Collapsible, Progress, Meter, Carousel, ImageCropper, ScrollArea, Resizable, Timeline, Tree, Waterfall, Popover, HoverCard, Tooltip, Dialog, AlertDialog, Drawer and Toast. A Field puts a label, a description and an error around the control you place in it. Their behaviour is fixed; their look is your design system's. A form
  control in HTML you paste on the canvas comes in as one of these: an input (for text, a number, a
  password, a file, a color, a date, a time or a range), a textarea, a checkbox, a switch, the radios
  of one question, a select, a list of suggestions and a label. So do an alert dialog, a menu bar, a
  toolbar, a numbered pagination, a site menu whose lists open, a section that opens and closes
  (`<details>`), a progress bar and a meter. The value of a password, a one-time code or a card's
  number is left out.
- **App components** are yours, built from system components and other app components: a
  pricing card, a site header.

Layout, text and image nodes are **elements**, inserted from **Insert** (+), the first of the
tools at the bottom of the canvas. **Components**, on the rail, lists the **App components**, then
the **System components**, as a list or as a grid of thumbnails: a click inserts one into the
selection, a drag places it anywhere, **↗** opens its board, and the + beside the panel's title
(**New app component**) makes an empty app component and opens its board. Colours, type and
spacing are in **Design system** ([The design system](design-system.md)).

A component's board, opened from **Components**, or **Overview** at the top of its list, is shown in
the page canvas's place ([ADR 0016](../adr/0016-the-editors-surfaces-one-rail-places-and-boards.md)); the
rail and the panel stay as they were, and on a board a click on a component opens its board rather
than placing it. **Back to canvas**, at the canvas's top left, or Escape with nothing picked or
selected, takes the pages back as you left them. **Layers** lists an app component's tree on its
board. A board shows the item picked alone on a canvas of its own, tinted and dotted so that it is
never taken for the pages: its **boards**, drawn by the renderer that draws the pages from the
design system and the component files, so they cannot drift from them. The camera is the canvas's
(wheel, pan, zoom), an item first seen fits between the panels, the URL says where you are
(`?view=library&item=Button`) so a reload or a link lands on it, and **Canvas** or the browser's
back returns to the page as it was. On a board the left panel is the list to go from item to item
(Components' **Overview** shows every component), and the right panel is the inspector of what is
open and picked there. Its title has the agent's button the selection's tag has on a page (**Add to
chat**): what is picked (a token, a text style, a guideline, a component at a variant and a state)
goes to the chat, and an agent is told what it is, what it is now and the file it is kept in.

Select a component and the inspector lists its props and its **slots** — a Dialog's trigger,
header, content and footer — with what fills each and a **+** that adds a text, a row, a column
or a button to it; Layers shows the slot each child fills. Each child of a Carousel is a slide, and
a Resizable has a slot for each of its two panels.

A list prop, such as a Select's items, is a row for each item. Type in a row to rename it, press
Enter for a new one below it, drag its grip or press ⌥↑ and ⌥↓ to move it, and remove it with the
button at its end. Labels pasted from elsewhere, one a line or between commas, become an item each.
What names an item, such as the selected option, follows it when it is renamed; the ones a ToggleGroup,
a Listbox or an Accordion has on or open are picked from its items.

**Details**, beside it, opens what else an item says, where the component shows any: where a
NavigationMenu's or a Toolbar's link goes (a page, or an address you type), the keys of a command or a
menu's item, the description of a step, of an event or of a section in an Accordion, when an event was, and when
a Waterfall's span starts and how long it lasts. The button stays on the rows that say something. A link
holds the page's URL: change that URL and the link needs picking again.

In a Menubar, a
NavigationMenu and a Command, **+** also adds a **heading**, which starts a menu, a panel or a group,
and a **separator**, which a Menu and a Toolbar have too; in a NavigationMenu it ends the panel. In a
Tree an item is its path: `src/lib/format.ts` makes the branches it goes through, and `drafts/` is an
empty branch. A branch takes what is inside it along when it is renamed, moved or removed.

A Calendar and the date fields draw the dates
their props give and never today's own: type one as `2027-01-14`, a month as `2027-01`, and a
language as `de-DE`, which also sets the first day of the week; `today` marks a day. A TokenInput's
value is its text, an input token in it written `[@Ada Lovelace](person:ada)`: its label, its kind and what
it stands for. An ImageCropper starts from the crop its `aspectRatio` gives (`1` is a square). A Waterfall's items are spans
of time, `Checkout / Charge the card` inside `Checkout`, each with its start and duration in
milliseconds under **Details**, and `marks` are moments across the rows, each with its start. A row in a dialog's footer, aligned
right, with two buttons, is a standard footer.

Each frame is a page of its own: a select opens inside it, a dialog's backdrop covers it alone,
and a dialog is a sheet at the bottom of a narrow frame. While you design, an overlay is drawn
open where its `open` prop says, and nothing in the frame takes the pointer; in the presentation and
with the interact tool the system components behave (a menu opens, items take the hover, Escape
and a click outside close it, a RadioGroup's option is chosen by a click or the arrow keys), each
in its own frame.

**A system component's look is yours.** Its board in Components draws it in every variant and every
state at full size (hover, focus, disabled, open, checked, highlighted…), the members and the states
named, and a board for each further axis (Button's sizes); the interact tool makes hover and press
live there. It is in its **default look** (over your tokens) until you **Take the look over** (in
the inspector, or its **…**), which starts its file from the default's values. Click a cell to pick
its place, or pick a **Variant** and a **State** in the inspector: both together set that state in
that variant alone (an outline button's hover), over the state's own values, and a field left empty
says what it takes and from where (the state, the variant, the base or the default look). A value is
drawn on every board and page as it is typed or gone through in a field's list, and a field
committed is one step you can undo. The fields set: its fill, text, border, radius, padding (per
side), size, gap, shadow, and how it lays out what it holds (direction, alignment, order); a value
can be any CSS over your tokens' variables, a hover's `color-mix()`. It can leave out an optional
part (a dialog's close, a card's description), give a slot content for when an instance gives it
none, and draw the items of a component that lists them (a Select, a Combobox, a Menu, a Command…) from nodes of
yours (**Use selection**). **Reset to default look**, in its **…**, removes the file. **Implement**
has an agent give your application's own component that look, in whatever library it is written
with. A component that adds behaviour, or takes away a trigger, a popup or an item, is an app
component built on the system one.

**App components.** Select part of a page and choose **Make an app component…** in its menu: it
becomes a component, and an instance of it takes its place. Double-click an instance (or **Edit
component**) to edit it in place: the rest of the page dims, what you select and change is the
component's, and every instance follows. There the inspector adds **properties** — a text, yes or
no, a choice, an image — or **exposes** a field of the node selected as one (its text, whether it
shows, its picture, a prop of a component inside it), and makes a container a **slot** that an
instance's children fill. A choice's members are **variants**: pick one in the banner's **Edits
land on** and your edits land on it alone, and an edit made in a view of another width lands at its
breakpoint, which every instance shows at that width. Layers lists the component's tree while
you edit it. Escape, or **Done**, goes back to the page. An instance's
properties are its props in the inspector; **Detach** turns it back into plain nodes. Renaming a
property or one of a choice's members, or taking one out, follows into its variants and every
instance's props, in one step you can undo; two properties, slots or members cannot share a name.
**Implement** writes an app component as a component of your application, a prop for each
property and children for its slots. Its board in Components draws each of its variants side by
side: a click picks one, a double-click edits the tree in place there (Layers lists it, the edits
landing on that variant), and the inspector lists its **Properties**, **Variants** (with how many
fields each overrides), **Slots**, where it is used and its **Behaviour notes**.
