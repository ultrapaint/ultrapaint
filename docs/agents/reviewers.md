# Reviewers

Settings for [`/up-babysit`](../../.agents/skills/up-babysit/SKILL.md), whose step 8 decides
when a PR earns an external review. Its `## Settings` section defines each one.

## External reviewers

None. A PR is reviewed by our own `/up-code-review`, on both its axes, and merges once CI's
`check` passes ([`validation.md`](./validation.md)). No external reviewer is requested.

A reviewer without a row is never requested. To enable one, install it on the repository first,
then add its row.

### CodeRabbit

CodeRabbit has no row. A comment or a neutral `CodeRabbit` check it may still post on a PR is not
a review, and holds no merge. `.coderabbit.yaml` keeps it off the pack's files
(`.agents/skills/**`, `.claude/skills/**`), whose findings go to `epicparty/skills`.
