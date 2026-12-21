---
name: up-ship
description: Takes a PR to merged, confirms the production deploy landed, and returns the checkout to a clean slate. Use when asked to ship or deploy.
metadata:
  pack: epicparty/skills
  version: 0.6.0
---

# Ship

Merged is not shipped. `/up-ship` drives the work to merged, then follows it into production and confirms it arrived.

Three stages. The second is the one everything else skips; the third is what leaves a **clean slate** for the next task.

## 1. Drive it to merged

A branch with no PR gets one first: [`/up-to-pr`](../up-to-pr/SKILL.md) validates the head commit, writes the reviewer-facing body, and opens it.

Then run [`/up-babysit`](../up-babysit/SKILL.md). One invocation is one **sweep**: read the PR's state, dispose of every finding, push the fixes, merge when the gate is clear. Every merge goes through that gate ([`/up-babysit` § 9](../up-babysit/SKILL.md#9-the-merge-gate)), even with checks green and the user's word given: the gate is where a call that is the user's holds the merge.

A sweep that cannot merge ends by naming the gate condition that stopped it. Read that condition and act on it:

- **Waiting on a check, a queue, or the external review the sweep requested** — wait with the harness's PR watcher where it has one, such as T3 Code's `watch_pull_request`: end the turn, and its wake starts the next sweep. Without one, wait with a command that returns when the thing ends, such as `gh pr checks <pr-number> --watch` or `gh run watch <run-id> --exit-status`, then sweep again. A `sleep` loop holds the session and learns nothing a watcher would not tell you. Sweeps are cheap; a sweep over a PR that gained nothing ends in a no-op report.
- **Waiting on a human** — a review sitting on changes-requested, a thread you pushed back on, an **open question** the PR raised, a finding under **Found in passing** not yet settled. Report and stop. Overruling a reviewer is theirs, not yours, and so is answering the question — ship it once they have, and it costs them one word instead of one PR.
- **Blocked on work outside the PR** — report it with what is holding it.
- **Ready for the user to merge** — the gate is clear under **Who merges** at **Me** ([`/up-babysit` `## Settings`](../up-babysit/SKILL.md#who-merges)). The run ends here: report the PR ready to merge, and that once they merge it, [`/up-catch-up`](../up-catch-up/SKILL.md) or `/up-ship` again confirms the deploy and cleans up.

Unwatch the PR before you report a stop, ask the user anything or hand off, so a later wake does not start a sweep nobody wants.

**Where the project keeps a board, set the Shipping stage once the gate is clear and immediately *before* the merge** (`/up`'s [`BOARD.md`](../up/BOARD.md) `## Rules` says why the order matters). It covers step 2 as well as the merge, so the story stops reading as in review the moment nobody is reviewing it any more.

Done when the PR is merged, the board — where there is one — read shipping before it, or the PR is ready for the user to merge, or you have named the gate condition and who owns it.

## 2. Confirm the deploy

Read the **Deploy** setting now, per [Settings](#settings). A merge is a request to deploy; this step finds out what happened to it. Under **None**, nothing deploys on merge: say so, and go to step 3.

**Which deploys to watch.** Every deploy the merged change triggers. A change to code that several deployables share fans out to **all** of them, so watch each one — a shared change that breaks one deployable's build breaks that deploy alone, and nothing else will tell you.

```sh
gh run list --workflow=<workflow> --branch <default> --limit 3 \
  --json databaseId,headSha,status,conclusion,createdAt
gh run watch <run-id>
```

Find the run whose `headSha` is your merge commit. A run against an older SHA is somebody else's deploy.

**Three outcomes, and two of them are success:**

- **Deployed.** The run is green, and the **receipt** the setting names exists — a release tag, a release commit, a version the live app reports. The receipt is the evidence the deploy finished rather than merely started.
- **Skipped.** The workflow decided nothing it ships changed, and skipped. That is the pipeline working. Report it as skipped, not as failed.
- **Failed.** Read the failing job's log (`gh run view <run-id> --log-failed`). The fix is a normal PR through `/up-implement` and `/up-ship` again, never a hand-push to the default branch.

Done when every triggered deploy has reached deployed, skipped, or failed, and you can say which.

## 3. Back to a clean slate

The next task starts wherever this one left the checkout. Leave it with nothing of this task still lying around.

This step runs **only after the merge landed**. A PR still sitting at a gate has work left on its branch, and the branch is where that work happens.

**The run ends only on an empty Your turn.** In this order:

1. Carry out what **As you recommend** left for after the merge: its follow-up PRs and its stories ([Vocabulary](../up/VOCABULARY.md#as-you-recommend)).
2. Confirm the issue and the board (the last bullet of this step).
3. Draw up the list § 4's **Your turn** closes with, less what the **Ignored items** setting matches. The cleanup itself — the user's choice among the commands, or a checkout kept for them to clean — is the end of the run, never an item on that list. "Nothing open", "nothing left for the user" and their like, in the **Checkout** setting or in the prompt that started this run, mean that list is empty: an item that blocks nothing still holds the end.
4. With items on it, keep the checkout, its branch and the session as they are, and ask the user what to do with each item, one at a time (`/up` `## Working rules`), offering **ignore it every time** where the item recurs — that answer adds it to **Ignored items**. Act on each answer — file the story, make the change, drop the item. Under `/up-orchestrate`, its paragraph below says how.
5. Once the list is empty, and not before, run the cleanup: switching back, deleting the branch, removing the checkout this session works in, and settling, closing or archiving its thread.

Read the **Checkout** setting now, per [Settings](#settings), and find which kind of checkout this is. Then carry out that kind's cleanup:

- **Switch back** — the default for **This checkout**:

  ```sh
  git status --short                        # anything here that is not yours stops the switch
  git checkout <default> && git pull --rebase
  git branch -d <branch> && git fetch --prune
  ```

- **Commands** — run them. Where the user chooses among them, ask, and run their choice **last**. Where the setting names when a command runs without a choice, and its conditions hold, run that command **last** without asking: a cleanup that removes the checkout removes the directory this session works in. A command that refuses a checkout with uncommitted or unpushed work is reported to the user, and overridden only on their word.

Under [`/up-orchestrate`](../up-orchestrate/SKILL.md) nobody is there to choose, so ask nothing. A checkout the coordinator reuses for the next story switches back, and a checkout started for this story alone gets the cleanup that the setting runs without a choice, when its conditions hold — both once **Your turn** is empty. With an item on it, post the items as one comment on the merged PR, opening with the line `**A worker left this for you**`, then each item with your recommendation, and the report names the same items. Under **In sequence**, the checkout is the run's for its next story: say on the PR that the coordinator acts on an answer there, switch back, and the run carries on ([`/up-orchestrate` § 4](../up-orchestrate/SKILL.md#4-deliver-per-orchestration)). Otherwise, stop before any cleanup: the comment also says where you wait — the thread, or this checkout — and the checkout and the thread stay for the user to answer in. An answer — in the thread, or relayed from the PR — resumes this step. Once every item is acted on, post `**A worker settled what it left**` on the PR, then clean up. A checkout whose setting's conditions do not hold is kept as it is, and the report names it for the user to clean up.

Three things the commands do not tell you:

- **`-d` refusing is expected after a rebase or squash merge.** The commits reached the default branch under new SHAs, and git cannot see the old branch as merged. The merged PR is the authority; once you have confirmed it merged, `-D` is the correct delete.
- **Uncommitted work that is not yours stays put** (`/up` `## Working rules`). Switch branches only when `git status` is clean or carries nothing but your own leftovers. Otherwise leave the checkout alone and name the files in the report.
- **Confirm the issue closed, and that the board followed** where there is one. Check both, because they fail differently: an issue still open means the closing link never landed — unless this PR was a stage that named the story as a part, and the story stays open by design until its last stage — while an issue closed with its board card still reading shipping means something overwrote the board's own move. Report either rather than setting done by hand. On GitHub:

```sh
read -r owner name < <(gh repo view --json owner,name --jq '"\(.owner.login) \(.name)"')
gh api graphql -f query='
  query($o:String!,$r:String!,$n:Int!){ repository(owner:$o,name:$r){ issue(number:$n){
    state projectItems(first:5){ nodes{
      fieldValueByName(name:"Status"){ ... on ProjectV2ItemFieldSingleSelectValue { name } } } } } } }' \
  -f o="$owner" -f r="$name" -F n=<issue>
```

Done when the issue is closed with the board — where there is one — on done, and the checkout is settled: its kind's cleanup carried out, with `git status` clean and the shipped branch gone locally and remotely, or the user's choice carried out — or kept, with the session, for the **Your turn** items still open. Otherwise, name which of those stopped and why.

## 4. Report

Three sections, in this order. The message lands in a chat the user reads from the bottom up, so the last section is the first one they see. Evidence goes first and the ask goes last.

**Details** — the evidence: findings and their dispositions, each deploy run, anything skipped and why, the commands you ran.

**TL;DR** — five lines at most, one per thing that is true at the end: the issue, the PR and its merge commit, each deploy's outcome, the receipt now live, the state of the checkout. Where the **Releases** setting is set and not **None**, the merge waits for the next release: say so, and that `/up-release` cuts it when the user judges the batch ready.

**Your turn** — closes the message. The actions only a human can take, numbered, each naming the thing to do and where to do it. An item the **Ignored items** setting matches stays off the list, and **Details** names it as ignored. An item on the list means the run has not ended: § 3 kept the checkout and the session for its answer. When the list is empty, write **"Nothing — merged, deployed, and the checkout is clean."** and mean it. A user who cannot tell an empty list from a forgotten one has to go and check for themselves. Anything you are asking them to weigh is an item on this list, and reaching this section means it is already too late to be one — a report that says `Nothing` here and offers opinions up in the details is naming work the merge just made expensive.

What earns a line in the last two sections is what **changes what the user does next**. A check that went red and that you fixed changed nothing for them — that is detail. A deferred issue they now own, a failed deploy, a decision waiting on them, a dirty file you left untouched: those are theirs, and they go at the bottom where the eye lands first.

## Guardrails

- **The default branch is deployed by the pipeline.** A red deploy is fixed by a PR, never by pushing to the default branch or re-running a workflow with edited inputs.
- **A green merge is not a green deploy.** The gate and the deploy are different runs against different things; walking away at merge is how a broken production build goes unnoticed until someone opens the app.
- **The receipt is the proof.** No receipt means no completed deploy, whatever the run's colour suggested.
- **Preserve work you did not write.** The clean slate is about *this* task's leftovers. Uncommitted changes you cannot account for get reported, never stashed, reset or checked out over.

## Settings

This skill reads two settings `/up` `## Settings` defines — **Checkout** at § 3, shared with `/up-orchestrate`, and **Releases** at § 4 when it is set — `/up-babysit`'s **Who merges** at § 1 when it is set, and one of its own, **Deploy** at § 2. It acts on what they name, so it asks for each one that is missing. A second of its own, **Ignored items** at § 3 and § 4, it reads when it is set and never asks for: unset, it ignores nothing. Each `###` heading below is one setting: its topic, its question, and its options. `/up-setup` reads the same headings to ask every setting up front.

1. **The settings home.** The `## Agent skills` block of the root `AGENTS.md` — or `CLAUDE.md`, whichever the project has — names where `up-*` settings live and in what form. With neither file present, first ask which to create, recommending `AGENTS.md`, which most agents read. With no such line, ask the user where to keep them, the default first:
   - **`docs/agents/<topic>.md`** (default) — one Markdown file per topic, one `##` heading per setting, named as the setting. Other headings in the file are the project's own notes.
   - **One file** — at a path the user names.
   - **Another form** — as the user describes it.

   Write their answer as one line in that block, creating the block when it is missing — for the default, `` `up-*` settings: `docs/agents/<topic>.md`, one heading per setting. ``
2. **The setting.** Read it at the settings home. Present: use it, and ask nothing.
3. **Missing.** Ask its question below, recommended answer first, with the follow-up its option needs. Write the answer at the settings home, tell the user where it went and that they can edit it there or through `/up-setup`, then continue.

### Deploy

Topic `deploy`. Question: *How does a merge reach production, and what proves it arrived?*

| Option | Follow-up | Recommend when |
| --- | --- | --- |
| **A deploy workflow** | Which workflow deploys which part of the project, which changes trigger it, and the receipt that proves a deploy finished — a release tag, a release commit, a version the live app reports | A workflow in `.github/workflows/` deploys on a push to the default branch |
| **A document** | The file and heading that describe the deploys | The agent files route deploys to a pipeline document |
| **None** | — | Nothing deploys on merge — a library, or a deploy run by hand. Ship ends at the merge and says so |

### Ignored items

Topic `report`. Question: *Which items that recur in every report's Your turn do you always ignore?*

| Option | Follow-up | Recommend when |
| --- | --- | --- |
| **None** | — | Default: every item counts, and any item left holds the end of the run (§ 3) |
| **This list** | One line per item, in words that recognise it — such as `delete the local Convex deployment` | The user names an item they skip every time, such as one the project's own tooling leaves after every merge |

An item matches an entry when it is the recurring item the entry names, not merely one of its kind. A call about the work, a failed deploy and anything this run found new match nothing; when unsure, the item counts.
