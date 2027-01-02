# A design is linked to the code that implements it, and each side's changes are flagged

The editor never runs the application: no mocks, no data, no login. What it keeps is the link
between a design (a page or a component) and the files that implement it, so each side's changes
since are known, an implementation is told what changed, and a design is brought back to its code
when the person asks.

## The link is a file of hashes, committed with the designs

`implementation.json` in the designs directory holds, per page (by its id) and per component
(`component:<Name>`), `ready`, the `files` that implement it, the hash of the `design` as
implemented (its behaviour notes included), each file's `code` hash, and `at`. The design as
implemented is kept in `_implemented/`, so the next implementation is told what changed. The status
follows: `draft`; `ready`, which only the person marks; `implemented` while both hashes hold;
`changed` (*Design changed*, *Code changed*, or both); `exploration` (below). A binding follows its
design through a rename, a move to another canvas or a delete and its undo; a copy is a new draft.

## `/implement` is incremental, and behaviour is written down, not drawn

For a bound design the Implement task carries the node diff since it was implemented
(`diffTrees`), the open notes and comments, the states, links and files, then the whole design: its
tree, or its outline when it is large, and its pictures, one for each width and theme it and its
states are drawn at, as `get_screenshot` draws them. A picture that cannot be drawn is named with
why, and the task goes on without it; so are those past the tenth, and those not drawn within 45
seconds, as when the first picture waits for its browser's download (ADR 0008). An agent with the
editor's tools gets the same text and pictures in a chat, as an MCP prompt and from `handoff`
`read`. One without them reads a large page's parts in its file, and compares the build with the
pictures by eye.

The task ends with a loop: run the application, check each width and state (`check`, below), fix,
and check again, until nothing differs or after 3 rounds. The agent looks at both pictures, the
design's and the build's, before it acts on a difference the check lists. What still differs it
leaves as departures, then it marks the design implemented through `handoff`. An agent that cannot run
the application stops at the type check and says so. A component's task has neither pictures nor
the loop: the check takes pages.

A request about behaviour ("only admins can
delete") becomes a behaviour note (`kind: "behaviour"`), a comment pinned to a node, never executed
or mocked, which `/implement` carries as a requirement. Where a build departs from the design (a
difference left after the rounds, a step added, a block left out), the agent leaves a `plain`
comment instead, so the next build does not take the departure as one.

A project already built is brought in, not implemented again: `/implement --adopt [canvas |
page…]` has an agent find the files that draw each unlinked page and mark them, changing no code.

## One MCP tool, `handoff`, carries the link to any agent

`handoff`'s actions are `list` (every design, ready, implemented or changed first, drafts and then
explorations after), `read` (a design's implementation task, as `/implement` writes it), `mark`
(implemented with its files; refused while tokens the design uses wait for the code, ADR 0013),
`note`, `change` (below), `export`/`import` of token values, and `check` (below). An agent outside the editor uses
the same link through it. One tool rather than several, to fit the MCP tools' character budget
(ADR 0003).

## An agent outside the editor finds the procedure in the project, and a brief beside the page

An agent that never opened the editor learns how a design is built from the file it reads anyway.
Setup (`save_setup`, `ultrapaint new`) adds one short paragraph to the project's `AGENTS.md`, or to
its `CLAUDE.md` when that is the one it has, and makes an `AGENTS.md` when it has neither: where the
designs are, the way with the editor's tools (`/implement`, or `handoff` `read`, then `check`) and
the way without them (the page's brief and its picture, then `ultrapaint check`). It is the
person's file, so the paragraph is only added at its end, and a file that names `ultrapaint check`
already is left as it is, whoever wrote that. A project with both files gets it in both, as each has
its own readers; two names of one file, or one that imports the other, get it once, and a link that
leads out of the repository is not followed. Moving the designs later does not rewrite it: it says
that `designsDir`, in the settings file, has the folder, or, when the settings are kept outside the
repository, the folder alone, and the person changes it. `save_setup` answers with the files it was
added to.

With `pageBriefs: true` (ADR 0004) the server keeps a **page brief**, `<name>.page.md`, beside each
page file, as it keeps the PNGs (ADR 0009): the page's picture when PNGs are kept in the
repository, with the width and theme it shows (one kept on this computer is not named, as the file
reads the same in every clone), its route, widths and themes, the project's `DESIGN.md` when it has one, its
behaviour notes and open comments, its states, the tokens it relies on with their value in each
theme, the components it places, where it leads, its outline (the one a large page's Implement
task has) and the command that checks the build. A page without a URL may be a state of another
that its name or a note tells of: the brief says to read them for it, and the server guesses no
page. It holds no date and nothing in an order that varies, so it changes only when what it says
does. An agent with a shell and the repository builds from it and checks the build, with no editor
open.

The brief says nothing the committed files do not (the page, `comments.json`, the canvas, the
design system's files, whether there is a `DESIGN.md`), so it opens no design to a chat kept from
it (ADR 0021): no tool serves it, a round's working copies have none, and a Fresh round's task
forbids the original's with the original.

A token's value there is the one the design system's own files hold, written as
`design.tokens.json` writes it when it is another token (`{color.moss-600}`), with that token
listed too; a detailed system's token (ADR 0007) is said with the role the design names it by. A
token those files give no value has none in the brief, though the editor draws the stylesheet's:
the brief would otherwise change with the code, and say the design holds what it does not. It says
to bring over what the stylesheet lacks, and never which tokens those are.

Rejected: a committed HTML, JSX or SVG of each page, a second copy of the design that an agent
would build from instead of the design.

## A build is checked against its design by what shows, without ids

`handoff`'s `check` takes a page (its route, file or link) and the address the build runs at, and
`ultrapaint check <link> --url <url> [--width …] [--theme …]` asks the same of the project's server
from a terminal or a CI job. The editor draws the page (with no editor open, the server's
browser does, ADR 0008); a second browser of the server's opens the build at the frame's width
and theme and at each view's (a dark theme reaching it as a dark colour scheme, the one thing a
build can be asked for), waits for its faces, holds what moves in it, scrolls it through, and
records every element it shows (box, computed looks, own words, role and label, image, what a
picture is drawn from).
`design-checks` pairs the two lists and compares them (`build-check.ts`); the records are
`record.ts`'s, read the same way on both sides.

- **Held at its end.** A design is drawn with its animations at their end, so a build is read and
  pictured so too, and a build that moves gets the same answer whenever it is checked (`still.ts`,
  where the rules a still frame has are written as well). It is held when it has opened and again
  before each reading and each picture, for what began since. Nothing of the page is changed but the
  animations themselves, its styles', its scripts' (`Element.animate`) and its drawings':
  - one of up to three seconds is ended, and the page is told, as it may go on from there: a card
    shown where another's entrance ends is shown;
  - a longer one is held where it ends without the page being told, so a message that closes itself
    after five seconds is read open. Where its end is out of sight, as for a message that fades
    away, it is held where its element shows most. How long it is decides, not how much of it is
    left, so the answer does not turn on when it was caught;
  - one that never ends has its element stand as it does without it, as a spinner or a pulse stands
    in the design, whatever its fill. Where that is out of sight (a dot that is nothing between two
    beats) it stands as it does when it shows most, and words that run through a strip stand where
    they begin at its edge. Slides that take turns in one place stand as they do when the first of
    them shows;
  - one that goes with its element's way through the window stands as it does half way;
  - a drawing with animations of its own (`<animate>`) stands where the last of them that ends has
    ended, else as it begins, or when most of it shows if nothing does then;
  - one the page has paused, or that goes with how far the page is scrolled, is left as it stands.

  The rules of a still frame are not put in the build's page: its own `!important` ones would win,
  they do not reach `Element.animate`, and a script that waits for a transition to end would wait for
  ever. What a script moves by writing styles itself is read as it is caught, and a shape turned by
  its own `transform` is as large as it is seen.
- **Scrolled through.** A page longer than its window is read as it opens and then as a person who
  has scrolled through it sees it (`scroll.ts`), for the sections that appear and the photos that
  load only when one comes to them. It goes from the page's top half a window at a time, so that
  each part is once well inside the window, to the page's end as it was before, or, as a list grows,
  to where the design ends, waiting up to a second for the list's rows, and never past where its
  picture stops. Then it is put back exactly where it opened, so a header that shrinks on the way
  down is read as it stands there and an address that opens part-way down is read from there. The
  photos seen on the way are waited for, it settles once more, and the animations that began there
  are held.
  A page that fits in its window, or scrolls inside a box of its own, is read as it opens. What a
  page asks its reader in a dialog of the browser's, a message or a yes or no, is closed unanswered,
  or the page would wait for it.
- **What hides again.** A section that fades in as it enters the window often fades out as it
  leaves, and back at the top the page has hidden each one. So the check hears what the page's
  `IntersectionObserver`s of the window tell it, from before the page's own scripts run
  (`hidden-again.ts`), and notes how much each watched element, what it holds and what holds it
  showed as it left: whether it is seen, its size, and how far a style fades, moves or cuts it. While
  the page is scrolled it is told everything as it comes: kept from hearing that anything left, a
  bar that makes way for the footer would stay away, a list of contents would mark the wrong section,
  and a list that fetches rows each time its end comes back would stop. Where the page differs from
  the design once it is back where it opened, its observers of the window fall silent, and each
  element that shows less than it did is told of once more, as it was when most of it was in the
  window, and read a third time so. Each observer says what it said then, or one of the same options
  did, as another's words could show what the page never does. What is in another is told of first,
  and the one around it only where it still shows less. One of an element's observers is asked at a
  time, for up to a second,
  and where that shows nothing more, the page is told again that the element left, and what changed
  in it is put back: a mark on the section being read stays where it was. What else the page
  changed as it was told (the section a list of contents marks, the tab a row is scrolled to, the
  page's own colour) is put back too.
  So what goes with the place in the page, a header that shrinks or a button back to the top, is
  read as it stands where the page opened. Showing what hid may still change more than that, so this
  reading is kept only where it is nearer the design than the one before it. Not found
  again: what hides beside the element that is watched, not in it or around it, words that change as
  they leave, and what a page shows by working out its own scroll position.
- **What scrolling brought.** Some of it no design shows: what came to be held in the window and
  stays (a button back to the top, a dialog for a newsletter), and the rows a list grew by past the
  design's. So where the design's height is known, as many of a list's last new rows are left out as
  bring the page's height nearest the design's are taken out, and what came to be held in the window
  is hidden; an entrance that plays again for it is held at its end. Where that build differs from the design it is read once more with all of it shown, and the
  one nearer the design is kept.
- **The reading nearer the design.** Scrolling changes some pages for good: a menu closes, a
  carousel starts. So the build is the reading, as it opened, scrolled through, or with what hid
  again shown, in which more of the design is found, or, with as much found, the one with fewer
  differences; scrolled through where they tell as much. They are never mixed, so a page that needs
  the scrolling and is changed by it too is told of that change. What the page kept in the browser's `localStorage` while
  it was scrolled is put back, so a menu it remembers as closed is there the next time. A reading
  that the tab has changed since is pictured in a tab of its own, scrolled through again where that
  is the one; where the build does not open again, its first tab is pictured as it stands. A page
  that cannot be scrolled through is read as it opened.
- **Pairing without ids.** A text written once on both sides pairs directly; a repeated text by its
  place beside the nearest once-written text sharing its box. Boxes holding texts pair by their
  texts, deepest first, and a box whose one text the build draws in the same element (a button
  holding its label) pairs with that element, its words measured where they sit, from their first
  letter to their last: a blank there that the page draws only to keep them apart is no part of
  them, nor is one it keeps past the end of a line that breaks after it. That element is the box
  whatever its padding or its word is: where its size does not say so,
  it is the box, one that draws a fill or a border, when it shares its fill, its border or, drawing
  both of them or the same one, its corners, and no element around that text alone does, or is as
  large as the box where this one has only a part of its look; or when nothing that is seen is
  around that text alone and it is drawn or padded. An element that holds something else that is
  seen beside the word, as an icon, is no text's own, so it is the box whatever its looks are, drawn
  or not, where nothing that is seen is around the two. It is not the box where the text has that
  look itself in the design, nor, for a group that draws nothing in a box that does, where it may be
  that one; an element that holds other layers' texts too, as the row of tags around it, never is.
  What the box holds beside its word is looked for in that element, then in what is around it and no
  other text, then straight beside it: an icon drawn outside the box is that icon, told of by its
  place. How far the room of words that break into lines reaches is seen nowhere where they have no
  element of their own: it is taken to be the design's. The space seen on their open side is the gap
  or what the next word left there, so it is told of only as less than the design's gap, as more than
  it by more than their longest word and its blank could take, or where the room is known to be as
  large: it is not where a little less of it makes a line more, or the build has fewer lines. How far
  down its box a text is that draws nothing is told by its words, whatever wraps them on either side,
  and so is the space before one set at the start of its box. A box that is seen pairs with one that is seen and as large, wherever in the same row it is.
  Textless boxes pair by their place within their parent's pair and their size; a control by its
  role and label, an image by its file or alt text. What is seen (a fill, a border, a picture) pairs
  first, what is at its place with its fill and border before what moved, and then what draws
  nothing and only holds it; so a lost icon takes no neighbour's. One found nowhere there is looked
  for over its place in what is further out, so a build with fewer elements around it is told of
  nothing missing where it is still there. An element that shows nothing stands for no picture, nor
  does one that holds another layer's.
- **The page is the design's, whatever else the build shows on it.** What the build lays over its
  page, out of its layout, as a cookie bar, a chat box or a drawer, is a text the design has not,
  and nothing else: it is left out of the texts of the elements around it, so the page pairs as it
  does without it, its fill and its spaces are compared as they are then, and no space follows from
  it. This holds only for elements about as wide as the page. What the layout has room for is the
  application's own bar or sidebar, and the application around a page is not the page. So is a fixed
  one the page makes room for: its words are pushed in from that side, by a box that has them as far
  from its edge as the design's page has, or that starts beside a bar about as wide as the page or a
  sidebar taller than wide, or the page's box fills the rest of the window from where the bar or the
  sidebar ends. And so is everything around a box that is itself painted as the design's page, on
  paper of another colour, or wider with the words no closer to their place. A bar or a sidebar that
  shows no words, at the window's edge beside, above or below the page, is the application's as
  well, and the page is what is inside. It is the design's own where something of the design's page
  that is lost inside is found outside, in its place or near it, as a phone's tab bar of icons is,
  even where the build adds something of its size inside. Where the page is not told from the paper
  by its colour, that bar is as long as the page and holds an icon or another small thing; an empty
  box, or a picture as long as the page, is listed as added. So is a rim of paper up to 16 px, from
  the window or from the bar beside it, around a box painted as the design's page the application's.
  Further in from the window with no bar beside it, a box in the page's own colour is a card, and
  the paper around it is the page. The page's box is the build's page: its body with the space
  around it, or the body alone where that is a box drawn on the page, with a border or painted
  otherwise than the page. Where all it holds is out of the layout, it is as tall as the window. Its
  fill is the background of `body`, or of `html` where `body` has none, and a page that draws no
  fill has the one seen behind it where that is the design's. A page ends with its window or with
  what it holds, so it pairs by its width and by as much of its height as both have, whether it
  scrolls inside an element or is held to the window's height and longer. Of two boxes at its place,
  the page is the one that shows a fill: a short wrapper with none, in a longer body that has it, is
  what the page holds. A space whose two values read the same is no difference.
- **What a lost picture is, is asked last, when it can be only one.** Where one of a row's icon
  buttons is left out, its neighbour slides into its place and is paired with it by that. A lost
  layer whose pictures stand so for another's takes them back, and the one left out is what is
  missing. A layer without text that is seen, or holds something that is, and has no pair by its
  place, an icon button at the other end of its row, is paired wherever it is in the pair of the box
  around it, so its place is told and not its loss. What the build shows there has to be free, of
  its size, of no other label or alt text, and hold the same pictures, one for one; it may be in
  other looks, which are listed. Two pictures are the same when they are one drawing in one turn,
  whatever draws it: an SVG by its shapes and letters, inline or in a file the page may read, and
  any other file by its name, a bundler's digest aside. A file's name is the address's own where
  that ends as an image's does (`.png`, `.svg`…), else the one so ended that the address asks a
  server for, as the editor's address of a canvas's file and an image server's do; an address that
  names none tells nothing. Two that cannot be compared, a photo beside an inline drawing, are not
  the same, so the layer stays missing. One that holds no picture has to have the same looks.
  Where the layer may be either of two, where two layers may be the one, where one like it may
  have taken its place and moved instead, or where a picture the design has not stands in the
  place of one beside it, it is missing: which one moved is never guessed.
- **An icon a build adds to a row is told of where it stands.** With one icon or icon button more
  than the design in a row or a column, each of the design's is paired by its picture with its own,
  where every other of the row shows the picture of the design's one at its turn and none is another
  layer's of the design. The one left is the added one: it is listed at its own place, with the
  space it takes, or the line it makes the row break into, under it, whatever else of the row is
  wrong. Of two that show one picture it is the one in other looks or of another size, or else
  either; one the design draws as one with the icon beside it is not taken for added. A row that
  draws nothing and is of another size than the
  design's by more than the added one is told of by the box around it, as a row with none added is.
  By their places alone each stood for the one beside it, so a row beside that lost one of its own
  to it, and the groups around both, are paired again. Where one of the others is another drawing or
  cannot be compared, as those of another library, nothing says which one is added: one too many is
  listed, the last by their places.
- **A picture in another's place is told of, a strange one is not.** Two icon buttons of a row or
  a column that hold each other's pictures, or more turned round, are paired by those pictures, so
  what is listed is their order, once. Where the looks of the buttons (fill, border, corners,
  fading) stayed at their places and only the pictures changed, each layer's picture is listed,
  and so is the picture of a layer that shows the one another layer has while that one is there
  too: `picture its own → that of *Next* (next)`. An image pairs by its file's name or its alt
  text, but by its place where the pictures say that it and others stand in each other's places
  all round, as the photos of two cards do: each is then listed as another's, and nothing of the
  cards. Beside words an image without an alt text is told by those words, not by its file's name:
  a list's photos may be numbered another way, and its last row be gone. This is said only
  where the build's picture is surely one the design draws on another layer and surely not the
  layer's own. A picture the design shows nowhere, or that cannot be compared, is not told of: a
  right icon from another library, a sprite or a font would be a false line. Neither is one that
  differs by its turn alone, which may be a state; one where two layers near it show either
  picture; one smaller than its layer, as the icon a component draws is; nor, by the names of
  files alone, one that the build shows twice, for a photo in two sizes, a fallback and a logo in
  a dark theme are each one file in two places, or one that has the layer's own alt text.
- **A field and its box may be one element.** Either side may draw a box and the field in it as one
  padded field, an icon or a shortcut laid over it, and the other as two. The design's box is the
  nearest element with a fill or a border around the field, or the field itself when it draws a look
  of its own there (a label around it is then the same box); corners alone draw none. The build's
  box is the edge it draws around its field: an element that holds no text of the design's but the
  box's and those over it, that is no other box the design draws further out, and that draws a fill
  or a border where the field draws none or, where both do or neither does, is nearer the design's
  box by its look and the space over, under and before the field's words. The nearest one is the
  edge; one further out with another look is a card, and no edge while the field itself is where the
  design's box is. With no such edge the build's box is its field, with the wrapper it fills where
  that has the border, unless the build draws a text of the box outside that field. Where each side
  has a box and a field, each pairs with its own, whatever card is around either, and a label that
  draws nothing around the design's field alone is that field. Looks and size,
  its height too where the design fixes none, are compared once, on the box; a second border inside
  the box's is seen too, and is the field's. The field is held to its words: the space inside its
  padding, an input's one line in its middle, or where its alignment sets them. How far down the
  box a text area's words are, and a label's beside it, is the middle of their first line, so
  another line height with the words in the same place is no difference. Where the text area ends
  is not seen, so what is under its words or laid over its foot is measured from the foot of the
  box. Insets, gaps and order are measured to the words, whichever of the box and the field has the
  padding, so a padding that puts the words elsewhere, or an icon missing or on their other side, is
  listed. What is on the words' line is held by itself to the foot of a box that aligns what it
  holds there, and to the top of any other, one that centres it too. A row beside the field that
  draws nothing and has no element in the build is part of the box, and what it holds is compared. A
  text laid over the field is found by its words too, whatever holds it there. A field that shows no
  words, not even a placeholder, is found by where they would go beside the nearest text, on that
  text's other side too, the nearest first, also further in on the same line, and is held to that
  place as another is to its words; only the words are not compared.
- **What cells draw together is their row's.** Either side may draw a row's fill, or the line on a
  side of it, on the row or on each of its cells, and a column's on the rows it holds. Where the row
  of one side draws a fill or a border and the row of the other draws none, what the cells of that
  other row draw over the whole of it is read as the row's own and compared once, there. Cells are
  what the row holds, in whatever wraps them. They draw a fill together where they cover the row,
  and a line where they draw it along all of that side, all in one look, no more than 1 px from the
  row's edges on either side of them, and with no whole pixel between two of them, which is seen as
  a line. Corners are the row's where it cuts what it holds at its own, else those the cells draw at
  its corners; one round at another corner leaves a notch, and does not count. Nor do square ones
  over the round corners a row draws without cutting what it holds. A border is read so only where
  the cells draw every side of it the other row has; a line they draw on another side, as one
  between two cells, stays theirs. So does the look of a cell the other side fills or lines itself,
  a selected one, and it is held to that cell's. A fill seen through over the row's own is another
  colour, and is not read so. Everything else stays as each side draws it: cells apart, some of them
  filled, one faded, those that run out of the row. Shadows and gradients several cells draw
  together are not read.
- **A group that draws nothing may be left out.** A build may draw what such a group holds straight
  in the box around it, or draw the box a group is around alone. The group's element in the build
  is then another layer's: that of a box around it at another place, or that of a box it is around
  itself, or of a group in it whose size is nearer. That is told from what each side draws, never
  from a layer's name or type. The element is the other layer's, whose looks and size are compared
  with it once, and the group is where what it holds is, on both sides. So its padding counts as
  the box's, whichever of the two has it, and contents that start elsewhere are an inset of the box.
  The space between what the group stacks, and their order, stay the group's, unless the build draws
  something else of the box's between them: the order is then the box's, told once. What has moved
  in the box by itself, across the way the box lays it out, is an inset of the group, and so is what
  has left a side the group itself holds it to, as the end of a row that the group fills. A group
  counts as found when a text it holds is; one that holds no text counts as not found, as a button
  around an icon does, and nothing is listed for it. One that draws a fill or a border is a box, and
  is compared as one.
- **A text counts when it is seen.** A page may keep more than it shows: the text of a closed
  section, a menu waiting beside the page. What of that the design hides is not asked of the build,
  and counts as found; what the build hides stands for nothing, so it is no text the build adds,
  and one the design shows is missing: `Text "Keep a light on at night" is missing`. Hidden is a
  text none of whose lines is inside every box around it that clips, that is above or beside the
  page, that is in something fixed under the window, or that is in a closed `<details>`. An open
  dialog or popover is out of every box around it. The box that held a hidden text is compared by
  what is left in it. What can be reached is not hidden: what a box scrolls to, one that clips it
  further on, or what is under the first screen. A text a box cuts short is seen. Where a text the
  build hides may be seen after all (`unseen: "maybe"`) it is compared as any other when the design
  shows it, so a slow drawer or a long name is not told its text is missing: it is moving, or moved
  inside the box that hides it as a slider's is, it is cut from a line or a text that is seen, less
  than half a letter of it shows, the page scrolls sideways to it, it is before the start of a box
  that scrolls (a list drawn upside down scrolls that way), or it runs on under the window in
  something fixed that is seen. A text the design hides and the build shows is compared with it, and
  is not one the build adds.
- **An input is read as what it shows.** One a person writes in shows its value, or its placeholder
  when it is empty; a button shows the label it is given (the browser's own "Submit" is not read).
  Any other (a box to tick, a slider, a date, a file) is read as having no words and is compared as
  a drawn box, so its value (`on`, `40`) is no text of the page. What the browser draws of it by
  itself (a tick, a date, the border of a box to tick with no style) is not compared, only whether
  it is there. A password is eight dots whatever it is: its value never leaves the page, its words
  do not tell its length, and two of any length are the same words, at the same place in a field
  whose width its layout sets. The picture shows the dots the screen does. A password that a button
  has turned into text is on screen, so it is read as any other words.
  A closed select shows the label of the option chosen in it, or no words when none is, and is a
  field like an input: its words are held to their place, and it may be one element with its box.
  Its other options are recorded nowhere. The arrow the browser draws is not read, only the space
  the browser keeps for it beside the words, so an icon drawn as the arrow is missing from a build
  that leaves it to the browser when it is a layer; one a component draws is not (*Parts a build
  draws another way*). A select that shows its options in rows has no words of its own: each row is
  read by itself. One whose own button is shown is read by the elements in that button.
- **Comparing what shows.** Looks (fill, border, radius; a text's colour, size, weight and face) are
  compared on an element together with the wrappers drawn at its place, so other tags and extra
  wrappers match. A box a text fills is a layer of its own: where the build has a box for it, what
  it draws is compared there and told on it, and the text answers for it only where the build has
  none. A box and its text drawn as one element are both, and a text that fills its box and draws an
  edge too is read together with it. A box in the build that is nearer to another box of the
  design's around the same texts is that one's, unless it is drawn as the farther one alone is. Of
  several lines at one place, a box filling another with a line on each, each is held to the one on
  its own box, or to the one most like it where one side has fewer, and two places that show the
  same colours as wide are the same, whichever boxes draw them, but for a side that a line has on
  one page alone. The edge a text draws itself may be
  on a wrapper of the build's, larger or smaller by the width of its line or its padding. An empty
  field shows its placeholder, so its words take the placeholder's looks, not the field's own. A
  page with no fill leaves its background to the application, so that is not compared. A line drawn
  all around an edge is a border however it is written: a **ring**, a shadow or an outline with no
  blur and no offset, as wide on all four sides, on an element with no border of its own, is read as
  its border, in the design as in the build, and one in another colour or width is one `border` line
  with both values. Of several rings it is the thinnest that no other covers. One outside its box,
  held to a line that is drawn in the other side's box, counts to the size, the place and the
  corners of its own, as far as that line is wide. A ring is not read as a border, where:
  - it is a second line beside one: its element has a border, or a box at the same place has and the
    other side has no line for it. It is then a **halo**, compared by itself, as below;
  - it is the gap that sets another ring off from the box, or the other side has its ring set off, or
    has one wider than a hairline drawn by a box of its own around it. The ring is a halo on both
    sides then;
  - it says where the page's focus is, in its element or in the field its element frames;
  - it is not seen: its holder clips it away, or it is in the colour beside it;
  - the other side draws the same line another way: as an edge that is no border (`edged`), or
    around the box that stands for its element;
  - the other side has no line there and this one is see-through, as the hairline of a shadow is.

  A border that an element's **styles draw before or after** what it shows is its border too, where
  the element shows no line of its own and the box that draws it is at its edge, within 1.5 px on
  every side: a spinner, or a card whose line fades on hover. So is the line that a shadow or an
  outline of that box draws along its edge, where the box has no border and is not faded. The border
  is read as faded as the box is. Its corners are the element's: where the element has corners of its
  own and hides what stands out of them, or a fill that shows them, its own count too. Where the
  boxes before and after both draw a border, each side is that of the upper box that has a line
  there, as of a spinner in two colours. An element that shows nothing else is read as one with that
  border of its own, and as a picture only where the other side has one in its place. Read as what
  they are, drawn there, and not as its border are a frame set further in, a filled box that the
  element's own fill is seen around, a box painted in the one colour of its border, one that is
  scaled, cut off at the edge, cut by its `clip-path` so that none of its line is left, or hidden
  behind the element or under what it holds, and a line that moves without end over an element that
  shows more than it, unless all it does is turn.

  A **fill** drawn so is the element's too, where the element shows none of its own and the box is
  behind all it holds, from edge to edge: up to 1.5 px out of the element, and no further in than the
  element's own border. So is the colour of a button that is on a box behind its words, of a switch
  whose track is drawn before its thumb, and of a tag in a line of text, where it is on one line. The
  fill is read as faded as the box is. Its corners are the box's, or the element's where it is as
  round as the box; where the element cuts the box, the rounder of the two; and inside a border the
  element's, but for a corner that stands out of it. A box with a border too gives both, and one that
  is over the element's border hides it, unless the element cuts the box inside that border. Of two
  such boxes the fill is that of the one seen, where the upper hides the lower, and else the lower's;
  a lower one seen at the corners of a rounder one in its colour gives the corners. Read as what
  they are, and not as the element's fill, are a stripe, a dot or a sheen that leaves a gap at an
  edge, a box over what the element holds or behind what is around it, one that is not seen, as a
  fill shown under the pointer, one that moves without end over an element that shows more than it,
  one cut by its `clip-path`, masked, blended or filtered, one in another colour than its fill by a
  shadow all over it, one of two whose lower shows in another colour at the corners of the upper,
  and a gradient or a picture.

  A **divider** shows the same as a fill and as a border, its own or one drawn before or after it.
  Where one side fills it with a plain colour and the other draws it as a border along one side, the
  two are compared as one line, by its thickness, no less than the pixel a border takes, and by its
  colour, as faded as it is seen where one side fades it more. It is a divider where it is up to 4
  px thick, the border runs along it, and the line is all that is seen of it on both sides: no
  second line on it or around it, no shadow, and nothing in it that shows, as the bar in a track.
  One drawn in the same way on both sides is compared as any other element is.

  A ring beside a border, as the one around the card that is chosen, is a second line of the box:
  its **halo**. So is a ring that a **gap** sets off from its box, whether the box has a border or
  not. The border is compared as any other, and the halo apart from it: one that a side
  lacks, or has in another colour or width, is one `ring` line with both values, `ring 2 #2563eb →
  none`, on the box. It is the same whoever draws it: a shadow, an outline or a border, on its
  element, on a box at its place or around it as a gap would set the ring off, or on what styles draw
  there. Widths that differ by half a pixel are one. A box filled in the ring's colour draws it too,
  as wide as its fill is seen around what covers the rest of it; where that is another width, the line
  is that of a box the build adds.

  A gap is the offset of an outline, or a ring in the colour behind it. Over a picture, whose colours
  are not known, it is one in the colour of the box, of the page or white. The width told is that of
  the ring alone, and the gap is not compared: a ring closer to the box, further from it or touching
  it is the same. A ring in a colour seen against what is behind it is no gap: it is the halo, and
  one further out is not compared, but where it is the ring of the other side: a white gap on a tint
  is then a gap after all. One hardly seen there is the halo where there is no other.

  Nothing is said of a halo where:
  - its box is a field's on either side, for there it says where the focus is, or that it is open: a
    field, a button that opens a list or a popup, a toggle at most 32 px tall with no words of its
    own, the box that frames a field, and a place for a digit that a field lies over. A box frames a
    field that is at most 32 px shorter. Whatever else it holds, it also frames one that is written
    in and draws no box itself, as in the box of a message or of a card's number, and a button that
    opens a popup, where that is all it holds. A part of a component that is no layer, holds no words
    and is at most 32 px tall is read as a toggle. A card with words that holds what it is chosen by,
    in sight or not, is no field, nor is one around a field that has a box of its own: its halo is
    compared;
  - the page's focus is in it: on its element, in one at most 32 px shorter that it frames, in an
    input out of sight that it holds, or in a toggle that it is the label of or comes right after;
  - it is not seen: cut away by what is around it, in the colour behind it, or a see-through hairline
    of 1 px that hardly shows;
  - the border has its colour, and the other side has one border as wide as the two, or the reverse:
    they are seen as one line, and no border line is told either, where the two borders are within a
    pixel of each other. One wider than that moves what the box holds, and is a `border` line;
  - a gap sets it off, and the box is a button, a link, an item of a menu, the summary of a
    disclosure or a tab, for there it is how the focus is drawn, but where the other side has a ring
    that touches the box. One over 56 px tall is a card, but for a tab, and so is one with the role
    of a choice;
  - a border line says it already, as of a cell whose lines are the filled box between the cells, whose
    ring is read as its border;
  - either page was recorded before halos were, or for one that a gap sets off, before those were.

  Two borders are held to each other **side by side**, and the sides that differ are one difference,
  on the box, which names them: `border bottom 1 #d4d4d8 → none`, `border top, right none → 1
  #d4d4d8`, and `border left 4 #2563eb → right 4 #2563eb` for a line that moved. No side is named
  where all of a border is lost or added, or where it is one line and another in the same places,
  whoever draws a side of it. The space and the size that the box gains or loses by those lines are
  part of that mistake, not a second one; a ring outside the box takes neither. This is said after a line is read as another box's, as
  below, and a side is right where:
  - the other side draws the same line along that edge, as wide and as faded, in another way: by a
    box around it, in it or next to it, or by a thin filled box. A line counts only where it is seen,
    not under a box in one opaque colour that is drawn after it; one of a table always counts, and so
    does one laid over the page under a box that is not;
  - it is seen on neither: it is in the colour beside it or behind its box, or a box around it cuts
    it away. Which boxes cut is recorded only of the round ones, so in another a line is taken for
    cut only where it lies outside the box by its own width, and is thin or of a border that the box
    has on a side within it too; a wider one on its own hangs beside its column, as an accent does,
    and is seen, as is any line of a box laid over the page.

  What only **may** draw a line there is no reason to say nothing of one that is lost, so it counts
  only where the page that has the line has nothing like it on that edge. It is a shadow or an
  outline, for which sides it is on is not recorded, and only where a side or two differ or both
  boxes have a border, for one that is a line all around is read as a ring. Where the widest lines of
  the two boxes are alike it is also what is drawn over a whole box and says no colour, as a gradient
  or a veil.

  Where one page has two lines in two colours on an edge, one over the other, the side is right with
  the one that is drawn last; and with either where the widest lines of the two boxes are alike.

  A box's line counts together with that of a box around it, in it or next to it which lies along it,
  so one of the two that is lost is told of. The cells and the rows of a table are held to the wider
  of the two, for those with collapsed borders each have the one line between them: of two lines side
  by side between two such cells, one that is lost is not told of. Of a field, the border of its box
  is held side by side, and one of its own inside that by its widest line.

  A line may also be drawn as two filled boxes, a grey circle with a white one in it 1 px smaller on
  each side. A **rim** is all that is seen of a filled box around the filled box in it: as wide on
  all four sides, with corners the inner's follow, the inner opaque and in another colour, and
  nothing else drawn beside it (a dot over its edge lies on both). A rim that is seen through is one
  only where it looks the same over what is under it as over the inner's fill, which a border is
  drawn on. Where one side draws a rim and the other has one box there, the two are read as that
  box: the fill is the inner's, the rim is its border, and a line in another colour or width is one
  `border` line. That one box has a line all around, or has the inner's fill and lost its line: it
  is as large as the rim, or lower or narrower by that line where its content sizes it, or as large
  as the inner where that is an element whose styles draw the outer. One element that draws both
  boxes, its styles one of them, is one box as well where the other side draws them with two. A box
  with a line that holds one of its own fill, or one that fills it where it has none, is one box
  there too. A rim is no wider than a line, or than the border the other side has there: a radio's
  dot in a thick ring may be either. The inner may be in the outer or laid over it, and either may
  be what styles draw before or after an element: an empty box of one colour, seen whole as it is
  laid out, under what the element holds. It is no rim where:
  - the room around the inner is more than a line has, as around a dot, a thumb or a mark;
  - the inner is laid over something the outer holds, as words it would hide.

  Where both sides draw two boxes, the line between them is compared as well, as the `border` of the
  outer box: one in another colour or width, one that is lost and one that only the build has are each
  told once, there. The inner box keeps its pair, its fill and its place, and what differs in these is
  told on it. Its place is then taken without the line, which alone moves it and what it holds. The
  outer box of a side without the line draws nothing, has the inner's fill or is covered by it. A line
  that is lost where the outer box is laid in a layer that draws nothing itself is told as the fill of
  that layer. Two that hold no words, as a radio's mark, are each held to its own box and told of by
  their fills and sizes, unless they are a layer that is compared as one box, which would not tell of
  the line. So are two of which one is part of another rim, as of three boxes in one another; what a
  box with a line leaves around the dot it holds is room, and no second rim.

  Cells may share their lines the same two ways: as borders, or as filled cells over a filled box
  that shows between them. A **lattice** is a grid of cells, of any size and in any wrappers, that
  one even line parts, no wider than a ring is: between them, around them, or both, as in a calendar,
  a row of figures or a list with a line between its rows. Its cells cover the filled box but for that
  line, or have it where their borders, their rows' and those of the boxes around them lie. It is read
  alike whichever of these have the borders: each cell, drawn over the next; the grid all around and a
  cell where it has a neighbour; the grid on two sides and each cell on the other two; a row above
  the next; or a box around the grid. A ring on a cell, as on the day that is chosen, is the cell's
  own, compared as one beside a border is, and what is laid over the cells, as an event across two
  days or a badge on a plan, is none of them. Where the other side draws the line by borders, on the
  cells, on their rows or on the box around them, the two are read as one: the line is the border of
  the box, so another colour or width is told once, on the box, and the fill of the box is what the
  other side's grid has. A build with no line at all is told of it once too, on whatever the design
  draws the line with. What has the colour of the line and is laid over a cell is no line: it is
  seen, and compared.

  Where both sides draw the line by a filled box, one in another colour is told as the fill of that
  box, and one in another width once as its `border`, and not by the places of the cells or by the
  fill of their rows, which may have the line's colour too. What a cell holds is held to the sides the
  cell has in the build, so room of another size in it is told of beside that line.

  Where both sides draw the line by borders and other boxes have them, a line in another colour or
  width is likewise told once, on the box around the cells, which may draw none of it, as one that
  only clips them. What is around the cells is held apart from what is between them: a grid that has
  no line around it in the build, or one that the design has not, is told of that alone. Where the
  line around is another than the one between, or a box has its own further out than the cells, each
  is told of by itself: the line between on the cells, and the one around on the box. Lines that
  run one way only, as between the columns and not between the rows, are told on the cells that lack
  the others. A line that something beside the grid has, as the header over a list, is none of the
  grid's. A last row with fewer cells may have the line on two sides of the empty place or all around
  the grid, and these are two looks.

  Cells that are missing are told of themselves, and not by the line, whichever cells move up to
  their places. A cell with a border of its own in another colour, as a chosen day has, is told of
  on that cell, and the others are held to the line: so whichever way each side draws the line, and
  whether that border is the cell's own or that of what fills it, where that has a line on every
  side the cell's own has, inside the cell or over the line around it. Where the design's cell has
  that border and the build's has it on fewer sides, the sides it lost are told of on that cell; one
  that only the build has, on some of its sides alone, is not told of. A cell read by the grid's
  line is held to that line as a whole, not side by side. Where the same boxes have the same sides
  lined in the design and in the build, or a cell ends sooner in one grid alone, each box is held to
  its own; but where such lines are those of the rows, each around one cell, in another colour or
  width, that is the grid's line and told once.

  Each cell is held to its own fill, and to the size and the place it has without the line it shares.
  A size may be off by that line, and so may that of a cell whose set height has its borders in it.
  Of the spaces in a cell, only the widest on each axis may be, which the line is taken out of. A
  cell with no fill, seen in the same colour, is alike. How round the grid is belongs to its box,
  whether that cuts its cells or they are round at its corners; a cell there that is seen rounder or
  squarer than the design's is told of itself, where its box is not. Room that a box leaves at its
  cells beyond the line is told of as its `inset`. The line around the cells may be a border right
  around the filled box, on either side or on one only.

  Boxes that stand apart, each with its own border, are no lattice, nor is a table in the design, whose
  rows are read by themselves. A filled box is none, and is compared as a box with a fill, where:
  - its cells leave more of it than a line, as a panel with cards on it, or the empty place at the
    end of a last row that the fill is seen in;
  - a cell of it is clear, and shows the fill;
  - most of its cells have a border or a ring of their own, as cards on a panel do;
  - a cell with a border of its own reaches further out than that border and the line do;
  - both sides draw it so with a line of one width, each with the line around as its padding or each
    as its border: each is held to its own. With a padding on one side and a border on the other, the
    two are read as one;
  - the other side draws no line, or one that is not the same around all the cells but the few that
    have their own.

  A photo's **frame** is a line around it: a border or a ring of its own, of the box that holds it
  alone and leaves exactly the photo inside, or of an empty box laid over the photo's edge. Whichever
  draws it, it is one frame around one photo, where both sides have the line on the same sides of the
  photo: the two lines are held to each other, so a frame in another colour or width is one `border`
  line with both values, and one the build has nowhere is said once. The photo's size is compared
  without the line's width, and written as the design draws it: the photo's own inside a box's frame,
  and out to its line where the photo draws it. In a frame of the design's size, a photo that a wider
  line leaves less room is told by the `border` line alone. An element that shows nothing is not
  counted beside the photo; a box with a space between its line and the photo, or with anything else
  in it, is a box of its own.

  A photo's corners are the ones it is **seen with** (`seenCorners`): its own inside its line and
  its padding, or those of a box around it that cuts what it holds, where that box's corner lies on
  the photo's. So a photo rounded by its own radius and one rounded by a box, or by two, are the
  same, a radius of half its side or more is fully round in any unit, and a square photo in a round
  box that does not cut it is square. A photo that is turned or mirrored, or in a box that is, has
  each corner where it is seen. One seen with other corners than the design's is one `radius`
  line on the photo with both values, those of the corner that is furthest off, and it is one line
  for all that rounds it: what is told of its frame, of a box at its place or of the box that cuts
  it is not told again of the photo. Its fill is cut with it, so what they say holds for both. A
  line around the photo at its corner is as round outside as it is inside but for its width, and so
  is the photo's own padding, so a photo as round as either is right. Nothing is said of what the
  corners do not show: a photo cut to a shape, drawn larger or smaller than it is, or that leaves
  part of its box empty; a corner that a box around it only reaches into, or that is under something
  drawn over it; the edge of a panel the photo scrolls in, or of what an application shows the page
  in. An icon, a drawing and a photo that styles draw as a background have no corners of this kind:
  the box they are drawn in is compared by its own. Where the design has a filled box behind a
  photo and the build has the photo alone, each corner of the box is held to the one the photo is
  cut to, by its own radius or by a box around it that cuts it, also where they are not known as
  seen: a background, a turned photo, one that leaves part of its box empty. A photo cut to a shape
  (`shaped`) and a corner that a box only cuts into are held to nothing there either.

  A photo **covers** what is drawn behind it: its own fill and shadow inside its box, and those of
  each box around it that it lies over whole, corners included, an opaque border around it covering
  with it. What it covers is not seen, so it is no difference on either side: a grey placeholder
  under a photo is right with it or without it, and a ring written as a shadow inside an image is no
  ring, so one the design shows is told of as missing, once. It is recorded apart from the looks
  (`covered`), and is there only where the other side draws the same, behind a photo that may not
  hide it or without one: two sides alike are alike whatever the kinds of their files, or while
  one's photo is faded, moving or not there, what differs being the photo. Where the other side lays
  its own over the photo, it is told of. A design's layer under a photo that hides it is there where
  the build hides the same fill behind that photo. A photo styles draw as a background covers its
  own fill, and that of the boxes around it, but not its own shadow. A fill or a ring counts as any
  other where some of it may be seen: the photo leaves part of the box empty, by its shape or where
  it is placed (a background fitted inside its box, whose file's shape is not known, counts as
  doing so), has padding, is rounder than it, is faded, blended, masked, clipped, turned, slanted
  or moving, or the ring is on something laid over the photo.

  Only a file that can hold nothing clear is sure to cover: a JPEG, a WebP that says it has no
  alpha channel, which a simple lossless one does not, or a PNG that says so, has no clear colour
  and is not animated, where its picture starts within its first 64 KB. It is told by how the file
  starts, never by its address or its pixels (`opaqueInBrowser`), and asked only of photos with a
  fill or a shadow behind them. Any other, a PNG with an alpha channel all solid, one the page may
  not read or one not loaded yet, may be a logo with clear parts, and what is behind it is recorded
  with that said (`behind`): a fill or a ring the design draws there is compared as any other, so a
  logo on another colour, or on none, is told of, and one only the build has is not
  (`settleBehind`).

  A **soft shadow** lies around a box with a blur, or with an offset and no blur, and is no line at
  its edge: not a ring, nor one of up to 4 px on one side or a hairline on two. Only whether there
  is one is compared: one that a single side shows is a `shadow` line, once, on the box that has it,
  `shadow 0 4px 12px #00000033 → none`, with the one that shows most where a box has several. How
  strong, how large, in which colour and where it is are the application's own scale, and nothing is
  said of them. So a shadow is right with any other at that place, however it is drawn: by
  `box-shadow` or a `drop-shadow` filter, on the box, on a wrapper around it, on a box laid under
  what it holds, by its styles before or after that, or one by one on boxes that touch, as the rows
  of a list and the buttons of a group do, where the other side has it around them all; and with a
  line or a filled box that looks like it, a hairline for one no further out than a line, or a box
  in its colour for one with no blur. One on a smaller box in it is another. Boxes touch in a
  column, in a row, or in rows that touch.

  It counts where it is seen, by the same rule on both sides: its colour just outside the box,
  thinned by its blur, by its place and by the opacity it is drawn with, is told from what it falls
  on at that side, by more than two fills taken for one differ. One over a picture or a gradient is
  held to a middle grey. So it is none where it is too faint, black on a page nearly black, cut
  away by what is around the box, or covered on every side by what is painted over it: what comes
  later in the page at its level, or is painted at a higher one, as a header that sticks and an
  open menu are over what follows them (`level`). Several boxes side by side cover it as one does,
  one with round corners all but there, and one that is faded only where nothing of the shadow is
  told through it. What the box around it cuts away covers nothing, and nothing falls on it
  (`cuts`); nor does what lies beside a list cover the cards one scrolls to in it. What is there
  for the moment covers nothing either, as a bar fixed in the window or an open dialog (`pinned`):
  one lost under it is told of, and one that both sides draw is right though it is covered on one.
  A ring nothing is seen through hides one that reaches no further than it. Nothing is said either
  of one around the page or what is as large as it, one in what is told of as missing or added, one
  that marks a part of a component as chosen where the other side has it on another part alike, or
  one that is not sure: a `drop-shadow` on a box with no fill of its own, or a filter that blurs
  or fades, changes how light it is or is a drawing's, either of which draws all the box holds, so
  nothing is said of what the other side has in one either; one cut to a shape; one that styles draw beside the box; and one
  that may say where the page's focus is. A record made before shadows were read says nothing of
  them.

  An icon's colour is the one it is seen in, however each side draws it: the fill a mask's file cuts
  to its shape, or the one colour an inline drawing's shapes are painted in, by their fill or their
  stroke, the same colour with less alpha being a shade of it. Where a side draws it inline the difference is a
  `colour`, `none` for a drawing that paints nothing; two masks differ by their `fill` and its
  corners. A filled square behind the icon is a difference of its own. A picture whose colour is not
  read (a drawing in more than one colour or of shapes from elsewhere, an image, what styles draw)
  has none compared, and an opacity is read only for the looks of a component's part, not a layer's.
  Sizes are compared where the design fixes them, and order among paired siblings, but for those a
  group places, which are in no order.
- **A row that breaks is read line by line.** Its order is that of its lines from the top, each from
  its left; where the design writes a row that breaks from its right, a build is in order read from
  either side line by line. With each thing on a line of its own, the row's styles say which side
  that is. A line starts at the first thing under one of the line above, whatever their heights, or
  wholly below them where only its own line keeps the order; lines of things about as high may reach
  a little into one another, and a small thing on another's corner is beside it. What is linked to a
  box of the build around two others or more of them is on no line. A row the build breaks elsewhere
  is so in another order only where its things are. What made it break is what is listed: a text, a
  thing added or lost, a gap, a size, the box around it. The space from the end of a line to the
  start of the next is no gap, so a gap is compared where both sides have its two things on one
  line. The space between the lines is compared, where they break elsewhere, only where it is one
  space on each side, the row is as high as what it holds and the build has all its things. Where
  both break alike, lines that start elsewhere, or whose things all moved, are one difference, on
  the first of them, and the side the layout leaves free is the other one in a row written from its
  right. Where nothing listed says why the row breaks elsewhere, one line does: the size of the
  outermost box that is as much wider or narrower as the row, or of the thing on it that is, or,
  where the row has room for its things as the design breaks them, its own size, else the space
  under them, else the one at the end of the first line that differs. A face a little wider or
  narrower that moves the last of a line is no mistake.
- **Spacing is measured between boxes**, never read from CSS: the space around all a box holds
  (insets) and the gaps along its direction, so margins standing for a gap match. The gap a row that
  wraps gives in its styles only says whether a line had room for one thing more. The side the
  layout leaves free, or the one after a text, is not compared, so a wider face is not a spacing
  mistake. A row or a column that starts at one end leaves the other free only where it has room
  there: one as large as what it holds on both sides (`reached`, read from the page) is compared at
  its end as at its start, and so is a column that has outgrown, by the space at its end alone, a
  height that the design gives it from what is beside it. At the right that holds for one that ends
  in anything but its own words. A box with nothing in it that grows there, or that is pushed there,
  is room too. The space at its end is not listed where another line tells the same: a gap before it
  that differs by as much the other way, or the space at its start, wrong by as much: the other way
  what it holds moved, the same way it is one padding on both sides. Around a field any wrong space
  at the start tells of it. Where only the last text's lines are higher or lower than the design's,
  and that is all the space differs by, it is not listed either. The space under a text on several
  lines is compared only where as many of them are seen
  on both sides: a face that breaks it into more or fewer moves its end. Where the layout says how
  high a box is, as of the shorter card in a row of cards of one height, the box is **evened**: the
  room left under what it holds (`spare`, read from the page) is taken off on both sides, and only
  the space of its own is compared and listed. The wrong space of the one that sets the height is
  then one line, on it. What is seen is compared whole where the box on either side neither has its
  height from the layout nor is as high as all beside it, and where the box whose height it follows
  is of another height than the design's. The padding of a text that fills the box seen around it is
  that box's space, whichever of the two has it. The space beside a text is measured from its words,
  on the side they are set at: the left, or the right from right to left and where they are aligned
  there; words in the middle are held where they are seen. How wide the element around them is shows
  nowhere, so it is no difference on either side, and the space it leaves over is no gap, but in a
  row that is not full and sets what it holds at its end or in its middle: the words, and what
  stands after that space, are each held to their own place in the box, centred words to the middle
  of what is left between the things beside them. Three are measured from the element's own edge:
  the space beside an element as wide as the design's or as much wider than its words, the one after
  a field on both sides whose words are at the left, and the one beside a text on several lines
  where that changed. Each thing in a box is held to its own place in it too, as an inset of the
  box. Across the way the box lays them out, that is the start, the middle or the end, where the
  layout sets it, and both sides for one that fills the box or is stretched to it. Along it, but in
  a full row, the last is held to the end where the layout sets things there and all of them
  together to the middle where it centres them, and each is held to its own place where it sets them
  apart. The place is the one seen: the words of a text, what a group that draws nothing holds, and
  the nearest box around that is drawn, so a padding of one may stand for that of another. What
  wider words explain is no move. One move is one difference: what moved with the rest, with a gap
  or with a space listed already is not listed again, the space the first or the last leaves at its
  end of the box by moving alone follows from the gap on its other side, a box that aligns all it
  holds otherwise is listed once, on the first of them, and a wrong place in a field drawn as one
  with its box waits until what is wrong in the field is right. Of things set apart, a wrong space
  beside one moves the others, so one is listed where a single space explains all the gaps, and each
  that moved where none does, but only the last where that has left its end. Nothing is held along
  the way beside a layer the build lacks, nor along or across it where the build breaks the lines of
  a row elsewhere, nor is a part a component draws, which has no place of its own among the layers.
- **A layer a group places is held to its own place in it.** A group lays nothing out: each child
  with an `x` and a `y` stands where they say (ADR 0009), so nothing beside it says where it is,
  and one that reaches all four sides, as an avatar's photo does, leaves the group's insets right
  whatever else has moved. Such a layer is compared by its distance from the group's sides, down
  and across, however the build puts it there: the start, the middle and the end are each tried,
  and it has moved only where none of them is where the design has it. It is listed as an inset of
  the layer, from the side it is nearest to in the design, once for each way it has moved, and no
  gap or order is told between such layers. What a group stacks is compared as in any box, and so
  is all that a group holds that is drawn as a field, or that is found in an element of another
  size around only some of it, which says nothing of where the group is. A group the build has
  wider or higher is so one line, its size, while what it holds keeps to either side. How large a
  group that draws nothing is shows nowhere: where nothing tells of its size, what it holds is
  held to its start, or to its place in the boxes around it.
- **What moves with something else in the group is not listed.** Where nothing in the group is at its
  place, and more than one layer moved by as much or one that covers half of the group did, the group
  itself moved: that is listed on the group, and only what stands elsewhere still is listed by
  itself. Of a group the build has no element for, that holds also where some of it is at its place,
  but not where a layer that covers half of the group is.
  Where the layer at the group's start moved by itself, the space there is no place of the others,
  and each is listed. Words are held where they are seen, so an element wider than they are says
  nothing, nor does another face or line height by itself. What still keeps its place beside a layer
  of another size, and moved by no more than the sizes changed, follows from that, as does what moved
  into the room of a layer the build lacks, or out of that of one it adds. Outside the group nothing
  follows from a layer that moved in it, except where the build has no element for the group, or
  where a space is measured to what the group holds.
- **What is missing.** `No differences` is said only when every layer that is seen is found. A layer
  with no text that the build lacks is listed when it draws something itself. One that draws nothing
  is listed when it holds something drawn and none of that is found: an icon button not built is one
  line, on the button. Where part of what it holds is found, each lost part is listed and it is not;
  where all of it is, only the structure differs, and nothing is. What is lost whole is one line, on
  the outermost layer that holds no text; a lost text is a line of its own. A picture is an image, a
  drawing, a background's, what an element's styles draw before or after it where it shows nothing
  else and that is not its border or its fill, and a control the browser draws; one that stands in another's
  place is there, whatever it is drawn from, and is told of as said above. An element that shows
  words or holds others may draw a picture beside them in its own styles: before or after them, or as a background that has a place
  of its own in it, as a select's chevron. Such a picture stands for an icon or an image that the
  build has nothing else for, in the element that stands for the box around that icon or for the
  words beside it, or in one right around that, and is compared as one in an element of its own is.
  One that shows no words, as a checkbox with its tick, a button named only to a reader or one whose
  words have no size, may draw that icon too, also as a background all over it: it is then the box
  right around the icon, also where it has no look of its own and draws the picture smaller than
  itself, and not the picture. So may one draw a plain shape, a fill or a border alone, as a radio
  its dot, a switch its thumb and a bar how full it is: where that is the one thing its styles draw,
  leaves room in the element and is seen in it, it stands for the layer that is only a shape, alone
  in the box the element stands for, and is compared by its looks, its size and its place there. An
  element that shows words, a photo or an icon, its styles' own too, may draw such a shape beside
  them, as a status dot before its word or at the corner of an avatar. It stands for a layer that is
  only a shape and that the build has nothing else for, in the box the element stands for or right
  beside the words or the picture it stands for, or beside the box it stands for where that fills the
  one around both, as a button does a box that holds it and its dot, through as many boxes as it
  fills. It is the likest one by size and fill where several are drawn there, and is compared as an
  element of its own is; one that covers all that the element shows stands for none. Nothing is said
  of a shape the design does not have, as a fill under the pointer or a frame set in from its edge. A
  background behind the words, as a photo is, stands for no icon, and an icon lost where the styles
  draw no picture, but a fill, a line or a gradient, is missing. So is a shape lost where the styles
  draw a gradient or a fill all over the element. What styles draw in the row, or in the line of the
  words, has no place that a page tells: the side it is on is compared, where the layout tells it,
  and its distance from the words is not. Alone in its
  box, it is where the box's layout puts its only child; where the layout does not tell that, as in
  a line of text, for one that floats or in a grid of several cells, it is taken to be where the
  design has it, and in height alone where a margin over it moves its box instead. One whose height
  its styles leave to its file is as large as the icon's box that its drawing would fill, as an
  image drawn whole in its box is; for one that is cut to its box, it is as large as it is drawn. A
  page with none of its texts in the build is the build's outermost element, or the one inside it
  that alone holds the rest, where that is about as wide and nearer the page's box; a box or a
  picture that fills the page in the design too is not the page, and words the build adds beside a
  page that shows none do not hold it.
- **What is missing of a layer.** What a component draws that is no layer, an icon or a track, is
  a **part**. One the build lacks is listed on the nearest layer around it, most often its
  instance, as a picture or a box in it with its size and its place there: `*Picker* (picker): a
  picture in it, 16×16 at 212, 10, is missing`. It is one line, on the outermost of the parts lost
  one in the other, and none where a line lists what holds it. A layer whose box is in the build
  without the picture it shows has lost that alone: `*Avatar* (avatar): its picture, 40×40, is
  missing`, and a fill put in its place follows from it. The layer itself was found, so the share
  of layers found stays. A box whose nearest layer is the page, or that is as large as the page, is
  not listed, nor a picture whose nearest layer is the page: a dialog draws its backdrop outside
  its instance. A box of a component's that holds texts is not listed either, only its picture.
- **The looks and the size of a part.** A part the build has at its place is held to the design's
  fill, border, corners, soft shadow and size, and an icon to its colour, as a layer is. What
  differs is told of on the layer a lost part is listed on, and the line says which part it is as it
  is in the design:
  `*Terms* (terms): a box in it, 16×16 at 0, 2: fill #18181b → #dc2626`. An image or an inline
  drawing that draws nothing else is as large and stands where it is drawn, inside its padding and
  its clear border, on both sides and as a layer too: an icon of 16 px in an `<svg>` of 20 with 2 px
  of padding is the design's of 16. With a fill, a line or a shadow of its own its whole box is
  seen, and compared, as is one a mask or a background draws; and where the image that stands for it
  on the other side is as large and has such a frame, both are compared by their whole boxes, so
  that a lost frame is told of by itself. Which image stands for which is read before anything else
  is paired: the same picture, in the order of the page and where it can as large, then in any
  order. Where that leaves nothing missing, of another size or out of its place, one that the page's
  texts and rows pair with an image that has no frame either is compared by what it draws after
  all: a build written in another order hides no wrong size. Where it does leave something, the
  images are paired once more, as the whole page pairs them, and the reading with the least missing
  holds, or of two alike in that the one with the fewest of those differences: a build written in
  another order has lost nothing, and an icon drawn another way that has lost its fill is there. A
  box with a component's words in it, a button's or a badge's, is a part too; where several of one
  layer that write their words themselves are wrong alike, the one line for them all names none. One
  that has moved is told of nowhere, and neither is one the build may draw another way (below), nor
  one that is hidden or clipped away. A ring on the part's own box is its border, as on a layer
  (*Comparing what shows*). A part may be of any size. One with no pair that no line lists as
  missing is looked for once more, after every other pair is made: it is the one box, or the one
  same picture, that keeps its shape and its place (a corner, the middle or the middle of a side, in
  the pair of what the part is in) and stands for nothing yet. A switch's thumb of 8 px for one of
  16 is `size 16×16 → 8×8`. Nothing is said where two fit; where two lost parts could be the one;
  where one as large as the design's is elsewhere, which has moved; where the size is that of
  another part in line, or what the part is in has other looks, which may be another state; where
  one of the two is as large as the other inside its border; nor of what may show at another size than its
  box: a picture with room around it that is not such a padding, a part cut to a shape, or both
  across and down by what holds it, or one that a transform or an animation resizes or turns by less
  than a right angle.
  Nothing is said either where another colour or size is no mistake:
  - the two are seen alike: a colour faded by an opacity, the part's own or one of what is around
    it; a border in the colour of its fill; a fill an element around it gives, or the corners of one
    as round that it is in a corner of; what a photo is seen through, which may look as anything; a
    border as a line of its own or as that of the box it touches; a fill that stops short of its element's edge;
  - its looks may be another state of the control: what the design draws over the part (a tick, a
    thumb) is lost or elsewhere, the build draws more there, the part has the looks the design gives
    another one as large in line with it (the steps done, the stars given), it is only faded, as a
    disabled control is, or its fill is lost and it is the one chosen of several alike. Its size
    is held all the same;
  - the part is a gradient, or a photo, whose size alone is held, where it touches no edge of its
    layer, which may cut it; or a fill under a photo;
  - its size follows from the words in it or in its layer, or their face, or from the room that
    something lost, added or of another size leaves in the layer; or it says a value, as a bar in
    its track does; and a picture is only as large as another where it keeps its shape;
  - its size is not seen: its fill is that of what it is on, or a box alike goes on from its end,
    as the next cell of a row does. A line drawn around its end counts as its own.

  What follows from another line goes under it: a size under that of what the part is in, whose
  growth it shares, or under the space around the part where padding left it less; and the fill of a
  dot under the words beside it that say something else. An icon in the colour of its words changes
  with them, which the line on the words says. The share of layers found stays.
- **What a build adds.** A box (a fill, a border or a soft shadow) or a picture the build draws and
  the design has not is one line, on the nearest layer the build shows it in, with its size, its place there and
  its looks: `*Row* (row): a box in it, 24×24 at -4, 6, fill #dc2626, is not in the design`. Of
  those added one in the other, with nothing of the design's between them, only the outermost is
  listed; one that holds only texts the design has not is told by them. A space it is drawn in, or a
  size it made larger, follows from it. A layer the build shows a picture on, where the design has
  none, has that alone: `*Hero* (hero): its picture, 420×120, is not in the design`; a fill it is
  drawn in the place of follows from it, and a part of the layer has its size and its place there.
  Only a photo is told so: a drawing, a `<canvas>` or what styles draw in the layer may be its own
  looks, and nothing is said where the design has lost a box, a sign or a border there, or draws
  there what is read nowhere, which the photo may show. The share of layers found stays. A wrapper
  that draws nothing, or whose fill is the colour behind it, is only structure unless it has a soft
  shadow the design has no box for and none at that place, and a layer of the
  same size is not told it has a fill. Not listed either: what is as large as the page, or lies
  above or beside it, as a dialog's backdrop and a closed panel do; what its holder clips away; the
  build's own background where the design's page has no fill; and a panel laid over the window
  beside the page that holds nothing of the design's, which may be the application's.
- **Parts a build draws another way.** A component's parts are its own affair, so where the build
  may draw one in a way that cannot be told from a part that is lost, nothing is said; a wrong line
  costs more than a silence. That is so where:
  - the build has at its place a picture that is no other of the design's, a drawing or a control
    of the browser's at least as large, which may be several parts in one, a sign written as a
    text (an icon font's word too), or a shape its styles make of a box;
  - it is a line or a frame, and a border, an outline or an unblurred shadow in its colour runs
    there (`edged`);
  - it is a fill, and a box with a border there shows the same fill at its place, inside that
    border;
  - what holds it has one of its size and looks further away;
  - it is not seen: in the colour behind it, covered whole by a photo or an opaque fill, or one of
    two pictures at one place;
  - something is drawn at its place that is read nowhere, and the design's own element does not
    draw the like. The record says where (`unread`): a closed select's arrow at its end, the
    button of a date or a number, a slider's thumb, a text area's corner, a video's controls, the
    bar of what scrolls, a list's marker, what styles draw before or after an element (at the place
    they give it, else anywhere in it), a gradient, a filter over a picture, a shadow that fills
    the box. So a select left to the browser is not told it lacks an arrow, and one that lacks the
    icon before its words is.

  It holds the other way round too: what the design draws in any of these ways is not added when
  the build draws it as an element. Nor is a box or a picture listed where the design has one that
  is lost: at its place, or elsewhere with its size and looks, one of the design's for one of the
  build's. The line the design draws along a row, as a border or a shadow, may be the borders of
  its cells.
- **Reporting.** Each difference names the design's layer, its id and the two values (`*New order*
  (new): radius 6 → 999`); a difference that follows from another (a gap grown around a missing
  element) is listed under it. A border that follows the place and not the row (all but the last
  have a line) differs on each row that changed places: it goes under the order's difference when
  the build draws the right one where the row is now and where it was, and stays a difference of
  its own when either is wrong and no other row says so. The order lists only the stretch that
  moved and says so, with how many of the children it is. The report gives how many layers were
  found in the build, the share rounded down so that 100% is every layer, and one picture, the
  whole design on the left and the whole build on the right, the differences that have a place
  numbered on both. The build's page is pictured from its top to its end, laid out as it was read:
  the window stays at the view's size, so a `100vh` part keeps its height and a bar held in the
  window is drawn once, where it was read. It stops 3,000 px down, or a window past the design's
  end where that is further, so that a list without an end has a picture and the design beside it
  can still be read; a page that scrolls inside a box of its own is shown as the window shows it,
  and so is one the browser refuses to draw whole or does not in 15 seconds.
  The command prints the report, keeps the pictures in files, and exits 1 on any difference, 0 on
  none and 2 when the check could not be made; a server it started stops with it, unless an editor
  is connected.
- **An address that does not answer** is an error that says so (and a 401 or 403 says how to log
  in), never an empty report. A build that sends the check to another page (a sign-in page) is
  compared as it showed, and the report says where it went, which counts as a difference.
- **Logins.** `ultrapaint login <url>` opens a browser window on the build for the person to sign
  in, and keeps that profile in the state directory (`build-session`); every later check reads the
  build in it, one at a time, and closes it as a person would so what the build renews is kept.
  Or the agent hands in a picture of its build (a PNG file as `url`): the check then compares the
  pictures alone, names the smallest layer around each place they differ, and says it compared
  pictures only.

Rejected: matching by ids written into the build (it asks every implementation to carry the
design's ids, which an adopted project does not); comparing pictures alone (it says where, never
what: a text, a fill or a spacing). Interactions and motion are not checked.

## *Code changed* is a flag; a design is updated from its code only on the person's prompt

Nothing watches the files, redraws a design or prompts an agent when code changes (ADR 0002). The
editor flags *Code changed* and offers **Update from code** (`UpdateFromCode`,
`/update-from-code [canvas | page… | component:<Name>]`), drafted for the person to send. For that
task, reading code back into a design is allowed, and so is looking at the running application
with whatever the agent has (a browser, a view at a width); without it, the agent updates from the
code alone and says so.

It takes designs whose code changed, and pages not linked yet only when they or their canvas are
named, since every draft is unlinked too. The page is rewritten in place, keeping the node ids,
states, links and notes that still hold; its old version is the history's (ADR 0018). Where both
sides changed, they are reconciled, never one taken whole: a change one side made is kept, the
histories decide where both changed the same thing, and the agent asks where it cannot tell. It
marks the design implemented, then puts back the design changes kept, so it reads *Design changed*
and implementing it builds what is left.

## A component is changed through `handoff`, so every instance follows

An instance names its component's properties and members in its props, so a rename in the file
alone breaks every page. `handoff`'s `change` takes one `ComponentChange` and applies it through
`ComponentService.change`, as the editor does, renaming the property or member in every instance in
the same undo step. No page is rewritten for a component's update: pages follow through their
instances, and an update naming only pages whose components' code changed is refused with a
pointer to `/update-from-code component:<Name>`. Rejected: the ops in `apply_operations` or a tool
of their own, either costing the tool budget most, and the file edited by hand, which leaves every
page to the agent.

## A page no code draws is kept as an exploration

A board of specs, sketches or options is never linked, so every canvas update would judge it again.
An agent records the judgement with `handoff`'s `mark` and `files: []`: the entry gets
`exploration: true`, dropping any link in the same undo step. A canvas's update leaves explorations
out and says how many; a page named itself is judged again. A component is never one. A designer
does not mark one by hand: Mark ready, Mark implemented or *Mark not an exploration*
(`implementation.unmarkExploration`) only take the judgement back.

## The link lives on the Code tab, and a component's on its board

Each element sits on the surface whose job it serves: the Design tab changes the design and holds
nothing of the code, so a page's Implementation section (status, files, what changed, tokens
waiting, Implement, Update from code when its code changed) is the Code tab's. What is done once in
a page's life (the marks, Find its code with an agent, Unlink) sits in the section's ⋯ menu. A
component has no Code tab: its Implementation section is on its board in the Library, and its
board's ⋯ and its row's right-click open one menu.
