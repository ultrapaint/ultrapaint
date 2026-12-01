# ADR 0030: Designs are linked to the code that implements them

Status: accepted, 2026-10-25. Amends 0013 (a design thread's sandbox), 0014 (one more tool, and
the server's instructions), 0015 (`/implement`), 0019 (page states beside variants) and 0021
(links name states). Plan: `docs/plans/done/PLAN-design-source.md`.

> Amended 2026-10-25 (second round): bindings follow a page moved to another canvas, and a
> copy starts without one; pages built already are brought in in bulk; components have behaviour
> notes; `handoff` also exports and imports tokens (0028).

> Amended by [0041](0041-system-and-app-components.md), 2026-10-29: a component is bound as
> `component:<Name>`, its design as implemented kept in `_implemented/components/`, and its
> behaviour notes are in its file.

> Amended by [0115](0115-a-design-is-brought-up-to-date-from-its-code.md), 2026-11-23: a page
> whose code changed, or not linked yet, can be brought up to date from its code by an agent the
> person sends (`/update-from-code`); reading code back into a design, and looking at the running
> app to do it, are allowed for that task. *Code changed* is still never acted on by itself.

> Amended by [0118](0118-every-thread-writes-the-repository.md), 2026-11-23: every thread's agent
> writes the repository, a design thread's too; the purpose decides the briefing and the review,
> and `/implement` in a running design thread runs the task.

> Amended 2026-11-30 (UP-234): `handoff`'s `list` gives every design, those marked ready,
> implemented or changed first and the drafts after them, under their canvas where the project
> has several, and ends with how to read one; `read` takes the page's canvas with its target.
> `list_comments` without a canvas lists every canvas's comments, each with its canvas. Ready
> still means what it meant: only the person marks it.

> Amended 2026-11-30 (UP-235): `note`'s flag that the code moved away from the design is a plain
> comment on the node (`plain`), not a behaviour note, which the next `/implement` would carry as
> a requirement; a component takes none. The Implement task lists a page's open comments beside
> its behaviour notes, asks for a reply to each the build answers and for that flag on each node
> where the build departs, and says that marking, notes and replies write only Ultrapaint's own
> files (0087), which they do even when those files are kept out of the repository's commits.

> Amended by [0183](0183-a-page-no-code-draws-is-kept-as-an-exploration.md), 2026-12-01: a page
> an agent judged no code draws is kept as an `exploration` (a fifth status, recorded by
> `handoff`'s `mark` with `files: []`), dropping its link; Mark ready, Mark implemented or *Mark
> not an exploration* clear it, and `list` gives explorations after the drafts.

## Context

`/implement` put a page's whole tree in a prompt and kept nothing: the next change to the design
started again from nothing, a change to the code was never seen, and a request about behaviour
("only admins can delete") made while designing went into a chat that could not act on it, or
acted on the application's code from a thread that was meant to design.

The tool will not run the application: no mocks, no data, no login, no reading code back into
designs. What it keeps is the link.

## Decision

**A binding says what implements a design.** `implementation.json` in the designs directory has,
per page (by its id) and per component spec:

- `ready`: the design is ready to be implemented;
- `files`: the repository files that implement it;
- `design`: the hash of the design as it was implemented, its behaviour notes included;
- `code`: each file's hash then;
- `at`: when.

The design as it was implemented is kept beside it, in `_implemented/`, so the next
implementation is told what changed. Both are committed.

**The status follows.** No binding: draft, or ready once marked. Bound: implemented while both
hashes hold, *design changed* when the design's moved, *code changed* when a file's did; both can
hold. Code that changed is only a flag: the tool does not redraw the design from it.

**`/implement` is incremental.** For a bound design the task carries the node diff since it was
implemented (`diffTrees`: added, removed, moved, changed fields), the open behaviour notes, the
page's states and links, and the files that implement it; then the whole design. It ends by
marking the design implemented with the files it wrote, through `handoff`.

**Behaviour is written down, not drawn.** A comment can be a behaviour note (`kind:
"behaviour"`): pinned to a node, shown apart from discussion, never executed or mocked. A design
thread asked for behaviour writes one; `/implement` carries them. A component's notes are kept in
its spec (0029), since a component has no page to pin them on.

**States are pages.** `orders@empty.page.json` is the orders page in its empty state when `empty`
is in the canvas's `states`; a variant (0019) is a prototype-wide alternative, a state belongs
to one page. A link can name a state's file, so a button can open the dialog state.

**A thread has a purpose.** `design`, the default, may write the designs directory only: its
sandbox makes the rest of the repository read-only, and the editor refuses its ACP file writes
outside it. `implement` writes the repository. `/implement` starts an implement thread. Where
there is no sandbox, only the ACP check and the briefing hold, and the thread says so.

**External agents pull from the same link.** One MCP tool, `handoff`: `list` (what is ready or
changed), `read` (a design's implementation task, as `/implement` writes it), `mark` (implemented,
with its files; refused while tokens the design uses wait for the code, 0028), `note` (a
behaviour note on a page's node or a component's spec, or a flag that the code moved away from
the design), `export` and `import` (token values between the design and the code, 0028). The
server's MCP `instructions` say when to use it; an agent outside the editor gets them when it
connects.

**A binding is the design's, wherever the design goes.** A page renamed, or moved to another
canvas, takes its binding and its snapshot to its new id; a page deleted, alone or with its
canvas, takes them away, and undo brings them back. A copy, of a page or of a canvas, is a new
design: it starts as a draft, its states with it, while the original keeps its binding.

**A project built already is brought in, not implemented again.** Several pages, or a canvas,
are marked ready in one undo step. `/implement --adopt [canvas | page…]` has an agent find the
files that already draw each page not linked yet and mark them through `handoff`, changing no
code; it runs in a design thread, since it writes nothing but the link.

## Consequences

- The Pages panel shows each page's status; the inspector shows the binding, what changed, and
  marks a page ready or implemented (the Code tab since 0102).
- Deleting, renaming or moving a page to another canvas moves its binding and snapshot with it.
- The tool budget of 0022 holds: `handoff` fits because descriptions elsewhere were cut, and its
  `export`/`import` (with a `tokens` parameter) fit by cutting more: 15,921 characters of 16,000.
- Behaviour notes are comments: the comment tools and the Comments panel see them, with their
  kind.
