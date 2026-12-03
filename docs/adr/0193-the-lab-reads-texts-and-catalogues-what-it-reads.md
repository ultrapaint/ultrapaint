# ADR 0193: The lab reads texts as well as screens, and catalogues what it reads

Status: accepted, 2026-12-03. Follows 0057 (the evals' data is outside git) and 0068 (the skill
names no site and no person).

## Context

The design skill learnt from screens: sites, app screens and phone screens, read by a model one
at a time and counted (0082). Screens show what well-made interfaces look like; they cannot show
what happens across a flow, what an error says, or what testing found. Texts say that, and the
person chose to read them too.

Which screens had been read was known only from each study's `notes/` folder, and the folders
kept different layouts and state files. A new study could not ask which
screens no study had read, and a gap could not say which sources its rule came from.

## Decision

- **Three kinds of material, a folder each**, in the data directory: `screens/<source>/` (what
  was `corpus/`; `corpus` stays as a link for old scripts), `texts/<source>/` (pages as
  Markdown) and `books/<id>/` (chapters as Markdown). Nothing in them leaves the machine.
- **Each source has a class** in the catalog: `keep`, `notes` (only the lab's own notes are
  kept) or `out` (never read). Which class a source gets is the data directory's policy, not
  this repository's.
- **One catalog, `catalog.sqlite`** in the data directory (`pnpm evals catalog`), holds every
  source (kind, class, its names), every item (a site, a screen, a page, a chapter;
  its id is the studies' note name, `<source>__<key>`), every use of an item (a study or a round,
  and what for: read, reference, brief, held-out) and every claim a text study extracts, with
  the items it came from and the gap it became. "Fresh" means no use as `read` yet; it replaces
  telling read from unread by folder.
- **No source is named in the skill.** 0068 extends to texts: no book, article, site or author
  is named in `skills/ultrapaint/`, and the rules are written in the skill's own words. A gap
  cites a claim by its catalog id, never by the source's name. `pnpm evals catalog check-skill`
  fails when the skill holds a name the catalog lists for a source: a text's or book's title,
  its site and the names its `source.json` lists. A screen source's own title is left out unless
  listed, since the skill names the tools it builds with (a component library, a font service)
  for their conventions (0068).

## Consequences

- A text study runs as the screen studies do (read, count, deck, gaps, rounds); only claims the
  shipped skill's designs break become gaps, since the models already know most famous advice.
- The catalog is rebuilt from the folders and the studies' notes (`catalog scan`, `catalog
  backfill`), so losing it loses only what was recorded in it alone: claims and their status.
  The data directory is backed up nightly with `~/FRIDAY` since 2026-12-03.
- `DataDir.corpus` is `DataDir.screens`.
