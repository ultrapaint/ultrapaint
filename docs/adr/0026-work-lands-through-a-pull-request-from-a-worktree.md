# Work lands through a pull request from a worktree of its own

Threads sharing one checkout mixed each other's edits into their commits, and changes reached
`main` unseen. So every task runs in its own worktree and lands through a pull request.

## A task runs in its own worktree, beside a clone that stays on `main`

The clone at `~/Code/ultrapaint/ultrapaint` stays on `main` and is never edited. A task runs in a
worktree under `~/.t3/worktrees/ultrapaint/`, cut from `origin/main`, with its own `node_modules`,
`.ultrapaint/` and ports: `pnpm dev` takes the next free pair in 4600–4679 when its path's pair is
taken (`scripts/dev-ports.ts`).

## A change lands through a PR, rebase-merged once `check` passes

CI's `check` is a required, strict check on `main`, so two threads' work meets at the rebase and no
merged commit goes untested. A direct push to `main` is made only when the person asks.
