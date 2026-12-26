# A first run just starts, and setup is suggested

Any folder opens as a project and the editor starts at once: settings are saved on the first
change, their check is a suggested chat, and a design system is made only when asked for.

## Any folder opens as a project, and its settings are saved on the first change

An application is optional, since the frames draw Ultrapaint's own components (ADR 0008); only an
application named (`resolveFrom`) must be a package. Detected settings are used as they are, the
designs directory (`docs/designs` by default) made on the first change. The home directory and
the filesystem's root are refused as the wrong place: nothing is written and the editor says "No
folder open".

A session started where no configuration was found (`saveOnChange`) writes
`ultrapaint.config.json` on the person's first change: a design file written through the editor
or an agent's tool, or a prompt sent. The server does it (`ProjectManager.changed`), so agents'
writes count; what only the watcher sees does not. It is tried once, and the change stands even
if the folder refuses the file. A folder only looked at is left as it was. `--ephemeral` never
saves, and only it shows a "Not saved" chip.

## Setup is a chat the editor suggests

A folder's setup is an ordinary chat, never started on its own (ADR 0002): until the first change
saves the settings, the empty chat list offers *Check settings…* and a new chat *Check what
Ultrapaint found*, which draft `/setup` for the person to send. Its agent checks what detection
found and saves it with `save_setup`, writing no code. Saving it adds to the project's `AGENTS.md`
how its designs are built, once (ADR 0017); the first change's save adds nothing there.

## A new project starts from a prompt, and its look is chosen by seeing it

With nothing open, the start screen asks what to make: a prompt with where it goes (a new folder in
`~/Ultrapaint`, or a chosen one), the look and the model. *Agent picks the look* settles it from
the prompt; *I'll pick the look* opens the look page, dials over sample screens. The start screen
has no server, so chat preferences are the user's, in `~/.ultrapaint/chat/preferences.json`, not a
project's. The model chosen for new chats, on the start screen, and a chat's own, is kept by its
name when an agent's update lists it under another value. A new project is designs only; its code's
stack is chosen at the first implementation.

## A project has no design system until the person makes one

An opened application without one is drawn in the **default look**, and no agent writes a design
system unasked; a new project gets one from its look. Icons are Lucide, a look choosing only their
stroke. A design system has one token preset (`tokenPreset`): `simple` roles or `detailed` tokens
by property and meaning, written in Tailwind's per-property namespaces so classes read
`text-subtle`.

## A design system is made from the code in five steps, each behind a gate

Making a system from an existing codebase is too long and consequential for one turn, so it runs
as steps the person sees, stops and redoes (`SetupSteps`), none starting until the person says
so: **inventory** (the server, by fixed rules), **define** (an agent: `adopt` the theme as it is,
or `propose` one from what the code uses), **map** (rules take exact matches, an agent the rest),
**migrate** (in batches of one directory's files, rules first, then the repository's type check
and linter) and **verify**. A step's agent gets its data in its task (`/design-system <step>`)
and only acts through tools (`map_values`, `next_batch`, `finish_setup_step`), which every
session carries.

Every step and batch is a pair of snapshots of the project's files in the tool's snapshot store,
in the state directory, the files being those `.gitignore` keeps; git is neither needed nor
touched. Redoing a step puts back what it and later steps changed. The setup lives in the state
directory, not the repository. Reading and rewriting code is the framework package's, pure and
synchronous (ADR 0001); what the rules cannot rewrite safely is left to the agent, never guessed.

## Importing a design system maps the roles the components draw with, and sets their looks

`/init`, and Define when it adopts, add two steps: the **roles** before the system is saved and
the **looks** after it. The roles come from the system components' package (`SYSTEM_ROLES`), not
the task's text. A role the product plays with another token is added as a `var()` of it
(`color-primary: var(--color-brand-ink)`), never a copied value, so a brand change follows in
every theme. What the code leaves open is one `ask_user` call, a question per role. A detailed
system's roles are its detailed tokens (`DETAILED_ROLES`), never a second map. The looks are read
from the product's own components and set one change at a time through `handoff`'s `change`. No
stylesheet is written: a role reaches the code only through Sync. A re-import keeps what was set
before.
