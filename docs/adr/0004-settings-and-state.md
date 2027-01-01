# Settings are kept by whose they are: the project's in its file, the person's in their folder

A project's settings belong to the team and live in a configuration file in its repository; what
is the person's, in every project, lives in their own folder. Where each is kept is decided once,
when the server starts.

## The storage target is decided once, in `apps/server/src/bin.ts`

The target is part of `ServerConfig`, in one of three modes:

| Mode | When | Settings | State |
|------|------|----------|-------|
| `managed` | `--home <dir>`; the desktop app always passes it | `<home>/settings.json` | `<home>` |
| `file` | `--config <file>`, or the nearest `ultrapaint.config.json` up from the working directory | that file | `.ultrapaint/` beside it |
| `ephemeral` | neither, or `--ephemeral` | memory | a temporary directory, removed on exit |

The `Storage` service owns the state directory, and services ask it at the moment of use:
`settings.persist` turns an ephemeral session into a `file` one while it runs, switching the
target first and then copying the state without overwriting, so a concurrent write is kept.
Moving the designs (ADR 0028) does the same to the settings file their new place gets, so the
file and the state always follow the designs. A state directory inside a repository gets a
`.gitignore` of `*`, so transcripts are never committed whatever the repository ignores.

A file in a repository is written without a machine path and with sorted keys, so it can be
shared. One that was passed or found and cannot be read stops the server and is never replaced. It
is watched: a change by hand or a branch switch reopens the project, and the server tells its own
writes apart by the text it wrote. The file lists the project's sources, its designs folder and its
code; what of the project is the person's alone, their folder references, is kept in their layer
under the project's id, never in the file (ADR 0028). `ultrapaint.json` is still read, the newer name winning in the
same directory, and Settings renames it. Agents never write the configuration file: setup tasks
send the person to Sync instead.

## The person's folder keeps its name and can move

What is the person's and no project's is in one folder, `.ultrapaint` (`ServerConfig.userDir`):
their profile (`profile.json`), review findings, the chat's preferences, custom agents and the tools
`ultrapaint mcp` offers before it finds a project. `--user-dir <dir>` or `ULTRAPAINT_USER_DIR` names
the folder it is in, always the parent, so the folder reads the same wherever it is. It changes
nothing of the storage modes; with `--home` alone, the home is the person's folder.

The server's **compiled code** is not in it: it is the installation's, made again when it is gone,
and stays in the system's per-user state folder (`systemStateFolder`) wherever the person's folder
moves (ADR 0001).

A move is recorded in `Ultrapaint/user-folder.json` in the system's per-user configuration folder
(`userFolderLocationFile`), which every server and `ultrapaint mcp` reads when given no folder, so
an agent outside the app reaches the moved folder with nothing set in its shell. The desktop app
moves it (`folders.moveUser`) by stopping the open project's server first, then copying, saving the
setting and only then removing the old folder, so nothing writes into the old folder meanwhile.

## Every setting saves as it changes

There is no Save button and no Cancel. A switch or a choice saves at once; a name after a pause in
typing; a path when its field is left, since a half-typed path names another folder. One save runs
at a time with the latest value (`useAutosave`), so an older answer never lands after a newer save,
and a save's answer never writes into a field being typed in. Closing the dialog saves what waits.
The cost: a refused value stays in the form, not in force, and Undo is offered only for Detect.

Settings also change outside the dialog while it is open: by `ultrapaint pngs --keep` (ADR 0009), in
the file, or by Problems' ignores (ADR 0016). The form follows them, and a save changes only what the
person changed in it (`withChangesSince`), so neither undoes the other; a field being typed in keeps
its words.

## Settings are grouped by whose they are, and found by a search

The dialog lists its sections under **You**, **Project** and **This computer**
(`apps/web/src/panels/settings-sections.ts`), so a person sees what is shared before changing it.
Appearance holds the editor's own interface; how the canvas behaves (the grid, comments, the scroll
wheel, a click on a component) is a section of its own, Canvas. A search finds any setting
(`SETTINGS_INDEX`).

Sources holds what the server keeps of each design, both the project's and off by default: a PNG of
every design, in the repository (`pagePngs`) or on this computer (`localPagePngs`), with Redraw all
(or `ultrapaint pngs --redraw`) for those not up to date; and `pageBriefs`, a brief of every design for agents that work without the
editor (ADR 0009, 0017). Turned off, neither removes anything by itself: its row offers to remove
the files it left.

The person's preferences (theme, send key, the canvas's grid and comments, Appearance, changed
shortcuts) are kept in `profile.json`'s `preferences`, not the browser alone: in the desktop app
each project's editor is a page on its own port with its own storage. The browser keeps a copy that
draws them before the server answers. The editor's colours may also be kept for one project:
the person's own, under `editorColors:<repo>` in their preferences, or the project's for everyone,
in its configuration file (ADR 0013).

## A shortcut is the person's to change

A command's keys in the command list are its defaults; the person may give it others, or none
(`ultrapaint:keybindings`, a command's id to the chords that replace its own). Everything that
matches or shows keys reads them through `keysNow` and `chordsNow`. A chord is refused when another
command reached with this one has it, when the browser or system keeps it (⌘W, ⌘Q, ⌘T, ⌘N, ⌘L,
⌘R), or, for a command that works in a text field, when it would type there. Copy, cut, paste and
the arrows that move or walk the selection are fixed: the browser turns the first into clipboard events, and
the arrows' command reads which one was pressed.

The window has one key listener for them, the editor's own (`apps/web/src/lib/keymap.ts`), and a
dialog, a menu or a list that is open pauses it until it closes; the key that closes one does nothing
else. ui-sdk's shortcut registry does not take its place: it keeps from the browser a key whose
command declined it, never runs the canvas's command for Enter pressed on a button the pointer left
focused, and runs nothing for a tool's letter pressed on a Layers row.
