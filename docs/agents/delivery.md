# Delivery

Settings for [`/up-orchestrate`](../../.agents/skills/up-orchestrate/SKILL.md) and the other
`up-*` skills that deliver a story. The `## Settings` section of each skill that reads one
defines it, and [`/up`](../../.agents/skills/up/SKILL.md) `## Settings` defines one that several
skills share, such as **Found in passing**.

## Ready signal

A board column: `Queued` on the Ultrapaint Board. Only a person drags a card there
([`issue-tracker.md`](./issue-tracker.md) `## Project board`).

## Orchestration

Parallel threads the coordinator starts: one T3 worktree thread per story with T3 Code's
`create_threads`, from `origin/main` ([`checkout.md`](./checkout.md)). The most at once is the
number given in the prompt of each beat, since it depends on the machine and the quota the person
has: they give it when they start `/up-orchestrate`, and a scheduled beat's prompt carries it, as a
beat carries nothing to the next. Without one, **1**.

## Found in passing

As you recommend.
