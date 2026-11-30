# ADR 0167: an agent reads and changes a variation not in use by its name

Status: accepted, 2026-11-30. Amends 0098 (the tools work on a page as its variations in use draw
it; stage D's refusal of a variant's link or file). Follows 0018 (a reference is taken wherever a
page or a node is), 0083 (one way for every agent) and 0043 (the tools' budget).

## Context

A designer asks an agent for a change across a page and its variations: a wider column, a
reworded heading. The tools reached a page only as its variations in use draw it, and a link or
a reference naming another variation was refused, "the person puts it in use to change that one"
(ADR 0098, stage D). So agents went around the tools: in one client project they changed the
other variations' texts with `sed` and Python, writing `<page>.variations.json` past validation
and the editor's undo (UP-231, from the usage logs of 26 Nov). The same wall stopped an agent
revising a take it made in an earlier turn, since a working copy does not outlive its turn and the
take is then a variation not in use.

The refusal existed only because the tools could not reach a variation's tree: taking the
reference as the page would have changed another variation than the one it names. The variation
named being the one changed keeps that reason.

## Decision

**`read_page` and `apply_operations` take `variation`**, a variation's name or id. The tools work
on that variation's tree in its set, the one in use left in use.

- **Naming.** A name is looked up among the sets of the document `route` names: a page, the nodes
  beside the pages, an app component's tree. When two things have a variation of that name, the
  call is refused naming both, and `<node id>/<name>` picks one. A name the document has not got
  is refused with the variations it has, the one in use marked. The variation in use named is the
  document itself, at its thing.
- **A link or a reference** that names a page variant from before ADR 0098, a link's `variant=bold`
  or a reference to its file (`home@bold.page.json#c_1`), is read as that variation of its page's
  root (`pageVariantId`), by `read_page` and `apply_operations`. The other tools, which draw or
  show the page as its variations in use draw it, refuse it naming these two.
- **Reading.** `read_page` answers the variation's tree, its thing's id at its root, as it answers
  a node, with a hash of that tree (`variationHash`). `match` searches pages as their variations in
  use draw them, and takes no `variation`.
- **Changing.** `apply_operations` runs in one step of the designs' one write path
  (`VariationsService.edit`, through `DocumentService.apply`), so it is one undo step and the
  editor redraws the variation from its file's change. The operations apply to the document drawn
  with the variation in its thing's place (`ApplyStep.applyTo`), so new ids are the document's
  and an inserted id it already has is renamed; `parent: null` is the thing. The document drawn
  so is checked as an edit of the document is, and nothing but the variations file is written.
  An operation naming a node of the document outside the variation's tree, one taking the thing
  out, and an `expectedHash` the variation no longer has are refused.
- **A take is a variation.** Revising a take made in an earlier turn goes through this path; a
  round's working copies keep theirs while it runs.
- **Budget.** One optional field on two tools and a few words in their descriptions, paid for by
  cutting their own texts: the tools take fewer characters than before (ADR 0043).
- **Design files.** The rule an agent with the tools reads (UP-232) names `*.variations.json`
  among the files it never writes.

Rejected: keep refusing and have the agent `ask_user` the person to put each variation in use in
turn (the person switches variations so that an agent can edit, and what is in use churns); a
mode applying one edit to every variation alike (an agent loops over the variations it means,
and a mode spends budget on one case).

## Consequences

- A change across a page and its variations is a call per variation, each undoable, none written
  by script.
- `get_screenshot` of a variation not in use is not given: the designer sees it laid out beside
  the page. A later story if agents need the picture.
- A variation's thing drawn only inside another variation not in use is refused: that one is put
  in use first.
