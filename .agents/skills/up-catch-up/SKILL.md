---
name: up-catch-up
description: Catches the user up on an old thread — where its work stands against the live PR and the default branch — then clears it out when the work is merged or no longer needed, or brings it up to date and says what is left. Use when asked to catch up, or whether anything is left before a thread is settled.
metadata:
  pack: epicparty/skills
  version: 0.2.0
---

# Catch up

<!-- upstream: t3dotgg/tstack https://github.com/t3dotgg/tstack/blob/b4260d8/skills/catch-up/SKILL.md -->

A thread left alone goes stale twice: the default branch moves under its work, and the user forgets where it stood. Catch-up gets them back in with one read, or clears the thread out when its work is done or no longer needed.

**It never merges.** Finishing the work is the user's next step, and the summary names it. Asking for a catch-up authorizes everything else here: rebasing this thread's branch and pushing it with a pinned lease, closing the PRs and issues this thread opened, one comment on a teammate's PR, cleaning up what this thread started, and settling the thread. A **teammate's** PR or issue — one this thread did not open — is read, never closed or edited.

## 1. Find the thread's work

Read what the thread worked on, then read each thing live, because the thread's memory of it is as old as the thread:

- **The branch and the checkout** — the current branch, `git status`, and the checkout's kind in the **Checkout** setting (`/up` `## Settings`).
- **The PRs and issues** — the ones the harness links to this thread where it does (T3 Code's `list_thread_pull_requests` and `list_thread_issues`), else the branch's PRs (`gh pr list --head <branch> --state all`) and the issue each one closes or the branch names (`/up`'s [`GIT.md`](../up/GIT.md) `## Naming an issue, a PR and a branch`). Note which ones this thread opened.
- **Their live state** — `git fetch origin`, then each PR's state, head SHA, checks on that head, review decision, unresolved threads, its open questions and **Found in passing**, and each issue's state and latest comments.
- **What the thread started** — dev servers, watchers, tunnels, previews, temporary databases and branches, each with the handle the thread recorded for it: a task id, a PID, a name.

Done when you can name the branch, each PR and issue with its live state and whether this thread opened it, and each thing the thread started — or say the thread has none of them.

## 2. Is the work still needed?

Judge it against the live tracker and `origin/<default>`, not the thread's memory:

- Did our PR already merge, or close?
- Does the problem still exist on the default branch — or was it fixed, removed, or made moot by newer code?
- Is a teammate further along — a merged fix, or an open PR that covers the same work and is further along?

Take the first verdict that holds:

| Verdict | When | Then |
| --- | --- | --- |
| **Merged** | Our PR merged | [§ 3A](#3a-merged--follow-it-home) |
| **Drop** | The evidence is clear: the problem is gone from the default branch, or a teammate's merged fix or further-along PR covers it, or our PR was closed and nothing since asks for it back | [§ 3B](#3b-drop--close-clean-up-settle) |
| **Continue** | The work is still needed, or dropping it is a judgement call | [§ 3C](#3c-continue--bring-it-up-to-date-and-summarize) |

Drop on evidence you can link: the commit or PR that fixed it, the path that no longer exists. Whether the work is still worth doing is the user's call: a Continue whose summary recommends dropping it, and why.

Done when the verdict is named with the evidence that chose it.

## 3A. Merged — follow it home

Run [`/up-ship`](../up-ship/SKILL.md) from § 2: confirm the deploy, then § 3's clean slate — the issue and the board, the **Your turn** items, the checkout's cleanup, and the thread settled. Stop what the thread started first, as in § 3B step 3. Then report in `/up-ship` § 4's shape.

## 3B. Drop — close, clean up, settle

1. **Close** this thread's open PRs, and the issues it opened that the evidence makes moot, each with one line saying why and linking the evidence. Closing ours in favour of a teammate's **open** PR leaves the issue both serve open, for their PR to close. An issue this thread did not open stays open, and the report names it.
2. **Notify** — closed in favour of a teammate's open PR: post one comment on theirs, opening with the line `**Closed ours in favour of this PR**`, then a link to ours, and asking them to tell the user directly if theirs will not merge.
3. **Clean up** — stop each thing the thread started, by the handle it recorded: a task id, a PID once its command line matches what the thread ran, a database or branch by name. Never by port, process name or pattern: those reach things another session runs. Where the harness watches the PR (T3 Code's `watch_pull_request`), unwatch it. Then the checkout's cleanup, by its kind in the **Checkout** setting, as in [`/up-ship` § 3](../up-ship/SKILL.md#3-back-to-a-clean-slate) — except that the branch is unmerged by design, so once its PR is closed `git branch -D` is the correct delete. Shared data, a resource with no recorded handle, and uncommitted work you did not write stay as they are, and the report names each one.
4. **Settle** — once every close and every comment succeeded, settle the thread with the harness's tool (T3 Code's `t3_thread_organize`, settling it) as your last call, then post the report. Any one that failed leaves the thread unsettled, and the report names the blocker.

Done when every PR and issue named in step 1 is closed or named in the report, everything the thread started is stopped or named, and the thread is settled — or the blocker is named.

## 3C. Continue — bring it up to date and summarize

1. **Check that it still fits.** Read what landed on the default branch since the branch left it (`git log <merge-base>..origin/<default>`), for changes to what the branch touches or calls: an API, a type or a schema that changed, a path moved or deleted, an invariant added, the same problem solved another way. A clean rebase proves only that the text merges, never that the design still fits.
2. **Bring it up to date**, on a clean tree only. Where the design still fits, rebase onto `origin/<default>` per `GIT.md` `## Catching up with the default branch`, recording the old head first. Check each commit kept its intent with `git range-diff <old-base>..<old-head> origin/<default>..HEAD`, run the checks for what the branch touches — `/up-implement`'s **Scoped check** where it is set — and push with the lease pinned to the old head. A branch never pushed stays local. Where the design no longer fits, push nothing: the smallest rewrite that would fit is the next step. Where the tree holds uncommitted work, rebase nothing, and name the files: committing them is the user's call.
3. **Summarize**, and leave the thread unsettled. Plain words the user can read in fifteen seconds — no commit log, no diff play-by-play:
   - **What this is** — one sentence: the problem, and why it still matters.
   - **Where it's at** — the PR and the issue as links, what is built, whether it was rebased or needs a rewrite, and the live checks and reviews on the head.
   - **What's left** — one to three bullets: the real blockers, or the work remaining.
   - **Next step** — one action or one decision, your recommendation first, naming the skill that takes it: `/up-ship #<pr>` to carry it to merged, `/up-implement` to finish the build, `/up-to-pr` to open it, or closing it.

Done when the branch is up to date with the default branch or you have named why not, and the summary's four parts are written.

## Under `/up-orchestrate`

The coordinator sends a catch-up to a thread it started whose story merged or closed while the thread or its checkout still stands ([`/up-orchestrate` § 1](../up-orchestrate/SKILL.md#1-reconcile-what-is-in-flight)). Nobody is there to answer, so ask nothing: a **Merged** verdict follows `/up-ship` § 3's rules for a worker, and any other verdict posts its summary on the story's PR, or on its issue where it has no PR, and stops.

## Guardrails

- **Merging is the user's step.** A catch-up ends at a summary that names it, however green the PR.
- **A teammate's work is read-only** but for the one comment of § 3B. Their PR and issue stay as they are, and so do the shared ones their PR will close.
- **Clean up by handle.** A thing the thread started is stopped by the id the thread recorded, never by a pattern that could match another session's.
- **Preserve work you did not write** (`/up` `## Working rules`). Uncommitted changes stay where they are, and the report names them.

## Settings

This skill reads two settings `/up` `## Settings` defines — **Checkout** at § 1 and § 3B — and `/up-implement`'s **Scoped check** at § 3C when it is set. A **Merged** verdict reads what `/up-ship` reads.
