# Release

Settings for [`/up-release`](../../.agents/skills/up-release/SKILL.md), which a person starts
when a batch of merged changes is ready. `/up` `## Settings` defines each one.

## Releases

Tags by hand, cut by the **Release** workflow
([`.github/workflows/release.yml`](../../.github/workflows/release.yml)) run from the Actions tab
on `main`, never after every merge.

- **The version:** raised first in the root `package.json` by a PR of its own, one commit
  `chore: release v<version>`, rebase-merged once `check` passes; the workflow releases the version
  `main` holds and pushes only its tag, never a commit: the version reaches `main` the way any
  change does (ADR 0026).
- **The highlights:** the same commit adds the version's section to `CHANGELOG.md`, `## v<version>`
  first under the title, holding one to five highlights, each `- **Name.** One sentence.` of what
  a person can now do. Draft them from `node scripts/release-notes.ts draft <previous tag>
  origin/main` (the `feat:` and `fix:` commits that change the app) and the PRs merged since
  (`gh pr list --state merged --search "merged:>=<previous tag's date>"`), choosing what matters
  most to a designer; the person edits them in the PR, and merging it approves them. Check the
  section with `node scripts/release-notes.ts check <version>`: the workflow runs the same check
  before it tags, and refuses a missing or malformed section (ADR 0006).
- **The tag:** `v<version>`, such as `v0.1.5`. The batch is the commits since the last one
  (`git describe --tags --abbrev=0`).
- **What publishes:** a draft GitHub release with the command's package (`pnpm pack:local`), then
  the desktop app built from the tag on Linux and macOS with its installers and update feeds
  attached, then the release published. AppImages update to it, and the workflow starts the one
  in `ultrapaint/homebrew-tap` that points the Homebrew cask at it, so the cask follows within
  minutes (ADR 0006; the tap's hourly schedule is the fallback).
- **The receipt:** the published GitHub release for the tag (`gh release view v<version>`), with
  the package and the installers attached, and the cask's version once the tap's run ends
  (`gh api repos/ultrapaint/homebrew-tap/contents/Casks/ultrapaint.rb -H "Accept: application/vnd.github.raw" | grep '^  version'`).
- **Bump rules:** the pack's, from `/up` `## Settings` under **Releases**.
