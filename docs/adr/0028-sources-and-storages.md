# The project's designs, code and references are sources, each kept by a storage provider

What a project is made of beyond its settings is a list of **sources**: its designs, its code and
the references agents read before they design. Each names a **storage provider** (what keeps it;
*Storage* in Add source) and a place in it. Today the providers are **Folder**, a folder of this
computer; **GitHub** and **S3-compatible**, a repository or a bucket the editor copies for agents
to read; and **MCP server**, a server agents call for what it knows; a code source outside the
repository is kept by git, and shown by its remote. This area covers the sources,
where each is kept, and who gets which. A storage provider is not the `Storage` service, which
says where the project's own state is kept (`managed`, `file`, `ephemeral`).

## The settings file lists the designs and the code; references of a folder are the person's

The settings file (ADR 0004) holds the designs folder (`designsDir`, with `pagePngs`, `localPagePngs` and `pageBriefs`) and the code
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

## An MCP server is a reference, and the person's key stays with them

A reference may be an **MCP server** (`storage: "mcp"`): a `name` agents see its tools under
(letters, digits, `.`, `_` and `-`; never `ultrapaint`, the editor's own), an address (`url`) or
a `command` that starts it, and what it is for. Unlike a folder, it means the same on every
computer, so Add source asks **Who uses it**: *Only me* keeps it in the person's layer, and
*Everyone in this project* writes it to the settings file's `references`. A shared one the
person turned off is listed in their layer (`off`), so turning it off is theirs alone.

A server's **keys** (`secrets`: a header for an address, an environment variable for a command)
are never in the settings file, whoever it is shared with. Each entry says where its value comes
from, a **secret reference**:

- `store`: the person's **secret store** (`apps/server/src/services/secret-store.ts`), under the
  project's id, the server and the entry. Where it keeps them is its **key keeping**
  (`settings.keyKeeping`): the computer's keychain where `ServerConfig.keychain` names the
  system's own tool for it (macOS `security`, Linux `secret-tool`, chosen as the editor starts),
  the value given on its standard input and never on a command line; otherwise a file of the
  person's folder (`secrets/`, the folder 0700 and each file 0600), which is not encrypted, and
  Add source and the key dialog say so. The desktop app's server runs as a plain Node process,
  so it has no way to the app's own encrypted storage. A keychain that cannot be read (locked, or
  its tool failing) says so in the log, and the key reads as not set.
- `env`: a variable of the environment the editor was started in.
- `command`: a command of the person's that prints it (a password manager's CLI), run from their
  home folder with the editor's start environment alone, so a project cannot add to it.

A key is one line: one with a line break is refused before it is kept.

A shared server takes `store` keys only: an `env` or a `command` in a shared file would run or
read on every teammate's computer. Reading the file drops any other, and gives a `store` entry
this project's own id for the server and the entry, so a shared file cannot point a teammate's
chat at a key of another project. Each teammate adds their own key, and until then the row says
*Needs your …* with **Add your key**. The editor sends a key once, as `value`; the server keeps
it, writes the entry's reference in its place, and tells the editor only whether it is set and its
last four characters (`set`, `hint`); the editor keeps the list the server sends back, never the
key it sent. Where a key is set but cannot be used, the entry says why (`problem`), and the row
shows it in place of *Needs your …*: a variable not set where the editor was started, or a key
committed with the settings file.

A key pasted into the settings file by hand is moved to the store the next time the file is read,
and the file is written again without it, unless git has it in the file's last commit: then it is
everyone's who has the repository, moving it would only hide that, and it is not used. The file
is left as it is, and the row says to take the key out, change it and add the person's own.
Removing a server forgets its keys. The log hides every key it resolved or kept, with or without
its `Bearer` word, and any `Authorization` value or credential in a URL's query.

A server at an address with a key must be at `https://`, or at plain `http://` on this computer
(`localhost`, `127.0.0.1`, `::1`): anywhere else the key would travel in the clear, and the save
is refused.

Each chat is given the servers that are on, with their keys resolved as the session starts
(`serversFor`, `reference-secrets`). An agent may write the servers it is given on its own
command line, which any process of the computer can read, so a key is never in what it is told:

- A server at an address is given through the editor's **reference gateway**
  (`apps/server/src/services/mcp/reference-gateway.ts`): the agent is told
  `http://<editor>/mcp-gateway/<name>` with a token made for its session, and the gateway forwards
  each request to the server with the person's headers. The token stops working when the session
  ends; a request without it, or with another session's, is refused (403), and one the server
  does not answer is answered 502.
- A server started by command is given its keys in a file of the agent's temporary folder (0600),
  which a shell reads into the environment before it starts the command. On Windows, which has no
  such shell, the keys are passed as the server's environment.

A server whose key cannot be had (missing, `env` unset, the command failing), or at an address
for an agent that starts servers by command only, is not given, and the log says why. The agent
is told each server it was given and what it is for on its first prompt, and again on a session
resumed, even where the briefing is off: a tool it does not know the use of is of no use. A
command from a shared settings file runs as the repository's own scripts do, with the same trust.

## A repository or a bucket is read from a copy in the person's folder

A reference may be a git repository (`storage: "git"`: a `remote`, `owner/name` for GitHub or any
address git clones, and optionally a folder of it, `path`, and a branch or tag, `ref`) or an
S3-compatible bucket (`storage: "s3"`: a `bucket`, an `endpoint` where it is not Amazon S3, a
folder of it, `prefix`, and a `region`). Like an MCP server, it means the same on every computer,
so Add source asks **Who uses it**, and a shared one is written to the settings file.

Agents never reach either: the editor keeps a **copy** in the person's folder
(`projects/<id>/references/<storage>-<hash of the place>/copy`), and a chat is told and given the
copy as it is told a folder, read-only (`readableReferences`). A copy is made when the reference is
added, on the row's **Refresh** (`settings.refreshReference`), and as a chat starts when the last
try is an hour old (`freshen`, which makes up to four at once and holds the chat until they are
made); one copy of a reference is made at a time, into a folder of its own that replaces the old
one only once it is whole. A copy that cannot be made keeps the last one, and the row says why and
from when the chat's copy is (`copy`: `at`, `problem`, told and never saved). A reference whose copy
was never made is not told. A reference is checked again before it is copied, as it is before it is
saved: settings a file brings are taken as they are, and one a person could not have saved is never
copied, its row saying why. When a teammate gives the last key a shared bucket needs, its copy is
made at once.

- **Git** clones at depth 1, only the folder named where there is one, with `git`'s own sign-in and
  never a prompt; a GitHub address also takes the person's `gh` sign-in after their own, so a
  private repository needs no token typed, and so does a code source's Clone. A
  link in the repository is copied as a file naming its target (`core.symlinks=false`), so a chat
  never follows one out of the copy. The copy holds no `.git`. An address with a key in it, or a
  folder outside the repository, is refused.

- **S3** lists the bucket and downloads each object, signed (AWS Signature 4) with the person's
  keys: an AWS profile of theirs (`profile`, `default` unless they name one), read from their AWS
  credentials file or through the `aws` CLI, which Add source offers first; or
  `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY` as secret references, as an MCP server's are; or
  none, for a public bucket. The region is the reference's, else the one an AWS endpoint names,
  else the profile's, else `AWS_REGION` or `AWS_DEFAULT_REGION` where the editor was started, else
  `us-east-1`. A shared bucket takes `store` keys only and no profile: each teammate adds their own
  keys, kept under the bucket and its endpoint's host. A bucket with keys must be at `https://`, as
  an MCP server must.

A copy holds at most 2,000 files and 200 MB, and an object whose key would leave its folder is not
copied: a reference is material to read, not a backup.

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
An MCP server's row says its address's host or its command, whether it is shared, and what each
key ends in. Providers not built yet are listed, disabled and marked *Later*.
