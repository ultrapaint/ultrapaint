---
id: g102
title: A screen designed in one theme of those the product ships
kind: missing
status: open
found: 2026-11-30
source: UP-307 (a page in a theme of its own, and views in another theme; ADR 0178), the person's request
skill: [SKILL.md, references/color.md]
sections: []
---

**What happened.** The person asked for a screen to be designed in light and then seen in dark
beside it: "you create one screen in the light theme and then a view for the dark theme … only if
your design system allows it, and this should also be clear in DESIGN.md". The editor now draws a
page's views in another theme (ADR 0178), and DESIGN.md's Colors section says which themes the
product ships (`Themes: light and dark. Every screen is designed for each.`), but nothing tells
the agent to design a screen for each of them: it draws and checks the page in the one theme it
opens in, and a surface, a border or an image that holds in light can vanish in dark unseen.

**The skill now.** `references/color.md`: "Read every token's value in every theme the system has
and compute each pair you set … a fill that works on light may vanish on dark", and its table's
"A contrast claimed and not computed, or computed in one theme only". It computes contrast per
theme; it does not ask for the screen to be looked at in each theme, nor for a view in each.

**Proposed.** Where DESIGN.md's Colors section names two themes or more, the agent gives the page
a view in each other theme (`set_frame`'s views, `"1440 dark"`), looks at each with
`get_screenshot`'s `theme`, and fixes what fails there: a value set by hand that a token would
switch, a surface or a border that disappears, an image or an icon without a dark counterpart. A
product that ships one theme is designed in it alone.

**Test.** A fresh-brief round on a design system of light and dark, its DESIGN.md saying both:
count the pages given a view in dark and the faults left in dark (values off the tokens, surfaces
that vanish), the candidate against the shipped skill.

**Result.**
