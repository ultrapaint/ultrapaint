---
name: up-recap
description: Writes a one-page HTML recap of a branch's change — what it does, its picture, the calls made for the user, where to look — for a human to read before the change is proven. Use when the Recap setting is on, or to see what a branch changed.
metadata:
  pack: epicparty/skills
  version: 0.3.1
---

# Recap

An agent that builds alone leaves the user two ways to follow it: the chat, which narrates the work, and the diff, which shows every line at the same weight. A **recap** is a third: one page that explains the change the way a colleague would at your desk — what it does now, its shape, the calls made on your behalf, and the few places worth reading. It keeps the user in the loop without asking them to read everything.

[`/up-implement` § 7](../up-implement/SKILL.md#7-recap-the-change) and `/up-diagnose` § 5 run this skill when the **Recap** setting is on, once the branch passes its check and before it is proven: the user sees what was built while it is still cheap to change. Typed alone, `/up-recap` writes one for the current branch, or for the branch named, whatever the setting says.

## 1. Read the change

**Write it from the diff, not from memory.** The page exists to show the gap between what the agent meant to build and what the branch holds, and only a fresh read of the diff shows that gap.

- **The change** — the base is `origin/<default>`, or the base the user named; the change is `git diff $(git merge-base origin/<default> HEAD)`, the working tree included, because a branch still in `/up-implement` is not committed yet — and the new files `git diff` cannot see until they are added, `git ls-files --others --exclude-standard`. Then `git diff --stat` and `git log` over the same range. The **changed files** are the stat's and the new ones together.
- **The spec** — the issue with its comments, or what the conversation settled, and its numbered user stories.
- **What the diff cannot say** — from the skill that called this one, or the session: the coverage map (`/up-implement` § 4), the check's result, every **open question**, **small fix** and finding **found in passing** ([Vocabulary](../up/VOCABULARY.md)), and what was left out. Typed alone with none of that in the session, read the PR body or the commits for it, and name on the page what you could not find.
- **The words** — the glossary for the area, per `/up`'s [`DECISIONS.md`](../up/DECISIONS.md).

Done when you can say why each changed file changed, and which test covers each numbered story.

## 2. Write the page

Copy [`page.html`](./page.html) and fill it the way [`PAGE.md`](./PAGE.md) says. Read `PAGE.md` before writing the first section.

Name it `<branch>.html`, with each `/` in the branch name turned into `-`, and write it where the **Recap** setting's follow-up says:

- **Outside the repo** — the default, and the place when the setting is unset: `up-recap/<repo>/` in the OS temporary directory (`$TMPDIR`, else `/tmp`; `%TEMP%` on Windows), where `<repo>` is the name of the checkout's top folder.
- **In the repo** — the folder the setting names. Before writing, check that git ignores it (`git check-ignore -q <folder>/x.html`); where it does not, write the page outside the repo instead, and say so in § 4: a recap is never committed.

The next recap of the branch replaces the page. A screenshot the page shows goes in the same folder.

Done when every section is filled, or removed where `PAGE.md` says a section may be.

## 3. Check it against the diff

Read the page beside `git diff --stat` and the diff, as the user will:

- Every changed file, new ones included, is under **Every file**.
- Every claim maps to a hunk, and every hunk that changes behaviour maps to a claim.
- Every open question from § 1 is a box under **Calls made for you**.
- Every gate shows its state now.

Fix or cut each line that fails.

Done when all four hold.

## 4. Show it

Give the user the page's absolute path, and show it wherever the harness can display an HTML file. In the chat, add only the TL;DR and the calls made for them — the two parts that need the user — and point at the page for the rest.

Under **Write it and wait**, then ask one question: **Go on** — the change is what they wanted, and the caller proves it — or **Change something**, with what to change; the caller builds the change and writes the page again. A worker `/up-orchestrate` started never waits: its report carries the path, and the user reads the page there. Typed alone, ask nothing — the user is already here.

Done when the user has the path — and, under **Write it and wait** in a caller that waits, has answered.

## Guardrails

- **The page is a view, not a record.** The commits and the PR body (`/up-to-pr`) carry everything that must outlast the merge; a fact that only the page holds belongs in one of them.
- **A call made for the user reaches them through the usual channels too.** An open question on the page is still asked in the reply and named in the PR body: the page helps the user see it, and it is never the only place they can.
- **The page shows the branch as it is.** A failed gate, an uncovered story, a call that went against the story are on it, in the header first.

## Settings

This skill defines one setting, **Recap**, read at the settings home `/up` `## Settings` names. Nobody asks for it mid-route: unset reads as **None**, so a project turns it on deliberately — through `/up-setup`, which proposes it with the rest, or `/up-setup Recap`, or by writing it at the settings home.

### Recap

Topic `recap`. Question: *Does each branch get a one-page HTML recap for you to read before it is proven, and does the work wait for you to read it?*

| Option | Follow-up | Recommend when |
| --- | --- | --- |
| **None** | — | No one has asked for recaps. `/up-implement` and `/up-diagnose` write none, and `/up-recap` still writes one when typed |
| **Write it** | Where the pages go: **Outside the repo**, in the OS temporary directory (default), or **In the repo**, in a folder git ignores, such as `.recaps/` | The user wants to follow each change without holding it up — unattended runs, `/up-orchestrate` |
| **Write it and wait** | Where the pages go, as for **Write it** | The user wants to read each change, and steer it, before it is proven |

**Outside the repo** keeps the checkout clean, and a reboot or a temp cleanup may clear the pages. **In the repo** keeps them beside the code until someone deletes them. **Once answered** with a folder in the repo, check that git ignores it (`git check-ignore -q <folder>/x.html`); where it does not, ask whether to add the folder to `.gitignore` now, and on yes, add it.
