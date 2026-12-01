# ADR 0181: The design skill is offered through MCP's Skills extension, to outside agents, in every folder

Status: accepted, 2026-12-01. Amends 0083 (what `ultrapaint mcp` answers in a folder with no
project), 0094 (where the design skill reaches agents outside the tool) and 0164 (what the command
answers itself while the project's server starts).

## Context

An agent outside the editor (0083) designing in an Ultrapaint project never learned that the design
skill exists (UP-278). The server served the skill's core and references as resources under
`skill://ultrapaint/…`, but a resource is found only by an agent that thinks to list resources, and
only the editor's own briefing names the skill. MCP 2026-07-28 has an optional Skills extension
(`io.modelcontextprotocol/skills`, SEP-2640) for exactly this: a server declares it and answers
`skills/list` and `skills/get`, each skill the URI of its `SKILL.md`, its front matter and a
manifest of its files with each one's SHA-256 digest and size; the files are read with
`resources/read`. Claude Code (v2.1.331 or later) loads a server's skills, names one
`<server>:<skill>`, and refuses a file over 100 KB or a skill over 400 KB.

Through a hub that starts `ultrapaint mcp` with no folder, the command answered by itself, with no
skill and nothing for `server/discover`, the first call of the stateless revision. In a project's
folder it passed `server/discover` on, so the capabilities that would name the extension waited for
the server's whole start.

## Decision

- **Effect's skills support, not our own.** Every `effect` package in the catalog moves to 4.1
  together; `SkillResources` registers the design skill with `McpServer.registerSkill` at
  `skill://ultrapaint/SKILL.md`, its files the core and every `references/…` at the URIs they had.
  Effect serves the bytes as registered, digests them, declares the extension on every revision and
  answers `skills/list`, `skills/get` and `resources/directory/read`. The skills results keep
  Effect's cache hints (`ttlMs: 0`, `cacheScope: "private"`): a longer one would let a client keep
  listing a skill the person has since turned off.
- **One skill listed: the design skill, named `ultrapaint`.** A project's own skills (0094) are not
  listed: Claude Code loads a repository's `.claude/skills/` already, and would show each twice.
  The template `skill://ultrapaint/<name>` stays for readers that use it; the design skill's files,
  registered by their URIs, are found before it.
- **The served `SKILL.md` carries its front matter** (`servedSkillFiles`): `name: ultrapaint` and
  the description `npx skills add` installs, as a repository's saved copy has them, its references
  named by their `skill://` URIs. `skill://ultrapaint/ultrapaint` reads the same bytes. An editor
  thread's briefing is not built from them and does not change.
- **Hidden where it is not wanted** (`McpServer.visibility`). An editor thread's session
  (`CallingThread` set) finds no skill in `skills/list`, `skills/get` or `resources/directory/read`,
  since its briefing tells it the skill already, and still reads the files its briefing names. A
  project that turned the design skill off has it in none of these, nor in `resources/list`, and a
  `resources/read` of its files says it is turned off.
- **The command answers with no project, from its build** (amends 0083). In a folder with no
  project, `ultrapaint mcp` declares the extension and `resources` in its `initialize`, answers
  `server/discover` (the revisions it speaks, those capabilities, and why there is no project), and
  answers `skills/list`, `skills/get`, `resources/list`, `resources/templates/list`,
  `resources/read` and `resources/directory/read` of the design skill from the files built into it
  (`skill-manifest.ts`, worked out from `servedSkillFiles`), shaped as the request's revision gives
  a result; another skill's `skills/get` is unknown, as a server says. A test holds these answers
  equal to a project's server's. A hub's `ultrapaint` entry
  with `"skills": true` passes the skill on as `hub:ultrapaint`. What else needs a project is still
  refused with `-32601` and the reason.
- **The command answers `server/discover` itself in a project's folder** (amends 0164), as it
  answers `initialize`: when no server runs for the project, it answers at once with the server's
  revisions, identity and capabilities (`answerDiscover`), the extension among them and resources
  open to subscription as the stateless revision offers, and starts the server meanwhile; a running
  server is asked. A test holds the answer to the server's. The capabilities its `initialize` gives
  gain the extension.
- **The relay passes the extension's calls on** like any other. Effect routes a stateless request
  by `Mcp-Name` only for `tools/call`, `prompts/get` and `resources/read`, so `skills/get` adds no
  routing header.
- **Within Claude Code's limits**: a test fails when a file of the skill as served passes 100 KB or
  the whole skill 400 KB.

## Consequences

- An outside agent whose client loads MCP skills sees one line up front, the skill's name and
  description, and reads the core and the references it names only when a task calls for them.
  Codex, which reads no MCP skills, gets the tools and resources it had.
- A project that saved the design skill in `.claude/skills/ultrapaint` (0094) shows Claude Code
  both `ultrapaint` and `ultrapaint:ultrapaint`. Both are kept: the MCP one is the running tool's,
  and the saved one may be older.
- `resources/list` names each reference by its file name (`dialog.md`), as Effect lists a skill's
  files, where it gave each one's title and summary before; the core keeps the skill's name and
  description. A client without the extension still reads every file at the URI it had.
- The MCP tool budget (0043) is unchanged: the skill is not a tool.
- A skill that broke the extension's rules (a name not matching its URI, front matter that does not
  parse) is the build's fault: the server dies at start rather than serve it.
