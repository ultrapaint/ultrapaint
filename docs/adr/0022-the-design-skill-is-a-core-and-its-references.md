# The design skill is a core and its references, written for any agent

The design skill, `skills/ultrapaint/` in its own repository (`ultrapaint/skills`), is what the
tool teaches agents about designing interfaces and their design systems. It is one skill: a core that holds every rule and is told whole, and
references opened by the kind of screen and the concerns it has, written so that an agent outside
the editor can follow every step.

## One skill, the tool's own, on by default

The server reads the skill's files once at startup, before it serves anything or `ultrapaint mcp`
answers, and tells it from there unless the project chose its own copy (below); `skills.disabled:
["ultrapaint"]` turns it off as one. The server's build copies the pinned release's
`skills/ultrapaint/` (below) beside its bundle, and the server reads that copy, or the installed
package's when it runs from its sources; `ULTRAPAINT_SKILL_DIR` points it at another skill folder. A skill it cannot read (no `SKILL.md`, a
reference in both folders below) stops it at start, naming the folder (`DesignSkill`,
`apps/server/src/services/design-skill.ts`). No project file replaces or extends a part of it, only
a whole copy of it the project chose: a product's own choices are DESIGN.md's (ADR 0014). The tool's procedures (which tools, in which
order) stay task prompts in the server; the skill holds the judgement they share with an agent
outside the editor.

## The editor's own references

A reference that only an editor task follows lives in `apps/server/src/skills/editor/`, shipped
beside the bundle as `skills/editor/`, and is added to the skill the editor tells, writes to its
cache and serves over MCP. The skill in `ultrapaint/skills`, published as the folder is, has none
of them and never names them, and `skills.install` leaves them out of the copy it writes into a
repository. The one there is `system/figma.md`, how a Figma file's variables, styles and components
are matched to roles: `/import-figma` and `/sync figma` bring the file in, an editor thread's
briefing names the reference beside them, and the same tasks taken as MCP prompts name it at
`skill://ultrapaint/references/system/figma.md`. So the published skill reads only the product, its
code and the pictures given, and an agent outside the editor builds a design system from those. A
file in both folders stops the server at start and fails its build.

## Every rule is in the core, and depth is opened by kind

`SKILL.md` holds the steps of the four jobs (a screen or page, reviewing one, the design system,
only the words) and every rule that bears on most screens, one line with its value. Text always in
front of the agent is followed; a rule behind a pointer it does not take as its cue is lost, and
agents read either a third of the parts or all of them.

So step 2 names the screen's job, its primary action and its **kind**, and opens that kind's file
every time (`references/kinds/` for a product's screens, `references/pages/` for public pages),
which names the two to four topic files it is opened with. Before the check, the agent opens the
topic file of every concern the screen has (words, icons, states, surfaces…) and runs its check
table. Every file of the skill is named by the core, one level deep, and never repeats a core
line. The cost: the core is told whole, about 23K characters, before the first prompt.

`skills.briefing` says how a design thread is told it: `router`, the default, the core whole and
the references read as it sends the agent to them; `full`, everything whole; `summaries`. The
references are written once to `~/.cache/ultrapaint/skills/<hash>/`, which the sandbox lets the
agent read, each mention rewritten to that folder.

## The skill names capabilities, never the editor

The skill speaks of any web interface: a text style, a token by role, a step of the spacing scale,
a breakpoint. Past its `name: ultrapaint` and title it names nothing of the editor, a review loop
or a token preset. What an agent may have beyond files and a reply (a question tool, another
agent, a reviewer that sends findings, a view at a width, the design system's store, a component's
documentation) is a **capability**, listed once in the core's "Where you work" and used by steps
in those words, each saying what to do without it.

The briefing maps them to the editor's tools (`skillTerms`), the reviewer to the review loop only
where it runs, and says which token naming a project uses. The MCP server's instructions carry its
tool lines (`SKILL_TOOL_TERMS`), so an outside agent that reads the skill from its resource saves
the design system with `write_design_system`, not by writing a `DESIGN.md`. `apps/server/src/skills/skills.test.ts`
holds all of it. A new thing the editor gives an agent is a capability line and a `skillTerms`
line, in `SKILL_TOOL_TERMS` when a tool gives it, never the editor's name in a step.

## The rules describe the device, and recipes use free faces

An agent follows what it reads, so an example line can ship as it is. A recipe is written for a
kind of page ("a boutique hotel"), not a product; sample copy is plain enough that no page ships it
as its own, and a rating is written only from one the product has. A recipe names free faces
(SIL Open Font License); a paid face is used only where the product already loads it or the user
holds its licence, otherwise the nearest free face of its character, and the user is told.

## The character is read first, asked once, and written into DESIGN.md

The character sets the dials every reference leaves open (temperature, density, shape, accent,
type voice, imagery, tone); technical, humanistic and expressive are presets for those the user
left open. It is read before it is asked: DESIGN.md's Overview, else the design system, the code,
pictures, or the request. When nothing says it, the agent asks once, before the first element:
decide from my request, or I'll describe it, in that order, so an unattended agent takes the
first. The answer goes into DESIGN.md's Overview.

What the user said of the feel wins over the skill's taste defaults (a clinical product gets
blue-grey neutrals); a picture to remake is the character. Quality does not bend: contrast, type
floors, targets, restraint. A project with no system is drawn in the default look (ADR 0007).

## The words are a job of their own, and a product's choices for them are DESIGN.md's

A task that writes or reviews only a screen's or page's words enters through the core's "Writing
only the words", recognised from the request with no command, and reads `references/words/`
(`voice.md`, `interface.md`, `pages.md`). How a product's words sound, the one name of each thing
and its formats are DESIGN.md's Content section (ADR 0014), which wins over the skill's defaults as
its tokens do. No program checks the words.

## Usability is judged across a flow, walked when the person asks

Whether a person can get a task done is the skill's `usability.md`, which points to the file that
owns each related rule. A journey can fail while each page passes, so `/flow <pages | pattern>`
walks pages in order as their user would: each step follows from the last, one name and place for
each thing, a state or a way back for every turn, DESIGN.md's Beliefs held across it. It fixes
what breaks on the page where it breaks. A pattern with two examples or more has **Walk the flow**,
which drafts the prompt for the person to send (ADR 0002); review models judge pages of one journey
as a journey too (ADR 0020).

## A project's own skills are turned on one by one; the designs hold no skills

A project's own skills are the folders with a `SKILL.md` under `SKILL_FOLDERS` (`.claude/skills/`,
`.agents/skills/`, `skills/`), listed in Settings › Skills and told to its chats only once turned
on: `skills.enabled` in `ultrapaint.config.json`, by the `SKILL.md`'s repo-relative path. A folder
named `ultrapaint` is a copy of the design skill and left out of that list, offered instead as the
copy used (below); folders that are one on disk are listed once, the others its `aliases`. The designs directory holds designs only: files in
`<designsDir>/skills/` are no skills.

For agents outside the tool, Settings offers the design skill through `SKILL_INSTALL_COMMAND`
(`npx skills add ultrapaint/skills`), or saved into `.claude/skills/ultrapaint/` or
`.agents/skills/ultrapaint/` (`skills.install`), replacing a copy there whole; the copy saved keeps
the skill's `license` and `metadata.version`. How it reaches them over MCP is ADR 0003.

## The skill lives in ultrapaint/skills, has its own version, and the editor pins one

The skill is written, reviewed and released in `ultrapaint/skills`, as `skills/ultrapaint/` with
its `LICENSE` (MIT), and its version is `metadata.version` in `SKILL.md`'s front matter. An agent
outside the editor installs it from there; a design it got wrong is reported in that repository's
issues. The editor pins one release as `@ultrapaint/skills` in `apps/server/package.json`
(`github:ultrapaint/skills#v0.1.0`; the lockfile holds its commit), reads the package's
`skills/ultrapaint/` when it runs from its sources, and copies it beside the bundle, so the
command's package and the desktop app carry the files and depend on nothing. Settings › Skills
shows the version beside the design skill; a skill whose front matter names none shows none.
`.agents/skills/ultrapaint` links to the pinned package, so the editor's own agents design with the
release it ships.

A change to the skill is a pull request in `ultrapaint/skills` and a release there. It reaches the
editor through the pin: `.github/workflows/follow-skill.yml` runs every hour and by hand, and when
the latest release is newer than the pin it raises the pin and the lockfile on
`chore/design-skill-<tag>`, opens the pull request with the release's notes, starts its CI and
turns on auto-merge. CI on a pull request a workflow opens with its own token is held, waiting for
approval, so the workflow re-runs that run: its `check` counts for the pull request, which a run
started on the branch does not. Green merges it; red leaves it open for a fix in the
skill or on its branch. When main moves past it, the next run rebuilds it on main, unless a person
has pushed to the branch.

What the editor relies on in the skill is the contract, read from the skill by `compatibilityOf`
(`apps/server/src/skills/compatibility.ts`) and checked by `apps/server/src/skills/skills.test.ts`
on every pin pull request:

- the capability names the skill uses, which `skillTerms` maps to the editor's tools;
- the files the editor names in the skill: each review category's file (`CATEGORY_FILES`) and the
  review table (`references/review.md`), together `FILES_RELIED_ON`;
- the front matter: `name`, `description`, `license` and `metadata.version`.

So a skill and an editor of different versions still work together, the contract changes this
way:

- **Add before remove.** A new name ships in an editor release first; then the skill uses it.
- **A rename is an alias.** The editor takes the old and the new name, the skill moves to the new
  one, and the old one leaves the editor only after a release of the skill no longer uses it; that
  release's changelog says "Breaking".
- **A skill is checked by its content, never its number**: the contract tests read the capability
  names it uses and the files it has, so a pin pull request whose skill this editor cannot use
  stays red.

## A project may tell its own copy of the skill

`skills.designSkill` in `ultrapaint.config.json` says whose design skill the project's chats are
told: `"ultrapaint"`, the default and what an absent key means, or `"project"`, the copy the
project keeps in `.agents/skills/ultrapaint/`, else `.claude/skills/ultrapaint/`
(`DESIGN_SKILL_COPIES`). The copy is read when it is used, and its read is kept while its files
read the same (`SkillsService.designSkill`); it is told as Ultrapaint's is, the editor's own
references added either way and written with it to `~/.cache/ultrapaint/skills/<hash>/`. A chosen
copy reaches each place the skill is told: the briefing, the review's rules (`reviewerRulesOf`,
read at each round), the agent's sandbox, which lets an agent read the skill told as its session
starts, and MCP.

Over MCP, the Skills extension serves the files it was given when it registered them, once at
start, with their digests; it cannot serve other files under the same URIs. So with the copy
chosen an outside agent gets this: `skills/list` and `skills/get` name no design skill; a read of
one of Ultrapaint's files under `skill://ultrapaint/` fails, naming where the copy has it, except
the editor's own references, which go with the copy too; and the copy is read under
`skill://ultrapaint/ultrapaint` instead, worked out on each read: that URI gives the copy's core,
which names its references under it (`skill://ultrapaint/ultrapaint/references/kinds/dialog.md`,
at most one folder deep), the editor's own among them.

A copy is checked by its content, as a pinned release is: `compatibilityOf` names the capabilities
it uses that the briefing says nothing of (`unsupported`, matched as whole phrases) and the files
the editor relies on that it lacks (`missing`). A chosen copy is told all the same, and what reads a file it lacks goes on
without it (a review without its table); Settings › Skills says both. A copy chosen that can't be
read, or is gone, is not told: Ultrapaint's is, and Settings says so, naming the file to fix.

Settings › Skills shows the choice, "Copy used", only while the project keeps a copy or still
chooses one: Ultrapaint's or this project's, with the version of each. When the copy is not
Ultrapaint's release, or says none, or can't be read, it offers to save Ultrapaint's over the copy
(`skills.install`); nothing updates the copy on its own
(ADR 0002), and other folders or releases are not offered. An agent's host may load a copy from
the repository by itself: the briefing names each copy there that says otherwise than the one
told, and has the agent follow the one told.
