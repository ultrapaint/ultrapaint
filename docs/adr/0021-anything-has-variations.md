# Anything on the canvas has variations, one in use

A variation is another way to draw something, kept with it: a page, a container, a component's
main tree, a text or an image. One concept covers every kind of thing, page variants included,
and is made, chosen and stored one way, so the editor gains no view, bar or task beyond it.

## One variation is in use, and deleting one never changes the thing

Of a thing's variations one is in use: the one its page, the presentation, the agents and the code
see. The thing as it was before any variation is the first, **Original**. Each variation keeps its
own edits, and an edit lands on the one in use. Using one copies it over the thing; deleting one,
even the one in use, leaves the thing as it is drawn, with none in use until another is used. So
three takes made, one chosen and all deleted leave the thing as the chosen one drew it.

"Variant" means only a component's member (`kind=outline`), and a page's states are not variations.

## Page variants are folded into variations

A page variant (`pricing@bold.page.json`) is the variation **Bold** of its page's root; old
variant files are converted once when the server first reads their canvas (not before a folder's
settings are first saved, ADR 0007). The presentation shows each page's variation in use, so it has
no variant switch, the editor's URL no `&variant=`, and the router one page per route. To present
Bold, the person puts Bold in use. A link's `variant=bold`, or a node reference to a variant's
file, opens the page with its variations laid out and Bold in the preview; how an agent's tools
reach a variation not in use is ADR 0003.

## Variations are kept in one file beside their page

A page's variations, of its root and of anything in it, are one designs file beside it
(`notes.variations.json` beside `notes.page.json`), shared through git; a component's sit beside
its file, and a node beside the pages keeps its in `canvas.variations.json`. The file is written
through the designs' one write path, so its changes are undo steps and history points, and it is
renamed, moved and deleted with its page.

## One agent makes a round, in working copies, with its directions planned first

Variations are made from places that exist: Ask an agent's popover (a count of 2 to 4, also opened
by Make variations…), a design chat asked for takes in words, or the inspector's +, which copies
the one in use by hand. The popover starts
a `Variations` task in a new chat in front (a Fresh round's Make more in the round's own chat), a
listed prompt site (ADR 0002). One agent makes every
take, each in a working copy the page list, the layout and the history never read, so the turn's
history point holds only what was handed in. No MCP tool is added, and the review loop never runs
on a Variations turn.

Before the first take the agent writes one direction per take and names each take after it:
designs given planned directions differ more than one design refined. A chat per take waits until
planned takes are seen still to look alike.

## A round starts from this design, a different layout, or a fresh start

A design in view gets copied, and an instruction not to copy it does not stop that; a picture
pulls hardest. So a round has a distance (`distance`: `this`, `different`, `fresh`), offered as
Start from on pages, containers and instances (a text's or an image's takes are of this design):

- **This design**: each take is a copy changed in place.
- **Different**: a copy too, but each must change the layout and what leads it.
- **Fresh**: each take starts empty and is drawn from the **content brief**, the thing as words
  the server writes from its tree (texts in reading order, images by asset and alt, components'
  word props, links, states) plus one line on today's layout, named as what to avoid.

A Fresh round runs in a new chat that has never seen the original: its working copy holds the
node's id, type and size alone (an instance becomes a column, its component being today's design
too), and `read_page`, `get_screenshot` (its `at` too) and `handoff`'s `read` and `check` refuse the original
page to that chat for as long as it lives; where the original is a state, `read` of its page
leaves that state out. A picture the person attaches is theirs to give, and so is the task of an
`/implement` they send. The agent can still open the file, or the picture and brief kept beside it, from its shell; that is accepted, the task forbidding it. Fresh also has
`keep`: `system` (the default) or `brand`, which frees spacing, radius and density and leaves
values outside the system for the checks to name. `/variations` reads both as `start=` and
`keep=` words; a round keeps them, and each take its round's in the set (none at This design),
so Try again and Make more go on at the same distance, a Fresh round's in its own chat once the
editor saw it. Ask an agent offers Start from, and Keep at Fresh, beside the
count for one page, container or instance, remembered in the browser as the count is.

A design chat's agent starts a round itself when the prompt asks for takes (variations, options,
versions, other layouts, a fresh start) of a page, container or instance: asking for takes is
asking it to start a chat (ADR 0002). It starts one new chat with `chats` and sends it
`/variations`, one round for each thing asked for, and reads the rest from the words: the count
asked for, at most 4, else 3; `start=different` for another layout or a new structure,
`start=fresh` for a start from scratch or without today's design, with `keep=brand` when only the
brand should stay, and this design otherwise. Its reply names the chat, which its turn lists with
Open. A chat another chat started starts none, a round's own chat among them: asked there for
takes of something else, its agent points to Make more…. A prompt that asks for no takes is worked
on with the design system, as ever. The composer has no Start from: the words already say what a
setting would.

## Variations are chosen beside their page, and choosing writes only on Use this

There is one way to choose, for every kind of thing: the canvas lays the variations out beside the
thing's page, or the component's board, drawn in its theme, straight on the canvas background (a
part of a page, or a component's main tree, on the theme's paper where the theme or the editor is
dark, ADR 0011), with the rest of the canvas faded under a scrim in the canvas's own colour. The
thing in its page is the **variation preview**; a click shows a variation there, outlined dashed
while not in use, and writes nothing. **Use this** puts the preview in use as one undo step; a
preview mixing parts of several variations (Use in preview, Add to preview, keeping each node id in
one place) joins the set as a variation of its own. Escape, selecting, or a press on the scrim
closes the variations, keeping the one in use.

While they are open, every frame that crowds their room (`besideRoom`) is drawn right, past it, by
one distance, those beyond moving with it (`roomFor`). Nothing is written: the store's `room`
moves frames only as drawn (`asideBy`), and closing puts them back, since moving pages the person
placed for a choice still open is not the choice's to make. Hit tests and drags still read the
saved frames.

## A new frame goes beside the page the work is about, and its row makes room

A thread's turn has a **source page**: the page its agent last read or edited, else the page the
prompt's selection is on (the server's `SourcePages`; for an agent outside the editor, the
editor's selection at the call). `create_page` puts a new page at the source's size right after it
and its states on their row, several in call order; a copy goes right after its page (`anchorOf`,
`placeBeside`). A state goes at its page's row end (`placeAtRowEnd`). No tool changed for this:
the MCP budget is full.

Unlike variations, this writes: the frames sharing height with the anchor from its right edge
slide right by one distance (`roomFor`) in the same undo step, other rows staying put; if anything
would still overlap, nothing slides and the new frame goes past everything. `set_frame` growing a
frame over its row slides the row the same way (`roomForGrown`), refusing a slide onto a frame the
call names. The cost, accepted because a frame far away or over another costs more: pages the
person placed move right, and nothing ever packs a row back left.
