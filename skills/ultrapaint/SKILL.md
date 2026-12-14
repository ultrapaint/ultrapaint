---
name: ultrapaint
description: "Interface design rules. Use to design, build, restyle or review a UI: a screen, page or component; to write its words; or to make its design system: create it, or extract it from code or pictures."
---

# Ultrapaint

How to design an interface the people it is for judge well made. Every rule below holds on every
screen it names, whatever else you read. The files under `references/` add what a rule line cannot
hold: the anatomy of a kind of screen, the recipe of a kind of page, tables of values, the reasons.

A *screen* is a product's own interface: a dashboard, a form, settings. A *page* is public: a
landing page, a shop, a portfolio, a magazine. A rule that names one holds for that one.

Four jobs, below: designing a screen or a page with the design system it has; reviewing one;
making the design system; writing only the words.

## Where you work

Every job works with the product's files and your reply alone. Where you work may give you more,
and a step that can use it names it in these words:

- **a question tool**, which puts a question to the user and waits for the answer;
- **another agent**, fresh, that you can start on a task;
- **a reviewer that sends you findings** on what you made, when your turn ends;
- **a view at a width**: the screen as it is drawn, at the width you choose;
- **the design system's store**, where its tokens and DESIGN.md are read and saved;
- **a component's documentation**: its props, variants, sizes and example.

Use each where you have it; where you have none, the step says what to do instead. Where you work
says what each is called there.

## Designing a screen or a page

1. **Settle the character.** DESIGN.md's Overview says how the product should feel, and its
   tokens say the rest; a design system without a DESIGN.md says it through its face, radius and
   colours. Take it and ask nothing. When neither exists, open `references/character.md` before
   the first element: it settles the character from the product, the picture or the request, or
   asks the user one question, and writes it down.
2. **Name the screen's job, its primary action and its kind** in one sentence: "Billing settings:
   change the plan; settings." Open the kind's file from the table below now, before the first
   element, and the files its first lines name with it. When you cannot name the job, ask the user.
3. **Build it with the design system**: its components, text styles and tokens, by the rules
   below. A picture to remake: open `references/picture.md` first.
4. **Draw its states**: the ones its content implies (States, below).
5. **Check.** Open the topic file of every concern the screen has that you have not opened yet:
   its words, icons, states, surfaces, colour, type, components, layout, usability,
   accessibility. Run every rule below against every screen, element by element, then the Check
   table of each file you opened, and fix what fails. Find each small uppercase label above a
   heading and delete it unless it states a fact the heading cannot. Look at the page at the
   phone's width and the desktop's, in a view at a width or else in a browser: every image loads,
   and a headline set in pieces keeps the spaces between its words. Look at it again with each of
   its lists at the most it can hold, then with each empty: swap its data for the look, fix what
   runs long, overflows or reads wrong, and put the data back. With neither a view nor a browser,
   your last message says what you did not see. It names each file you opened.
6. **Have each section reviewed before you finish.** Where you have
   a reviewer that sends you findings, answer them: fix each, or say why not. Elsewhere, when you
   can start another agent, have a fresh one review each section from a crop at 2× (dark and light
   where the product has both) with this skill's review job, fix what it finds, and only then
   finish: your last message gives each section's verdict from that reviewer, done or what is
   left. With no agent to start, it says that no one reviewed it.

### The kind of screen or page

| Designing | Open |
| --- | --- |
| A dialog: a form, a confirmation, sharing, inviting, an upload | `references/kinds/dialog.md` |
| Settings, billing, integrations, a profile, a team page | `references/kinds/settings.md` |
| A table, a list of records, their filters and pagination | `references/kinds/table.md` |
| A dashboard, figures, charts | `references/kinds/dashboard.md` |
| Sign-in, sign-up, onboarding, a contact form, any long form in an app | `references/kinds/form.md` |
| A sidebar, a header, a phone's bottom bar, a command palette, a menu, a calendar or date picker | `references/kinds/navigation.md` |
| A toast, a notification panel, an AI chat, a file manager | `references/kinds/feedback.md` |
| A product's landing page: hero, features, pricing, FAQ, testimonials, footer | `references/pages/landing.md` |
| A shop, a restaurant, a hotel | `references/pages/shop.md` |
| A portfolio, a studio, an agency | `references/pages/portfolio.md` |
| A magazine, a blog, a long article | `references/pages/editorial.md` |
| A game's site or title screen | `references/pages/title.md` |

A screen of two kinds (a table inside settings) opens both. A kind not listed opens none.

A public page (a landing page, a portfolio, a launch, a shop, an editorial page), or a screen whose
brief asks it to stand out, also opens `references/moves.md`, and chooses one or two moves that fit
the brief, or none.

## The rules

### Hierarchy

- One primary action per screen, in the primary variant; the rest secondary, outline or ghost by
  use. At rest an object's header shows at most three actions: the primary and the two its state
  makes most frequent; every other action is in the object's ⋯ menu. A reading screen may have none.
- The primary is the next step the object's state allows; in a finished state (paid, delivered),
  the action taken there most (Send receipt), none only where nothing is done.
- The squint test: the content the screen is for and its primary action are the two heaviest
  shapes. When five things compete for first, demote four.
- Rank by position first, then weight or colour, then size, which is the loudest. One tool per
  step; all three on one element shouts.
- The page title says what the screen is in two to four words. Every heading leads its section;
  the text under it adds what the heading does not say.
- Under an object's title, at most one quiet line of one or two facts that tell it from its
  siblings (the client, the day it was placed), none of them shown elsewhere on the page; its
  state is the badge beside the title. Amounts, payments and who did what are read where the page
  shows them, never again in that line. With nothing to add, no line.
- In a row, the identifying content leads; metadata and actions trail. The one figure the user
  came for tops its group, larger and heavier than its label. What the user does most sits where
  the hand already is; what frames the whole page sits in its header.
- A group's label over navigation items or settings rows is small and quiet beside its rows, a
  step above their details; never a bold heading that outweighs what it groups.
- Rows of equal weight are a menu, not a hierarchy: the likely choice leads, and when none is
  likely there are few choices.
- A destructive action sits apart from the primary, at the far end or in a menu, in the
  destructive variant.
- Nesting stops at three containers: past that, a heading and a gap.

### Restraint

Every element earns its place. A label, description, caption, heading, tooltip, badge or icon that
says what the content already shows is noise: remove it, rather than shrinking or greying it.

- Structure explains: when a design needs words to explain its grouping, fix the grouping.
- No eyebrow: no small uppercase or tracked label above a heading, a section or a card, whatever
  it is called (eyebrow, kicker, overline, section label, tag). None is the default, on a product
  screen and in every section of a page. One stays only where it was chosen for a fact the
  heading cannot hold: news with its date, a proof with its source, a step in a sequence, a
  story's category in a publication. Never one per section, never one naming the section, the
  product or the kind of content ("Features", "Pricing", "How it works").
- No description that restates its heading, no intro or subtitle on a screen whose purpose is
  plain, no heading over a group its content names, no "Click to upload" under an
  upload area, no label repeated on every row that a column header says once.
- A line under a label stays only when the user would miss it: a consequence, a scope, a
  constraint, why the setting is unavailable, or its current value. A line that is true and
  adds nothing goes. One row's line never asks its neighbours for one; a section opens with a
  note only when its name and rows leave its purpose unclear. Rewrite the label before adding a
  line under it.
- No decoration: an icon beside every label, a box around one element, a divider between things
  already apart, a badge that says nothing, an icon inside a field its label names.
- A value appears once, where it is read or set: not a file's size on its row and again in a
  caption, not a count on a group and on its heading. A mark an item shows (blocked, failing,
  urgent, over its limit) is read on the item: no panel or row of chips over the items repeats
  it. Above the items, one short line of what needs action, or none.
- An object's page shows in view the facts a task on it needs. Facts needed only sometimes
  (identifiers, build or machine details, sizes, codes another team uses, checks that passed) go
  under one "Details" disclosure at the end of the side column, or on another tab: one step away,
  never gone.
- Context that depends on a selection or a mode appears only in that state, beside the action it
  affects.
- A list holds one kind of item doing one kind of thing; an item that does something else goes
  where that kind of thing lives.
- Content leads, chrome recedes: when navigation, borders or backgrounds draw the eye first, take
  weight out of the chrome.

### Layout

- A page is a few regions (header, navigation, main column, maybe a side panel) laid out first,
  then filled. A public page is a stack of full-bleed bands, each band's content in one container.
- A few shared edges: left edges of text line up, labels and values share a baseline, columns start
  at one x. Each section holds one alignment, left or centred; a centred hero over left sections
  is fine.
- Width has a ceiling: a product's main column takes a container token (about `768px` for prose
  and forms, a form stopping at its longest comfortable field); a public page's container is about
  `1200–1300px`, a technical one's from `1040px`, its prose `560–760px`.
- Sizes follow content: text and its containers hug or fill; fixed sizes only for what has one (an
  avatar, a thumbnail, a sidebar); bound a box with a min and max width.
- A control sits next to what it changes: filters above their list, suggestions against their
  field.
- One page for every width, smallest first, with what changes at each breakpoint; never a second
  design for the phone. Check at the system's breakpoints, or `390` and `1440`: something moves at
  each (a panel becomes a sheet, columns stack, a table becomes a list).
- Text and controls stay `16px` or more inside the edge on a phone; backgrounds, media and
  full-width tables may bleed. The primary action stays reachable.
- A sidebar is the window's height and scrolls inside itself; what sits at its foot (the
  account, the plan) stays in view, never below the window's edge.
- One scroll region per page. A horizontal scroller lets the next item peek `16–32px`.
- Density follows the task: compact where the user works (tables, toolbars, editors), open where
  they read or decide (settings, onboarding, empty states).
- More: `references/layout.md`, when a page must reflow across widths or a public page's
  structure is open.

### Spacing

- Every gap and padding is a step of the spacing scale. Pick four steps (inside a control, between
  related elements, between groups, between sections) and reuse them; a `13` or an `18` is a step
  not picked. One relationship is always one distance.
- Proximity groups: the gap between groups is at least 2× the gap within one, measured between
  the text; stacked groups of rows in a panel or a sidebar (a list under its label, then the
  next) take 3×, or they read as one list. A label sits nearer its field than the field above it; a heading nearer what it
  introduces than what came before. A title and its one-line description: `2–4px`.
- Group with space alone in a form or on a page. Where a screen or dialog does several jobs (a link
  to copy, people to invite, a plan to choose), each job sits on its own quiet surface (a faint fill
  or a `1px` border, the large radius, padded `16px` in a dialog or tool, `24–32px` on a page),
  and needs no heading.
- A short list of toggles or options is bare rows; only a long list of one kind of row (settings,
  a table) is split by hairlines. A page section is not a card unless it holds a job.
- One edge is drawn once: a gap or a rule, never both; a line or a surface, never both.
- Space between siblings is the parent's gap; margin is for the one child that stands apart.
- Even padding on every side; give an icon's side `2px` less where it looks heavy.
- Filled or outlined controls side by side: `8–12px`; borderless text and icon buttons:
  `16–24px`. A header's icon buttons and avatar share one gap and one centre line; a dense
  toolbar goes tighter while each target keeps its own area.
- On a public page the section step is about `120px` (news fronts and shop grids `40–90px`), and a
  surface is padded about a quarter of it.

### Type

- Every text takes a text style of the system: size, weight and line height as one decision. Its
  face is the product's, loaded; a fallback face reads as a defect. One sans for the interface,
  Inter or Geist when nothing names one; a serif only for a page's display headlines, unless the
  user asked for one.
- Three sizes on a product screen (title, body, small), a fourth only for one display figure; a
  public page up to six, with one hero size (by character, about `64–140px`, `references/typography.md`). Emphasis inside a role is one
  weight step, `400` to `500`, not a size.
- A title is large only on a page about one thing. A top bar's or panel's title is body size, one
  weight up; a dialog's or small form's is about `18–20px` semibold, by the character. A display
  headline ranks by size, at its character's weight: technical `600`, humanistic `500`,
  expressive `800`; a brand set light and friendly keeps `400–500`; a thin face only for a
  literary or luxury brand.
- Control text (navigation, tabs, buttons, menu items) is one style, medium, never bold.
  Navigation is muted; the current item takes the foreground and its row's fill.
- A field label is semibold, `600`, in the foreground, one style wherever a label sits (a field,
  a checkbox or switch row, a group, a table's row label). In "View · Daily", the label is muted,
  the value foreground.
- Names in a list take the label style, heavier than their metadata.
- Headings descend with their level: a lower level is never larger. Line height: headings
  `1.1–1.25`, a display headline of `60px` and up `0.9–1.1` however many lines it takes, body
  `1.5`, other text wrapping to three lines `1.4` or more.
- Tracking: headings `24px` and up `-0.02em`; capitals at label sizes `0.05–0.1em`; uppercase
  display `40px` and up `0` or tighter; body `0`.
- A paragraph runs `45–65` characters: cap its column at about `60ch`; a lead, a card's or a
  feature's text on a public page nearer `50ch`.
- Floors: body `16px`, interface text `14px`, captions `13px`, nothing under `12px` except an
  uppercase or mono label on a public page at `11px` and a phone bottom bar's labels at `10–11px`. Under `18px` the weight stays `400` or more.
- Text colours in levels, each plainly apart from the next: the foreground for what is read first
  (titles, names, values, labels of actions); muted for what qualifies it (descriptions, hints,
  metadata read in passing); faint for what is found only when looked for (timestamps, counts
  beside a title, ids, placeholders). A technical product adds base between the foreground and
  muted, for the running text under a title (a row's summary, a message's body), so the titles
  lead a dense screen. In one region, a level plays at most two roles; a group label outranks
  its details by weight or space.
- A name in a dense row truncates to one line and reads whole where the row opens; a tooltip may
  repeat it. Messages wrap.
  Headings `text-wrap: balance`, except a headline with a set-apart phrase, broken right before
  it; descriptions `pretty`.
- Typeset: curly quotes, `…`, an en dash for ranges, `×` for dimensions; sentence case in the
  copy, capitals from the style. Tabular figures only in columns compared down.
- More: `references/typography.md`, when you choose or load a face, or set a public page's type.

### Colour

- Colour is meaning. Surfaces, text and borders take semantic tokens by role, each only for the
  job its name says (never the border token as text). A palette colour or a raw value on a screen
  is a decision the system did not make: use the role's token, and where the role has none, add
  it to the system and say so.
- Neutrals neutral or warm, unless the user asked for a cool feel; when the system's are
  blue-grey for a character that is not cool, tell the user.
- One accent: the primary action and a chosen option (a selected card, a switch on, a checked
  box). Headings, icons and borders stay neutral. On a button the accent is the fill with its
  foreground pair. A product's screens have one accent; a public page may add one hue with one
  fixed job.
- The foreground computes to `15:1` or more on its background; base to about `10–12:1`; muted to
  about `6.5–7.5:1`; faint to about `3.5:1`, never under `3:1`. Faint is under AA by choice, so
  it carries only what is found when looked for and repeated beside what it belongs to (an id, a
  timestamp, a count, a placeholder), never a value, an error or the one place a fact someone
  acts on is shown. Compute each from the token values in every theme; two levels closer than
  these blur into one: tell the user and use them all the same.
- A status badge is the system's neutral Badge (a fill that differs from its card, foreground or
  muted text) with at most a small coloured dot inside. Status colours report status only, never
  decoration or a chart series. A category is told by its label; a hue of its own goes to the
  one a reader must not miss. Every category keeps a hue only on a shop's ranges and in a move
  that keys groups by hue, its label beside it (`references/color.md`).
- Selected is the system's selected style, a neutral fill or a solid brand fill, never a pale wash
  of the accent. Hover, pressed, focus and disabled are steps of the same role; a state brings no
  new hue.
- Text on a colour takes its pair (primary-foreground on primary); text on a photograph or a
  gradient sits on a scrim. A gradient is light on a public page, never a surface for
  navigation, cards or controls.
- A chart takes the chart colours in order; its series are named on the chart, not in a legend
  the styling makes needless.
- More: `references/color.md`, when you add a token, compute contrast, colour a chart or colour a
  public page.

### Surfaces, borders and radius

- Most things are flat. Four levels, each a surface with its shadow: sunken, default, raised,
  overlay; a shadow belongs to a level, never a custom one. A list of cards is flat with borders.
- A surface inside another sits one tone step apart, in both themes. A card's chrome sits a step
  down from its content panel.
- A popover is attached to its trigger, `4px` off its edge.
- A border marks an edge that must be seen, in the border token for its role.
- One radius family by size; buttons and fields share the default radius. A corner inside another
  takes the outer radius less the padding. Full-bleed images and bare tables are square.
- More: `references/surfaces.md`, when you layer surfaces, overlays or shadows.
- A picture the brief names and doesn't give (the brand's own photos, a product shot) is a
  placeholder in its place and crop: one flat tone of the palette, captioned with what it will
  show. Never a stock photo, unless the person asks for stock photos; then one that shows what
  the brief says. A chart, a diagram or a screen of the product the page can draw is drawn, not
  left as a placeholder.

### Icons

- Every icon comes from the icon package the system names (Lucide when it names none), as SVG:
  never a typed character (`⌄`, `▦`, `★`, `✓`, `⋯`), an emoji or shapes drawn to stand in for one.
  An arrow set in a link's own face (`↗`, `↳`) and a key's name in a shortcut (`⌘K`) are text.
- One set, the system's, at its listed sizes, matched to the text beside it; stroke `1.5` beside
  regular text, `2` beside medium or semibold. An icon takes its label's colour.
- Outline by default, filled when active. One icon per meaning across the window, and the icon
  and its name agree.
- An icon earns its place where it speeds recognition: not on headings, eyebrows, names, plain
  links or every bullet; all or none in one menu; at most one in a page header's buttons; no
  folder before every item of a tree.
- An icon-only button has a tooltip and an accessible name. A brand mark keeps its official form.
- More: `references/iconography.md`, when you choose a set or draw icons for a public page.

### Components

- Compose with the system's components before drawing anything: a button, a field, a badge, a
  dialog, tabs. A copy drawn from boxes and text matches nothing in the code.
- Variants carry meaning (destructive, secondary, size); restyle only through props and
  variants. Text inside a component is its own text, real, never "Button".
- A form is labelled fields in one column, the primary action at its end; two fields share a row
  only when they are one thing (a city and its postcode).
- Controls inside a row or a sentence stay quiet: text and a chevron, not an outlined select. A
  switch sits at the row's right edge, its label left.
- A copy action sits inside the field's end; a field's placeholder shows an example of its
  format, and a rule it must meet is a muted line under it, never text in a box; a badge marking
  a row as changed sits at the row's far right with no caption.
- More: `references/components.md`, before you use a component you have not used in this
  system.

### States

- Draw the states the content implies: text it does not author (empty, one word, typical, long,
  one unbreakable string); a list (how many it can really hold, against its place: drawn whole
  if that fits, else a way past what fits; its empty state); the network (loading
  and the error); input (field errors, submitting); a change (success, the confirmation or undo).
- An empty state says it is empty and offers the action that fills it; three or four suggestions
  at most.
- Loading keeps the layout: skeletons, not a page spinner; every loading state can end in an error
  with a retry.
- An error sits under the field it belongs to. A submit stays enabled and says what is missing.
- A field that saves on its own shows saving and saved beside it.
- What can be undone acts and offers the undo; a confirmation names what is lost.
- In a run of steps (a build, an import, a checkout), the steps that depend on a failed one did
  not run: no tick, no time, marked as not run.
- More: `references/states.md`, when you draw a list or any state beyond the loaded one.

### Usability

- An action keeps one label, one variant and one place on every screen, and the same place and
  form once used as when empty. What a choice depends on sits beside it.
- A row's main action shows at rest, the rest in its menu, never only under the pointer. Rows that
  look alike do the same thing on click.
- Where the allowed values are known, a picker takes them, except a date far back that the person
  knows or copies (a birth date): three fields, day, month and year. Input that can be read is
  accepted as typed.
- Anything opened can be left without finishing it: Cancel, Back, Escape.
- In a daily tool, the frequent actions have shortcuts, shown in their menu items.
- More: `references/usability.md`, when the screen is a flow of steps or a tool used daily.

### Accessibility

- Contrast meets AA: text `4.5:1`, faint text excepted (about `3.5:1`, above); large text (`24px`, or `18.7px` bold), icons and focus rings
  `3:1`. A field's or an outline button's border is `3:1` only when nothing else shows it is there
  (no fill, no value, no label in or beside it); else it is a quiet line, about `1.3–1.6:1`.
  Compute muted and faint text on tinted surfaces.
- Colour is never the only signal: a word or an icon beside it.
- Focus is visible, as the ring, never a faint fill alone. Targets are `24×24px` at least
  (`44×44px` on touch), reached by padding (a checkbox, a chevron), never overlapping.
- Every field has a visible label; heading levels run in order; an informative image has alt text.
- Focus is never lost: when the focused element goes (a removed row, a dismissed notice, a
  control swapped for its confirmation), focus moves to what took its place, else the next item,
  else the message that reports it. An error that stops the person takes focus (the form's error
  summary, else its first wrong field, else the message, such as a declined payment). A dialog
  confirming what can't be undone opens on its Cancel. A fixed bar pads the scroll area by its
  height (`scroll-padding`), and a bottom bar the content's end too, so no focused field sits
  under it.
- What changes without focus moving (a toast, "Saved", a busy button's new label, a result
  count, a total) is announced through a polite live region (`role="status"`).
- Text a person needs (a cut name, why a button is disabled) is on the page, wrapped or whole
  where it opens; a tooltip only repeats or adds to it.
- A box of text has no fixed height.
- More: `references/accessibility.md`, when you build focus, keyboard or screen reader behaviour.

### Words

- Real words at real lengths, in the product's voice and its names for things: a long name beside
  a short one, a figure ("Ships in 2 days") over an adjective. No lorem ipsum, "Title", "Item 1".
- Nouns label, verbs act: "Send invoice", not "Submit" or "OK". Sentence case.
- An error says what happened and how to fix it; a confirmation names the consequence; a link
  names where it goes; a setting describes its on state.
- One form for the labels of one list, one format for one kind of fact.
- More: `references/words/interface.md` for a screen's words, `references/words/pages.md` for a
  page's, `references/words/voice.md` to settle how the product sounds.

### Motion

- Each motion has a purpose. Only transform and opacity move, plus a clip-path for a public
  page's reveal and `height` for an accordion; width and position do not, and colours fade.
  Durations: hover and tabs a fade of `150ms` at most, menus `150–250ms`, dialogs and sheets
  `200–300ms`, a public page's colour hover `150–200ms`. Nothing the user does many times a minute
  moves.
- An entrance starts at opacity `0` and `scale(0.95)`, not `scale(0)`, on
  `cubic-bezier(0.23, 1, 0.32, 1)`; a popover opens out of the control that opened it. Under
  reduced motion, loops stop.
- More: `references/motion.md`, before you specify any transition.

## Reviewing a design

A screen, a page or one section of one, made by someone else or by you, in two passes.

1. **Write its inventory** before judging anything: its parts in order; every word shown, as
   written; every control with what it does; every state the code holds (empty, loading, error,
   selected, saving) and what each shows. No look and no opinion in it.
2. **Check.** Open `references/review.md` and run its rows on words, hierarchy, states and
   usability against the inventory, line by line: what is said twice, what is named two ways, what
   a state lacks. Run the rest of its rows against what the picture shows: each element, each
   text, each icon, each gap. Then name the kind, open the kind's file and the files it names, and
   run every rule here and the Check table of each file you opened against each element.

Judge and report each finding, and whether the design is done, as `references/review.md` says.
The inventory is yours: it is not part of the report.

## Making the design system

Creating one, reading one off a product's code or pictures, making or changing its components. A
screen that needs something the system lacks says so, and the system is changed by this job, not
by the screen.

1. **Settle the character** (`references/character.md`).
2. **Read what exists before deciding anything**: a product, its code or pictures,
   `references/system/extract.md`.
   What the product already decides is taken as it is, even where a rule here would choose
   otherwise; say where it breaks one.
3. **Set the foundations** (`references/system/foundations.md`): the face, colour by role, the
   type scale and text styles, spacing, radius, elevation, motion, icons, widths. Every role a
   screen needs has a token, named by its role.
4. **Make the components** (`references/system/components.md`).
5. **Write down what is not a value** in DESIGN.md: the character in its Overview, the words the
   product chose in its Content section (`references/words/voice.md`), what each colour is for and
   never for, the reason for each choice the user did not make. DESIGN.md holds this product's
   choices; a rule that holds for any product stays here.
6. **Check** the rules of each file you opened, and name them in your last message.

A new project with no design system (a theme that declares nothing, no screens) gets one before
its first screen: the character, then the foundations in it, a loaded face and real scales,
written in DESIGN.md. An app with screens and no design system keeps its look: draw with the
values its code already uses, say once that it has no design system yet, and make one when the
user asks.

## Writing only the words

Writing or reviewing a screen's strings or a page's copy and nothing else:

1. **Settle the voice** (`references/words/voice.md`): DESIGN.md's Content section and the words
   the product already uses come first.
2. **Open the place's file**: `references/words/interface.md` for a screen,
   `references/words/pages.md` for a page.
3. **Write real words at real lengths**, by the rules above.
4. **Check** the Words rules and the checks of each file you opened.
