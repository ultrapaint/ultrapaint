---
name: up
description: Ask what to do with a request, and get walked through it. The router over the up-* skills. `/up handoff` hands the thread to a fresh agent.
disable-model-invocation: true
metadata:
  pack: epicparty/skills
  version: 0.10.0
---

# EP

A request arrives — a feature, a bug, a half-formed idea, a question. `/up` reads its **shape**, names the **route** through the `up-*` skills, and walks that route to the end.

The user asked for their thing done. Routing is your job.

Called as `/up handoff`, skip to [Hand off](#hand-off).

**The route's destination is one merged PR, deployed, and a clean default branch to start the next task from** — unless the request was a question. Everything below is sized to that.

## 1. Read the shape

Three facts decide the route, and all are cheap to establish:

- **Provenance** — does an issue already describe this work? The user may not know. When they named none, search the tracker with the request's own nouns, closed issues included. The tracker is the **Tracker** setting when the settings home has one — read it, never ask for it — or GitHub when `gh repo view` finds the repo; with neither, say no tracker was searched. On GitHub: `gh issue list --search "<keywords>" --state all`, then `gh issue view <n> --comments` on a hit. A hit describing the same work is the provenance; an adjacent one is context. An issue that already specs the work is a grilling you do not need to run.
- **Where it lands** — the product, package or area of the project the work belongs to, in the glossary's words. A request that names the wrong one, or none where several fit, gets that settled before anything else.
- **What is unsettled** — the decisions this work turns on that nobody has made. A request with none is buildable now. A request with a few gets them asked, one at a time ([Working rules](#working-rules)); only one whose decisions turn on each other has earned a grilling.

When the request touches code you have not read this session, run `/up-explore` to establish them. It is the default first move, not an optional one, and its brief counts for the route: a route that starts at `/up-explore` continues from that brief rather than running it again.

Done when you can name the issue this work came from or say it has none, name where it lands, and list what is still unsettled.

## 2. Pick the route

| What arrived | The route |
| --- | --- |
| An idea you want stress-tested before anyone builds it | `/up-grill` → `/up-to-story` → `/up-triage` → `/up-implement` → `/up-to-pr` → `/up-ship` |
| A feature understood well enough to build | `/up-explore` → `/up-to-story` → `/up-triage` → `/up-implement` → `/up-to-pr` → `/up-ship` |
| An issue already written and Ready | `/up-implement` → `/up-to-pr` → `/up-ship` |
| An issue you are not sure is still right — old, thin, or mislabelled | `/up-triage`, then the route its verdict names |
| Small and obvious — one seam, no decisions | `/up-implement` → `/up-to-pr` → `/up-ship` |
| Something is broken, failing or slow | `/up-diagnose` — a loop that goes **red** on the bug before any theorising — then `/up-to-pr` → `/up-ship` |
| A feature whose shape is the question — new modules, seams nobody has placed, a design to judge | `/up-explore` → `/up-architect` → `/up-to-story` → `/up-triage` → `/up-implement` → `/up-to-pr` → `/up-ship` |
| Code in a named area that is hard to change or test | `/up-architect`'s area scan, then the chosen refactor rejoins at `/up-to-story` |
| A question about facts outside this repo | `/up-research`. Ends in findings, and a published note when they are worth keeping, not a PR |
| A question about this codebase | `/up-explore`, then answer. Ends in an answer, not a PR — say so rather than inventing work |
| What is outdated, or what a new release brings | `/up-outdated`. Ends in a report, not a PR |
| Dependencies to upgrade — named packages, or all of them | `/up-upgrade` → `/up-to-pr` → `/up-ship`. No story |
| A branch to understand before reading its diff — what it changed, the calls made, where to look | `/up-recap`. Ends in a page to read, not a PR |
| A committed branch with no PR | `/up-to-pr` → `/up-ship` |
| An open PR that needs carrying to merged | `/up-ship` |
| An idea to keep, not to build now — "save it as an idea" | A draft in the board's Ideas stage ([`BOARD.md`](./BOARD.md) `board_idea`). Ends in the draft, not a PR |
| "Check the board", "update the statuses" | [Checking the board](./BOARD.md#checking-the-board). Ends in a report of every card moved, not a PR |
| A release to cut — the merged changes are ready to ship together | `/up-release`. Ends in a published version, not a PR of the work |
| Several stories marked to start, or named together | `/up-orchestrate` — the coordinator walks them in sequence or starts a worker per story, and prints where each one stands |
| A session to learn from — one that went slow or wrong, or the stories a `/up-orchestrate` run parked | `/up-retro`, which the user types. Ends in ranked proposals, and a story or a branch for each one they accept |

Where two rows fit, the unsettled decisions choose: decisions that turn on each other, and the request is an idea to grill; a few or none, and it is a feature to build, with the questions asked on the way. `/up-triage` after `/up-to-story` is quick — a story written to the bar earns its ready label in one pass — and it keeps the labels with the one skill that owns them.

Editing an existing issue needs no skill — the story rules in `/up-to-story` govern it, and a story whose work is on the default branch is frozen.

Done when you can name the route and the property of the request that chose it.

A request that asks only for the route reads the shape from what is cheap — the tracker and the glossary, not a full `/up-explore` — names the route, and stops. It asks no settings. Its report is § 5's shape at its smallest: the route and the property that chose it under **Details**, a one-line **TL;DR**, and **Your turn** with the open decisions, if any.

## 3. Tell the user the route

Before any of it starts, lay out what is about to happen to **their** request, in their terms: the stages in order, and where they have to be present live. A skill name is fine shorthand; reciting this file is not.

```
Here's the plan for the invite-links feature:
1. I'll ask you the three open decisions, one at a time, each with my recommendation.
2. Story from that conversation, published as one issue.
3. Implement it on a branch, test-first, and review the diff.
4. Open the PR, drive it to green, merge it, confirm the deploy landed, and put you back on a clean default branch.
```

Name the settings the route's skills will ask for that are still unset, and ask them now, the way `/up-setup` would for those skills: the walk then asks nothing, and the user is not called back mid-route for a one-line answer.

Flag the **HITL** stages hardest — the questions, and a grilling when the route has one, are worked *with* the user, and they stall silently when the user wanders off. An agent that answers its own questions has skipped the only part the user was needed for.

Done when every stage is named in order, the HITL ones are flagged as needing the user live, and the route's unset settings are answered or skipped.

## 4. Walk it

<!-- upstream: mattpocock/skills skills/engineering/ask-matt/PHASE-BOUNDARIES.md -->

Follow the skills the route names, and keep the two rules that bind every route:

- **Context hygiene.** The questions, any grilling, and the story stay in one unbroken window, so both build on the same thinking. `/up-implement` then starts fresh from the issue. Decide what to keep at a **boundary** between stages, never inside one: mid-stage, finish it, or send the rest to a subagent. At a boundary, carry on while the next stage needs this one's reasoning verbatim and the window has room; clear when nothing here bears on what comes next; [hand off](#hand-off) when the work travels — another harness, another checkout, a colleague; otherwise compact, naming the next stage, so the summary keeps what it needs.
- **Re-route when the work says so.** A route is a reading of the request, and the request gets clearer as you work it. An "obvious" change that opens three decisions has earned its questions, and one whose decisions turn on each other has earned a grilling; fog that burns off in exploration drops straight to `/up-to-story`. Say when you change route and why.

Every skill on a route reaches a skill by its name. Reading one off disk works too — following a skill you have read is the same as invoking it.

Done when every stage the route named has run, and any re-route is on the record with the property of the work that forced it.

## 5. Report

The shape is `/up-ship` § 4 — **Details**, then **TL;DR**, then **Your turn** last, because the user reads the chat from the bottom — and a route that reached `/up-ship` has already produced it. Add the route you walked and any re-route, then stop. The same report twice is one report and one restatement.

Every `up-*` skill run alone that defines no report of its own ends in this shape too.

A route that ended anywhere else takes the same three sections at whatever size it earned: an answer, a research note's link, or a stage that stalled. Where it stalled, the details name the condition and who owns it, the TL;DR says so, and **Your turn** closes with what only they can unblock.

## Hand off

<!-- upstream: mattpocock/skills skills/productivity/handoff/SKILL.md -->

When a thread fills before the work reaches a durable home, write a **handoff document** a fresh agent can continue from. Words after `handoff` say what the next session is for; shape the document to that.

Read what the thread points at first — the issue, the branch — so you know what already lives somewhere durable. Where everything does, write nothing: say no handoff is needed, and name the next step.

- **Save it outside the checkout** — the session's scratch directory where the harness names one, else the OS temporary directory (`$TMPDIR`, else `/tmp`; `%TEMP%` on Windows).
- **Point, never copy.** An issue, a branch, a commit, an ADR or a brief already holds what it holds: reference it by URL or path.
- **Carry what lives only in this thread** — the decisions reached, the open questions, what was tried and ruled out, and the stage the route stopped at.
- **End with the next steps**: the remaining stages of the route, by skill name, so the next agent knows which to invoke. Where no route ran in this thread, take it from the table in § 2.
- **Redact** every key, password and piece of personal data.

<!-- upstream: mattpocock/skills skills/in-progress/claude-handoff/SKILL.md -->

Where this session has a tool that starts an agent thread — the one `/up-orchestrate`'s **Orchestration** setting names, or another the harness offers — offer to start the fresh agent now, with the document as its brief. On the user's yes, start it, pass the document's path, and give its link in the report.

Report in § 5's shape — the path, or why none was needed, the thread you started, and the next step — then stop.

Done when a fresh agent with only the document and the links in it could continue without asking what happened — or, with no document, with only the links you named.

## Vocabulary

Every `up-*` skill on a route uses these six terms, and this is where they are defined.

- **Open question** — a call about the work that is the user's: one you made *for* them — a trade-off you resolved on their behalf, a placement you would defend either way, an option they picked before you saw how it rendered, a line you drew around the work — or one you left *to* them, such as whether the work crosses a line the request drew. Every call you put to the user about the work is one, wherever you first wrote it. A finding under **Found in passing** is settled before the merge too (below). It reaches the user before whatever ships the work. With a PR, it goes in your reply and in the PR body while the diff is open, and `/up-babysit` holds the merge until it has an answer. Without one — a commit straight to the default branch — ask in your reply and hold the push until the user answers. After the ship it costs a whole PR to act on, so the same words read as commentary rather than a choice.
- **Sibling** — the same defect at a site the request did not name. It always raises an open question: whether it rides along is the user's scope call.
- **Small fix** — a fix that lands on the branch even when the branch did not cause the defect: it fixes a defect, adds no behaviour, needs no decision from the user, and fits in one commit the branch's own gate validates. It goes in as its own commit, and the PR body names it.
- **Security gap** — a way past auth, a permission, a limit or a secret, or a check meant to stop one that lets it through, in a file the branch changes. It always raises an open question, like a sibling: whether its fix rides along is the user's call.
- **Found in passing** — the PR body's heading for every finding larger than a small fix that would be its own story either way. A part of the story the work leaves out is an open question instead, even a part that would make a story of its own: leaving it out is a line drawn around the work. The change's own follow-through belongs to the change — what it leaves stale or half-done, such as a list, a doc or a caller naming what it changed, and a missing test, a second name or a copied check in code the branch wrote — because acting on it after the merge costs a second PR for the same change. It lands on the branch as a commit, or, where a line drawn around the work leaves it out, it is an open question. The user **settles** each finding before the merge: **fix it here**, on this branch, **a follow-up PR**, **a story**, or **drop it**. Ask first whether to settle them **As you recommend**, even when there is only one: list every finding with your recommendation in that one question, and make **As you recommend** its first option. On any other answer, ask about each finding one at a time (`## Working rules`). Off a branch, the finding goes in your reply before the push.
- **As you recommend** — the answer that settles every finding under **Found in passing** at once, each by your recommendation. It comes from the user, from the prompt that started the run, or ahead of time from the **Found in passing** setting. Group related findings into one fix, one PR or one story. A fix here lands as a commit before the merge. After the merge, take each follow-up PR from the updated default branch through `/up-to-pr` and `/up-ship`, one at a time, in this checkout. File each story through `/up-to-story`, and set the **Ready signal** on it (`/up-orchestrate` `## Settings`) where the project has one: this answer is the user's mark. Name each new PR and story in your report, so the `/up-orchestrate` coordinator queues and lists them.

A finding earns a durable home in exactly four cases: the user asked for one, it becomes a story on the tracker, it is a decision that earns an ADR ([`DECISIONS.md`](./DECISIONS.md)), or it is context the project's agent files genuinely lack. Otherwise a new file or a new section is work nobody requested, nobody reviewed, and nobody maintains.

## Working rules

Every `up-*` skill works by these, in every checkout.

- **Preserve work you did not write.** The tree may be dirty, and humans and other agents may write to it at the same time. A `git status` change after one of your commands does not prove you caused it. Before discarding any change you did not make — `git checkout --`, `git restore`, `git stash`, a reset — show that you caused it, show the diff, and ask. When in doubt, leave the tree alone.
- **Ask the decisions one at a time; grill only a tree.** Decisions only the user can make go to them **one question at a time**, through the harness's question tool where it has one — such as Claude Code's `AskUserQuestion` — and in plain chat where it has none. The user may answer one, leave, and come back to the next one waiting. Each question stands on its own: the context it needs inside the question, since the dialog may be all the user sees, and your recommended answer as the first option. The work waits for the answers, and that is the whole exchange. [`/up-grill`](../up-grill/SKILL.md) runs only when the user asks for it, or when the decisions turn on each other so tightly that no list can be written up front — each answer would change the next questions.
- **Do not agree by default.** A flawed premise or a non-standard approach gets corrected when you see it, not after it is built.
- **Weigh what you propose.** Every story, fix, guard or follow-up you put to the user carries its weighing in the same message: what it buys, what it costs to build, run and keep, what it can break, and your verdict — worth it or not worth it. First check the facts the verdict turns on: how often the problem happens, and whom it reaches. Your own earlier plan, a finding you named, and work a hand-off leaves you are proposals too: weigh each one again before you act on it.
- **No remote.** Where `git remote` lists none, the work ends in commits on a local branch, and `origin/<default>` reads as the local default branch. A skill that pushes, opens a PR, merges or deploys stops there and says so, and the settings only those skills read — **Merge strategy**, **Full suite**, **External reviewers** and **Deploy** — are not asked.
- **Git** — how work is committed, named, merged and caught up — is [`GIT.md`](./GIT.md).
- **Board** — how a project board's stages are kept, where the project has one — is [`BOARD.md`](./BOARD.md).
- **Decisions** — where a decision the work makes is written down, and how the glossary and the ADRs are read — are [`DECISIONS.md`](./DECISIONS.md).

## Settings

The skills on a route share the **settings** defined here. A skill that writes to what a setting names asks for it per these steps when it is missing; a skill that only looks something up reads it when it is set and never asks. Each `###` heading below is one setting: its topic, its question, and its options. `/up-setup` reads the same headings to ask every setting up front.

1. **The settings home.** The `## Agent skills` block of the root `AGENTS.md` — or `CLAUDE.md`, whichever the project has — names where `up-*` settings live and in what form. With neither file present, first ask which to create, recommending `AGENTS.md`, which most agents read. With no such line, ask the user where to keep them, the default first:
   - **`docs/agents/<topic>.md`** (default) — one Markdown file per topic, one `##` heading per setting, named as the setting. Other headings in the file are the project's own notes.
   - **One file** — at a path the user names.
   - **Another form** — as the user describes it.

   Write their answer as one line in that block, creating the block when it is missing — for the default, `` `up-*` settings: `docs/agents/<topic>.md`, one heading per setting. ``
2. **The setting.** Read it at the settings home. Present: use it, and ask nothing.
3. **Missing.** Ask its question below, recommended answer first, with the follow-up its option needs. Write the answer at the settings home, tell the user where it went and that they can edit it there or through `/up-setup`, then continue.

### Tracker

Topic `issue-tracker`. Question: *Where does the project track its work, how does its writing refer to an issue, and does a board follow the work?*

| Option | Follow-up | Recommend when |
| --- | --- | --- |
| **GitHub Issues** | An issue prefix, optional — such as `EP-`, so issue 42 reads `EP-42` and `#42` is always a PR. Recommend one when the agent files or recent commit messages use it (`git log --oneline -200`); otherwise none, and issues read `#<n>`. Then the board, optional — a GitHub Project linked to the repo, by its number, with its status name for each [stage](./BOARD.md#stages) and the automations it runs (add on create, done on close, review on a linked PR). Recommend it when the repo links one open project | `gh repo view` finds the repo |
| **Another tracker** | How to create, read with comments, search, comment on, label and close an issue there, and how a PR names the issue it closes. The issue key it numbers by, such as `ENG-` in Linear or `PROJ-` in Jira, where it has one. Its board, where the work moves through one: its status name for each [stage](./BOARD.md#stages), and how to read and set one | The work lives anywhere else |
| **None** | — | `gh repo view` fails, the user names no other tracker, and the request names no issue. A request that names one means the tracker exists: ask where it lives |

With **Another tracker**, every step that names a `gh issue` command does the same thing the way this setting describes.

<!-- upstream: mattpocock/skills skills/engineering/setup-matt-pocock-skills/issue-tracker-github.md -->

**A fork files where you say.** In a fork, `gh` can resolve issues to the upstream parent rather than the fork. When `gh repo view --json nameWithOwner,isFork,parent` reports a fork, the **GitHub Issues** answer names the repo that owns the work, as `owner/name`, and every `gh issue` command passes `-R <owner/name>`. Before the first issue a skill files in a fork, check that the repo `gh` resolves is that one.

With a board, [`BOARD.md`](./BOARD.md) is how the skills keep it. Without one, they skip every board step.

With **None**, the project tracks no issues, and nobody asks again. A skill that looks an issue up searches nothing and says no tracker was searched, even where `gh repo view` finds a repo. The skills skip every label and board step. **Labels** is never asked, and neither are `/up-orchestrate`'s settings, because it does not run. A skill whose job is an issue says in its own steps what it does instead: `/up-to-story` prints the story, and a route through `/up-triage` skips it and builds from the printed story.

**Naming an issue in prose.** Every `up-*` skill names an issue with the prefix in chat replies, reports, issue and PR bodies, and commit bodies. A form the tracker parses keeps the tracker's own syntax: on GitHub, `Closes #<n>`, `Part of #<n>` and `Refines #<n>` keep `#`, because GitHub closes the issue or writes the backlink from them, and an `EP-` string would be inert text. In a chat reply, a report or a PR body, an issue is a **link**, and its first mention carries its title in bold — `[EP-42](<url>) **"<title>"**` — read from the tracker, never from memory. Later mentions are the bare link. A fixed-width table that already has a title column is exempt.

### Labels

Topic `issue-tracker`. Question: *Which labels mark an issue's state, and which axes classify it?*

The skills name labels by **role**: triage (not yet evaluated), info (waiting on the reporter), discovery (a decision is unmade), ready for an agent, ready for a human, won't fix, and epic. An **axis** is a family of labels every issue carries one of — a type, a priority, a product.

| Option | Follow-up | Recommend when |
| --- | --- | --- |
| **The defaults** | — | The tracker uses none of these yet. Roles are `needs-triage`, `needs-info`, `needs-grilling`, `ready-for-agent`, `ready-for-human`, `wontfix` and `epic`; there are no axes. |
| **A document** | The file and heading that map the roles and define the axes | The agent files or a tracker document already do |
| **This mapping** | Each role's label, and each axis with its values | The tracker has labels that no document holds |
| **None** | — | The tracker has no labels: the skills skip labelling, and an issue's state lives where the **Tracker** setting says |

**Once answered**, compare the labels the answer names with the ones the tracker has. On GitHub, list the missing ones and ask whether to create them now; on yes, `gh label create` each. On another tracker, name the missing ones and ask the user how they want them made. A skill that later finds a label missing names it in its report, and never creates it.

### Scopes

Topic `naming`. Question: *Which scopes name a piece of work — the product or layer, and the area inside it?*

| Option | Follow-up | Recommend when |
| --- | --- | --- |
| **A document** | The file and heading that hold the vocabulary | The agent files or a commit standard already fix one |
| **This list** | The scopes, one per line | The project uses scopes that no document holds |
| **None** | — | One product, no areas: commit scopes are absent or free |

A document keeps the vocabulary in one place: the setting points at it rather than copying it.

### Merge strategy

Topic `git`. Question: *How does a PR merge into the default branch?*

| Option | Follow-up | Recommend when |
| --- | --- | --- |
| **Rebase** | — | The repository allows only rebase merges (`gh repo view --json rebaseMergeAllowed,squashMergeAllowed,mergeCommitAllowed`) |
| **Squash** | — | It allows only squash merges |
| **Merge commit** | — | It allows only merge commits |

Where the repository allows several, recommend the one its recent history shows (`git log --oneline -30 origin/<default>`). [`GIT.md`](./GIT.md) `## Merging` says what each one means for commits and PR bodies.

### Test levels

Topic `testing`. Question: *Which levels does the project test at, and what does each one prove?*

| Option | Follow-up | Recommend when |
| --- | --- | --- |
| **These levels** | One row per level: its name, what it proves, its tool, its run command, and the standard that governs it | Always: propose the rows from the test tools in `package.json` and their configs, the test scripts, and any testing standard the agent files route to |

The "proves" column decides the level, so write it as a kind of behaviour — "a pure function", "a journey across the UI" — never as a tool.

### Full suite

Topic `validation`. Question: *Which suite proves a branch before it merges, and who runs it?*

| Option | Follow-up | Recommend when |
| --- | --- | --- |
| **CI runs it** | — | The PR's required checks run the whole suite on every push (`gh api repos/{owner}/{repo}/branches/<default>/protection`, and the workflows they name) |
| **A document** | The file and heading that say what to run, by what the change touches | The agent files already say what runs before a push |
| **This table** | One row per kind of change — a package, a layer, root files — and the commands it runs, in order | The checks run locally, and no document holds them |
| **One command** | The command, such as `pnpm test:all` | One script runs everything |

This is the one run that proves the branch, on its head commit before the PR. **Scoped check** (`/up-implement`) is the faster run while building, and **Full gate** (`/up-upgrade`) covers every package at once.

Under **CI runs it**, the suite's evidence is the required checks passing on the PR's head commit. Under any other option, the skill runs the suite on the head commit itself, and the PR body carries a **suite report** — the commands, the commit SHA and the result — because nothing else proves that commit was tested.

### Checkout

Topic `checkout`. Question: *Which kinds of checkout does the work happen in, and how is each one set up and cleaned up?*

| Option | Follow-up | Recommend when |
| --- | --- | --- |
| **This checkout** | — | The project is worked in one clone that switches branches in place (`git worktree list` shows one) |
| **These kinds** | One row per kind: how to recognise it (a path, a directory name), its setup command, and its cleanup once the work merged — switch back to the default branch, or commands, whether the user chooses among them, and when a command runs without a choice. Then which kind a worker started in parallel gets (`/up-orchestrate`) | The project works in worktrees, numbered clones, or a tool that prepares them |

Under **This checkout**, setup is a fresh branch off the default branch, and cleanup switches back to the default branch, pulls it, and deletes the merged branch locally and remotely.

### Found in passing

Topic `delivery`. Question: *Who settles the findings under Found in passing before the merge?*

| Option | Follow-up | Recommend when |
| --- | --- | --- |
| **Ask me** | — | Default: you settle the findings in one question before each merge. Under `/up-orchestrate`, the worker asks it on the PR and parks |
| **As you recommend** | — | You trust the agent's calls on findings, and want `/up-orchestrate` to ship without a stop for them |

The prompt that starts a run overrides the setting for that run, such as `/up-orchestrate as you recommend`. The `/up-orchestrate` coordinator passes that choice on in each worker's brief. A skill reads this setting when it is set and never asks for it: unset, it is **Ask me**.

### Releases

Topic `release`. Question: *Does the project version what it ships, and how is a release cut and confirmed?*

| Option | Follow-up | Recommend when |
| --- | --- | --- |
| **None** | — | Nothing is versioned: a merge is the release, as for a product deployed on merge. No `.changeset/`, no release tool or workflow, no version tags |
| **Changesets** | Which changes add a changeset; the release workflow and its release pull request; what publishing does — `npm publish`, a staged publish approved with 2FA, a deploy — and its receipt, such as `npm view <package> version`; the project's own bump rules, where it has them | `.changeset/config.json` exists |
| **Commit-driven** | The tool — release-please, semantic-release — the commit types that bump, how a release is cut, what publishing does and its receipt | The tool's config or workflow exists |
| **Tags by hand** | Where the version is bumped, the tag format, what publishes on a tag, and its receipt | Version tags exist (`git tag --list 'v*'`) and no tool cuts them |

A release is the user's call, made when a batch of changes is ready: [`/up-release`](../up-release/SKILL.md) cuts one when they ask, never after every merge.

**Bump rules**, unless the setting names the project's own. Ask what a project using the release experiences:

| Bump | When | For example |
| --- | --- | --- |
| `patch` | Nothing new to learn: a fix that makes a thing do what it already said, clearer wording, a step tightened inside its stated purpose | A check that misread valid input; a race in a claim that promised to be exclusive |
| `minor` | Something new: a capability, a command, a step, a setting or an option, or behaviour a user would notice | A new verification step; a new kind of reviewer |
| `major` | A project must act: a renamed or removed command or setting, a moved file, a changed default that breaks an existing setup. Before 1.0.0 it is a `minor` whose entry starts with **Action:** and says what to do | A renamed setting; a settings file that moved |

The highest bump in a release sets its version.

## Guardrails

- **One goal, one story, one PR.** A story is as large as the outcome the user asked for, and one PR delivers it whole. A second story exists for a second goal and nothing else (`/up-to-story`'s `SPLITTING.md`); a tracker of fragments hides the stories that matter.
- **The user owns the decisions.** Facts you look up in the codebase. Decisions you put to them and wait for.
- **The pull to start coding is strongest on the requests that least deserve it.** A big vague ask feels fastest to attack directly, and it is exactly the one where ten minutes of questions saves a week of building the wrong thing.
- **A request outside these routes just gets done.** Not everything is a feature. When no route fits, do the thing and say that is what you did.
