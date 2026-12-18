# Auditing a repository's agent files

The steps for auditing every file an agent reads in one repository: the always-loaded `AGENTS.md` and `CLAUDE.md` at every depth, the project's own skills, `docs/agents`, and the docs they point to. Each step ends on its completion criterion. The rules the audit applies are [`SKILL.md`](SKILL.md) and [`MODELS.md`](MODELS.md); this file only orders the work.

The audit reports and proposes. It edits nothing until the owner accepts a finding, since a line that looks dead may guard a case only the owner remembers.

## 1. Read the policy first

Some repositories restrict what may be written or published about them: a private policy file, a leak check to run before a commit, names that must not appear in public text. Read the repository's root agent files and any policy they name before you quote a single line, and follow it through the report and every proposed edit.

**Done when** you can say what the policy forbids, or that the repository has none.

## 2. Inventory and the loading map

Run the scan from the repository root:

```sh
node <this skill's folder>/scripts/scan.mjs
```

It lists every agent file with its size, says whether Claude Code and Codex load it and when, and totals what loads every turn. The inventory includes every doc those files name, by a link or in a code span, and the docs those name in turn. It then lists candidates for the later steps:

- broken links and paths, with the one file a partial path can mean;
- bare file names that match one file, where the full path saves a search;
- paths outside the repository (`~/…`, `/etc/…`) that are not on this machine;
- scripts and Vite+ tasks that the package that runs them does not have, with the package that does;
- skills whose `name` differs from their folder or link;
- boosters and bare prohibitions. Skills installed from a pack or a lockfile are listed apart: their copies are overwritten on update, so a finding there goes to their source, not into this repository.

Then check the map by hand where the scan cannot see: a file reached only by a pointer in prose ("see the deploy notes"), a rule in a tool's own config (`.cursor/rules`, `.github/copilot-instructions.md`), a `CLAUDE.md` symlinked to a file outside the repository.

**Done when** every agent file is on the list with who loads it, and every file no agent loads is marked as a finding: its rules bind nothing.

## 3. Check the facts

Every path, command, script, anchor, skill and setting a file names must exist. The scan's candidates are where to start, not the whole list: it reads only code spans and links. Read each candidate in place, since a placeholder (`products/PRODUCT/`) or a generated folder (`dist/`) is not a finding. A path outside the repository may exist on another machine: ask the owner, or say in the doc where it lives. Then read each file for the claims the scan cannot test: "the CI runs X", "the staging environment", "use the helper in Y". Look each one up.

**Done when** every named thing has been looked up, and each one that does not resolve is a finding quoting the line and what you found instead.

## 4. Trace where the doubtful lines came from

For a line that looks stale, accreted or out of place, run `git log -L<line>,<line>:<file>` or `git blame` and read the commit. Rules added one incident at a time, wording left from a migration, and text copied from another project (an `upstream:` marker, a vendored skill) each call for a different fix: merge the incidents into one rule, delete the migration line, or fix it upstream.

**Done when** every line you will report as stale or accreted carries the commit that added it.

## 5. Scan for the patterns

Read each file against [`SKILL.md`](SKILL.md) (pointers, the information hierarchy, completion criteria, leading words, negation, pruning) and then [`MODELS.md`](MODELS.md) (what current models over-apply, the lines worth adding). The scan's boosters and prohibitions are candidates; read each in context. Where Claude Code's `/doctor prompt-audit` is available, run it and fold its findings in, citing it.

**Done when** every inventoried file has been read in full, and every finding names the rule it breaks.

## 6. Find the contradictions

Two lines that cannot both hold, in one file or across files: two merge strategies, a rule and its exception stated in different places with different scopes, a skill and an `AGENTS.md` giving different commands for the same job. Duplication counts too, since two copies drift into a contradiction. List both lines; which one is right is the owner's decision, not yours.

**Done when** every rule that appears in more than one place has been compared with its other copies.

## 7. Report, then propose

Rank the findings: wrong facts and contradictions first, since they send an agent the wrong way; then files that never load; then size, wording and pruning. Each finding gives:

- `file:line` and the quoted line;
- the rule it breaks, from `SKILL.md`, `MODELS.md` or the facts;
- why it matters, in one sentence;
- your confidence, and what would settle it if you are unsure;
- the action: delete, reword, move, merge, or encode as a check ([Encode the lesson](SKILL.md#encode-the-lesson)).

Then give the proposed diff. Apply only the findings the owner accepts, one pull request per theme, and run the repository's evals for any skill you change where it has them.

**Done when** every finding has been accepted or rejected by the owner, and every accepted one is applied or filed.
