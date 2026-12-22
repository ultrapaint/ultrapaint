# First run

Start `ultrapaint` inside a repository that has no configuration file, and it reads the
repository for its settings: where the designs go (`docs/designs` unless you already have a
designs directory), which stylesheet sets up your design system, and where your application is.
The editor opens with those settings in force, and nothing is written into the folder yet: your
first change (an edit, or a prompt to an agent) makes the designs directory and saves the
settings to `ultrapaint.config.json`.

Nothing starts on its own after that. While the settings are detected and not saved, **Agents**, on
the rail, says so and offers **Set up** followed by the folder's name, and a new chat lists the same
row first. It puts `/setup` in a new chat's composer; you send it. The agent checks what detection
found against your code, saves it to `ultrapaint.config.json` with the designs directory, changes no
file of your code, and tells you in a few lines what it found. Saving it adds a paragraph to your
`AGENTS.md` (or the `CLAUDE.md` you have; `AGENTS.md` is made when you have neither) on how your
designs are built and checked, so agents outside Ultrapaint know too. You can also skip it and design
straight away.

When the repository cannot be read for settings, the panels say **No folder open**: **Choose a
folder…** opens **Settings** › **Sources**, where **Detect again**, over **Code**, fills in the
applications and component folders from what it finds.

Code in other folders, an API in a repository of its own or a folder of yours, is added with
**Add code**, over **Code**. A git repository is added for everyone by its remote, and each
person's clone stays theirs: a teammate who has none sees it **Not on this computer**, with
**Clone** to make one and **Locate…** to point at the one they have. Any other folder is yours
alone, marked **Only you**. Chats are told each one and may change it as they change the
repository; a link to its files names it first, as `api:src/routes/orders.tsx`.

Only Tailwind v4 is read today: the tokens are its `@theme`. Settings says so under
**Stylesheets** when it cannot read yours. Styling is a separate adapter from the framework, so
StyleX or Emotion would be another one, not a rewrite ([ADR 0013](../adr/0013-the-design-system-holds-the-values-as-tokens.md)).

Nothing is installed for the designs, and none of your code runs: the canvas draws the editor's
own system components in your design system's tokens. A project with no design system of its own
is drawn in Ultrapaint's default look until you make one ([The design system](design-system.md)).

## Saving the settings

Started without a configuration file, the editor shows a ⚠ beside the project's name: your
settings and chats go away when the tool stops. Click it to open **Save configuration**, which
writes `ultrapaint.config.json` in the repository (the field says where; you can change it). The
file holds no path of your machine and is meant to be committed, so the next person only runs
`ultrapaint`. **Settings** offers the same as **Save to file…** in its footer, and **Apply** to
use your changes until the tool stops.

A configuration file that appears while the tool runs (a teammate's pull, one you wrote) is taken
at once, without a restart. A file still called `ultrapaint.json`, its earlier name, is read too;
the footer of **Settings** then offers **Rename to ultrapaint.config.json**.

| Started with | Settings | Chats, checkpoints, caches |
|---|---|---|
| an `ultrapaint.config.json` (or `ultrapaint.json`) found from the working directory up, or `--config <file>` | that file | `.ultrapaint/` next to it, git-ignored |
| neither | not saved until you save a configuration | a temporary directory |
| `--home <dir>` (what `pnpm dev` uses) | `<dir>/settings.json` | `<dir>` |

Your pages are files in your repository and are written there in every case.
