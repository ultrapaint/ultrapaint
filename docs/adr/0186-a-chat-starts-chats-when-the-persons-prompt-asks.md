# ADR 0186: A chat starts chats when the person's prompt asks

Status: accepted, 2026-12-02. Amends 0074 (what a run the person started may prompt). Follows
0018 (the queue), 0118 (every chat in the one repository), 0063 (a run's review models stopped
with its turn). Story: UP-327. Amended by 0187: a chat lists and reads every chat of the
project; acting stays on the chats it started.

## Context

An agent in an Ultrapaint chat could run its own subagents inside its turn (its harness's tools),
but it could not start another chat of the editor: hand a page's review to another agent, run two
drafts on two models side by side, ask a Codex chat what a Claude chat built. The person wanted
that orchestration from a chat's prompt, with the started chats as ordinary chats they open and
carry on, and with what one chat sends another never taken for their own words.

0074 lets an agent be prompted only for the person's prompt and what that run does as they set it
to. A chat started by a turn, and the prompts that turn sends it, are that run's: the person asked
for them in the prompt.

## Decision

- **One MCP tool, `chats`**, with an action, as `handoff` has: `start` (a prompt; a title, an agent
  and a model, the calling chat's agent by default and, on it, the calling chat's model, so
  delegating never moves work to a costlier model than the person chose), then `send`, `read`,
  `wait` and `stop` on a chat the caller started. Each answers the chat's id, title and state
  (working, waiting on the user, done, stopped, failed), with its last answer and the files its last
  turn changed once it is over, or what it asks while it waits on the user. One tool because every
  agent reads every tool's schema, every session: the budget grew by its 450 characters.
- **Consent is the prompt.** The tool says to start chats only when the user asks; the editor adds
  no approval card of its own. `chats` is an editing tool (`doing("edit")`), so an agent in a mode
  that asks before changes asks for it as for any other. A started chat is part of the run that
  started it (0074): its first prompt and each `send` are listed in
  `apps/server/src/agent-prompts.test.ts`, whose list now holds every `.prompt(` and `.steer(` of
  the server.
- **A started chat is an ordinary chat.** It is in the chat list as any other, and the person opens
  it, prompts it, stops it and deletes it. It remembers who started it (`Thread.startedBy`, the
  chat's id and title at the time), kept after that chat is deleted.
- **A prompt another chat sent is drawn as not the person's.** The user item carries its sender
  (`from`, `ChatSender`), queued (`QueuedPrompt.from`) or sent; the transcript draws it outlined
  rather than filled, under "From" and the sender's title, which opens that chat while it exists.
- **The turn that started chats lists them.** The parent's turn card has a row for each chat started
  from its prompt to its end, with its row state (`RowStatus`, as the chat list says it) and Open;
  the `chats` call reads "Working with another chat".
- **The parent waits inside its turn.** `wait` returns when the chat's turn ends or it waits on the
  user, when the caller's own turn is stopped (stopping the chat waited on, as a run's review models
  stop with it), or at a cap: ten minutes for Claude Code, launched with its MCP calls' limit
  lifted, fifty seconds for any other agent, under Codex's one-minute limit on a call. At the cap it
  answers "working" and the agent waits again. A chat's end never prompts the chat that started it.
- **Limits.** A chat acts only on the chats it started (by id or title; a refusal names its own). A
  started chat starts none: one level. At most four chats a chat started work at once. An agent
  outside the editor is refused: its own harness has chats. An agent or a model the editor does not
  have is refused with those it has, and no chat is left behind.
- **No worktrees.** Started chats share the repository (0118); the turn witness tells their changed
  files apart.

## Consequences

- "Delegate this to Codex and tell me what it says" is `start`, `wait` and the answer, in one turn
  the person watches.
- A run can spend several agents' quota at once, up to four chats at a time, each one shown in the
  list and in the turn that started it.
- A chat on its own worktree, or several levels of started chats, are new decisions.
