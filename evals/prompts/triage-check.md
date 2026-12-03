Review models found the problem below in several designs. Decide whether it should become a gap
of the design skill: a place where designs made with the skill go wrong, which the lab then tries
to prevent with a change to the skill.

The skill is `skills/ultrapaint/` in this repository: `SKILL.md`, its core, holds every rule and
names the reference in `references/` that holds each one's detail. The gaps already recorded are the files of `evals/gaps/` (`README.md` says what a
gap is). Read what you need of both before answering.

Answer:

- `real`: the findings describe a real defect a person would notice or that breaks a rule of the
  skill, not one reviewer's taste.
- `general`: it would hold for designs beyond these, in other products; a problem only these
  screens could have is not general.
- `kind`: `missed` when the skill already has a rule that prevents it (it was not applied),
  `missing` when it has none, `process` when it is about how the skill is run (reviewing,
  checking, briefing) rather than what it says.
- `decides`: `skill` when one answer holds for every product, maybe with a condition the brief
  settles; `product` when two or more ways are right for the same users and each product picks
  one (`README.md`, "Who decides"). For `product`, `proposed` has three parts: every way, the
  ways, the default.
- `rule`: for `missed`, the rule as `<file> › <heading or table row>` (`SKILL.md › Spacing`,
  `references/kinds/dialog.md › The footer`), quoted briefly; empty otherwise.
- `gap`: the id of a gap in `evals/gaps/` that already covers this problem (`g12`), or empty.
- `title`: the gap's title, the problem in a few words ("Groups as close as their rows").
- `happened`: two to four sentences: what the reviews found, where, and why it matters.
- `proposed`: the rule or check to try, in the skill's voice, short and specific; for `missed`,
  what would make the existing rule applied (a wording, a row in its file's check table).
- `test`: how a lab round tells whether the change works, in a sentence.
- `skill`: the skill's files it concerns, as paths from `skills/ultrapaint/`.

The problem: **{{title}}**

{{findings}}
