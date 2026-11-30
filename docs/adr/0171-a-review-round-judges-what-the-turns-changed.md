# ADR 0171: A review round judges what the turns changed, and is told the fixes asked for before

Status: accepted, 2026-11-30, built with UP-215; §4 amended by [0172](0172-a-review-spends-on-what-can-reach-the-designer.md) (a designer that declined everything and changed nothing ends the run). Amends [0063](0063-the-design-chat-runs-the-method.md)
§5 ("the editor's review loop pictures them": the pages a turn changed). Follows
[0060](0060-designs-are-reviewed-in-their-loop.md) (sections edited since their last review),
[0087](0087-the-designs-history-is-ultrapaints-and-git-is-apart.md) (the designs' history),
[0111](0111-the-review-s-method-is-the-design-skill-s.md) (a fix never undoes a fix asked for
before) and [0156](0156-a-checks-decline-holds-until-its-node-changes.md) (the checks read what
the turns changed, from the same before).

## Context

A review round looked at every page file among the files its turns changed, whole, whatever they
did to it. A page only moved to another folder, renamed or copied was a new file, and reviewed
like new work; on a page that changed, the reviewers judged every node, the parts settled in
earlier rounds included. They were told earlier findings only on a second look, and only the
last round's, so a later run could ask to undo a fix an earlier run asked for. In two weeks of
usage logs from two client projects, rounds of 9 to 14 pages followed two-word follow-ups, pages
only moved were reviewed, and one review asked to undo an earlier fix; the review models read
about 5.7M input tokens.

## Decision

1. **A round looks at the pages whose tree the turns changed.** Of the pages the turns it covers
   changed (`turnEnded`, as before), the round keeps those whose tree is not what it was before
   them (`review-scope.ts`). A page's before is its tree before the first of the turns that
   changed it, read from the designs' history as the checks read it (`turn-befores.ts`, ADR
   0156). A page whose diff is empty is dropped. A page gone, as the old file of a move, is
   dropped. A round left with no page is not due, as a round with nothing to review was not.
2. **A page the turns made is looked at whole, unless it is a move or a copy.** A page's id is
   its path, so a page moved or renamed is a new file. A new page whose tree is the same, ids
   aside (design-document's `sameTreeAsideIds`), as the before of a page the turns changed or
   removed, or as a page of the designs they left as it was, is dropped: it was moved, renamed or
   copied. A copy then changed in the same turn is a new page, looked at whole. So is a page with
   no before (a history that can't say), and one that doesn't read as a page.
3. **On a changed page, the reviewers are told the nodes the turns touched.** They still get its
   whole picture and document, since a node is judged against its neighbours. The page's part of
   the prompt says what the designer just changed on it, one line a node: added (the topmost of
   a subtree), changed, moved, and removed with the node it was in (design-document's
   `touchedNodes`). On a first look it adds "Judge these. The rest of the page is there as their
   context: give a finding on it only if it is a blocker." A second look names the nodes and
   keeps its own rules (ADR 0063). Past 40 touched nodes the page is looked at whole: the list
   would say no less.
4. **A designer that answered by declining everything looks again at the same nodes.** The loop
   keeps, in memory, the pages its last round looked at with their touched nodes, as it kept the
   pages; a round after a turn that changed none of them takes those.
5. **The fixes asked for before.** A review model's finding keeps the pages it is on (`pages` on
   contracts' `RoundFinding`, every page of a finding given on several). Every round's prompt
   says, after the pages, the findings the designer fixed on the round's pages earlier in the
   thread: those it was sent and didn't decline, in every answered round of the thread, newest
   first, at most 10 (`fixedBeforeOf`), each as its title, where and fix, under "Fixed before"
   with "Don't ask to undo any of them." The round a second look checks is left out: its fixes
   are what the look checks. A finding stored before it kept its pages is on none.
6. **The round's item names its pages.** A `review` item keeps the pages it looked at,
   repository-relative (`pages`), and the review card says "Looked at" and their names, a page
   gone since by its file's name. A round stored before names none.
7. **A restart changes nothing of it.** The befores come from the history and the round's start
   from the thread's file, so a fresh loop scopes a round as the one before it would.

## Consequences

- A follow-up that changes one node of one page sends that page alone: in the test of nine pages
  renamed beside a one-node change, 1 page instead of 10.
- The reviewers can still raise a blocker anywhere on a changed page. A narrower review never
  skips a page the turns changed, only one whose tree they left as it was.
- The rule "a finding outside the touched nodes only if it is a blocker" is the prompt's; the
  server does not hold a finding to its node, since a finding names where it is in words.
- A page new to the designs that is the same as another page, ids aside, is not reviewed: by
  then it is a copy.
- A page stopped mid-review waits for the next run, whose turns start after the stopped round:
  with no before then, it is looked at whole.
- A fix asked for on a page that was later moved is not told, the finding's page being its old
  path. A designer that answers findings by only moving the page gets no second look: the page
  the last round looked at is gone, and the moved one is a move.
- The checks read only the pages the round looks at, so a page only moved or copied gets no
  check's finding either, as a page left as it was gets none (ADR 0156).
