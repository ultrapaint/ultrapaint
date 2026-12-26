# Agents run through ACP, confined by the operating system, on the person's prompt alone

Every agent the editor starts is a process it speaks to over ACP, inside an operating system
sandbox the person may turn off, and it is prompted only for a prompt the person sent and the run
that prompt started. The person's agents are their accounts, their quota and their money: what
spends them is theirs to start.

## ACP is the only agent interface

`packages/acp` is the only module that imports `@agentclientprotocol/sdk`; the rest of the server
sees typed methods. What the agent advertised is read in one place (`negotiated`), and a stored
conversation is reopened with `session/resume` before `session/load`. Launch configurations are
data (`AgentConfig`): Claude Code and Codex ship built in through their ACP adapters, and a JSON
file under `~/.ultrapaint/agents/` adds another agent with no code change. The files a turn
changed are found from the time and size of every file `.gitignore` keeps, so a folder with no
repository works. The cost: an agent with no ACP adapter cannot be used.

## An agent is confined by the operating system, not by the protocol

An agent process starts inside a sandbox that lets it read the repository, its own files and the
toolchain, and write only the repository, the project's code sources outside it that are on this
computer (ADR 0028, each `.git` read-only), its own files, the package managers' caches and the
temporary directories; the rest of the home directory is closed. The network is open: an agent
talks to its model. Everything the agent starts inherits the sandbox, and terminals it asks the
client for go through the same wrapper, so confinement does not depend on which agent runs.
macOS uses `sandbox-exec`, Linux bubblewrap; Windows has none.

`packages/acp/src/sandbox.ts` is pure, a policy in and a launch out; `AgentSandbox` gathers the
machine's paths once. Per agent, as data: `stateDirs` (its login and sessions) and
`sandboxEnv`/`sandboxMeta`, which stop it starting a sandbox of its own inside this one.

Not the protocol: ACP cannot keep an agent in a directory, and its `fs/*` and `terminal/*`
handlers see almost nothing, since Claude Code and Codex run their own file tools and shell. Not
each agent's own settings: they cover only that agent, and codex-acp overrides its sandbox on
every turn from the current mode.

## The sandbox leaks nothing by its own launch

A launch's variables reach the agent through the wrapper's environment, never its command line,
where any user could read an API key; loader variables (`LD_*`, `DYLD_*`, `GCONV_PATH`) are set
inside, since the wrapper runs unconfined. On Linux the session has its own `/tmp`, process tree
and IPC, no controlling terminal, a blanked runtime directory and no `DBUS_SESSION_BUS_ADDRESS`:
the session bus, systemd and the keyring would run commands outside for whoever asks. A policy
never names a path another entry contains, since bubblewrap cannot mount over a symlink inside its
own mount. `apps/server/spike/probe-sandbox.ts` checks a machine through the real service, with
no agent and no model.

## `.git` is read-only, and the other ways out are accepted

The sandbox keeps a careless agent's reads and writes in the repository; it does not hold one
trying to get out. The editor runs git outside the sandbox, so a planted hook or
`core.fsmonitor` would run with it: `.git` is read-only inside, and the editor's own ACP writes
refuse any path in a `.git`. An agent cannot commit, branch or stash, and the briefing says so.
Left open, since closing each costs what an agent or the editor can do: hooks kept in the tree
(`core.hooksPath`), the preview's Vite configuration and the formatter, the editor's loopback API,
and local processes reached through the shared temporary directory.

## The sandbox is the person's choice, and is tried before it is trusted

`sandbox` in the person's profile, on by default; never a project's setting, which would turn it
off for whoever opens the project. Off means off for every agent the editor starts, while the
editor's own ACP writes still stay in the repository and out of `.git`.

At startup the sandbox is tried around `true`, since a kernel that forbids unprivileged user
namespaces stops bubblewrap; if it refuses, agents run unconfined and `SandboxStatus` carries the
reason for Settings. `AgentSandbox.confines` is asked once per launch, and its answer (`confined`)
drives the `_meta`, the thread's `sandboxed` and the briefing's `.git` note together, so a switch
flipped mid-launch cannot split them.

## Every thread writes the repository; only a reviewer is kept to one directory

A thread's agent writes the whole repository whatever its purpose. The purpose (`design`,
`implement`, `purposeFor`) decides its briefing and whether the review looks at its turns, never
what it may touch: a design chat is asked for a stylesheet or `DESIGN.md` too. A review model
writes only its scratch directory: the sandbox's `rewritable` and the ACP check's `writable`
serve the reviewer alone.

## An agent is prompted only for the person's prompt

The editor sends nothing on opening, on a timer, on a file changing or on a state it notices. An
agent is prompted for a prompt the person sent and for what that run does as they set it to: the
review's rounds (ADR 0020), the prompts they queued, the chats their prompt asked it to start.
What the editor would have an agent do, it drafts in a new chat's composer (`startTask`) for the
person to send; a folder's setup is suggested this way, never started. A button the person presses
may send at once, in a chat that opens in front of them. So may a comment or a reply they post
that tags @Ultrapaint: it is their own prompt, written to the agent, and goes on in the chat the
comment went to, queued while that chat's agent works.

Every prompt site is listed with its reason, each `threads.prompt` and `threads.sendQueued` in
`apps/web/src/agent-prompts.test.ts` and each `.prompt(` and `.steer(` in
`apps/server/src/agent-prompts.test.ts`, and a new one fails until listed. A session that sends
no prompt is allowed: discovery reads each agent's models at launch (`--no-discovery`). An adapter
that prompts on its own is told not to: Claude Code's would compact a chat left idle
(`CLAUDE_CODE_IDLE_COMPACT_MIN_TOKENS`).

## A stop the agent ignores is forced

The first Stop of a turn arms `STOP_CONFIRM_WAIT` (10 s); if the turn has not ended, the thread
moves from `cancelling` to `unresponsive`, both "being stopped" (`isStopping`). **Force stop**
(`forceStop`) acts only on an `unresponsive` thread: it ends the turn cancelled with the files it
changed and closes the session's scope, which stops the process through the handle that spawned
it. The turn is ended at the agent in one step (`endAtAgent`), so a late answer changes nothing;
the next prompt reopens the conversation by its `sessionId`. A running turn has no inactivity
timeout: an agent thinking long is not stuck. The cost: a half-written file stays as it is.

## A chat starts chats when the person's prompt asks, and reads every chat

One MCP tool, `chats`: `list` and `read` take any chat of the project, since reading drives
nothing; `start`, `send`, `wait` and `stop` act only on chats the caller started. Consent is the
prompt: the tool says to start chats only when the user asks, with no approval card of the
editor's. A prompt asking a design chat for takes of a design asks for one: its round runs in a
new chat (ADR 0021). A started chat is an ordinary chat that remembers who started it (`Thread.startedBy`),
and a prompt one chat sends another carries its sender (`from`) and is drawn apart from the
person's.

`start` defaults to the caller's agent and model, so delegating never moves work to a costlier
model. `wait` returns at the chat's turn end, a question, the caller's stop, or a cap (ten minutes
for Claude Code, fifty seconds for others, under Codex's one-minute call limit). A chat's end
never prompts its starter. One level only, at most four running (`MAX_RUNNING_CHATS`), no
worktrees. One tool, since every agent reads every schema each session; its answer is one
all-optional object (`ChatsAnswer`), as MCP takes only an object as output schema.
