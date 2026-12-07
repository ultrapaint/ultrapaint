# The designs' history is Ultrapaint's own, and git stands apart

The designs' history is Ultrapaint's record, in its own snapshot store, for every project, git or
not; git is shown only in a repository and written only by the person's Commit.

## The history is a list of points that are never let go of

`History` (the store's `history` namespace) records a point after the person's edits (closed
`EDITS_IDLE` after the last, `EDITS_STRETCH` after the first, and always before anything else
writes), after an agent's turn (with its agent, model and thread), after files changed from
outside, and after a restore. The person's edits are never folded into a turn: losing them is the
worst a history can do. A restore closes the open edits first and deletes nothing. A version is a
point the person named. Nothing is pruned and there is no setting for it; a file unchanged between
points is kept once. Two agents' turns at once make one point.

Rejected: git's stash, which ignores the untracked files new designs usually are, and a history in
commits, which fills the person's log with the tool's points.

## Git is written only by the person's Commit

Nothing commits on its own, saving a version included. The Git tab, shown only in a repository,
ticks Ultrapaint's files (the designs directory and `DESIGN.md`, which the editor writes) and folds
the product's other files unticked, so a commit takes only files in view.
