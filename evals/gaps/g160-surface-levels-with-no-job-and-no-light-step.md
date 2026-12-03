---
id: g160
title: Surface levels with no job each, no step for light, and a depth that changes with the width
kind: missing
decides: product
status: open
found: 2026-12-03
source: the person's doubt about the surfaces of their party-game app's DESIGN.md (colour tokens and "Colour rules"), 3 Dec
skill: [SKILL.md, references/surfaces.md, references/review.md]
sections: []
---

**What happened.** The app stacks the window's background, on wide screens a boxed column, cards,
then fields and filled controls inside the cards. Light mode has five surface tokens: 97%, 100%,
99%, 97%, 96% oklch lightness. That is about three levels that can be seen, 1–3% apart, and the
fill meant for inside a card is the page's own colour. The column is a layer on the web and not on
a phone, so one card sits one level deep on a phone and two on a wide screen. The file says no job
takes any level. The person asked whether there are too many layers, whether the steps are enough,
and whether surfaces should be defined more strictly. It is one sample; the question is the
skill's.

A pilot read 40 app screens' pixels (`studies/surface-layers-pilot-dec03` in the data folder): on
the 35 light ones, one level 12, two 16, three 7, four none; the steps fall in two clusters, about
0.009–0.018 and about 0.021–0.041, every one under the dark step the skill gives.

**The skill now.**

- `references/surfaces.md`: four levels (sunken, default, raised, overlay), each with what it is
  for; "A tone step of the system's surfaces is about `0.045` of `oklch` lightness in dark."
- `SKILL.md`, Surfaces: "A surface inside another sits one tone step apart, in both themes."
  Spacing: "Nesting stops at three containers: past that, a heading and a gap."
- `references/review.md`, F4: "A surface inside another of nearly the same tone, in either theme".
- The editor's `surface-tone` check (`packages/design-checks`) flags a nested surface under `0.045`
  in either theme, so it flags every light step the pilot found.

Nothing says the step in light, nor whether a hairline on the same tone counts as a step, nor
which job (the window behind a column, the page, a card, a field, a well) takes which level, nor
when a new level earns its place, nor what happens to the levels when the width adds or removes a
container. Related: g05 (nested surfaces too close, dark), g44 (a dialog below the page), g99 (a
control's fill judged off its surface), g77 (an element on a surface with another job).

**Proposed.** A draft, to be finished from the evidence the **Test** gathers.

- **Every way** (the skill states it):
  - Each job has one level, named in the design system: the backdrop (the window behind a boxed
    column or a floating shell), the page, a group (a card, a panel), a well, an overlay; fields
    and filled controls are judged against the level they sit on (g99).
  - A job keeps its level at every width. Where a wide screen boxes the content in a column, the
    window around it is the backdrop, a level below the page, and the column keeps the page's
    tone, so a card is one level above the page on a phone and on a wide screen alike.
  - A new level earns its place only for a job that needs to be found as one and that spacing or
    a heading cannot hold (Spacing's "each job sits on its own quiet surface"). Under an overlay,
    at most three levels of tone show at once: backdrop or page, group, well or field.
  - Two levels that meet are one step apart, the step being the theme's: the dark one and a light
    one, each measured.
- **The ways**: a group set apart by a step of fill; by the same tone and a hairline; nested
  groups alternating between two tones rather than stepping on.
- **The default**: from the measure (the step in light; which way well-made screens take most).

Checks to try with it: F4 and the `surface-tone` check take the theme's step and accept a
hairline on the same tone; a new row and check for more than three levels under an overlay, and
for a surface whose level against the page differs between two widths of the same screen.

**Test.**

1. From the pixels, free: the pilot's measure, its hairline test fixed, on the app and phone
   corpus (about 3,300 screens): levels a screen, the step between nested surfaces in each theme,
   and whether a hairline draws the edge.
2. From a model, on the screens with two levels or more: which job each measured surface does,
   from a picture with the surfaces numbered; and on wide screens with a boxed column, the
   column's tone against the window.
3. From the text sources once read (the layering and tonal-surface sections of the open design
   systems): the rules for which job takes which level, merged with 1 and 2.
4. A fresh-brief round, the candidate against the shipped skill, on briefs with a boxed column at
   two widths and nested groups, in both themes: counted from the rendered pages by the checks
   above (levels, steps, a level that moves with the width), with the product way set and unset.

**Result.**
