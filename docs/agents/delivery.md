# Delivery

Settings for [`/up-orchestrate`](../../.agents/skills/up-orchestrate/SKILL.md), whose
`## Settings` section defines **Ready signal** and **Orchestration**. **Found in passing** is
defined in [`/up`](../../.agents/skills/up/SKILL.md) `## Settings`.

## Ready signal

A board column: `Queued` on the Ultrapaint Board. Only a person drags a card there
([`issue-tracker.md`](./issue-tracker.md) `## Project board`).

## Orchestration

Parallel threads the coordinator starts: one T3 worktree thread per story with T3 Code's
`create_threads`, from `origin/main` ([`checkout.md`](./checkout.md)), **at most 3 at once**.

## Found in passing

**As you recommend**: the agent settles each finding under Found in passing as it recommends,
and the merge does not stop for them.
