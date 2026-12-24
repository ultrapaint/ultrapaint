# App harness

Settings for the `up-*` skills that prove a change by using the running app. The `## Settings`
section of [`/up-verify`](../../.agents/skills/up-verify/SKILL.md) defines it.

## App harness

| App | Folder | Option | File | Walked with |
| --- | --- | --- | --- | --- |
| The editor | `apps/web` | **Walk and explore** | [`docs/agents/apps/editor.md`](./apps/editor.md) | `playwright-core` with the installed Chrome |

Not covered yet, so a change that reaches one is reported as not proven there:

- The desktop app, `apps/desktop`: its windows, and the two pages of its own that `apps/web`
  builds, the start page (`welcome.html`) and the tab strip (`tabs.html`). The editor it shows is
  the one above.
- The other pages of `apps/web`: `picture.html`, which the server's browser draws pictures in, and
  `controls.html`, which only the dev server has.
- The `ultrapaint` command and the server's own surface, `apps/server`: its RPC and its MCP tools,
  beyond what the editor calls.
- The relay behind `ultrapaint mcp`, `apps/relay`.
