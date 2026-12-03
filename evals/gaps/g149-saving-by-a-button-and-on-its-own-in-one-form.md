---
id: g149
title: Saving by a button and on its own in one form
kind: missing
decides: product
status: open
found: 2026-12-03
source: the text study texts-forms-dec03 (rules t-forms-32; 6 claims, catalog claims.gap = g149), checked on the five designs the shipped skill made from new briefs
skill: [references/kinds/settings.md, references/kinds/form.md]
sections: []
---

**What happened.** Two of five designs: workspace settings' 'Allow guests' switch sits in the form saved by 'Save changes' and waits for it; patient intake saves a draft on its own while 'Register patient' submits. (Round `tx-opus`, `studies/texts-forms-dec03/check/tx-opus.md`.)

**The sources.** One source: a form saves explicitly by default; a switch, a segmented control or a custom menu outside a form applies at once; a switch never sits in a form with a Save button. (Merged rules `t-forms-32` in `studies/texts-forms-dec03/ground/`.)

**The skill now.** `settings.md`, Saving: "One page saves one of the two ways." Nothing on a switch inside a saved form. A draft saved on its own beside the final submit is the skill's choice (g90) and stays.

**Proposed.** **Every way**: one form saves one way, and a control shows whether its change is saved; a page whose fields all save on their own has no Save.

**The ways**: (a) a switch applies at once and never sits in a form with Save, which takes a checkbox instead; (b) a switch inside a saved form waits for Save, its label saying so.

**The default**: (a).

**Test.** A fresh-brief round on briefs that give it a case, Opus designing, 2 runs of each setting: one setting for each way the design system names (DESIGN.md for a value, a pattern for behaviour, ADR 0194), and one silent. It passes when every design keeps **Every way**, follows the way named, and takes the default when none is.

**Result.**
