# Ultrapaint is a command run in a project, and the desktop app is a shell around the same server and editor

This area covers how Ultrapaint is started: the `ultrapaint` command in a project's folder, and
the desktop app that keeps a list of projects, here or over SSH, and opens them in tabs. Both run
one server and one web build; the app adds only what a command cannot do, and the editor imports
nothing of Electron.

## The command runs in the project and serves the editor to a browser

The project is the folder the command is run in: it finds its configuration from the working
directory upwards (ADR 0004) and serves the editor. There is no "open project" step in the
command; several projects are several commands on several ports. A hosted version, should it
come, replaces the `Storage` service's state directory and the server's launcher; the designs stay
files in a folder there too.

`managed` storage (`--home <dir>`) keeps settings across runs and is what `pnpm dev` uses. The
command's `--dev`, in a checkout, runs the server under `tsx watch` and the editor under Vite from
the directory it is run in; `pnpm dev` is that mode, so development has one way to run.

The product is **Ultrapaint** wherever a person reads it and `ultrapaint` wherever a machine does:
the command, the npm package, files, keys, tags and the MCP server; `ULTRAPAINT_*` variables;
`@ultrapaint/*` packages; `window.ultrapaintPlatform`; the app id `dev.ultrapaint.desktop` and
scheme `ultrapaint:`.

The package's command (`scripts/packed.ts`) is the server's process, not a parent of it: a second
Node kept for the length of a session, or beside every agent's `ultrapaint mcp`, costs memory and
start time for nothing. So the server is what shows the editor to who started it (`--open`,
`--no-open`): it prints the address and opens the browser, and it does so for a session already
running too. For `ultrapaint mcp` that process becomes the relay (`apps/server/src/entry.ts`, ADR
0003), and the app's launchers start the relay's program with no Node before it. The checkout's
command (`scripts/command.ts`) keeps a process of its own, since its `--dev` runs two; for `mcp` it
builds the relay when it changed, and becomes it too.

The editor's code goes compressed to a browser on another machine and as it is to one on this
machine, where compressing takes longer than sending (`apps/server/src/editor-build.ts`).

## A running server is found, not started twice

Once it listens the server writes `run.json` in its state directory (pid, port, URL, a token). A
second start on the same project checks the process is alive and that `/api/health` answers with
the same token, prints where the editor is and exits (`attached`); a stale file is written over.
An unsaved session has no state directory, so it is never attached to.

The token is an id, not a credential: the server has no authentication, and anyone who can reach
the port can read it. `--ready-json` prints one line `{"pid","port","token","url"}` on stdout once
listening (logs go to stderr); `--port 0` picks a free port; `--stop-with-stdin` stops the server
when the pipe on its stdin closes, however its parent went. These three are how the app, a
command over SSH and `ultrapaint mcp` start and find servers.

## The desktop app starts a server per project on its own binary

The app is an Electron window that starts each open project's server with Electron's own binary
as Node (`ELECTRON_RUN_AS_NODE=1`, removed from the environment before the server starts anything)
on a free loopback port, and stops what it started. Its environment is the login shell's
(`LoginShell`, `$SHELL -ilc`), so Node and agents are found as a terminal finds them. What the
shell adds reaches the editor only through `Platform`. While no editor is open, a server it
started asks it for a picture window (ADR 0008). The app is packaged with `asar: false`:
the server and the adapters are run by other processes and read through the agents' sandbox.

The agents' ACP adapters ship inside the app, bundled with esbuild and run through a wrapper that
drops `ELECTRON_RUN_AS_NODE`; the server learns of them through `ULTRAPAINT_AGENT_RUNTIME`, read
and deleted in `apps/server/src/bin.ts`. The agents themselves do not ship: each is found at the
path set in Settings, then on the login shell's `PATH`, then as a pinned release the app downloads
on request, checked by size and SHA-256. One older than its adapter runs with
(`executable.minimum`) starts no session: found on `PATH` it gives way to the download, and without
one, or set in Settings, it is said to be too old. Claude Code is never signed in from the app, as
a third-party product may not offer its sign-in without approval: the person runs `claude` once or
gives an API key, kept encrypted with `safeStorage`.

## A project needs neither git nor a repository

Everything works in a plain folder. The files an agent's turn changed are found by the time and
size of the files the folder's `.gitignore` keeps, not by `git status`. Writing to git is
ADR 0018's. On Linux the agents' sandbox seals a missing `.git` with an empty read-only directory,
so an agent cannot create one whose `core.fsmonitor` a later `git status` would run.

## A new design is written by one code path, `ultrapaint new`

A design from nothing has no server to ask, so it is written by a subcommand of the server's
binary, which the command and the app share. With `--progress-json` it prints one line per step
(folder, write, install, git) for the app to show. The first failure stops the rest and leaves what
was written; running it again finishes it. The configuration is written last, so a folder that
has one has all its files. The code goes in `app/` beside `designs/` by default (or the root, or
none for designs only, ADR 0007). Packages install with pnpm when it is on the `PATH`, npm
otherwise, never a package manager downloaded on first use.

The person's Node is needed only to install and run a new application, never by the editor.
`NodeStatus` has four cases, `Ready`, `TooOld`, `Failed` and `Missing`: a `node` that does not
answer `--version` is `Failed` with what it printed, never too old. It is asked with the servers'
whole environment and given 30 seconds, as a version manager's shim may fetch Node first. Settings
› About shows it; the notice over the editor is one line pointing there.

## A project over SSH runs on the system's `ssh`

A project is a local folder or a host and folder on another machine, with the command that runs
the server there. The app runs the system's `ssh`, so the person's configuration, keys, agent,
`ProxyJump` and known hosts apply; it forces `BatchMode`, no terminal, no `RemoteCommand`, no
configured forwards, and one `ControlMaster` per project, whose session ends when the app's end of
its stdin closes. It never asks for a password or passphrase and never accepts an unknown host key:
it says to use `ssh-add` or connect once in a terminal.

The server starts through the remote login shell with a POSIX script, with `--port 0 --ready-json
--stop-with-stdin --session-dir`. The remote machine needs Node and `ultrapaint`; nothing is
uploaded, and no `ULTRAPAINT_` variable but the allowed origin is sent, so it runs its own agents.
Ports are forwarded to loopback, so host and origin checks treat it as local. A dropped connection
is made again with backoff to half a minute, forwarded to the same local ports so the page is not
reloaded. `ULTRAPAINT_DESKTOP_SSH_CONFIG` points every `ssh` at a throwaway configuration for
tests.

## The window shows the app's own editor, which talks to servers for data only

The editor is served under `ultrapaint://app/` (`apps/desktop/src/app-editor.ts`), one origin for
every project: its code comes from the app, and its storage lasts between opens. The shell bridge
tells it its server (`editorServer`); every server the app starts allows that origin
(`--allowed-origin`, or `ULTRAPAINT_ALLOWED_ORIGIN` over SSH, which an older remote ignores rather
than refusing). Only a server of the app's version, read from `/api/health`, opens in it; any other
opens in the editor it serves, so an editor and a server of different versions never talk. What the
editor keeps in storage per project is keyed by project. A link copied there names
`ultrapaint://app/`, which an agent reads and the system opens the app for (below).

## A project open in a browser is handed to the app by a link the system opens it for

The release registers the `ultrapaint` scheme (Ultrapaint Dev does not, so one app answers it), and
the editor in a browser on a Mac or Linux computer offers to open its project there: a line over
the canvas at each load, until the person closes it for good in that browser, and an item of the
project menu. A page cannot know whether the app is installed or opened; it sees only that the
window lost the focus. So it never says that the app opened or did not: when nothing took the focus
it asks, with where to get the app, as some desktops open an app without giving it the focus.

The **app link** (contracts' `app-link.ts`) is the editor's address under `ultrapaint://app/`: the
place in the project, its folder, the name of its server's machine, and the host the browser
reached that machine at when it is not its own. The app (`link-target.ts`) looks for the project in
its list, by folder and machine, and shows it at that place; a project open already goes there
without loading again. A folder of this machine that is not in the list opens after a question, and
a folder on a machine no project names fills **Open over SSH**, which says that a link asked for it
and opens the folder at the link's place; one the person opened themselves stays as they filled it.

Any web page can open such a link, so it only ever names things: what the person did not add
themselves neither opens nor connects before they say so, and no command is read from it.

## Open projects stay open in tabs, each with its server and agents

`OpenProjects` holds every open project, each started and stopped through its own scope; a
switch stops nothing. Tabs over the window (the window's title bar on a Mac) show a Home tab, then
each project with a spinner while an agent works and a dot when one waits on the person. At most
five editor pages are kept (`MAX_VIEWS`); past that the least recently seen is let go. On restart every tab returns but only the last seen loads; the others start their
server when chosen, so no agent runs unseen. Closing and quitting ask when agents are at work.
The main process learns agents' news from each server's `/api/health`, so a let-go page still
notifies.

A project nobody uses gives its memory back and keeps its tab. Its page is let go after five
minutes out of sight (thirty for the last two shown, gone back and forth between), then its server
stops once nothing has used it for five more: no editor connected, no agent at work or waiting on
the person, no agent outside calling its tools (`ServerUse`, the health's `unusedFor`). Shown
again, the project opens at its place: the same canvas, page or board, at the same view
(`kept-views.ts`), and Undo goes on from where it was, as the server keeps its undo journal in
`undo.json` over a stop and takes it at its start, a step whose files changed meanwhile refused as
ever (the view is kept in the browser's storage, so a page a server serves itself, as in
Ultrapaint Dev, comes back on its canvas and page only: its address is another). A page that holds something unsent (a message, a comment, an answer, colours not applied)
says so as it goes out of sight (`projects.holdsUnsent`) and is never let go, past `MAX_VIEWS`
either. A server on another machine is never stopped: only its page rests. A project whose server
the app did not start keeps both: the server `ultrapaint mcp` leaves behind runs while an editor is
open on it, and that page may be the last.

A project's `name` and `icon` live in `ultrapaint.config.json`, shared by the team and every
machine. The sidebar's title row is the same in a browser and the app: the mark, a thin vertical
rule, then the project's button opening the project menu; it never opens or closes a project.

## A project opens on one splash, and a switch keeps the open project until the next is ready

One splash covers every opening (`apps/web/src/components/opening-splash.tsx`): the steps with their
times, a bar estimated from that project's last open (`lastOpening`), and Cancel in the app. An
opening is a value both sides share (`@ultrapaint/contracts/opening`); the editor finishes it and
hands its steps' times back (`openingDone`). The next project's server starts beside the open one's,
which stops only once the next editor is ready, so Cancel or a failure at any step returns at once;
two servers run during a switch. Stopping agents at work is always the person's call. A failed step
stays on the splash with its reason, Try again, and, when the place is what failed
(`Opening.change`), a way to change it.

The splash stays on one page from the click until the editor is ready: a project view loads the
app's own editor at the start of the opening, told no server yet, and tells it its server once
there is one rather than loading it again (`nextPage`); until then its connection waits and the
shell's steps stand as the shell says them. A server of another version, or one started outside
the app, then loads the editor it serves in that view; Ultrapaint Dev, which has no editor of the
app's own, shows the opening on the app's start page and then loads the server's. The pointer
paints over the splash (`PaintLayer`, and `index.html`'s first frame before the editor's code is
in); each page leaves the strokes it lays with the app (`splashPaint`), which keeps a tab's
strokes while the newest is under two seconds old, and the tab's next page lays them again as
they have dried since, so no page change wipes the paint.

## A project's place changes in place, keeping the project

`ProjectStore.edit` changes a project's folder, or its host, port, folder and command, keeping its
id, name, icon and session, so its tab stays. It refuses another project's place and a place of
the other kind (here stays here, SSH stays SSH), before asking anything about agents. An open
project is opened again from the new place. No history of places is kept.

## Ultrapaint Dev is the app run from a checkout, beside the release

Run by `apps/desktop/scripts/dev.ts`, which describes the run in `ULTRAPAINT_DESKTOP_DEV_RUN` (read
by `Edition`; `app.isPackaged` cannot tell), it has its own name, data folder, single-instance lock
and Keychain entry, so it runs beside the release. Each local project runs the checkout's
`ultrapaint --dev` and opens in the editor its ready line names. It updates from `main`: the app
only reads git; on Pull and restart it exits with `RESTART_EXIT_CODE` (75) and the runner pulls by
fast-forward only, installs when the lockfile changed, rebuilds what changed and restarts, going
back with `git reset --keep` when the install fails. It leaves the `ultrapaint` command to the
release. On a Mac it is a bundle in `apps/desktop/.dev-app/`, so it can live in the Dock.

## The macOS app ships its command, and Homebrew links it

The app carries `Contents/Resources/bin/ultrapaint`, a launcher that finds the app from where it
is, so a link to it survives the app moving or updating itself. The cask links it with `binary`,
so `brew uninstall` removes both; its preflight removes a launcher the app itself wrote into
Homebrew's `bin`. A launcher the app wrote elsewhere is not Homebrew's and stays after uninstall,
saying the app has moved or gone. Linux's launcher is written by the app (ADR 0003).
