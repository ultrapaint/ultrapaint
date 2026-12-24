# Where things are

- `docs/development.md`: the package map and the dev commands. Read it before a change that
  crosses packages.
- `GLOSSARY.md`: the name of each concept and the module that owns it. Code, docs and commit
  messages use its names; a new concept gets its entry there.
- `docs/adr/`: one decision record per area, indexed in `docs/adr/README.md`. Read the area's
  record before changing a behaviour in it. A decision that passes the three-part test in
  `.agents/skills/up/DECISIONS.md` becomes a section of its area's record, which is edited in
  place to say what holds now; every other decision stays in its story. A new record is for a
  new area only.
- `docs/TESTING.md`: how tests are written. Read it before writing one.
- `.agents/skills/`: the `up-*` workflow skills (`## Agent skills` below), used as they are and
  never edited there, and a link to the design skill. Where one asks for a form this repository
  does not have, this file, `GLOSSARY.md` and the existing ADRs give the form.
- The design skill agents are told lives in its own repository,
  [`ultrapaint/skills`](https://github.com/ultrapaint/skills), with its own version; the editor
  pins a release as `@ultrapaint/skills` in `apps/server/package.json`, and
  `.agents/skills/ultrapaint` links to it. A change to the skill is a pull request there; it
  reaches the editor through the pull request that raises the pin (ADR 0022). A change to the
  editor's interface (`apps/web`) is designed with it too: name the job of each surface it touches (a tab,
  a panel, a dialog) and put each element on the surface whose job it serves (ADR 0017).
- `DESIGN.md` takes only what this product chose (a value, a variant, one of two allowed ways); a
  correction that holds for any product is the skill's, never DESIGN.md's (ADR 0014).
- A link the editor copies (`…?canvas=redesign&route=/vibe&node=c_1`, `page=` for a page without
  a URL, `variant=bold` for the page's file `vibe@bold.page.json`) names node `c_1` of that page,
  in `docs/designs/<canvas>/`; the editor's MCP tools take it as they take `/vibe#c_1`.

Nothing prompts the person's agents on its own: an agent works only on a prompt they sent and
the run it starts (ADR 0002). What the editor would have an agent do, it drafts in a new chat's
composer for them to send (`startTask`).

A task is done in its own worktree, under `~/.t3/worktrees/ultrapaint/`, and lands on `main`
through a pull request, rebase-merged once CI's `check` passes; a direct `git push origin
HEAD:main` only when the person asks for one (ADR 0026; `docs/development.md`, "Working in
parallel"). `~/Code/ultrapaint/ultrapaint` is the clone that stays on `main`, and is never
edited directly.

A change is done when `pnpm typecheck`, `pnpm test` and `pnpm lint` pass (`pnpm format` fixes
what lint can). Its commit message is `type: ` and the behaviour as it now is, in one sentence,
with the ADR it follows when there is one: `feat: the design skill has two jobs (ADR 0022): …`.
Finish the task you were given before you stop: a half-done change with a summary is worse than
either the whole change or none.

## Agent skills

`/up` is the router: it reads a request, names the route through the skills and walks it to a
merged PR. The usual route is `/up-explore` → `/up-to-story` → `/up-implement` → `/up-to-pr` →
`/up-babysit` → `/up-ship` (ADR 0026). `/up-orchestrate` starts the stories in the board's `Queued`
column; only a person moves a card there. `/up-grill` stress-tests a plan and keeps
`GLOSSARY.md` and the ADRs, `/up-diagnose` investigates a failure, `/up-verify` proves a change
by using the running editor on a disposable copy, `/up-architect` judges a design, `/up handoff`
hands a thread to a fresh agent, and `/up-writing-for-agents` governs skills and agent files.
`/up-release` cuts a release when a batch is ready, and `/up-retro` looks back over a session for
what would make the next one go better. A person types `/up`,
`/up-setup`, `/up-orchestrate`, `/up-upgrade`, `/up-release` and `/up-retro` themselves; an agent
cannot start them.

They are the [`epicparty/skills`](https://github.com/epicparty/skills) pack, installed under the
prefix `up` by its CLI; `epicparty-skills.json` records the prefix, the version and the agents.
**Never edit them in `.agents/skills/`**: change them in the pack, then run
`npx @epicparty/skills@latest update`. The design skill, `ultrapaint/skills`, is Ultrapaint's own
and not part of it.

`up-*` settings: `docs/agents/<topic>.md`, one heading per setting. `/up-setup` asks every unset
one, or changes one.

**A skill that names subagents authorises them**: invoking it is the request to spawn them.
`/up-code-review` depends on it, its two axes running in contexts that do not read each other's
findings. A subagent reports to you, never to the person.

Issues are user stories on GitHub Issues, written `UP-<n>`, and sit on the Ultrapaint Board:
`docs/agents/issue-tracker.md` holds the story rules Ultrapaint adds, the labels and the board.
"Create a story" means one new issue through `/up-to-story`; "save it as an idea" means a draft
card in `Ideas`, never an issue.

# Effect

Before writing any Effect code, read `node_modules/effect/AGENTS.md` to the end (about 430 lines)
and the links it gives for the APIs you use: most Effect examples you know are Effect 3, whose
API differs, and that file shows this version's. For APIs it does not cover, search the source in
`node_modules/effect/src`.

Effect 4 is pinned through the pnpm catalog. Bump every `effect` package in the catalog together,
and never patch `effect`.

- Imports: `import { Effect, Layer, Schema } from "effect"` and named imports from the module
  paths (`effect/ai`, `effect/http`, `effect/rpc`, …; there is no `effect/unstable/*`). No
  namespace imports, no `Schema as S` alias.
- One file per service, kebab-case. The file holds the `Context.Service` class with a namespaced
  tag (`"ultrapaint/server/GitService"`), `static readonly layer`, and `static readonly layerTest`
  when a fake is useful. Service shapes use property signatures
  (`get: (id: string) => Effect.Effect<...>`), not method signatures.
- Every failure is a `Schema.TaggedError`. Errors that cross the wire live in
  `packages/contracts/src/errors.ts`. A deliberate swallow is written as `Effect.ignore` or
  `Effect.catchTag` next to its reason; Effect code has no `throw` and no bare `catch {}`.
- `Effect.fn("Service.method")` for service methods, `Effect.fnUntraced` for hot helpers.
- Configuration is resolved once in `apps/server/src/bin.ts` into `ServerConfig`. Nothing deeper
  reads `process.env` or `Config`.
- Resources are scoped: child processes, watchers, sockets and agent sessions are acquired with
  `Effect.acquireRelease` or a scoped layer. Background work uses `Effect.forkScoped`. Shutdown is
  scope closure; `NodeRuntime.runMain` owns the signals.
- A process is stopped through the handle that spawned it, never by name or pattern: a name or
  pattern matches every such process on the machine, other worktrees' editors and other threads'
  servers included.
- Framework packages (`packages/framework-react-vite`) are pure: synchronous and free of Effect.
  The server reaches them only from the setup (`apps/server/src/services/setup.ts`), which wraps
  their `detect` and `scaffold` in Effect.
- The storage target (`managed`, `file`, `ephemeral`) is part of `ServerConfig`. Whatever touches
  the state directory asks the `Storage` service for it at the moment of use: saving an
  ephemeral session moves it while the server runs.
- Tests use `@effect/vitest`: `it.effect`, `layer(...)`, `TestClock` for time. A test body yields
  its effects; it never calls `Effect.runPromise`.
- `pnpm test:shuffle` finds order dependence; a flaky test is fixed, never retried.
- `pnpm typecheck` runs the Effect language service through `@effect/tsgo` (patched in
  `prepare`), so floating effects, leaked requirements and missing service dependencies are
  compile errors.
