# ADR 0168: Review models are told what the product chose

Status: accepted, 2026-11-30. Amends 0063 (what a review model sees), 0077 and 0111 (what a
reviewer that opens no file is told). Follows 0065 (DESIGN.md holds what the product chose).

## Context

A review model opens no file (0063): it was told its role, the skill's rules (0077, 0111), the
person's request and the pages. The designer it reviews was briefed with DESIGN.md's whole body
and the design system's components. The two judged the same page against different facts, and
the reviewers flagged the product's own choices as faults: in the usage logs of two client
projects over two weeks, 19 of 27 first looks in one called the system's own text colour role an
off-palette value; reviewers asked for a Badge member DESIGN.md rules out and for a component the
system does not have; one typographic choice was raised again in 6 sessions; in the other, 5 of
the 10 majors the designer declined were choices DESIGN.md records (UP-216, from the analysis of
26 Nov). Each was declined and raised again.

## Decision

**A review model is told what the product chose**, after the skill's rules and before the
request, by one pure function the lab can adopt (`toldProductChoices`, contracts' `review`):

- **DESIGN.md's prose**: every `##` section in its order, as the designer is told it, without
  the front matter and the fenced `yaml` token blocks (design-md's `proseOf`): the pages'
  documents carry the values they use.
- **Its cap**: 12,000 characters of the sections' text (`DESIGN_MD_LIMIT`). Past it, every
  section longer than an even share is cut from its end to that share, at a word, and says it was
  cut; a shorter one stays whole. This repository's DESIGN.md is 14,536 characters, 11,601 of
  them prose, and is told whole.
- **The components**: one line each as the designer is given them (`componentLine`), the first 60
  (`COMPONENT_LIMIT`, contracts' `catalogue`, which the briefing uses too) and a count of the
  rest; a fix that needs a component not listed says the design system lacks it, or may lack it
  when the list was cut.
- **Nothing without a DESIGN.md that says something**: the review reads as it did.
- **The role says how to judge it**: what DESIGN.md decides is not a finding unless it fails
  accessibility, and a finding against DESIGN.md, or one that holds DESIGN.md wrong, quotes the
  line it goes against, so the designer tells a product choice from a mistake and the person
  decides on DESIGN.md (`REVIEWER_ROLE`).

The review loop reads it once per review, through the briefing, which reads DESIGN.md and the
components for the designer (`ProjectBriefing.forReview`).

## Consequences

- 0063's "reviewers see the picture and the page's document, not the repository's other files"
  now has one exception, told rather than opened: DESIGN.md's prose and the component list.
- A review prompt grows by up to about 12,000 characters of prose and 60 component lines,
  less than one page's document.
- The checks (0081) are unchanged: they measure values off the system, not DESIGN.md's prose.
- **The editor and the lab differ until the lab adopts it.** 0111's "the editor and the lab
  review alike" holds for the method; the lab's reviewers (`evals/src/section-review.ts`) are not
  told what the product chose yet. They adopt `toldProductChoices` in their own story, once a lab round
  shows it does not lower recall on the gaps.
