# The editor answers agents over MCP, the same tools for its own agents and for outside ones

Every agent reaches the editor through one MCP server: the editor's threads directly, an agent in
another app through the `ultrapaint mcp` command. The tools offer what only the editor knows or
can do, edit designs through the same validated, undoable path as the person's edits, and ask the
person through question cards an agent waits on.

## The server offers what the editor knows, and edits designs only through its own path

The server hosts an MCP server at `/mcp`, built on Effect's `McpServer` over Streamable HTTP. Its
tools read what the project is (`get_context`, `list_pages`, `read_page`, `list_components`, the
comments) and change designs through the editor's own write path: `apply_operations` applies the
inspector's operations, validated and one undo step each, and the canvas draws them as the
agent's work. Source code is not edited through the tools: agents edit it with their own tools
inside their sandbox (ADR 0002), and a second way to write the same files would be a second thing
to keep right.

A tool that cannot answer says why in words the agent can act on ("no page at /x; call
list_pages to see the routes"). Failures are error classes, since Effect's MCP server passes a
failure's message on only when it is an `Error`. A tool that needs a canvas and is not told one
works in the only one there is, or asks which; it never picks the first. A node reference
(`/orders#c_8x2k1q`), or the link the editor copies, is taken wherever a route or a node id is.

## Every call carries a token, because loopback is not private

A call carries `x-ultrapaint-token`, checked in front of the endpoint. A thread's token is issued
when its session opens and revoked when it closes, and says which thread calls (how `focus`
reaches that agent's presence on the canvas). The project's token, written to `mcp-token` in the
state directory when the server starts, serves agents outside the editor. Every page open in the
person's browser can reach loopback too; without a token any website could call these tools.

## The tools' definitions are kept small, inside a tested budget

What an agent reads of a tool is its name, description and input schema. Claude Code and Codex both
look a tool's definition up when they need it, and an agent that does not carries them all every
turn. A test in `apps/server/src/mcp.test.ts` holds their total characters under a
budget, and a tool earns a raise only by what it saves. So optional parameters are
`Schema.optionalKey`, numbers `Schema.Finite`, JSON parameters `Schema.Unknown` decoded in the
handler, and every array says what it holds (Codex reads an array without `items` as strings and
refused every call). Bounds a handler checks are not written in the schema when they cost more than
they tell. Descriptions say what a tool does, and when to call it where its name leaves that
open (`read_design_system` before styling, `scan_design_system` saving nothing), not what the
briefing or `get_context`'s `guide` explains: a call to the wrong tool costs more than the words. A new capability is first a parameter or an operation of an existing tool; a new tool is
the last resort.

Considered and rejected: a CLI in place of the server. It would carry no schemas, but costs JSON
through shell quoting, pictures round-tripped through files, a permission prompt per call and a
transcript that sees only "execute"; the schemas were ours to cut either way. Measured for reading
alone, a command cost more than a tool's brief answer on every question over many pages and took
longer on every task, and an agent's sandbox can keep a command from the local server.

## A read tool answers briefly, and gives more when asked

An agent carries what a tool answered for the rest of its chat, so what it did not need costs it
again every turn. Unasked for more, a read tool gives what the next step is chosen from:

- `read_page` gives the page's outline, a line a node (id, type or component, name, the start of its
  words), with the hash a change is made by, the theme and the views. `node` gives that node and all
  inside it with every field, `full` the page so, `depth` its first levels so. Past `WHOLE_LIMIT` an
  outline gives its upper levels, each node at the last counting what is inside it, and a tree with
  every field its first `OUTLINE_DEPTH` levels; no node is left out without the answer saying so.
- `list_pages` gives a line a page under its canvas: name, file, URL, variations. `canvas` keeps one
  canvas's, and `frames` adds each page's frame and bounds.
- `get_document_format` gives the rules and an index of the format's parts, a type of node or what
  nodes share, with the fields of each; `part` gives a part's JSON Schema, read off the schema the
  files decode with.

The outline, a filter's answer, the list and the index are plain text and are sent once: a tool with a text of its own
(`TOOL_TEXT`) has no output schema and no structured copy, which some clients put before the model
beside the text. Everything else is compact JSON. A task's prompt still carries its page with
every field, up to `WHOLE_LIMIT` (ADR 0017): an agent needs them all of what it was asked to build.

`apps/server/src/read-answers.test.ts` holds the length of an ordinary answer: an outline to 30% of
its page's tree, the list of 80 pages to 5,000 characters, the format's index to 8,000, a filter's
answer to 20,000.

## A question over pages is a filter

`read_page` takes `filter`, a jq program (`apps/server/src/services/mcp/design-filter.ts`), run on
what the call names (a page, a component, a variation, a node) or, without `route`, on every page
`match` searches and the nodes beside them. It runs once a page, on `{file, route, name, canvas,
hash, root}`, and the answer is what it gives, each page's under its file and hash, a line of
compact JSON a result. A page it gives nothing for is only counted, one that could not be read is
named, and from the first result that goes past 20,000 characters on they are counted, never cut. A filter that
is wrong is refused in jq's own words with what it is run on. The server's instructions and the
briefing send every question over pages here (`ASK_PAGES`).

One general filter, as the questions cannot be listed ahead: parameters for the ones foreseen (a
component, a text, a size) answered those as cheaply, and left any other to reading every page, at
ten times the cost. The language is jq because agents write it without being taught. A query
language of ours would have to be taught in every chat; an agent's JavaScript would need a sandbox
of its own.

The filter is an agent's program in the person's editor, so it reaches the designs and nothing else:

- jq is WebAssembly (`jq-wasm`, pinned to its exact release): its files are in memory and hold none
  of the machine's, so `import` and `include` find nothing; there is no network; its environment is
  made up. It runs in a worker thread that is given no environment (`design-filter-worker.ts`).
- The worker is ended after five seconds, and with the call it belongs to; two run at a time.
- What it can tell of the machine is its clock, with the time zone.
- jq writes and grows its memory through two functions the worker replaces: what is written is kept
  only while it fits the answer and counted past that, and no more memory is given past 128 MB. A build of jq
  without those functions under their names runs no filter at all.

The worker's file and jq's are read at each filter, not once and kept (ADR 0001): their names do not
change with a release, so after an update under a running server they are there, and of one release.
The build puts the worker, `jq.wasm` and the licences of what is in it beside the server's bundle
(`apps/server/licenses/jq.txt` holds jq's own, which the package does not bring: raising jq raises
it, and the build's test compares the two).

## The server speaks MCP 2026-07-28 first

It offers 2026-07-28, then 2025-11-25 and 2025-06-18 (`MCP_PROTOCOLS`,
`apps/server/src/services/mcp/server-info.ts`). The stateless revision means a server restart no longer
strands an agent, and lets a tool answer "input required" with a form. Codex speaks it only behind
its `mcp_2026_07_28` flag, which the built-in configuration sets through `CODEX_CONFIG`; without it
Codex asks for 2025-06-18, which is why the older revisions stay. Each ACP adapter brings its own
agent, so minimum adapter versions are pinned in the launch configuration, and a test holds the
desktop app's bundled adapters inside those ranges.

## An agent asks the person on a card it waits on within its turn

`ask_user` answers "input required" with a form when the agent speaks 2026-07-28 and its client
shows forms. For a thread the client is the editor: it advertises `elicitation.form` over ACP and
draws every `elicitation/create`, its own and any MCP server's or agent's question tool, as the
question card. The answers go back through the agent's tool call: no prompt, no ended turn.

An agent that cannot wait gets the card all the same, its answers sent as the next prompt (headed
`ANSWERS_HEADING`): an older revision, a client without forms, or Codex under full access, which
declines every form before the editor sees it. `ask_user` tells that decline from the person's by
`requestState` (how many cards the thread had shown when the form went out), and sends that
thread's later questions straight to the card.

A blocking tool call that waits for a person without the form protocol was rejected: it runs into
every ACP agent's tool-call timeout.

## A card is answerable exactly while an agent waits on it

`PendingCards` is the one place a card's life is decided. A request the agent withdraws
(`$/cancel_request`) interrupts its handler, and its card reads No longer asked: the agent no
longer listens, and sending the answer as a prompt could act on a question a hook already
answered. The same questions asked again settle the older open copy the same way; different open
forms are answered oldest first. An answer reads as given only once its write to the agent went
through (`Written`); a failed write leaves the card `undelivered`, asking the person to say it in
the chat. At start every card left open is settled: a permission `expired` (never granted to an
agent no longer asking), a question marked `restartedAt` so its answers go as the next prompt.
Each card keeps when it opened and how it `settled`.

Rejected: one answer delivered to every identical open copy (the agent could act twice), and
keeping withdrawn cards answerable as prompts (a prompt the agent did not ask for).

## Every question is one question and takes typed words

A form's text field paired with a field of options is that question's answer in the person's own
words, never a question of its own: `<id>:other` (the editor's), `<id>_custom` (Claude Code),
`<id>_note` or a `_meta.codex` user note (Codex), `<id>__other`. Every question takes typing in
the composer, a yes or no and a choice without a paired field included; a typed answer stands
instead of the options picked. `ask_user` pairs an `<id>:other` field with every question.

The cost: an MCP server's own form may get back a value outside its options, which a strict server
refuses. A new adapter's pairing name needs a line in
`apps/server/src/services/threads/elicitation.ts`; an unknown one reads as a question of its own.

## An outside agent reaches a project by its folder, through `ultrapaint mcp`

`ultrapaint mcp` is a stdio MCP server registered once per agent (`claude mcp add ultrapaint -s
user -- ultrapaint mcp`, and Codex's line). It holds no tools of its own: it relays each message
to the project's `/mcp`, so outside agents get the editor's tools. It finds the project from its
working directory upwards by `ultrapaint.config.json`, and reads the server's place from the run
file (`run.json`, ADR 0005) and its token from `mcp-token`. A port or token is never copied into
an agent's settings: the desktop app starts servers on free ports, one registration has to serve
every project, and several servers may run at once.

**Every tool takes `cwd`**, the absolute folder the agent works in, required. A hub shares one
command among agents and passes no folder, and MCP's roots are deprecated in 2026-07-28. The
command adds `cwd` to each tool it lists and strips it from each call; the editor's own agents
never see it. A link with `project=` turns the folder's later calls to that project until another
link names one. A folder with no project is offered the tools a server last listed, kept in
`~/.ultrapaint/mcp-tools.json`.

**A project with no server running is started without a window** (`--port 0 --ready-json
--stop-with-stdin`); a server an editor is connected to outlives the command. A server the command
starts logs to `mcp-server.log`, never to stderr, which over SSH is the session's channel.

The editor's selection is a place too: the editor reports it (`editor.select`), and `get_context`
returns it as `selection`. Agents the editor starts have `ULTRAPAINT_AGENT` set, so a hub can skip
the editor's tools for them. An outside agent has no thread, so its edits show on the canvas and
its presence does not.

## `ultrapaint mcp` is a program of its own, in Rust

Every agent keeps one running for its whole session, most of them idle, so what it holds at rest
and how soon it answers matter more than anything it does: 2 MB and about 50 ms, where the same
relay on Node took 58 MB or more and 190 ms. It is the one part of Ultrapaint that is not
TypeScript, and stays so small that it can be: `apps/relay` finds the project, starts its server
and passes messages, and holds no tools; its only words are why it could not reach a project. A
rule that belongs to the editor stays in the server; a change to a tool never touches the relay.

- **What it says of its own** (the instructions, the revisions, the design skill's answers) is
  written by the server's build from the server's own code into `relay.json` beside it
  (`apps/server/src/relay-facts.ts`). The rules both sides follow (an editor link's project, the
  configuration upwards, the person's folder) are held together by tests: the links by one list,
  `packages/shared/src/editor-links.json`, the rest by `mcp-relay.test.ts`, which runs the built
  program against a real server.
- **The process the agent started becomes it** (`process.execve`, `relay-program.ts`), so nothing of
  Node stays beside it, and a signal or the end of stdin reaches it. The app's launchers
  (`apps/desktop/src/launcher.ts`) start it without Node at all. An AppImage is mounted only while
  its own process runs, so the program is copied to the per-user state folder first, a folder for
  each version of its contents.
- **A skill folder of the person's own** (`ULTRAPAINT_SKILL_DIR`) needs the server's code to read it:
  that start runs on Node, writes the facts, and then becomes the relay too.
- **Each project has a session of its own**: an agent, or a hub's agents, may call several
  projects in turn, and a call to one never touches another's.
- **A call a server took is never sent again.** The relay looks for the server anew, and repeats
  the call, only when nothing listened at its address; when the connection goes before the answer,
  the agent is told that the call may have been carried out, since a change made twice is worse
  than one to look at.
- **`ultrapaint check`** (ADR 0017) and **`ultrapaint pngs`** (ADR 0009) find or start the project's
  server through the same program (`project-server.ts`, `locate`), so there is one way to do it. A
  server they started stops with them, unless an editor is connected to it or a run of `ultrapaint
  pngs` is under way there.
- **From a checkout** the command builds it again when its sources or the server's changed, which
  needs Rust (`apps/relay/rust-toolchain.toml` names the version). Without it the editor runs, and
  `ultrapaint mcp`, `ultrapaint check` and `ultrapaint pngs` say what is missing. A build that fails
  leaves the last program, which still passes messages on.

Go would have taken about 6 MB and been as quick to start; it lost on the memory, which is the
reason for the program.

## The command answers `initialize` and `server/discover` itself while the server starts

Clients commonly drop a server that does not answer `initialize` within 30 seconds, and a
project's server can take longer to start. So with no server running for the project, the command
answers `initialize`, `server/discover` and `ping` itself, as the project's server would
(from its facts, above; tests hold the answers equal), and starts
the server meanwhile. It gives the instructions and tool list a server last kept beside
`mcp-tools.json`, less the output schemas (a client refuses an answer its tool's schema does not
describe, and a newer version may answer than the one that listed them), then sends `notifications/tools/list_changed` when the started server's list
differs. With nothing kept, `tools/list` waits: an empty list would read as no tools. Calls that
need the server wait for the one start; a failed start is reported on the first of them, with the
end of its log.

## Connect runs the agent's own registration, and the agent's answer is the only record

Settings › Connections' **Connect** runs Claude Code's or Codex's own `mcp add` line
(`OUTSIDE_AGENTS`), as the server's own child on the project's machine (`OutsideAgents`), so over
SSH the agent connected is the one that reaches the project. Ultrapaint never edits an agent's
files itself, keeps no record, and has no Disconnect. A row reads Connected when `claude mcp get
ultrapaint` or `codex mcp get ultrapaint` lists it, asked each time the section opens (`claude mcp
list` is not used: it starts every server). Only a program the person runs counts: the copy the
app downloads for its own threads is not theirs. A hub's registration is not detected and reads
not connected; a line under the section says to leave it.

## The design skill is offered through MCP's Skills extension

`SkillResources` registers the design skill with Effect's `McpServer.registerSkill` at
`skill://ultrapaint/SKILL.md`, its references at their `skill://` URIs, so an outside agent whose
client loads MCP skills learns the skill exists. One skill is listed, named `ultrapaint`; a
project's own skills are not, since a client already loads a repository's. The served `SKILL.md`
carries its front matter (`DesignSkill`'s `servedFiles`). An editor thread's session finds no skill
listed, its briefing having told it, and a project that turned the skill off serves none of it.
With no project, the command answers the skill's calls from the files its build was made with
(`apps/server/src/services/mcp/skill-manifest.ts`). A test fails when a served file passes 100 KB
or the skill 400 KB, Claude Code's limits. A skill that breaks the extension's rules stops the
server at start.

## The editing tools reach components, variations, frames and the design system

Each is a parameter of an existing tool rather than a new tool, so agents stop writing these files
with scripts past validation and undo:

- **An app component's tree**: `read_page` and `apply_operations` take `component:<Name>` and
  references into it. An edit is the main component's, drawn by every instance, refused when it
  leaves the file placing itself, and an agent's edit keeps slots and the nodes properties set
  (`ApplyOptions.keepParts`). `{op:"makeComponent", ids, name}` makes one from a page's nodes,
  alone in its call and never on a take's working copy. There is no empty component through the
  tools. That a main component changes only when every instance was asked for (ADR 0015) is told
  in the briefing, not enforced: the server cannot read intent.
- **A variation not in use**: `read_page` and `apply_operations` take `variation`, by name or id
  (`<node id>/<name>` when two share one), and edit that variation's tree through
  `VariationsService.edit`, one undo step (ADR 0021). Other tools refuse it.
- **Frames**: `set_frame` takes `canvas` and `frames`, sizing and moving in one undo step through
  `arrangeFrames`. Positions go to the 8 px grid (`GRID`, `onGrid`). A call whose moved frame
  overlaps another, views included (`overlapsOf`), is refused whole, never shifted. `list_pages`
  asked for `frames` gives each page's `frame` and `bounds`. There is no arrange tool: choosing rows is the agent's
  judgement.
- **The design system**: `read_design_system` answers a summary without `part`, then one part
  (`colors:Brand`, `designMd:Colors`, `findings`); a part past `WHOLE_LIMIT` answers its groups,
  never cut. `write_design_system` saves the whole, `edits` (`DesignSystemEdit`) or `designMd`, one
  undo step; DESIGN.md is written whole, and a save keeps front-matter keys the text leaves out
  (`withKeysOf`).
