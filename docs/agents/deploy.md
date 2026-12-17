# Deploy

Settings for [`/up-ship`](../../.agents/skills/up-ship/SKILL.md). Its `## Settings` section
defines each one.

## Deploy

None. Nothing deploys on a merge to `main`, so ship ends at the merge and says so.

A release is made by hand, and only when the person asks for one (`/up-release`):
[`release.md`](./release.md) says how it is cut and what it publishes. Its receipt is the
published GitHub release for the tag (`gh release view v<version>`).
