# ADR 0187: A chat reads every chat of the project

Status: accepted, 2026-12-02. Amends 0186 (what a chat may read). Follows 0074 (what prompts an
agent), 0141 (settling a chat). Story: UP-332.

## Context

0186 limited every action of `chats` to the chats the caller started, `read` included. Asked
"look at what the pricing chat decided" or "which chats are working on the checkout page", a
chat's agent was refused, and no other editor tool lists or reads chats: the person opened the
other chat and pasted what it said.

The limit is there so that one chat never drives another the person works in. Reading drives
nothing: it spends no quota and prompts no agent.

## Decision

- **Reading is open; acting is not.** `chats` gets a `list` action, and `read` takes any chat of
  the project, by its id or its title. `start`, `send`, `wait` and `stop` stay on the chats the
  caller started (0186), and their refusal for another chat says it can be read. A started chat
  lists and reads too.
- **`list`** gives the 20 chats most recently updated, newest first, and `more`, how many it left
  out: each one's id, title, agent, state (working, waiting on the user, done, stopped, failed),
  `settled` once the person put it aside (0141), and `startedBy`, the id of the chat that started
  it.
- **`read`** adds `asked`, the prompt its last turn started from as the turn card counts turns
  (a review round's findings and a prompt sent into the turn under way start none), to the report
  0186 gives: state, answer, files changed, the question it waits on.
- **A title two chats share is refused**, naming the ids of both, for every action that takes a
  chat: the agent never reads or drives the wrong one.
- **One tool still.** Splitting a read-only tool from an acting one was decided against on
  PR #329: in Manual mode the agent asks on each call either way. The description says it once:
  list or read any chat, act only on those you started. It fits the tools' budget without raising
  it.
- **One answer schema.** `list`'s answer and one chat's report are one object whose fields are
  all optional (`ChatsAnswer`): MCP takes only an object as a tool's output schema, and a union
  would be `anyOf` at its root.
- **No new prompt site.** Reading prompts no agent, so 0074's guard is unchanged.

## Consequences

- "What did the pricing chat answer?" is `list` (or `read` by title) and the answer, in the turn
  the person watches, without opening the other chat.
- A chat reads what any other chat of the project said, the person's own included. The project is
  one repository the agents already share (0118), so nothing is read that its files do not already
  let an agent see.
- An agent outside the editor (0083) still reads no chats: `chats` is the editor's chats' own.
- Searching chats' whole transcripts is a new decision: `read` gives the last turn.
