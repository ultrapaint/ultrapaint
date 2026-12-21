# The project's designs, code and references are sources, each kept by a storage provider

What a project is made of beyond its settings is a list of **sources**: its designs, its code and
the references agents read before they design. Each names a **storage provider** (what keeps it;
*Storage* in Add source) and a place in it. Today the one provider is **Folder**, a folder of this
computer; a code source outside the repository is kept by git, and shown by its remote. This area covers the sources,
where each is kept, and who gets which. A storage provider is not the `Storage` service, which
says where the project's own state is kept (`managed`, `file`, `ephemeral`).

## The settings file lists the designs and the code; references of a folder are the person's

The settings file (ADR 0004) holds the designs folder (`designsDir`, with `pagePngs`) and the code
sources (`code`, contracts' `sources`). A **code source** is a folder of the repository, `.` the
repository itself, or a named one outside it (below), with its applications (several in a monorepo, the first the main one: imports
resolve from it), the folders of its components and its stylesheets, each path from the code
source's own folder. `code: []` is a project of designs only: agents design with the system
components, and nothing tells them of an application. The older flat fields (`resolveFrom`,
`libraryDirs`, `stylesheets`, `hostCss`) are still read, as the repository's code source
(`codeOf`), and the next save writes the new form; they are never written. An Ultrapaint older than this
reads the new form without its code and its id, and its save drops them.

A **reference** is material agents read, with what it is for in the person's words. A reference
of a folder on this computer means nothing on a teammate's, so it is the person's alone: it is
kept in **your layer**, `projects/<id>/you.json` in their folder (mode 0600), under the project's
**id**, which the settings file gets on its first save (`p_` and twelve letters and digits). The
id, not the folder, names the layer, so the references follow the project wherever it is cloned.
The editor sees one list, `references` on the settings it reads and saves; the server splits the
person's out on save, as it does their code sources and clones (below), and a teammate who opens
the same file gets none of them.

Turning a reference off keeps it and stops telling it to new chats. A folder that is the home
folder, a folder around it or the root is refused, as is a link to one, a relative folder or a
missing one: a reference opens only what it names.

## A code source outside the repository is named, and kept by its remote

A project may have code in other folders: another repository, or a folder of the person's. Such a
code source has a **name** (`api`; letters, digits, `.`, `_` and `-`, unique among them) and its
place is said by who gets it:

- **A shared one** is a git repository, and the settings file names it by its `remote`, the URL
  everyone clones it from. Where the person's clone is, is theirs: `clones` in their layer, by
  remote. A teammate without one sees it *Not on this computer*, with **Clone** (git clones the
  remote into a new folder named after it in the folder they choose) and **Locate…** (a clone they
  have, accepted when one of its remotes is that remote however it is written, refused with where
  it comes from otherwise).
- **The person's own** is a folder with no remote, kept in their layer (`code`) and never in the
  settings file, marked *Only you*.

Neither may hold the repository or be in it: Add code, Clone and Locate… refuse such a folder, the
settings name it as a problem, and `ProjectPaths` takes none as a root, or the repository's files,
its designs among them, would be named in a code source. A clone removed since it was made is
*Not on this computer* again, and the next save forgets where it was.

Settings on the wire carry each one's `folder`, the absolute path on this computer, or none when
it is not on this computer; the server splits the clones and the person's own out on save, and the
settings file never holds a folder. **Add code** takes a folder and proposes it
(`settings.codeSource`, `apps/server/src/services/code-sources.ts`): in the repository, a code
source of it; in another git repository with a remote, a shared one named after the remote; any
other folder, the person's own; its applications and component folders detected in each case.

`ProjectPaths` (`apps/server/src/services/project-paths.ts`) knows every code source that is on
this computer as a root. A path in one is written `name:path` (`api:src/routes/orders.tsx`); a
path with no name is the repository's, as before, so links written earlier still open. A path
stays inside the root it names, followed through links: `api:../shop/…` and a link out of one
root into another are refused. Implementation links (ADR 0017) name files this way, and a chat
may give one absolute.

Each chat's briefing names the code sources outside the repository at their folders, and one not
on this computer as out of reach. The sandbox makes each such folder writable as it does the
repository, its `.git` read-only, and the ACP client refuses writes into their `.git`. The
preview, Sync and the setup read the repository's code sources only: the other ones are for
chats.

## The project is where its designs are, and Move… takes the settings file with them

A project needs no repository: its settings file and its designs are enough (ADR 0007). Where
they are says who gets the project, so **Move…** on the designs chooses the storage, then the
place, and the settings file goes with them (`settings.planMove`, `settings.moveDesigns`;
`apps/server/src/services/designs-move.ts`):

- **A folder within the project's own folder** holds the designs, and the project stays where it
  is: its settings file and its code sources are kept.
- **A folder in another git repository** holds the designs, and the settings file goes to the
  repository's root, so everyone who clones it gets the project once it is committed. The root
  itself is refused: it holds the code.
- **A folder anywhere else** holds the project, its settings file with the designs in `designs/`
  beside it, as a new design has them, and only this computer has it.
- **Your Ultrapaint folder**, `projects/<id>/` in the person's folder beside their layer, is the
  same for them alone.

The move is refused, and nothing is written, for a folder that holds files, one below another
project's settings file (agents would find that project from the designs), one inside the designs,
designs that are the project's whole folder, or a session whose settings are in memory only. A
project with a home of its own (`--home`) keeps its settings there and moves only its designs.
The server closes the project, copies the designs (and `DESIGN.md` to the new root when it has
none), writes the settings file there with the state beside it, renames the history's files to
the designs' new paths in this project's points, and opens the project there; the desktop app's tab follows it. The old
settings file is removed, so the old place opens no second copy; the old designs folder is kept
until the person removes it. When the project's folder changes, the repository's code sources
are dropped, since their paths are from that folder, which the dialog says first; the code
sources outside it are kept. GitHub, S3-compatible and an Ultrapaint account are listed as
storages, disabled and marked *Later*.

## A chat is told each reference that is on, and may read it, never write it

Each chat's briefing names the project's code (its applications and component folders, or that
it has none) and every reference that is on, its path and what it is for. The briefing, the
sandbox and the ACP client take the references from one list (`readableReferences`), so a chat
is never told a folder it cannot read. The sandbox (ADR 0002)
gives each reference folder read-only as the session starts, and the ACP client's file reads
allow a path inside one (followed through links), so an agent reads a moodboard in the closed
home and cannot change it. References are read live: changing them starts no new project.

## Settings › Sources shows the project file first, then its sources

Settings › Repository is now **Sources** (old links and calls still open it). It opens with the
**project file**: its name, its folder and who gets the project, as git says: *Not saved yet*,
*Not committed*, *Committed*, *Changes not committed*, or *This computer only* when it is outside
any repository or ignored (outside one, it says to move the designs to a repository to share
it), with Show in the file manager in the desktop app and Copy in a browser.
Then **Designs** (the folder, its count, Move…, the PNG switch), **Code** (each code source with its
storage line, its applications and component folders, Detect again, **Add code**, remove; one not
on this computer with what it holds, *Not on this computer*, Clone and Locate…; empty, the
repository to add back) and
**References**, added by **Add source**: the storage first, then the place, then what it is for.
Providers not built yet are listed, disabled and marked *Later*.
