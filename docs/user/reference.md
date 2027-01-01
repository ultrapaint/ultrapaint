# Commands and settings

## In a chat

Type `/` in the composer for the list. A command is expanded into the agent's task; what you
type after it is added to it.

| Command | What it does |
|---|---|
| `/setup` | An agent checks the settings detected for this folder against the code and saves them, with the designs directory, to `ultrapaint.config.json`; how the designs are built is added to the project's `AGENTS.md`, or the `CLAUDE.md` it has, or both, once |
| `/init` | An agent imports the repository's design system: its tokens, text styles and conventions, written as the design system and `DESIGN.md` |
| `/implement <page>` | An agent writes a page (by URL or file), or a component (`/implement Button`), in your application, with your components and conventions |
| `/implement --adopt [canvas or pages]` | An agent links pages already built in your application to the files that implement them, changing no code |
| `/import-figma [import]` | An agent maps an imported Figma file's components to yours and writes its frames as pages |
| `/redraw <canvas> <what to change>` | Changes every page of a canvas, a copy made to go another way |
| `/design-system <step>` | Runs a step of the design system's setup in its chat: `define`, `map` or `migrate` (Sync opens these for you) |
| `/sync` | Opens the Sync view on the steps for your repository's case (no agent turn) |
| `/sync describe` | An agent describes in the design system what the code has that it does not list: new tokens, asking you what they are for |
| `/sync figma` | An agent matches the imported Figma file's tokens to the design system's, asking you where the meaning is yours to say; you review and write them in Sync |
| `/sync design` | An agent matches `DESIGN.md`'s tokens to the design system's and settles its text styles with you; you review and write them in Sync |
| `/sync code` | An agent brings the code up to the design: exports the tokens waiting for it, and asks you about what the code changed alone, what changed on both sides, and what the two never agreed on |

The agent's own slash commands are listed after these.

## In the editor

| Where | What to do there |
|---|---|
| **Play**, at the top right | The presentation: click through the canvas; **Close presentation** in its place takes the canvas back |
| **Back to canvas**, at the canvas's top left, or Escape with nothing picked or selected | From a board, the pages as you left them |
| The right panel's **Presentation** tab | What the presentation follows: a page's route, or where the elements selected go when pressed |
| **Search**, in the project's card, or ⌘K | Every command of the editor, by name, and the pages, canvases and chats to go to |
| `?` | Every keyboard shortcut |
| The tools, at the bottom centre | **Insert** (+): a row, a column, a text or an image; the tools; **Undo** and **Redo**; the zoom |
| **Agents**, on the rail | Your chats, and a new one; **Set up** and the folder's name while its settings are not saved |
| **Components**, on the rail | Your components, as a list or a grid: click to insert, drag onto the canvas, ↗ or **Overview** for a board, + for a new app component |
| **Comments**, on the rail | The comments left on the canvas's pages |
| **Changes**, on the rail | **History**: your edits, each agent's turn and the versions you saved, each to see before and after and to restore; **Save version** names the designs as they are. In a git repository, a second tab by its branch lists the files git sees changed and commits the ones you tick |
| **Design system**, on the rail | The foundations and the guidelines; click a token, a group or a text style to edit it in the inspector |
| Design system → ⟳ **Sync with the code** | Bring the design system and the code together, whatever you start from |
| Design system → the wand, **Run /init with an agent** | `/init` in a new chat's composer |
| Design system → **Make it from the code**, **Other ways** | While the project has no design system: make it from the code, **Pick a new look…** or **Import from Figma…** |
| Components → a component's board | Its look in every variant and state, or an app component's variants; the inspector edits it |
| A board's inspector → **Add to chat** | Send what is picked to the chat |
| The inspector → **Code** → **Implement** | `/implement` for that page |
| The composer → the **Review** chip | This design's review level ([Agents](agents.md#designs-are-reviewed)) |
| The ⚠ beside the project's name | Save the settings to `ultrapaint.config.json` |
| A ⚠ on **Design system** and **Problems** on the rail | Something in the design system needs fixing: a step Sync waits on (settings to fix, drift to describe, Figma tokens to take), a file that doesn't read, or what `DESIGN.md`'s linter warns of. **Problems** also has the PNGs of your designs from an earlier version, or not saved by Ultrapaint |
| **Settings** › **Design system** › **Ignored problems** | The warnings ignored for you or for the project, with **Show again** |
| **Settings** › **Sources** | The project file and who gets it; where the designs are, with **Move…**, **PNG of every design** with **Redraw all**, and **Save a brief of every design**; your code, its applications and component folders, and code in other folders, added with **Add code**; the references agents read, folders, GitHub repositories, S3-compatible buckets and MCP servers, added with **Add source**, with **Refresh** for a repository or a bucket, and your key for each server or bucket that needs one |
| **Settings** › **Design system** | The design system and `DESIGN.md`, with an agent to set them up or update them; the stylesheets Sync reads and writes |
| **Settings** › **Preferences** | The editor's **Theme**, your **Display name** (for comments when git has none), the **Send key**, and **Keep findings** |
| **Settings** › **Agents** | In the desktop app, **On this computer**; **New chats** (the agent, model, effort and permissions a chat starts with), **Review**, and **Design skills** |
| **Settings** › **Connections** | **Connect** for Claude Code and Codex outside the editor, each with its line to copy; in the desktop app, the **Command line** |
| **Settings**'s footer → **Rename to ultrapaint.config.json** | Shown for a configuration still called `ultrapaint.json` |

**Preferences** apply at once, in every project.

## In a terminal

Run in the project's folder, with the editor open or not:

| Command | What it does |
|---|---|
| `ultrapaint pngs` | Says where the designs' PNGs are kept and how many are up to date; `--keep repository --redraw` keeps them in the repository and brings them all up to date ([A PNG of every design](designs.md#from-a-terminal-or-by-an-agent)) |
| `ultrapaint inspect <png> <x,y>` | Says which layers are at a point of a design's PNG ([Find a layer in a PNG](designs.md#find-a-layer-in-a-png)) |
| `ultrapaint check <link> --url <address>` | Checks a running build against its design ([Designs and the code that implements them](designs.md#designs-and-the-code-that-implements-them)) |
| `ultrapaint <command> --help` | Says a command's options |

## The configuration file

`ultrapaint.config.json` at the root of the repository (paths relative to it):

| Field | What it is |
|---|---|
| `designsDir` | Where the pages are (`docs/designs`) |
| `id` | The project's id (`p_` and twelve letters and digits), written on the first save; your references for the project are kept under it in your folder, never in this file |
| `code` | The project's code, empty for a project of designs only. Each entry is a folder of the repository (`path`, `.` the repository itself) with its `apps` (the packages your applications are, the first the main one: its stylesheets' imports resolve from it), the `components` folders agents that implement look in, and the `stylesheets` that set up your design system, whose tokens Sync reads and writes (`src/index.css`; a package's as you import it, `@acme/ui/styles.css`), each from the entry's folder. A file written before names them in `resolveFrom`, `libraryDirs`, `stylesheets` and `hostCss`, which are still read and are replaced by `code` the next time the settings are saved |
| `references` | References everyone in the project uses, each a `name`, its `purpose` and its `storage`: MCP servers (`mcp`), each a `url` or a `command` and its keys (`secrets`, each a `name` and where it comes from, never the key itself: everyone adds their own in **Settings** › **Sources**); git repositories (`git`), each a `remote`, and a `path` and a `ref` where it names them; S3-compatible buckets (`s3`), each a `bucket`, and an `endpoint`, a `prefix` and a `region` where it names them, with its keys as a server's. Your own references, and the ones you turned off, are kept in your folder |
| `styleSystem` | What the tokens are written in: `tailwind-v4` (the default, and the only one today) |
| `codeTokens` | `auto` to write a token changed in the design to the code at once; `manual` (the default) leaves it waiting in Sync for an export |
| `ignoredProblems` | The warnings the team left as they are in **Problems**, by id; written by **Ignore for the project** and **Show again**, not by hand |
| `pagePngs` | `true` to keep a PNG of every page in the repository, beside its file (off by default) |
| `localPagePngs` | `true` to keep a PNG of every page on this computer only, in Ultrapaint's folder, which git ignores (off by default); `pagePngs` wins when both are `true` |
| `pageBriefs` | `true` to keep a brief of every page beside its file, for agents that work without Ultrapaint (off by default) |
| `review` | How designs are reviewed: `on`, `reviewModels` (each an `agentId`, a `model`, and optionally the `name` the agent gives it, by which it is found again when an update gives it another `model` value, and an `effort`, in the order they take turns), `eachRound` (`one`, `rotate` or `all`), `approval` (`all` or `one`) and a `goal`. Absent, Standard with the strongest model of each agent signed in |
| `skills.disabled` | Design skills agents are not told: `ultrapaint` for the design skill, a project file's name for its own |
| `skills.briefing` | How a design thread is told the design skill: `router` (the default) tells its core whole and has the agent read its references when the core sends it there; `full` tells the core and every reference whole; `summaries` tells each skill by its title and summary, read whole when needed |

You rarely write it by hand: **Settings**, the setup chat (`/setup`) and Sync's **Detect and
apply** write it for you.
