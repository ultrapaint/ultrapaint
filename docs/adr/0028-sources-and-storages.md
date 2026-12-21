# The project's designs, code and references are sources, each kept by a storage provider

What a project is made of beyond its settings is a list of **sources**: its designs, its code and
the references agents read before they design. Each names a **storage provider** (what keeps it;
*Storage* in Add source) and a place in it. Today the one provider is **Folder**, a folder of this
computer, and nothing about a source asks which provider keeps it. This area covers the sources,
where each is kept, and who gets which. A storage provider is not the `Storage` service, which
says where the project's own state is kept (`managed`, `file`, `ephemeral`).

## The settings file lists the designs and the code; references of a folder are the person's

The settings file (ADR 0004) holds the designs folder (`designsDir`, with `pagePngs`) and the code
sources (`code`, contracts' `sources`). A **code source** is a folder of the repository, `.` the
repository itself, with its applications (several in a monorepo, the first the main one: imports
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
person's out on save, and a teammate who opens the same file gets none of them.

Turning a reference off keeps it and stops telling it to new chats. A folder that is the home
folder, a folder around it or the root is refused, as is a link to one, a relative folder or a
missing one: a reference opens only what it names.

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
any repository or ignored, with Show in the file manager in the desktop app and Copy in a browser.
Then **Designs** (the folder, its count, the PNG switch), **Code** (each code source with its
applications and component folders, Detect again, remove; empty, the repository to add back) and
**References**, added by **Add source**: the storage first, then the place, then what it is for.
Providers not built yet are listed, disabled and marked *Later*.
