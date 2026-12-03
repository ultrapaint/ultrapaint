# ADR 0199: The lab says what it read of each item, queues its jobs, and shows both on a board

Status: accepted, 2026-12-03. Extends 0193 (the catalog). Follows 0057 (the evals' data is
outside git), 0074 (nothing prompts an agent on its own) and 0112 (`.work/` is scratch).

## Context

The catalog (0193) knew which items a study had read, not what it read of them. A study that
reads one thing (the surfaces of a screen, how many text colours it has) could not ask which
screens no study had read that of: every screen the phone study had looked at counted as read.
The studies' notes also said what each item is (the source's own tags, the kind of screen, its
theme) and nothing kept it where a query could reach it.

What the lab spends quota on next lived in threads: a round planned for after the weekly reset, a
source to read until a share of the quota is left. A round running for hours was visible only as
a systemd unit and a folder filling up. The person had no one place to see what runs, how far it
is, what is next, and how much of each source is still unread.

## Decision

- **An aspect is what a study read of an item**: a top-level part of its note (`color`,
  `surfaces`, `type`, the phone study's `tabBar`), and a **field** is a part of one
  (`color.mutedText`, `type.sizes`). They are named the same whatever the study called them
  (`typography` is `type`, `content` is `words`); what only says how a note was made (its model,
  its capture, its pictures) is neither. The catalog keeps, per item, the aspects each study's
  note on it held (`item_aspects`), and, per study, every field its notes held (`study_fields`):
  a field is per study, as a note per item per field would be millions of rows for little more.
  `catalog backfill` reads them from the notes and replaces what a study held before.
  `catalog fresh --aspect <aspect|field>` lists the items no study read it of (a field: no study
  read the aspect of the item and held the field), and `catalog aspects` counts, per source, the
  items read for each.
- **A capture's own files are reads too**: what a capture wrote beside its pictures says what it
  read of each item, a site's `motion.json` (`motion`, tagged `motion:animated` or `still`, the
  library it moves with, `reducedMotion:respected`) and an app's `catalog.json` (each screen's
  `description` and `flow`, the app's fonts as `type` when its `tokens.json` is there, its own
  tags and `category:`). They are uses of purpose `capture`, by the studies `captures/motion` and
  `captures/apps`: they count in what was read of each aspect, not in the backlog of items no
  study has read.
- **A tag is what a note says an item is**: the source's own tags as the study kept them
  (`category:clean`), and the kinds a study sorted it into (`screenKind:settings`,
  `domain:finance`, `theme:dark`, `platform:ios`), each with the study that gave it
  (`item_tags`). Free text (a genre in the model's words) is not a tag. `catalog fresh --tag`
  narrows to items with one, and `catalog item <id>` shows an item's reads, what each read and
  its tags.
- **The lab's queue holds its jobs**, in the catalog's file (`jobs`, `job-queue.ts`): a `read`
  (a study reading items, with its source and aspects), a `round`, or `other`; each with a
  priority, the quota points it is expected to take and took, how many it has to do, and a note.
  `pnpm evals queue add | set | list`. The queue also keeps the person's **stop**, the share of
  the week's quota the lab may use (`queue stop <percent>`). Only a person or the agent they
  asked queues a job; the queue starts nothing (0074).
- **A job is followed, not told**: a job runs as the systemd unit it names (`lab-<id>`, as long
  jobs already do), and the queue sees the unit start and end; its progress is counted in its
  folder (a round's judged runs in `runs/<id>`, a study's notes in `studies/<id>/notes`). A
  unit that ends at its count is done, earlier is stopped (the guard's quota stop, or a failure);
  a stopped round started again runs again. A queued or stopped job whose count grew while its
  unit was never seen ran between two looks, and ends the same way. Any other job whose unit was
  never seen changes only by hand. A `read` job that ends is read into the catalog at once.
- **The board shows it all on one page**: the week's Claude quota against the person's stop (read
  as the guard reads it, with their own sign-in), what runs and how far, what is queued next, what
  ended, the unread backlog of each source, what was read of each source by aspect, and the gaps
  in a round and waiting for one. `pnpm evals board` writes `reports/board.html`; `--publish`
  shows it as one page in the person's HQ through their MCP hub, changed in place when anything
  on it changed, and at least every half hour so its time says the timer still runs. A page
  deleted in HQ is made again; any other failure of HQ's is reported, not worked around. A systemd user timer (`evals/systemd/ultrapaint-board.timer`) runs it every two
  minutes, so the page follows a round as it goes.

## Consequences

- Rebuilding the catalog (`scan`, `backfill`) restores reads, aspects and tags; the queue lives
  in the catalog alone, like claims. The data directory is backed up nightly (0193).
- A new study names its notes `<source>__<key>` and puts what it read at the top of each note,
  one key per aspect: that is all it takes for the catalog to know what it read.
- The board's timer only polls: a unit that starts and ends between two looks is seen by its
  count alone, and a job with no folder to count is then left to `queue set`.
- The board reaches HQ only on this machine, through the hub's own token asked of
  `mcp-hub token` each time; without the hub, `board` still writes the file.
- A study's notes named for no catalog item (the pattern studies' pictures, named by hash) are
  counted, not kept, as before.
