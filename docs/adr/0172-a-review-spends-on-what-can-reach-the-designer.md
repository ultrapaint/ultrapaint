# ADR 0172: A review spends on what can reach the designer

Status: accepted, 2026-11-30, built with UP-223. Amends [0063](0063-the-design-chat-runs-the-method.md)
§5 (the lighter review: what a review model is asked for, and the second look by every model
when all are to approve) and [0171](0171-a-review-round-judges-what-the-turns-changed.md) §4 (a
designer that declined everything). Follows [0066](0066-findings-are-kept-by-the-person-and-triaged-into-gaps.md) (the
findings log), [0081](0081-checks-are-findings-for-the-designer.md) (a second look is never
shown the checks' findings) and [0111](0111-the-review-s-method-is-the-design-skill-s.md) (the
method is the skill's).

## Context

In two client projects over two weeks, 99 review-model runs read about 5.7M input tokens and
wrote 650K. About 90% of the 805 findings were minor or nit. They stay in the round and never
reach the designer (ADR 0063), yet they took most of the output and came back every round. All
35 second looks in the logs came back empty. Some ran after the designer had declined every
finding and changed nothing, and ADR 0171 had such a round look again at the same nodes. Others
were the closing round after a satisfied first look, in which the model that had just approved
the same pages looked again; when the other agent failed, the only working model approved its
own approval. A second look was given every page the round would look at, not only the pages
with a finding to check.

## Decision

1. **A review model gives every blocker and major and at most three minors a page, and no
   nits.** The role says so (`REVIEWER_ROLE`), and its answer's severities are `blocker`, `major`
   or `minor`. How a review judges a severity stays the skill's (`references/review.md`, ADR
   0111), which leaves the answer's shape to the role. Nothing is cut from an answer that gives
   more: the score is computed as before from what the answer holds. Fewer minors raise scores a
   little, so scores from before and after aren't compared, as ADR 0111 did for panel scores.
   Capped rather than dropped: the person still sees small things in the round, and the findings
   log (ADR 0066) keeps some minors, the kind of finding the lab's gaps often come from. The lab's
   section reviewer has its own prompt and is unchanged.
2. **A designer that declined every finding and changed no page ends the run, `declined`.** When
   the round due answers one whose sent findings were all declined, the reviewers' and the
   checks' (`declinedEverything`), and no page's tree changed (ADR 0171), no reviewer starts: the
   answered round's `end` is `declined` (`ReviewEnd`), and the card says "Declined: the designer
   declined every finding". Not "approved", which would say the reviewers agreed. A decline the
   person kept when asked (ADR 0157) is still the designer's answer, and ends the run the same
   way. A designer that declined everything and still changed a page gets its second look, told
   the declines (UP-224); one that fixed a check's finding gets it too, for the checks to measure
   again.
3. **A second look is given only the pages with a finding it checks.** A round's finding keeps
   its pages (ADR 0171), a check's its places (ADR 0156). A second look checks the reviewers'
   findings the round sent, fixed or declined, and the checks' it sent that the designer didn't
   decline (`checkedOnSecondLook`); the review models are still shown only the reviewers' (ADR
   0081). Its pages are those, of the pages the round would look at and those the last round
   looked at, that one of these findings is on (`secondLookPages`). A page the turns didn't
   change is named without touched nodes. A finding stored before it kept its pages, or pages
   none of which the round could show (the server restarted), leave the round's pages as they
   were.
4. **The closing round is the review models that weren't in the first look.** When a first look
   is satisfied while every model is to approve (`handsToAll`), the models that weren't in its
   round, neither looked nor tried to, take the closing round on the pages as they stand. A model
   that approved them, or failed on them, isn't asked again, and never stands in for a closing
   model that fails. With none left, the review ends approved. A closing round in which no model
   could score keeps the first look's verdict. The second look after the designer's fixes is
   unchanged: by every model when all are to approve, the pages having changed.
5. **A run's reviewer sessions are logged as it ends.** The loop counts each reviewer session a
   run starts and the characters of text in its prompts, and logs them to the app's log
   (`AppLog`) when the run ends: `a review of <thread> ended <reason>: <n> reviewer sessions, <c>
   prompt characters`. A run starts at its first round.
6. **The card.** A closing round is titled "Round 2 · last look", and the review's line names
   every model that approved, a closing round's and the first look's (`endLine`).

## Consequences

- In the scripted review, a run whose designer declines everything uses 1 reviewer session
  instead of 2; a run whose only working model approves uses 2 sessions instead of 4, the
  working model looking once instead of twice; a satisfied first look by one of two models uses
  2 sessions instead of 3.
- ADR 0063's "by every review model" for the closing round now reads "by the review models that
  weren't in the first look". ADR 0171 §4 now holds only for a designer that said it fixed a
  finding and changed nothing: the round looks again at the same nodes.
- Real projects are measured from the agents' own usage: the review models' input tokens per
  design turn, a week before and after.
