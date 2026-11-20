---
id: g74
title: A brand page's headline set lighter than the brand asks
kind: missing
status: done
found: 2026-11-11
source: the outside landing rounds `out-land` and `out-land-none` (Opus in Claude Code, plain React app, 2026-11-11), judged per run and blind pairwise; kept by the person in `decisions/skill-plan-nov11`
skill: [SKILL.md, references/typography.md]
sections: []
---

**What happened.** On `kit-b-waitlist` run 2 the headline was `56px` medium, its first line muted. The person, judging it against the no-skill page: "The run with the skill is better. Still the gradients from the texts were not detected correctly. The top row of the text should have a top to bottom gradient where on top it's more grey and at the bottom is white. The bottom line is a left-to-right blue to purple color. Also the font should be slightly bolder." On `kit-a-pricing` the per-run judge counted a semibold headline against the skill's rule, so the evidence points two ways. Pictures: `gaps/g74/`.

**The skill now.** `SKILL.md`, Type: "A display headline ranks by size: regular or medium, bold only when the brand calls for it." `references/picture.md` keeps a picture's colours and type, and says nothing of gradient-filled words.

**Proposed.** Not yet a rule: collect the person's reading of more brand headlines first. When a picture is given, `picture.md` keeps a headline's gradient and weight as the picture has them (see g54).

**Test.** The held-out pages' headlines, judged; the person's look at the in-sample Kit B runs.

**Result.**

- `held-ship`, `held-pp`: 2026-11-11, six `held-*` pages from facts briefs, 2 runs each, Opus designs and judges. The per-run judge raised a display weight lighter than the brand: shipped 2 ("Thin literary serif where the brand asks for bold type", held-brand-2), candidate 3 ("Display weight not read from the brand", held-form-page ×2, held-auth-docs). Still no rule: the person's reading of the in-sample Kit B headlines comes first.
- `lab-nov20`, answered (the person, 2026-11-20): of four brand pages beside a shipped run (three
  held out, Kit B in-sample), Brand 2, Kit B and Brand 8 set the headline lighter than the brand asks; Brand 7 does not.
- `fx-opus-dw`: 2026-11-20, `held-brand-2`, `held-auth-docs`, `kit-b-waitlist` and `held-form-page`
  (the control, whose brand is regular), 2 runs each, Opus in Claude Code designing with
  `candidates/display-weight` (the display weight by character, technical `600`, humanistic `500`,
  expressive `800`, a thin face only for a literary or luxury brand; T7 turned to flag a headline
  lighter than its character), against `held-ship` and `out-land` (the same "regular or medium"
  rule). The hero's computed weight, read in Chrome at 1440px, shipped → candidate: Brand 2 `400`
  serif → `800`, `700`; Brand 8 `500`, `600` → `600`, `600`; Kit B `500`, `500` → `600`, `600`;
  Brand 7 `500`, `500` → `700`, `600`, against a brand set at about `400`. The three brands the
  person flagged move toward their brand; the control moves away from it. The pairs are asked in
  `decisions/lab-nov20b`.
- `lab-nov20b`, decided (the person, 2026-11-20): candidate run 1 is closer to the brand on Brand 2,
  Brand 8 and Kit B; on Brand 7, "in terms of just the font, the shipped one, but the candidate
  run 2 is a bit better looking even tho the font is a bit too boldy". Ship it with a clause for
  the light brand. Shipped in `SKILL.md`, Type: "A display headline ranks by size, at its
  character's weight: technical `600`, humanistic `500`, expressive `800`; a brand set light and
  friendly keeps `400–500`; a thin face only for a literary or luxury brand", with the same in
  `references/typography.md` and the review's T7 row turned to flag a headline lighter than its
  character. The clause has its own 2 runs on `held-form-page` (`fx-opus-dw2`) before g74 is set
  done.
- `fx-opus-dw2`: 2026-11-20, `held-form-page`, 2 runs, Opus in Claude Code designing with the skill
  as shipped here (the weight by character and the light-brand clause): the hero at `600` in both
  (Figtree, Inter), read in Chrome at 1440px, against a brand at about `400`. Both read the
  product as technical: the facts brief gives none of the brand's type, so the clause had nothing
  to act on. `600` is the weight of the first candidate's run 2, which the person found "a bit
  better looking". Asked in `decisions/lab-nov20c`.
- `lab-nov20c`, decided (the person, 2026-11-20): "with the clause it's okay". g74 is done. The
  person's two other findings on the same runs are gaps of their own: the headline's line length
  (g84) and the description's size and colour (g85).

