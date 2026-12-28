# Designs are checked and reviewed inside their loop, and the findings go to the designer

When a design turn ends, the editor runs code checks and asks fresh review models to look at what
the turn changed, and sends what they find back to the designing agent as its next prompt. The
review is part of the build, not a step an agent may skip, and every rule below keeps it spending
on what the designer can act on.

## The editor runs the review, not the designing agent

A review step left to the designing agent does not happen: one agent skipped it in every run. So
when a design turn that changed pages ends, the editor's review loop pictures them and asks the
round's review models, each a fresh agent session that can only look: the repository read-only,
every file, terminal and permission request refused. Their findings go to the designer as its
next prompt, marked as the review's (`review` on the user item); it fixes each or declines it with
a reason. Each round is a `review` item in the transcript; the thread is `reviewing` meanwhile,
and Stop stops it.

Nothing starts a round but a turn's end: not time, and not a card's state (ADR 0002). A turn of
variations is never reviewed (ADR 0021). The cost accepted is at least one more agent session per
round; Off is there, marked not recommended.

The briefing also tells a design thread with the design skills that a change setting a rule of the
product rather than of one screen goes on every page and state that has the same thing
(`AgentWays.findShared`), and that a variation not in use is left unless asked for; a change asked
for one page stays there. A review would otherwise flag the pages left behind.

## The person picks the review models and a level, the narrower setting winning

On screen and in code the reviewers are the **review models** (`reviewModels`, each a `ReviewModel`:
agent, model, its name, effort, in turn order) and signing off is **approval**. A **review level**
names the usual settings: Off, Quick (the first model looks and approves alone), Standard (the
models look in turn, all approve), Thorough (all look every round); anything else is Custom
(`levelOf`, `withLevel`). `ReviewSettings` holds `reviewModels`, `eachRound`, `approval`, `goal`,
`on` and `findingsLog`; the project's live under `review` in `ultrapaint.config.json`, a design's in
`Thread.review` (**Review** in the composer's model menu), and the narrower wins field by field
(`reviewSettingsOf`, defaults in `DEFAULT_REVIEW`).

With no models chosen, the strongest model of each signed-in agent reviews, and one the account
refuses is passed over for the next model of its agent until a restart or a sign-in. A model the
person chose is never passed over: one its agent no longer lists is still asked for, and one the
agent refuses shows its error each round. It is kept by its value and by what its agent called it,
and is the one the agent lists by that name now, as a chat's model is (`offeredChoice`), so an
update that gives the value (`opus`) to a newer model changes neither what reviews nor what
Settings › Review shows. Where no model goes by the name any more, or none was kept (chosen before
names were, or saved since by an editor that doesn't know them), the value stands, whatever it
means. A review's rounds, its goal and the findings log keep the short name of the value saved, so
an update in the middle of a review doesn't make its model another.

## A review is a first look and a second, and spends only on what can reach the designer

Fresh looks never converged: each found new majors once the last were fixed, at many times the
cost. So only blockers and majors go to the designer; minors stay in the round for the person to
see. A review model gives every blocker and major, at most three minors a page and no nits
(`REVIEWER_ROLE`). Round 1 is a first look; round 2 a second look, told what the designer fixed
and declined with its reasons, giving back only what is not fixed, any new blocker, and any new
major a fix caused, which names an element the designer changed (`causedBy`; without it, a new major
is let go as one that was there before, as is any on a page looked at whole, which has no list of
what changed). A decline comes back only as a blocker. Two rounds at most (`MAX_ROUNDS`); at the
cap, blockers and majors left are sent once more.

A second look gets only the pages with a finding it checks (`secondLookPages`). When a first look
is satisfied and every model is to approve, the closing round is the models not in the first look;
none left, the review ends approved. A designer that declined every finding and changed no page
ends the run `declined`, never approved. A run logs its reviewer sessions and prompt characters to
`AppLog` as it ends.

Each review model is scored out of 100 by code (contracts' `review`) from its own findings; one
that gave no review has no score, never a guessed one, and does not hold the loop. Scores from
before a change to what reviewers are told or asked for are not compared with those after.

## A round looks at what the turns changed

A round keeps the pages whose tree is not what it was before its turns
(`apps/server/src/services/review/review-scope.ts`), the before read from the designs' history
(`apps/server/src/services/review/turn-befores.ts`, ADR 0018), so a restart scopes the same. A page
only moved, renamed or copied (the same tree, ids aside: `sameTreeAsideIds`) is dropped. On a
changed page the reviewers still get the whole picture and document, and are told the nodes the
turns touched (`touchedNodes`), with a finding elsewhere only if it is a blocker; past 40 touched
nodes the page is looked at whole. Every round is told the findings fixed on its pages before
(`fixedBeforeOf`, at most 10), "Don't ask to undo any of them".

A model that does not answer in `REVIEW_TIMEOUT` hands the round on. A round of more than five
pages is given to each model in parts of five, each its own session, merged as one answer
(`mergeFound`). A page the editor has no picture of is reviewed from its document rather than
waited for (a wait would hold on the person reloading), and its findings in `VISUAL_CATEGORIES`
count as minor.

## The review's method is the design skill's, and the reviewer is told it rather than opening files

How a review judges (what takes judgement first, scope, one finding per problem, the severities
and sign-off, the second look) is written in the skill's `references/review.md`, so an agent
reviewing with the skill outside the editor reviews as the editor's models do. A change to how
reviews judge is a change to the skill. The server's `REVIEWER_ROLE` keeps only the editor's part:
the sandbox, the JSON answer, the categories.

A review model opens no file. It is told, in order: its role; the skill's rules and review method
(`toldRules`); what the product chose, DESIGN.md's prose capped at `DESIGN_MD_LIMIT` and the first
`COMPONENT_LIMIT` components (`toldProductChoices`), with DESIGN.md's decisions not findings unless
they fail accessibility; the request; the pages. Without the product's choices, reviewers flagged
them as faults and the designer declined the same findings round after round.

The request is everything the person said since the thread's brief (`requestOf`): their prompts
and their answers, the newest in full and marked as this turn's, earlier ones cut and the oldest
dropped past a cap. No prompt is filtered out by its words: a filter on words would one day drop a
real request.

## The checks' findings go to the designer, not to the reviewers

Code checks (the `design-checks` package) measure values off the design system on the document and
problems on the page the editor renders for the review. Shown those measurements, reviewers caught
every measurable problem but lost most of the judgement ones, since a review writes about as many
findings whatever it is shown. So the review models are never shown the checks; their findings go
to the designer beside the reviewers', marked as a check's, minor, never holding back approval,
with no score of their own and never put to the person.

A kind of check is sent only once the person rated its findings real at 80% or more
(`SENT_CHECKS`): today `touching-rows` and `off-system`. `groups-apart` is measured but not sent
until a rating deck of it passes. The values off the system are one finding a kind
(`OffSystemKind`).

A check's finding keeps its places (`CheckPlace`). A decline holds for the whole thread while its
place reads the same (`declinedChecksOf`), listed as `carried` and never sent again; nothing in the
editor lifts it, a prompt asking for the fix does. The checks read only what the turns changed
(`changedNodeIds`).

## The person decides a decline the page would show

A review model's finding the designer would decline, where declining leaves on the page what the
finding says is wrong, is put to the person on the question tool before the reply ends, the
agent's call first. The agent declines alone only what changes nothing visible. It writes
`Declined: <number> — <reason>` for its own call and `Declined by the user: …` for the person's;
`declinedOf` reads both into `decidedBy`, kept in the round and the findings log. Matching
questions to findings by their words was rejected as guessing.

A decision the designer leaves for the person goes on the question tool before the turn ends,
never in the last message. A round waits while a question of the turn waits for the answers
(`isOpenQuestion`, `waitsForAnswers`); the next turn's end starts it, so its findings judge the
design the answers decided. A card from an earlier turn stops holding once the person prompts
again.

## Findings are kept by the person, outside every repository

Keeping findings is the person's choice in their profile (`keepFindings`, Settings › Preferences ›
Keep findings), for every project; a project's `review.findingsLog` also turns it on. The log is
`~/.ultrapaint/findings/<project>.jsonl` with its crops, outside git, holding each finding's
category, the rule cited, the skill version and what the designer did. A recurring finding becomes
a check where code can decide it, otherwise a rule of the skill.
