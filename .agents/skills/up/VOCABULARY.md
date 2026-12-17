# Vocabulary

Every `up-*` skill on a route uses these six terms, and this is where they are defined. Each term opens with what it is; what to do with it follows.

## Open question

A call about *what* the work delivers that is the user's: one you made *for* them — a line you drew around the work, a trade-off in what its users get, an option they picked before you saw how it rendered — or one you left *to* them, such as whether the work crosses a line the request drew. Every such call you put to the user is one, wherever you first wrote it.

A call about *how* the work is built — where code lives, which pattern or library, a name — is not one. It is yours: the PR body records it under **What to look at**, where a reviewer can challenge it, and it holds nothing.

It reaches the user before whatever ships the work:

- **With a PR**, it goes in your reply and in the PR body while the diff is open, and `/up-babysit` holds the merge until it has an answer.
- **Without one** — a commit straight to the default branch — ask in your reply and hold the push until the user answers.

After the ship it costs a whole PR to act on, so the same words read as commentary rather than a choice. A finding under [**Found in passing**](#found-in-passing) is settled before the merge too.

## Sibling

The same defect at a site the request did not name. It always raises an [open question](#open-question): whether it rides along is the user's scope call.

## Small fix

A fix that lands on the branch even when the branch did not cause the defect: it fixes a defect, adds no behaviour, needs no decision from the user, and fits in one commit the branch's own gate validates. It goes in as its own commit, and the PR body names it.

## Security gap

A way past auth, a permission, a limit or a secret, or a check meant to stop one that lets it through, in a file the branch changes. It always raises an [open question](#open-question), like a sibling: whether its fix rides along is the user's call.

## Found in passing

The PR body's heading for every finding larger than a [small fix](#small-fix) that would be its own story either way.

Two kinds of finding do not go under it:

- **A part of the story the work leaves out** is an [open question](#open-question) instead, even a part that would make a story of its own: leaving it out is a line drawn around the work.
- **The change's own follow-through** belongs to the change — what it leaves stale or half-done, such as a list, a doc or a caller naming what it changed, and a missing test, a second name or a copied check in code the branch wrote — because acting on it after the merge costs a second PR for the same change. It lands on the branch as a commit, or, where a line drawn around the work leaves it out, it is an open question.

The user **settles** each finding before the merge: **fix it here**, on this branch, **a follow-up PR**, **a story**, or **drop it**. To get there:

1. Ask first whether to settle them [**As you recommend**](#as-you-recommend), even when there is only one: list every finding with your recommendation in that one question, and make **As you recommend** its first option.
2. On any other answer, ask about each finding one at a time ([`SKILL.md`](./SKILL.md) `## Working rules`).

Off a branch, the finding goes in your reply before the push.

## As you recommend

The answer that settles every finding under [**Found in passing**](#found-in-passing) at once, each by your recommendation. It comes from the user, from the prompt that started the run, or ahead of time from the **Found in passing** setting ([`SKILL.md`](./SKILL.md) `## Settings`).

Group related findings into one fix, one PR or one story. Then:

- **A fix here** lands as a commit before the merge.
- **A follow-up PR**, after the merge: take each from the updated default branch through `/up-to-pr` and `/up-ship`, one at a time, in this checkout.
- **A story**: file each through `/up-to-story`, and set the **Ready signal** on it (`/up-orchestrate` `## Settings`) where the project has one: this answer is the user's mark.

Name each new PR and story in your report, so the `/up-orchestrate` coordinator queues and lists them.
