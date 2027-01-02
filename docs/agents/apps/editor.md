# The editor

How agents run and use this app. Read before using it. `/up-verify` keeps it true.

## Run it

```json run
{
  "build": "mkdir -p {run}/home/bin {run}/home/.ultrapaint/agents {run}/tmp && cd apps/web && node_modules/.bin/vite build --outDir {run}/web --logLevel warn",
  "seed": "ln -s \"$(node -p process.execPath)\" {run}/home/bin/node && for name in npx npm pnpm yarn bun claude codex gemini gh secret-tool security xdg-open open; do ln -s /usr/bin/false {run}/home/bin/$name; done && printf '{\"id\":\"stand-in\",\"name\":\"Stand-in\",\"command\":\"node\",\"args\":[\"%s/packages/acp/node_modules/@agentclientprotocol/sdk/dist/examples/agent.js\"]}' \"$PWD\" > {run}/home/.ultrapaint/agents/stand-in.json && apps/server/node_modules/.bin/tsx --tsconfig apps/server/tsconfig.json apps/server/src/bin.ts new {run}/shop --template starter --no-install && cp -R docs/designs/samples docs/designs/assets {run}/shop/designs/ && cd {run}/shop && git init -q && git add -A && git commit -qm 'Start shop'",
  "serve": "root=$PWD && cd {run}/shop && PATH={run}/home/bin:/usr/bin:/bin exec \"$root/apps/server/node_modules/.bin/tsx\" --tsconfig \"$root/apps/server/tsconfig.json\" \"$root/apps/server/src/bin.ts\" --config {run}/shop/ultrapaint.config.json --web-dist {run}/web --port {port}",
  "ready": "/api/health",
  "check": "test -f {run}/shop/ultrapaint.config.json && for name in npx npm pnpm yarn bun claude codex gemini gh secret-tool security xdg-open open; do test -x {run}/home/bin/$name && ! {run}/home/bin/$name || exit 1; done && curl -sf {url}/api/health",
  "env": {
    "HOME": "{run}/home",
    "TMPDIR": "{run}/tmp",
    "GIT_CONFIG_NOSYSTEM": "1",
    "GIT_ALLOW_PROTOCOL": "file",
    "GIT_AUTHOR_NAME": "Ada",
    "GIT_AUTHOR_EMAIL": "ada@example.com",
    "GIT_COMMITTER_NAME": "Ada",
    "GIT_COMMITTER_EMAIL": "ada@example.com",
    "LAUNCH_EDITOR": "true",
    "DBUS_SESSION_BUS_ADDRESS": "unix:path={run}/no-bus",
    "NODE_USE_ENV_PROXY": "1",
    "HTTP_PROXY": "http://127.0.0.1:9",
    "HTTPS_PROXY": "http://127.0.0.1:9",
    "NO_PROXY": "127.0.0.1,localhost"
  }
}
```

- Takes about 60 seconds.
- Data: the project `shop`, made by `ultrapaint new` from the `starter` template, with a git
  history of its own and the `samples` canvas of this repository: the pages Home (`/`),
  `/components`, `/extra` and `/more`.
- Sign in: none.
- Switched off or replaced: the one agent that answers is **Stand-in**, the example agent of the
  ACP package, which plays a script and costs nothing. Claude Code and Codex are listed and fail to
  start. `claude`, `codex`, `gemini`, `gh`, the package
  managers, the system keyring and `xdg-open` are stand-ins that fail; git reaches no remote, and
  the server's requests to another host are refused.
- Shares with other apps: `apps/server`, which the `ultrapaint` command and the desktop app run
  too; the desktop app (`apps/desktop`) shows this same editor.
- Watch out: the copy is kept from the person's own data by its `HOME`, not by a jail. **Settings**
  → **Sources** takes any path and any address on the machine: type only paths under the run folder
  there, and never the address of another local service. The links in **Settings** → **About** go to
  the web.

## Drive it

- Walk with `playwright-core` and the installed Chrome, with `url` and `evidence` as `start`
  printed them:

  ```sh
  node --input-type=module -e 'import { chromium } from "playwright-core"; const [url, evidence] = process.argv.slice(1); const browser = await chromium.launch({ channel: "chrome" }); const page = await browser.newPage({ viewport: { width: 1440, height: 900 } }); await page.goto(`${url}/?canvas=samples&route=/components`); await page.getByRole("button", { name: "Layers" }).click(); await page.getByRole("treeitem", { name: "Heading" }).first().click(); await page.screenshot({ path: `${evidence}/layers.png` }); await browser.close();' "$url" "$evidence"
  ```

- Every screen is `/` with a query, so name one with it, in `--start` and in `--expect`, such as
  `--start '/?canvas=samples&settings=skills'`.
- A fresh copy has no Stage: to explore one, make an animation first, then give the
  address it opens at to `--start`.
- An exploration edits the designs and starts chats. Walk on a copy that was not explored.
- **Open app**, in the line over the canvas, and the project menu's **Open in the desktop app** have
  Chrome ask before it leaves for the desktop app, and without a window nobody answers: every later
  press is lost. Give the explorer `avoid("[aria-label='Desktop app'] button")` and
  `avoid("[role=menu].w-70 [role=menuitem]:last-child")`.
- A new chat starts on Claude Code, which fails here: choose Stand-in before sending.
- After a reload the left panel is back on **Agents**: press the rail again before looking for what
  was kept.
- A style field of the right panel is a read-only combobox until it is clicked: click, then type.
- The way into a component's **Insert** is to hover its row in **Components**.

## Features

| Feature | How to get there | What shows it works | Watch out for |
| --- | --- | --- | --- |
| Chat with an agent | **Agents** → **New chat**; **Agent and model** → **Agent** → Stand-in; write, **Send** | The answer comes in, then a permission to answer; the chat is in the list and opens after a reload | The permission comes after about 6 seconds. **Stop** marks the chat "Stopped" |
| Select, delete and undo a node | **Layers** → its row, then Delete; **Undo**, **Redo** | The row and the drawn node go and come back; a reload keeps the last state | |
| Make a page | **Layers** → **New page** (the +), a name, **Create** | The page is in Layers and on the canvas, also after a reload | It is a draft, without a route: its address has `page=`, not `route=` |
| Duplicate, rename or delete a page | The page's **⋯** in Layers | Layers shows it, also after a reload | Delete asks nothing: **Undo** brings the page back |
| Change a page's route | The page's **⋯** → **Change route…** | The page opens at its new `route=` | |
| Mark a page ready to implement | The page's **⋯** → **Mark ready to implement** | After a reload the menu offers **Mark not ready** | |
| Export a page's screens | The page's **⋯** → **Export screens…** | A notice says "Exported 1 screen" | |
| Make, duplicate, rename or delete a canvas | The canvas's name, over the rail → **New canvas**; right-click one for the rest | The list of canvases, also after a reload | Delete asks nothing: **Undo** brings the canvas back |
| Place text, a shape or a path | The toolbar's **Text**, **Shape**, **Pen**, then a click in a page | The node is drawn and in Layers, also after a reload; what is typed right after placing a text, in a page or on the empty canvas, is its words | |
| Change a node | Select it, then its fields in the right panel, such as **Opacity** or a text's words | The drawn node changes and keeps it after a reload | |
| Variations of a node | Select it → **New variation** | "Original" and "Variation 2" are listed, one "In use" | |
| Code and presentation of a node | Select it → the **Code** and **Presentation** tabs | The tab shows the node's code, or its presentation settings | |
| Comment and reply | **C**, a click on the canvas, the words, Ctrl+Enter; its row in **Comments** opens it | The comment and "1 reply" are in Comments after a reload; **Resolve** takes it off the open ones | |
| Insert a component | **Components** → hover a row → **Insert** | It is in the page's Layers, also after a reload | |
| Detach an instance | **Layers** → right-click it → **Detach**; for one inside a component, first right-click that one → **Edit main component** and open its tree with the right arrow | The page and the component's board look the same, so does every page that changed something in the one inside the component, its layers are in Layers in its place, and one **Undo** puts it all back | `shop` has no app component: make one first, or write its file in `{run}/shop/designs/components/` |
| A component's board | **Components** → a row, or **Overview** | The component in its variants and states, at `view=library&item=<name>`, also after a reload | Its style fields show after **Take the look over** |
| Make an app component | **Components** → **New app component** (the +), a name, **Make component** | Its board opens, and it is under "App components" | |
| The design system's boards | **Design system** → Colour, Typography, Spacing, Radius, Elevation | The board, at `view=system&item=<name>`, also after a reload and with another panel open | |
| Make an animation | **Animations** → **New animation** | The Stage opens, at `view=stage&item=…` | |
| Save and restore a version | **Changes** → **Save version**; a version → **Restore** | The designs are as they were in that version | A canvas made after the version goes too |
| Commit | **Changes** → Git | The commit is in `git log` of `{run}/shop` | |
| Presentation | **Play presentation**, at the top right | The page fills the window, at `mode=presentation`; the routes panel and **Mobile** change what it shows; **Back** is disabled until a link or a route is followed, and after a reload it still goes back | |
| The Actions bar | Ctrl+K, or **Actions** in the toolbar | The action chosen runs | |
| Settings | The gear → a section, or `settings=<id>` | Dark theme, the canvas's grid and the project's name are kept after a reload | The ids are in `apps/web/src/panels/settings-sections.ts` |
| A PNG of every design | **Settings** → **Sources** → **PNG of every design** (`settings=sources`) → **In the repository**, **On this computer** or **Off** | The row counts the PNGs, "6 up to date"; `git status` of `{run}/shop` lists `designs/samples/*.page.png`, and none of them **On this computer**; a move there and back changes no PNG; **Off** offers **Remove 6 PNGs** | They are drawn a few seconds after the choice. **Redraw all** is there only while some are not up to date: write any PNG over `more.page.png` to be asked about it |
| The PNGs from a terminal | In `{run}/shop`, the checkout's command: `ultrapaint pngs`, then `ultrapaint pngs --keep repository --redraw`, with `settings=sources` open in a page | It says "Drawing 4 PNGs in the editor that is open." and lists four `designs/samples/*.page.png` and `ultrapaint.config.json`, the files `git status` shows; the open row turns to **In the repository** and counts the redrawing; a second run says "No file was changed."; an unsent message and the undo history are kept | With no editor open, run it on a copy of `{run}/shop` without its `.ultrapaint`, or the command finds the running one |
| Import from Figma | The canvas's name → **Import a Figma file…** | The browser's file chooser opens | **Not driven** past it: the copy holds no Figma file |
| Problems | **Problems** in the rail | "1 PNG not saved by Ultrapaint", with **Redraw all**, which asks first and takes the row away once it is redrawn | It shows only when the project has a problem, and `shop` has none: turn the PNGs on **In the repository** and write any PNG over `{run}/shop/designs/samples/more.page.png`. **Not driven** for the design system's files, the sync and removed variants |
| Real agents | **Settings** → **Agents** | | **Not driven**: they are switched off, since they cost money |
| Make the design system from the code or by hand | **Design system** → **Make it from the code**, **Other ways** | | **Not driven**: an agent does the first, and Stand-in only plays its script; of the second only its menu was opened |
| Patterns, Guidelines and Sync of the design system | **Design system** | | **Not driven**: `shop` has no design system of its own, so there is none to open |
| A page's states, and its link to code | The page's **⋯** → **Draw a state**, **Copy page to canvas**, **Mark implemented…** | | **Not driven**: only the menu was opened |
| Review of a chat, queued messages, and asking an agent from the canvas | A chat; a selected node | | **Not driven**: each needs an agent that does the work |
| Edit motion in the Stage | **Animations** → an animation | | **Not driven**: only opening the Stage was |
| Resize a page by a corner | The pointer over a page → drag a corner's handle | The page's size follows the pointer, and an undo gives the old one back | |
| Drag on the canvas: move a node, place a component | A node or a component's row | | **Not driven**: the walk used clicks and keys only |

## Rules

| Rule | Comes from | How it shows on the page | Seen failing |
| --- | --- | --- | --- |
| The rail lists the same places in the same order on every surface, and the presentation has no rail | [ADR 0016](../../adr/0016-the-editors-surfaces-one-rail-places-and-boards.md) | Of the buttons of `nav[aria-label="Panels"]`, compare only Agents, Layers, Components, Design system, Animations, Comments, Changes and Settings: all are there, in that order. The others (Problems, a new release, the git user) come and go by design. With `mode=presentation` there is no such `nav`, nor is there one while the left panel is put away | With Comments off the rail while Components is open, 24 December 2026 |
| A board or a Stage has its way back, and nothing else has | [ADR 0016](../../adr/0016-the-editors-surfaces-one-rail-places-and-boards.md) | A button "Back to canvas" is there exactly when the address has `view=` and no `mode=presentation`. A load has 5 seconds to get there, the check's own limit; from then on the two never disagree | With the button on the page canvas and not on the Library's boards, 27 December 2026 |
| Two pages of a canvas never serve one route | [ADR 0011](../../adr/0011-canvases-hold-pages-routes-and-views.md) | In the presentation's **Routes** panel (the `aside` whose `h2` is "Routes") no route is there twice. A route is the first `span` of a button, where its text starts with `/`: the other rows are states, whose names may repeat | With the first route listed twice, 24 December 2026 |

Broken today: none.
