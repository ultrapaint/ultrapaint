---
id: p12
title: Elements drawn before they are ranked
kind: process
status: wontfix
found: 2026-11-17
source: the Code section in the Design tab (g77), redrawn in place by the 3 Nov redesign
skill: [SKILL.md]
sections: []
---

**Setup.** The 3 Nov redesign redrew every panel of the editor in its design system. It took each
panel's sections as they were and restyled them; the right panel's Design tab kept its Code
section, although a Code tab sat beside it.

**What happened.** The design job names "the screen's job, its primary action and its kind" in one
sentence (step 2), then builds. No step lists what the screen could show and decides, element by
element, whether it serves that job, where it belongs and how often it is needed. So whatever is
there, or whatever the agent can think of, is drawn, at one level. p06 (copy kept because it was
there) is the same failure for words; a check for it in step 6 did not help, which points to a
step before drawing rather than another check after.

**Sources** (research of 2026-11-17, paraphrased): a priority guide lists the screen's content
in order of what matters to its users, with no layout yet, and asks of each item whether it belongs
on the page at all; a product's top tasks are few, usually under ten and often under five; task
analysis sorts tasks by order, hierarchy and frequency; an object-oriented model puts each action
on its object, shown or not by the object's state; for generated interfaces, information is sorted
into must show, should show and never show; and adding things is easy, so knowing what matters
most comes first.

**Proposed.** Step 2 becomes a short written ranking, before the first element:

1. The surface's job and the screen's: "Design tab: change how the selection looks."
2. The object it is about, its state and the user's role.
3. The user's tasks on it, most frequent first, at most five.
4. The one primary action, in the domain's verb, for that state.
5. Every element the screen could hold, inherited or new, each placed: in view, one step away,
   elsewhere (which surface), or nowhere (g78, g79). Elsewhere and nowhere are not drawn.

It is the design's counterpart of the review's inventory (PR #21): written, kept out of the
report, and read again at step 5.

**Test.** Restyle tasks on legacy screens that carry a misplaced or rare element (the g77 section
at 7b86c9bd), and fresh briefs with a rich domain (g78, g79): share of misplaced and rare elements
moved, against the built-in skill; and whether must-show elements stay in view.

**Result.**

- `placement-1`: 2026-11-17, through its gaps on `design-tab-code`: g77 and g79 caught 2/2 by both versions, g78 by neither; the candidate's ranking step shows no gain a recall can see, and its rows moved in-place controls on `element-toolbar` and `layers` (g77's line has the detail). The fresh briefs of g78 and g79 measure the step where it acts, in what an agent draws.
- `gaps-nov18`, decided (the person, 2026-11-19, `decisions/gaps-nov18`): closed as won't fix. The ranking step showed no gain in three rounds, and what it was for shipped instead as plain rules in #56 (g78–g80).
