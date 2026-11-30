# ADR 0173: the design system is read a part at a time, and saved a part at a time

Status: accepted, 2026-11-30. Amends 0027 (the two tools carry the document, whole). Follows 0043
(what agents read, and the tools' budget), 0045 (token edits as `designSystem.edit`'s operations),
0028 and 0035 (the design holds the values, every theme's in the tokens file).

## Context

An agent that reads a real product's design system got more than its client takes. In 8 sessions
of one client project, 6 of 11 `read_design_system` calls returned 64,000 to 70,000 characters,
which Claude Code refused; the agents fell back to dumping the files and querying them with `jq`.
To change one line of DESIGN.md, an agent had to send the whole design system back through
`write_design_system`, and one such save dropped three keys from the top of DESIGN.md's front
matter (`version`, `name`, `description`). The design thread's prompt already carries DESIGN.md,
so most of each read repeated what the agent had (UP-238, from the usage logs of 26 Nov).

The editor already makes the two smaller changes for the person: `designSystem.edit` applies token
operations as one undo step, and `designSystem.setSection` writes one section of DESIGN.md.

## Decision

**`read_design_system` takes `part`, one string.** Without it, the answer is a summary: each part
on a line, named as `part` takes it, with how many tokens, styles or levels it holds; the text
styles and the elevation levels by name; DESIGN.md's `##` headings; the themes; the linter's
first 20 findings, every one under `findings`. It is the same in every thread, a design thread's included.

- **A part** is a token kind, named as `design-system.json` names it (`colors`, `typography`,
  `radius`…; `color` is taken for `colors`, as triage first wrote it), one of its groups (a colour
  group, `colors:Brand`; a list of an object, `typography:sizes`, `layout:breakpoints`),
  `textStyles`, `designMd`, one of its sections (`designMd:Colors`, by heading or by the format's
  name), or `findings`. Names are matched in any case. A part is answered as the keys of
  `design-system.json` it is, every token with its value in every theme
  (`services/mcp/design-system-parts.ts`). The kinds keep the file's names so that what an agent
  reads is what it writes back and what `edits` name.
- **A part past 40,000 characters** (`WHOLE_LIMIT`, the size past which a tree is given as its
  outline) is answered with its groups to ask for instead, never cut. A part without groups (one
  colour group, the radii) is given whole: only a group of some 300 tokens in three themes comes
  near the limit. DESIGN.md past it is given without its front matter, which mirrors the tokens
  and which a save fills in again, or, when its prose alone is past it, as its sections to ask
  for.
- **The summary past 10,000 characters**, a design system of hundreds of groups, names each
  part with how many groups it has, which the part names in its turn.
- A part there is not is refused with the parts there are.

**`write_design_system` saves the whole design system, or `edits`, and DESIGN.md, alone or
with either.** `designSystem` is optional; with it the tool works as before, which `/init` and
Define keep using. `edits` are `designSystem.edit`'s operations (`DesignSystemEdit`), typed as a
list of objects in the tool's schema and decoded in the handler, their shapes given by
`get_document_format` with kind "design-system" (its answer's `edits`). Both together are refused.
`edits`, `designMd` or the two are one undo step (`DesignSystemService.change`), DESIGN.md written
through the same validation as a whole save (`DesignMd.toWrite`).

**DESIGN.md is written whole, never a section at a time.** A section parameter would cost the
budget, DESIGN.md is small enough to send, and the size was the tokens'.

**A save keeps the front matter's keys the given text leaves out** (`withKeysOf`, design-md's
`write.ts`): the previous document's keys that the text has nowhere, as the previous document
writes them, the format's in its order and the authors' own after them. A key the text has keeps
the text's value. The mirrored groups stay the design system's (ADR 0027).

**The briefing** says the store is read as a summary, then a part at a time, and that what changed
is saved: DESIGN.md, edits to a few tokens, or the whole. An agent without the editor's MCP server
reads and writes the files as before.

**Budget.** `part`, `edits` and `designSystem` turning optional fit by cutting the two tools'
descriptions; the budget is not raised (ADR 0043).

Rejected: a section parameter on the write (budget, and the problem was never DESIGN.md's size);
a prefix or a list of token names on the read (a group within the one string narrows enough);
the summary leaving DESIGN.md out of a design thread only (one answer everywhere keeps the tool
the same for an agent outside the editor, ADR 0083).

## Consequences

- A read of a product of several hundred tokens is a few hundred characters, then a group at a
  time; no answer is cut by the client.
- A one-line change of DESIGN.md or one token's value is a small call, and one undo step in
  History, as the editor's own edits are.
- Tasks that read the design system to rewrite it whole (Sync's describe, Define) read it a part
  at a time and may save it with `edits`; they may still send it whole, and are told to do so
  only with every part read, since a whole save takes out what it leaves out.
- A save with `designMd` puts back a front-matter key the text leaves out, so a key is taken out
  by a person editing the file, not by an agent's save.
- ADR 0027's "`read_design_system` and `write_design_system` carry the document" holds; their
  shapes change as above.
