# Current models

Checked 2026-12-16 against Claude Opus 5.5, Claude Fable 5.2 and Codex, from Anthropic's prompting guidance and Claude Code's memory docs. This is the one file here that dates: re-check it when the model or the agent you write for changes, and change the date.

## Contents

- [What current models over-apply](#what-current-models-over-apply)
- [Lines worth adding](#lines-worth-adding)
- [Who loads what](#who-loads-what)
- [Tools that overlap](#tools-that-overlap)

## What current models over-apply

Current models follow instructions closely, so wording written to push an older, more distractible model now pushes too hard. Each of these is a finding in an audit:

- **Boosters**: _CRITICAL_, _IMPORTANT_, _MUST_, capitals, _relentless_, _extremely_, _always_. The model applies the rule to everything near it. Say it once, plainly, with the reason.
- **An unscoped _never_**: "never run the tests" when the case was "never run the full suite on a draft". Scope it to the case, and give the reason.
- **A standing subagent mandate**: "use subagents for every search". It fires on work that needed none, and each subagent costs a fresh context. Name the case instead: independent work to run in parallel, or a read that must not be anchored on the main thread's.
- **Generic verification**: "double-check your work", "make sure it is correct". Name the check: the command to run, the case to try, the file to read back.
- **A numeric cap on judgement**: "under 400 words", "at most 3 findings". The model cuts real content to fit. Cap only what is truly fixed (a title's length, a field's size).
- **Depth asked for in prose**: "think hard", "be thorough". Depth is the effort setting, not a sentence. Raise the effort, or raise the completion criterion's demand.

One exception: a list of the default looks to avoid in frontend work (the stock gradient, the centred hero, the card grid) still helps. Without one, a model falls back on the same look every time. Keep those lists, and pair each with the look to aim for.

## Lines worth adding

Current models act well on a goal and a reason. A few short lines change their defaults where the default is wrong for the project:

- **Finishing work**: "Finish the task you were given before you stop: a half-done change with a summary is worse than either the whole change or none."
- **Progress updates**: "On long work, say in one line what you are doing at each step that changes direction."
- **The final report**: "End with what changed, what you checked and how, and what you did not do. Say plainly when something failed."
- **Ownership**: "You own the code around the task: when a second copy, a stale caller or a missing test sits in the way, fix it in the same change." Or the opposite, when the project wants the agent to stay inside its lines. Say which.

## Who loads what

A line in a file no agent loads is not a rule. Before you edit a file, check that it loads where you think.

**Claude Code** (from v2.1.277):

- Reads `CLAUDE.md` and `CLAUDE.local.md` from the working directory and every folder above it, every turn.
- Reads `AGENTS.md` only when no `CLAUDE.md` or `CLAUDE.local.md` sits in the working directory or above it. A repository with a root `CLAUDE.md` has every `AGENTS.md` skipped, unless the `CLAUDE.md` imports it (`@AGENTS.md`) or is a symlink to it.
- Loads a file in a subfolder only when the agent reads a file in that folder. A rule there does not bind work elsewhere.
- Loads every `@import` every turn, the same as the file that imports it. An import moves text out of the file, not out of context.
- Loads a skill's description every turn and its body only when the skill fires.

**Codex** reads `AGENTS.md` (or `AGENTS.override.md` in its place) in each folder from the repository root down to the working directory, joined in that order, up to a size cap (32 KiB by default). A long root file crowds out the nested ones.

**Other agents** mostly read `AGENTS.md` at the root. Check the agent's own docs before you count on more.

## Tools that overlap

Claude Code ships `/doctor prompt-audit`, which scans prompts and agent files for patterns written for older models. Where it is available, run it in an audit and fold its findings into the report, citing it as the source. A project with `disableBundledSkills` set does not have it.
