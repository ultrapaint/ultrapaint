# The desktop app

The same editor in a window of its own, with a list of projects and a switcher in the place of
the project's name ([ADR 0005](../adr/0005-a-command-in-the-repository-and-a-desktop-app-around-it.md)). It starts each project's server
itself and brings the agents' adapters with it, so the editor needs no Node.js of yours. It finds
`claude` and `codex` on the `PATH` your login shell has. A project whose server the command
already runs is opened in it, and left running. While a project's editor is not open, the pictures
its agents ask for are drawn in a hidden window of the app's own, so the app needs no browser of
yours for them; a server that ran already draws them with its own.

Node.js 22.12 or newer is needed only to make a new application (Sync's **Start an
application…**, or `ultrapaint new` with code): its packages are installed and it runs with it.
When Node.js is missing or too old, a banner over the editor says so, with where to get it.

## Agents

**Settings** › **Agents** › **On this computer** lists the agents the app found, where, and whether
they are signed in. One it cannot find is offered as a download into the app's own data
(**Download**, with its size); **Choose…** points it at an executable of yours, and **Use PATH**
goes back to the one on your `PATH`. Codex signs in there with **Sign in with ChatGPT**; Claude
Code by running `claude` once in a terminal, or with an API key the app keeps in the system's
keychain. An agent the app downloaded earlier whose version is not the one this version of the app
pins shows as missing until you download it again.

## The start screen

With no project open (at the first start, when a project could not start, or from **New
project…** in the switcher), the app shows its start screen. **Start a new project** takes a
prompt, what you want to make, and three choices under it:

- where it goes: **New folder in ~/Ultrapaint**, or **Choose a folder…**;
- the look: **Agent picks the look**, or **I’ll pick the look**, which opens the look page before
  the first screen ([The design system](design-system.md#picking-a-look));
- the model, from the agents on this computer.

Send it and the app writes the project, opens it, and sends your prompt in its first chat. A
chosen folder that holds an application is opened as it is, and the prompt sent there. A folder
that is already an Ultrapaint project is not written into: a dialog offers to open it instead.

**Recent projects** lists the projects; a click opens one. **Open project** opens anything on
disk: **A folder on this computer…** or **A folder over SSH…**. Opened from the switcher, the
screen keeps the open project behind it, with **Back to** it at the top.

**Remove from list**, in a project's **…** menu on the start screen or in the switcher, takes a
project off the list and deletes the session the app kept for it. Its folder stays as it is, and
the project open now cannot be removed. When that session holds designs not saved to the
project's folder (a folder with no configuration file), the app asks first.

**Change folder…**, in the same menu, behind a recent project's pencil in the tabs' **+** menu,
or in the project menu of the project open, points the project at its folder after it moved: the
app keeps the project, its tab and its session, and opens it again from there. A project whose folder is not
there any more offers **Choose folder…** on the screen that says it didn't open.

## Opening a project from the browser

An Ultrapaint link opens in your browser. On a Mac or Linux computer the editor there asks **Open
in the desktop app?** at the top of the canvas: **Open app** hands the project over, and the app
shows the same page, with the node selected if one was. The browser may ask first whether to
open Ultrapaint. The **×** stops the question in that browser; **Open in the desktop app**, in the
project menu, is always there.

- A project already in the app opens at once, in the tab it has if it is open.
- A folder on this computer that the app does not have yet opens once you say so.
- For a project on another machine that the app does not have yet, **Open over SSH** comes up
  filled with the host and the folder.

A browser does not tell a page which apps you have, so it asks without the app installed too, and
offers the download when nothing opened. The project must be saved in its folder. The `.dmg` and
the `.deb` set the link up; the AppImage does only once it is added to your applications menu
(with a tool such as AppImageLauncher). An app from before this version does not answer the link.

## Projects you leave open

A tab can stay open as long as you like. When nothing has used a project for a while, the app
frees its memory: its page goes after five minutes out of sight (thirty for the two you showed
last), then its server, once no agent works, waits on you or reads its designs from outside. Show
the tab and it opens where you left it: the canvas, the page, the view, and **Undo**. A message, a
comment or an answer you have not sent keeps its project loaded. Over SSH only the page
goes, and a project whose server the app did not start stays as it is.

## From the command line

`ultrapaint new <folder>` writes a new project without the app: a configuration, a designs
directory and, with `--code app` (the default) or `--code root`, an application to design with
(`--code none` for designs only). `--template starter` gives it a component for each system
component, those that need a library on ui-sdk; `--template blank` (the default) none. `--git`
turns writing to git on, with `git init` and a first commit.

```bash
ultrapaint new ~/Ultrapaint/Acme --template starter --code app --git
cd ~/Ultrapaint/Acme && ultrapaint
```

## Over SSH

**Open over SSH…**, in the switcher, or **A folder over SSH…** on the start screen, opens a folder
on another machine: a **Host** (an alias of your `~/.ssh/config`, offered as you type, or
`user@host:port`), the **Folder** there, and the **Command** that runs the editor there when it
is not `ultrapaint` on that machine's `PATH` (`node ~/ultrapaint/scripts/cli.ts` for a checkout,
say). The app runs your own `ssh`, with your configuration, keys and agent, starts the server in
that folder from your login shell there, and forwards its port to this machine; agents run on
the other machine, with its agents. That machine needs Node.js 24 or newer and the `ultrapaint`
command, installed as in [Install and start](install.md). The app cannot type a password or a
key's passphrase: load the key into your agent (`ssh-add`) or set one up (`ssh-copy-id <host>`),
and connect once in a terminal to accept the host's key. A dropped connection is made again by
itself, the canvas saying so meanwhile; quitting or switching stops what the app started there.

When a folder over SSH didn't open, **Edit connection…** beside **Try again** shows the host,
folder and command it was opened with, to correct them; **Save and open** opens it again in the
same tab. The same action is in the project's **…** menu, behind its pencil in the tabs' **+**
menu and in the project menu, for a host renamed or a folder moved later. The project keeps its
name, its icon and its tab; with an agent at work there, the app asks before it opens it again.
What its sessions keep stays on the machine they were kept on: a project moved to another machine
starts there without them.

## Getting it

Each [release](https://github.com/ultrapaint/ultrapaint/releases) carries it
([ADR 0006](../adr/0006-releases-ship-the-desktop-app-the-cask-and-the-npm-command.md)); the macOS app is signed and notarized
([ADR 0006](../adr/0006-releases-ship-the-desktop-app-the-cask-and-the-npm-command.md)):

- **macOS** (Apple silicon): `brew install --cask ultrapaint/tap/ultrapaint`, or the `.dmg`. When a newer release is out, a banner over the editor says
  so, with `brew upgrade --cask ultrapaint` to copy and the download.
- **Linux**: the AppImage, which updates itself (it downloads the release in the background and
  installs it when the app quits), or the `.deb`, whose updates the same banner announces.

Windows is not supported yet. To build it from a checkout, for the machine you are on (an
AppImage and a deb on Linux, a dmg and a zip on macOS), or run it from the checkout:

```bash
pnpm desktop:build                              # installers in apps/desktop/release
pnpm desktop:dev                                # the app from the checkout, the server from its sources
pnpm desktop:dev -- ~/code/your-repo            # opening a folder, which joins the list
```
