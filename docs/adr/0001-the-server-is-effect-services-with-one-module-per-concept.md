# The server is Effect services, and each concept has one module

The backend runs on the Effect 4 runtime and talks to the editor through one typed RPC group.
Across the whole repository, every concept that more than one caller needs (a token kind, a
frame's place, "busy", a key, a turn's files) is written once, in a module whose interface its
callers and its tests share.

## The backend runs on Effect 4, and the wire is one RPC group

Services are `Context.Service` classes composed with `Layer`; resources are scoped; failures are
`Schema.TaggedError` values in the error channel. Effect is pinned through the pnpm catalog and
bumped deliberately, every package together, since its RPC and platform modules still move
between releases.

Every type on the wire is an Effect Schema in `packages/contracts`. The web-to-server API is one
`RpcGroup` (`packages/contracts/src/rpc.ts`) served over a single WebSocket route with JSON
serialization; server-pushed events are streaming RPCs, and event RPCs are derived from their
schemas. `Connection` in `packages/client-runtime` keeps its own public API over `RpcClient` and
is the only owner of reconnecting. Optional wire fields are
declared `Schema.optional` explicitly, since Schema 4 treats a missing key as an error.

`pnpm typecheck` runs the Effect language service through `@effect/tsgo`, patched in `prepare`; if
a TypeScript bump breaks the patch, `prepare` skips it and plain `tsc` still typechecks. The cost
accepted is a runtime whose unstable surface can change under a bump, in exchange for scopes,
typed errors and layers where promise code had fire-and-forget sites, swallowed `catch` blocks
and hand-rolled kill timers.

## A concept written in two places gets a module, not a second copy

When a review finds the same knowledge written in several places (which list holds a token kind,
how two values compare, whether a thread is busy, where a frame lands, which keys run a command),
the fix is one module that owns it and an interface the callers and the tests share. A change of
rule is then one edit: a new token kind, a new colour space, a new Sync side, a desktop
capability, a key. The copies had drifted in each case, and each drift was a bug.

`GLOSSARY.md` is the index of these modules: what a change reaches for has a name there. It stays
one file, with overloaded words ("variant", "state", "look") told apart in it, rather than a
separate module map that would be a second place to follow a rename.

Some modules this rule produced, which other ADRs lean on: contracts' `token-table`,
`token-value`, `token-naming`, `canvas-layout` and `shell-bridge`; the server's `component-files`
and `design-system-files` codecs; the web's `node-actions`, `frame-ref`, `selection` and
`server-data`; `apps/web/src/lib/commands.ts` for every command and its key (ADR 0016).

## A seam has two adapters, or it is not a seam

A seam is added only where two adapters exist from the start, usually the live one and the one
tests use: `AgentLauncher` (the sandboxed agent process, or a scripted in-memory agent from
`packages/acp/src/scripted-agent.ts`), the snapshot store's namespaces (named snapshots, setup,
checkpoints), the Sync sides (code, Figma, DESIGN.md, ADR 0013), `DesignFiles` (a directory
watch, or what a test reports), `RenderToCanvas` (the React renderer, or the scripted one), the
web's `Surface` (the page canvas, or a board view), the host seam, and the built-in agents
(Claude Code and Codex). A seam with one adapter is removed: the framework seam went once nothing
drew through it, and the desktop window has no port, its logic already behind `Shell` and
`WatchedContents`. The style system's seam stays on purpose with one adapter (ADR 0013).

## Routes route; flows live in services

`apps/server/src/composition.ts` builds the server and the tests from one layer stack. The RPC
handlers and the MCP tools only route: a flow (a spec read off the code linked, a commit publishing
the git status, a page's deletion saying what it removed) lives in its service, so every caller gets
it. `ProjectManager` decides once whether settings in force mean open, reopen or nothing;
`OpenProject` is the open project's services, apart from the settings.

## Changes to the designs are heard once, and the journal's lock is the only lock

`DesignFiles` hears every change to the designs, sorts it once by kind and tells it once per
content. The code's stylesheets are not designs: Sync hears of them itself
(`apps/server/src/services/design-system-sync.ts`).

What a step writes from a file it reads inside the step (`tx.read`, the file's codec,
`updateFile`), so the edit journal's lock is the only lock and an edit made meanwhile is never
overwritten from a stale copy. Each file has one codec. Lists of things made in one millisecond
(checkpoints, named snapshots, Figma imports) are ordered by how their ids were made
(`newestFirst`), the same every time.

## Processes are spawned by Effect, in a group, and the server stops at once

The agent and its terminals are spawned by Effect's spawner in a process group, with one kill
policy and an environment given by `ServerConfig`; a process is stopped through the handle that
spawned it. On shutdown the server closes whatever connection a client left open and, after a
short grace for what was already written, destroys what is still open: a refused upgrade or a
connection that sent nothing never holds the process.

## The server is small at rest and loads what a command needs

A server runs for each open project, so what one costs is paid many times; the relay, which runs
for each agent, is a program of its own (ADR 0003). `apps/server/src/bin.ts` imports the server only for the command that serves
(`serverCode`); the other commands load only their own code. A constant or a function that the
light side needs from a heavy module moves to a module of its own (`mcp/server-info.ts`,
`packages/acp/src/process-end.ts`) rather than bringing the heavy one in.

The bundle (`apps/server/scripts/build.ts`) is split at those imports, and minified without
renaming anything, so a stack trace still reads. It starts at `src/entry.ts`, which has V8 keep
the compiled code between starts and optimise for size, or becomes the relay before any of that. The compiled code runs outside the
agents' sandbox, so it is kept in the system's per-user state folder (ADR 0004), one folder a
release, and never in the caches, which agents write (ADR 0002). Optimising for size makes an agent's calls take
about 15% longer, a few milliseconds each, and leaves less than half the memory taken once agents
have worked, which V8 otherwise keeps.

Heavy modules many projects never use (`apps/server/src/late-code.ts`) load with their first use or
two seconds after the start, whichever comes first. Waiting for their first use alone would save a
little more, but updating the package replaces the files under a running server, and a module it
had not read would then be missing.

What is read again and again is kept by what it costs, not by how many there are: decoded design
documents are kept up to 8 million characters of their text, the least lately read let go first.

## Behaviour is tested in-process, through the module's interface

`ProjectTest` opens a project in the server's process with every service and the MCP toolkits'
handlers; the editor's requests are tested through an in-memory RPC client over a test's own
project. The socket harness stays only for what crosses the wire. Tests follow `docs/TESTING.md`:
each builds its own world, awaits a signal rather than sleeping, and gets the clock, randomness
and environment as inputs. `pnpm test` fails on a sleep, a real-clock test or an unexplained
retry (`scripts/test-guards.test.ts`), and `pnpm test:shuffle` finds order dependence. The cost
is a fake for every seam; the gain is a suite that passes shuffled and repeated.
