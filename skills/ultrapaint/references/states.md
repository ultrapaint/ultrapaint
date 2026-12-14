# States

How to draw each state beyond the loaded one: where it goes, what it keeps, how it ends.

## Draw each beside the loaded one

Each state is its own copy of the screen or of the region that changes, beside the loaded one and
named for its state ("Invoices, empty"). A static page has none to draw.

## Empty

The region keeps its place and size and says what will be there, with the one action that fills
it (its words: `references/words/interface.md`). Suggestions past four belong in search or a
command.

## Loading

- A page or a region: skeletons in the shape of what is coming, at the layout's own sizes.
- An action: a spinner inside its control, which keeps its label and its width. The screen is the
  same screen, waiting. A busy control takes the press at once (no second press) and shows its
  indicator only once the wait passes about `400ms`; a wait that can be counted past a few
  seconds shows its progress.

## Errors

A section's error sits in the section, the page's at its top; the rest of the screen stays
usable.

A form that fails with errors in more than one field, or below the first screen, opens with a
summary at its top: what failed ("2 answers need fixing") and each error as a link to its field,
worded as under the field; focus moves to it. One error on a short form is the field's alone.

## Lists know their range

A list drawn at the count its sample happened to have looks finished and is not. Before drawing a
list or a table, say how many items it can really hold: none, the usual, and the most it reaches.
Take it from the code first (seed data, a total the API returns, a schema's limit; a page size
says how many come at once, not how many there are), then the brief, then what you know of the domain (a customer's contacts: none to a dozen; its orders:
thousands).

Every list that can be none, which is nearly every list, has its empty state written beside its
rows, in its place: a new record has none of them yet. One line in a small card ("No contacts yet",
and the action that adds one), never a "See all" or a pager on an empty list.

Then hold the most against the list's place. A side column's card, a dashboard widget or a popover
holds about three to five rows at rest; a main column, about a screen. A list whose most fits its
place is drawn whole with nothing added for its length: no pages, no "See all", no search, no
filter (a filter the list's job needs, such as by state, stays). Most lists on most screens are this. Add a way past what fits only to a list that can outgrow its place, and
pick it by the place and by where the whole list lives:

| Place | Past what fits |
| --- | --- |
| A side column or a record's section | The few that matter most, in the order that says which (the current, the most recent), then "See all 12" or "7 more" to the whole list |
| A dashboard widget or a popover | A fixed height, the top three to five, and a link at its foot to the list's own page |
| Inline items: tags, people, legend entries | The first few, then a "+5" chip that opens the rest |
| A choice list in a form | The likeliest few, then "Show all 15 plans" expanding in place |
| The screen's own list or table | Its count in the title; pages ("Page 1 of 14", Previous and Next) or a "Load more" only once it passes a page; search and filters once it passes a screenful |
| A day in a calendar | The first two or three, then "3 more" |

The whole list goes where it already lives: its own page, or a tab of the record, with search when
it reaches hundreds. A short one opens in a dialog or expands in place. The way there is a plain
link or a quiet text button in the product's voice, never a pager in a side card. The count beside
a title is the total, not the rows drawn.

Before you finish, look at the page with each list at its most, then with each empty: swap its
data for the look, find every list that runs its place long (a side column scrolling twice, a feed
pushing the rest below the fold), give it a way past what fits, and put the data back. The look is
yours; the page you hand over stays at its usual count.

## Controls show their states

Default, hover, pressed, focused, selected and disabled, through the component's own props where
it has them. Disabled is rare and says why; letting the user try and saying what is missing is
usually better.

## Success is quiet

The change shows where it was made. A toast is for what happened elsewhere, or for an undo; an
undo stays until it is dismissed.

## Check

| You see | Fix |
| --- | --- |
| Ten identical rows | Varied, realistic rows, and the list's edge |
| A list drawn at its sample's count, nothing for what it really reaches | Its range held against its place: the way past what fits, its empty state |
| Pages, search or "See all" on a list that stays small, or on an empty one | Drawn whole with nothing added |
| A button that loses its label or changes width while it works | A spinner inside it, label and width kept |
| A skeleton in shapes the content does not have | The loaded layout's shapes and sizes |
| An error that blocks the whole screen for one section | The error in its section, the rest usable |
| A disabled control with no reason | Say why, or enable it and say what is missing |
| A toast for a change visible where it was made | The change in place, no toast |
| An undo that times out before it can be read | Until dismissed |
