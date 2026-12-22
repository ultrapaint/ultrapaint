# A release ships the desktop app, the Homebrew cask and the npm command together

One workflow (`.github/workflows/release.yml`) cuts a release: the command's package, the desktop
app for macOS and Linux with their update feeds, the package on npm and the cask in the tap. Nothing
is published that a person could update to before all of it is there.

## A release carries every build before it is published

The workflow drafts the GitHub release, attaches the command's package (by version, and as
`ultrapaint.tgz` so `releases/latest/download/ultrapaint.tgz` always finds it), an AppImage and a
deb for Linux x64, a dmg and a zip for macOS on Apple silicon, and `latest-*.yml`, then publishes
it. Windows, Intel Macs and Linux on arm64 get no build: agents would run unscoped on Windows, and
there is no runner for the others.

The npm package is one for every system, so it holds the relay (ADR 0003) for each the command
runs on, macOS and Linux on x64 and arm64, under 1 MB each: jobs of their own build them before the
package is made, on Linux without a C library, so that an older system runs them. A package for
each system, installed as an optional dependency, would save the other three and add four
packages to publish in step. The desktop app holds the one of its own system, signed with it.

## The macOS app is signed and notarized, and a release fails without its secrets

electron-builder signs every executable with the Developer ID and the hardened runtime, notarizes
and staples, from five repository secrets (`MAC_CERTIFICATE_P12`, `MAC_CERTIFICATE_PASSWORD`,
`APPLE_API_KEY_P8`, `APPLE_API_KEY_ID`, `APPLE_API_ISSUER`). The macOS job fails when they are
missing and verifies the result before attaching it. The entitlements
(`apps/desktop/resources/entitlements.mac.plist`) allow JIT, unsigned executable memory and native
modules of any signer, which V8 and Node need; the server and adapters inherit them, running on
the app's binary. A build without `CSC_LINK` (a fork, a local `pnpm desktop:build`) stays
unsigned.

## The app updates itself from GitHub, and swaps its own bundle on macOS

`Updater` asks GitHub at start, every hour and as About opens (`checkNow`) for the releases since
the one running, with their notes. The macOS app downloads the zip, checks it against
`latest-mac.yml`, unpacks it with `ditto`, and on restart a script puts the new bundle where the
running one is. It keeps this swap rather than Squirrel, though signed, because it already works,
is one way for every copy, and lets an unsigned copy update to a signed release. An AppImage
updates through electron-updater; a deb, or a copy that cannot replace itself, is downloaded by
hand, saying why. About says only what its own check found (`UpdateCheck`): "Up to date" never
stands for a check that failed or never ran.

## A release's notes are its highlights, from CHANGELOG.md, checked before tagging

A release's notes end at `<!-- install -->`: what comes before is what the app's update card
shows, and the GitHub release above its install instructions. It is the version's section of
`CHANGELOG.md`, one to five highlights of a bold name and one sentence each, then two lines the
workflow writes: "Plus N more fixes and improvements." (the `feat:` and `fix:` commits that change
the app, less the highlights, left out at none) and "N changes since v<previous>", linked to the
comparison of the two tags. The agent that raises the version drafts the section in the release
pull request from `scripts/release-notes.ts draft` and the pull requests merged since; the
maintainer edits it there, and merging approves it. The workflow checks the section's shape as it
reads the version, before it tags, and refuses a version whose section is missing or out of shape:
there is no fallback to the commit list, which reads as a wall nobody reads, and a release
published before the highlights keeps its notes.

Not a line from every `feat:` pull request (parallel branches conflict on one file, and it lists
rather than chooses), nor text typed into the workflow or edited on the draft release (unreviewed,
and kept nowhere), nor free Markdown or a structured file the workflow renders (the card's shape
would depend on who drafts it, or need a format of its own).

## The command is published to npm as `ultrapaint`

The workflow's last job publishes the same tarball to npm with provenance, before the GitHub
release is published, so a release is never out without its package; a version already on npm is
left alone. Trusted publishing authenticates it (`NPM_TOKEN` only for the first publish). A
version cannot be published twice, so a release failing after the npm step is finished by
re-running the last job, never by re-releasing the version.

## The release starts the tap's workflow

The cask lives in `ultrapaint/homebrew-tap`, whose `follow.yml` rewrites its version and checksum,
hourly and on dispatch. After publishing, the release starts it with `HOMEBREW_TAP_TOKEN`, a
fine-grained token that can run the tap's workflows but not write the cask. A failed start only
warns: the release has worked and the tap's schedule catches up. The token expires yearly. The cask says `auto_updates true`, so
`brew upgrade` leaves an app that updated itself alone; it links the command (ADR 0005).
