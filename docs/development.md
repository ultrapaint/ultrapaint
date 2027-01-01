# Development

```bash
pnpm install
pnpm dev                                        # server and editor with hot reload, ports printed at start
pnpm dev -- --config ../your-repo/ultrapaint.config.json   # against a configuration file
pnpm dev -- --ephemeral                         # save nothing
pnpm test && pnpm typecheck && pnpm lint
```

`pnpm dev` is `ultrapaint --dev` run from the checkout, with ports in 4600–4679 derived from the
checkout's path, or the next free pair when those are taken, so several worktrees, and the
installed command on 4770, run side by side (`ULTRAPAINT_PORT` and `ULTRAPAINT_WEB_PORT` win). It
keeps its settings in `~/.ultrapaint` unless it is given `--config` or `--ephemeral`. Your own
folder (your name, findings, chat preferences) is `~/.ultrapaint` too; `ULTRAPAINT_USER_DIR=<dir>`
(or `--user-dir`) puts it at `<dir>/.ultrapaint` instead, whatever the storage
([ADR 0004](adr/0004-settings-and-state.md)). It reads the design skill from the release
`apps/server/package.json` pins (`apps/server/node_modules/@ultrapaint/skills/skills/ultrapaint/`)
when it starts, and restarts when a file of the skill changes, as `pnpm install` does when the pin
moves; `ULTRAPAINT_SKILL_DIR=<dir>` reads another skill folder instead, a clone of
`ultrapaint/skills` to try a change to the skill in the editor
([ADR 0022](adr/0022-the-design-skill-is-a-core-and-its-references.md)). Read
[`AGENTS.md`](../AGENTS.md) before writing server code.

`ultrapaint mcp` is a Rust program (`apps/relay`,
[ADR 0003](adr/0003-the-editor-answers-agents-over-mcp.md)): with Rust installed (rustup),
the command and the tests build it when they need it, at the version
`apps/relay/rust-toolchain.toml` names. An agent that starts it from the checkout waits for that
build, some ten seconds after the relay changed: `pnpm -F @ultrapaint/relay build` does it
beforehand. Without Rust the editor runs, the relay's tests are skipped, and `ultrapaint mcp`,
`ultrapaint check` and `ultrapaint pngs` from the checkout say what is missing; CI always checks it.

The Controls page shows every wrapper of `apps/web/src/components/ui` in its variants and states,
light and dark and in each colour preset: `/controls.html` on the editor's address under `pnpm dev`,
or `pnpm --filter @ultrapaint/web exec vite` alone. No build has it. A wrapper's section is the file of
its name in `apps/web/src/dev/sections/`, and a test fails for a wrapper without one. An element with
`data-force="hover"` (`focus-visible`, `active`) is drawn in that state.

The desktop app on another machine shows this checkout's sources as they change: `pnpm
install:cli` here, then in the app an SSH project on this machine (over Tailscale, say) with the
command `ultrapaint --dev`. The editor reloads and the server restarts as files change; only
`apps/desktop` itself needs the app rebuilt there.

**Ultrapaint Dev** is the desktop app from a checkout, beside the installed one
([ADR 0005](adr/0005-a-command-in-the-repository-and-a-desktop-app-around-it.md)): `pnpm desktop:dev` starts it, with
its own name, data and a blueprint past the tab strip's +. Each local project it opens runs this
checkout's `ultrapaint --dev`, live. When `main` moves ahead, its update item lists the new
commits, and Pull and restart pulls them (fast-forward only, `pnpm install` when the lockfile
changed), builds what changed and starts it again. On a Mac the same command makes Ultrapaint
Dev's own app in the checkout (`apps/desktop/.dev-app/`), so Spotlight finds it and it can be kept
in the Dock; opened from there it starts at once on the last build. Should that app misbehave,
delete `apps/desktop/.dev-app` and the next start makes it again. An `~/Applications/Ultrapaint
Dev.app` from before can be deleted. The checkout to keep for it is a clone on `main`, such as
`~/Code/ultrapaint/ultrapaint`.

`pnpm pack:local` makes the package a release carries, in `dist/ultrapaint-<version>.tgz`. A
release is made by hand: a PR raises the version in `package.json`, then the **Release** workflow
in the Actions tab tags the version `main` holds and attaches the package.

## Working in parallel

Every task runs in a worktree of its own ([ADR 0026](adr/0026-work-lands-through-a-pull-request-from-a-worktree.md)):

```
~/Code/ultrapaint/                      a plain folder, not a repository
  ultrapaint/                           the clone: always on main, never edited
~/.t3/worktrees/ultrapaint/<thread>/    a task: a worktree on its own branch
```

- **`~/Code/ultrapaint/ultrapaint`** is the T3 project. It stays on `main`, T3's `autoPull` keeps
  it at `origin/main`, and nobody edits it. A commit made in any worktree is in its `.git` at once.
- **A task** is a T3 thread in worktree mode, in a folder of its own under
  `~/.t3/worktrees/ultrapaint/`, on a branch of its own ([`docs/agents/checkout.md`](agents/checkout.md)).
- **A worktree has of its own** its `node_modules`, installed by T3's setup script
  (`pnpm install --frozen-lockfile --prefer-offline`) when the worktree is made; its port pair
  for `pnpm dev`; and its `.ultrapaint/`, the state of an editor dogfooding on it. Nothing is
  copied in: a plain `pnpm dev` keeps its settings in `~/.ultrapaint`.
- **Landing on `main`**, through a pull request
  ([ADR 0026](adr/0026-work-lands-through-a-pull-request-from-a-worktree.md)):
  1. commit on the work's branch, staging each file by name;
  2. `git fetch && git rebase origin/main`;
  3. `pnpm typecheck && pnpm test && pnpm lint`;
  4. push the branch and open a PR (`/up-to-pr`); CI's `check` job proves its head, and it is
     rebase-merged (`/up-babysit`, `/up-ship`).

  A direct `git push origin HEAD:main` after step 3 is made only when the person asks for one. A
  push refused because `main` moved goes back to step 2. The worktree is deleted in T3 once its
  work is on `main`.

## Where things are

- `apps/web` — the editor (React, Tailwind, ui-sdk behind `src/components/ui`, ADR 0023). It talks to the origin it is served from and touches nothing of the machine.
- `apps/server` — local backend on the Effect 4 runtime: settings, pages and canvases, design documents, component files and the design system, undo, git where there is one, the snapshot store, ACP threads.
- `apps/relay` — the relay `ultrapaint mcp` is (ADR 0003), in Rust: it finds an outside agent's project, starts its server when none runs and passes messages between them. `apps/server/scripts/relay.ts` builds it, with the facts it answers from.
- `packages/contracts` — Effect Schema for everything on the wire, the document format included, and the `RpcGroup` that is the editor's API.
- `packages/design-document` — the document format's pure code: tree walks, ids, the operations every edit is made of, tokens and the CSS a node is drawn with, a system component's look as CSS, an instance's slots (what fills each, how each lays it out), an app component's instance as the nodes it draws, a node's JSX with the classes a style system writes.
- `packages/framework-api` — what a style system gives the server.
- `packages/preview-core` — the editor's frames (`Preview`), drawn in its page by a renderer mounted through `RenderToCanvas`: shadow roots, the design's look set once, what to draw, measuring, hit-testing, pictures, text editing, the presentation's navigation.
- `packages/system-components` — the editor's own components on ui-sdk (ADR 0015): the catalogue over the component files (`catalogueOf`), their components, their default look and each frame's containment. A system component is written in its family's directory (`src/families/<family>/`: `catalogue.ts`, `looks.ts`, `layout.ts` and `views.tsx`, with what families share in the `*-kit` modules beside them); `catalogue.ts`, `defaults.ts`, `look.ts` and `components.tsx` put the families together, and the package's tests fail on a part its view never draws and on a component without a look.
- `packages/renderer-react` — draws design documents with the editor's React: elements, system components and app components (`renderToCanvas`).
- `packages/figma-import` — reads a `.fig` file: its frames to design documents by fixed rules, with a mapping that says what each Figma component becomes, and its variables and styles as tokens.
- `packages/html-import` — turns pasted HTML into design nodes by fixed rules (ADR 0010): its inline styles and its classes, read by the style system's class reader, as fields, values with a token as the token, the form controls, measures, dialogs, menus, bars and sections that open HTML names, and the controls a page draws itself, as system components, and what it cannot carry counted in warnings.
- `packages/framework-react-vite` — the Node side for React + Vite: repository detection and the application a repository can start from, whose starter has a component of its own on ui-sdk for each system component (`starter-components.ts`, each source in its family's module in `starter/`, ADR 0015): a new system component comes with its starter component, and the package's tests draw it, open it, typecheck it and compare the sizes it declares with the canvas's. `pnpm measure:components` measures both in a headless Chrome, by hand, after a change to a component's size on either side.
- `packages/style-tailwind-v4` — the Tailwind v4 style system: tokens read from and written to `@theme`, the theme scan, what the code's classes use and their rewrite, a node's utilities for the Code tab.
- `packages/design-checks` — the design checks a program can make of a rendered page (ADR 0020), pure and free of Effect: the code that runs in the page (its layout read as blocks, lines and rules; the audit of contrast, control edges, surface tones, touching rows, clipped text, names that can't truncate, targets) and the findings made from what it read. The editor runs them on the page it draws for the review (ADR 0020). It holds the build check too (ADR 0017): `scroll.ts` scrolls a build's page through, in the server's browser, and leaves out what a design seldom shows of what that brought, `hidden-again.ts` hears what the page's observers of the window tell it and has the page show what hid again as it was scrolled, `still.ts` holds its animations at their end and has the rules a still frame (`preview-core`) holds a design's with, `record.ts` reads every element a page shows, `seen.ts` takes out the texts nobody sees, `styled-pictures.ts` reads an icon a build draws in the styles of its button as an element, `build-check.ts` pairs a design's elements with a build's and says how they differ, with `image-pairs.ts` finding which image of one stands for which of the other, `cells.ts` reading what the cells of a row draw together, `lattice.ts` finding from the places of a grid's cells where the line between and around them lies, `edges.ts` finding what draws a line along the edge of a box and saying on which sides two borders differ, `soft-shadows.ts` saying which shadow around a box is seen, `lines.ts` reading the lines of a row that breaks and `colours.ts` comparing colours and borders, and `pictures.ts` draws the side-by-side picture and compares two pictures, the last two run in a page by the server's browser.
- `packages/design-md` — `DESIGN.md` in the open format (ADR 0014), pure and synchronous: its front matter's tokens and `##` sections read, the design system mirrored into the front matter, the document's values merged with the design system's, and the file written back with the rest left as it is.
- `packages/acp` — the only module that imports the ACP SDK, behind an `AcpAgent` Effect interface; agent launch configs are data.
- `packages/client-runtime`, `packages/shared` — the editor's RPC connection (reconnects, typed requests, events) and small utilities.
- `apps/desktop` — the desktop app: an Electron window around the same server and editor, its project list, the server it starts per project, the agents' adapters bundled and run on Electron's Node, the agents found, downloaded and signed in; `pnpm desktop:dev` and `pnpm desktop:build`.
- `scripts/command.ts` — the `ultrapaint` command run from a checkout, with its `--dev` mode; `scripts/cli.ts` is it on the PATH and `scripts/dev-runner.ts` is `pnpm dev`, that mode with development's ports and settings. `scripts/packed.ts` is the release package's command, which `scripts/pack.ts` bundles: the server's own process.

## Background

Records of the first build, kept for their evidence. What they measured is superseded: screens
are design documents, not TSX ([ADR 0009](adr/0009-designs-are-design-documents.md)), and the canvas draws
the editor's own components, not the repository's in iframes
([ADR 0015](adr/0015-components-system-and-app-and-their-instances.md)).

Storage verdict: [`docs/decisions/storage-format.md`](decisions/storage-format.md).
Spike results: [`docs/feature/spikes/findings.md`](feature/spikes/findings.md).

## Design decisions

- [What the project is for](PROJECT-GOAL.md)
- [The decision records](adr/README.md), one per area: the server's modules, agents, MCP,
  settings, the command and the desktop app, design documents, canvases, the design system,
  components, the review loop, the design skill and the rest.
