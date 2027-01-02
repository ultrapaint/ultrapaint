# The design system holds the values as tokens, and the code follows on export

A project's colours, sizes and type are tokens of its design system, which the editor owns. The
code, Figma and `DESIGN.md` are sides compared with it; a style system adapter reads and writes
the code's side, so nothing else in the tool knows how a stylesheet is written.

## The design leads, and the code is a side compared against a baseline

Ultrapaint owns what the interface looks like; the code owns what it does. A token's value is the
design system's, not the stylesheet's, so a palette can be tried without changing the application,
and a project can have a design before it has code. The application being behind the design is a
normal state: Sync counts the tokens that wait for the code.

The code is compared with the design system against `codeSync` in `design-system.json`, the
values the two last agreed on (keyed `name` and `name@theme`). Changed only in the design, a token
waits for the code; changed only in the code, Sync offers to take it; changed on both, the person
picks. The agreement is recorded where the values meet: writing the design system records what it
and the code share, before the write and after it. Where they meet for the first time (a value the
design system did not have, or a stylesheet the setup names), what a new application's code
started with is kept beside the agreement (`codeSync.started`, `startedWith`): the starter's
values, in a stylesheet that still declares every token the starter does, and the style system's
defaults for what that one, or one that declares nothing, leaves out, unless something it brings
in could not be read. A stylesheet named beside the ones already there leaves what was kept as it
is. No one chose those values, so the design's own waits for the code; undone, the token stays in
the code. Any other value that differs with nothing agreed is one the
repository had: the person picks, and Sync, the tasks and the tools say it was *never agreed*, not
changed on both sides (`conflictSaid`). The cost, accepted: a project from before this keeps that
question for the values it never agreed on, and a starter's value from another release reads as
the developer's change.

Tokens the design system leaves out on purpose (`omitted`) are not compared. A token edit is one
undoable step in the designs directory; with `codeTokens: "auto"` the stylesheet is written
too and the baseline moves with it, by default (`manual`) Sync's `code` step lists what waits. Agents
bring the code up through `handoff` (`export` writes the design's values through the style
system, `import` takes the code's) and `/sync code`.

A design's implementation waits on the tokens it uses that the code lacks, the font its text
inherits included (the canvas's, else `font-sans`), where a text or a system component's words are
set in no other (`tokensUsed`): they are listed with its status, named in its `/implement` task, and an agent's `handoff` "mark" is refused while one
waits. Every frame adopts a stylesheet of the design's values after the application's (ADR 0008),
so the repository's components draw the design.

## `design.tokens.json` holds the values, `design-system.json` the rest

Every token's value is kept once, in `design.tokens.json` in the designs directory, in the Design
Tokens Community Group format (other themes and CSS-only values under
`$extensions["dev.ultrapaint"]`). `design-system.json` keeps what the format has no place
for: names, groups and descriptions, a font size's paired line height, text styles, elevation,
icons, what each component is for, and the baselines with the code, Figma and `DESIGN.md`.

The tool lays the tokens file over `design-system.json`; a value neither has is the code's.
Another tool's change to the tokens file is the design's value as soon as it is read: nothing waits
in Sync. An editor change writes both files in one undo step. While `design.tokens.json` does not
read, the design system is shown with `design-system.json`'s and the code's values and says why,
and nothing is written, since writing would lose the values it holds. The cost: a value edited by hand in `design-system.json` is not read
while the tokens file has one.

## A token's name is the one pages write after `$`

`color-primary` is `$color-primary` in a page and `--color-primary` in the stylesheet; its kind
comes from its prefix in the token table. One rule makes a name (`isTokenName`): lower-case words
of letters, digits and `_` joined by single dashes, a dot allowed between two digits
(`spacing-1.5`), which the variable writes as Tailwind does, `--spacing-1_5` (`variableOf`,
`nameOfVariable`). So every name the editor adds is one Sync can match. Tokens from Figma or a Design Tokens file are named by contracts' `token-naming`: the
value type decides the kind, a name drops only its kind's own words (`Color/Text/Primary` is
`color-text-primary`), and a token nothing places is left out with a note.

## A style system is an interface beside the framework

The UI library and the styling vary independently: a React app may use Tailwind, StyleX or
Emotion. `StyleSystem` in `@ultrapaint/framework-api/node` holds everything that depends on how
the code is styled: `detect`, `readTokens`, `writeTokens`, `scan` (the first design system `/init`
starts from), `usage`, `codeRules` and `nodeClasses`. Tokens
cross it in a neutral model (contracts' `tokens`); the server never parses a stylesheet. Tailwind
v4 is `packages/style-tailwind-v4`; the `styleSystem` setting names the adapter, `tailwind-v4`
when absent, loaded through `ProjectStyleSystem`.

A `ClassWriter` takes an element's CSS declarations at the base and at each breakpoint
(`declarationsOf`, which the canvas draws too) and gives classes; a `ClassReader` gives
declarations back from classes. The editor imports `tailwindClassReader` for pasted markup only
(ADR 0010), whatever the project's style system. Adding StyleX or Emotion is one package; until
then `stylesheets` stays a top-level setting, moving under a style section, with a configuration
version, when a second adapter comes.

## The stylesheets are named from the repository's root

`stylesheets` lists each file from the repository's root (`src/index.css`) or a package's
stylesheet as it is imported (`@acme/ui/styles.css`), so a stylesheet reads the same everywhere. The older `hostCss`, relative to
`<designsDir>/.ultrapaint`, is read and never written: `stylesheetsOf` resolves it, `stylesheets`
wins over it, and the next save writes `stylesheets` alone. A new field, not a new meaning for the
old one, because one field with two path forms cannot be read apart. An older Ultrapaint finds no
stylesheet in a file this one wrote.

## A token is read where the code declares it

A token is a variable with a token's name in `@theme` or in an unconditional root block (a
selector list holding `:root`, `html` or `:host`, or a theme's block such as `.dark` or
`@media (prefers-color-scheme: dark)` alone), inside a `@layer` or not. A token needs a value in the default theme. One declared only
in a root block is `variableOnly`: Tailwind makes no utility of it, so agents are told to write its
variable (`bg-(--color-panel)`).

Declared in both, the root value is read and written, because the unlayered root declaration wins
over `@theme`'s layer in the app; under `@theme inline` the `@theme` value is the one. One rule
picks the declaration for reader and writer (`holderOf`), and the reading notes the choice.

A block under `@media`, `@supports` or `@container` is that condition's override: it gives no
token a value, no `var()` is followed through it, and an export never writes it. Declarations are
read in the order CSS applies them, imported sheets first, so a project's override of a package's
token is its value.

## An export keeps the stylesheet's form

An export changes only values that differ (`sameValue`), where the code declares them, and lists
each change as a `TokenWrite` (token, theme, file, before, after, kind of change). The adapter writes
nothing itself, so the same call is the dry run Sync lists before Export; `handoff` "export"
reports the same changes. It never moves a root token into `@theme`: that
is a refactor of the developer's stylesheet.

An alias stays an alias: a declaration written `var(--x)` is pointed at another declared variable
of its kind holding the new value, the nearest in name, else the value is written in its place. An
alias is written through only into the token's own variable (named after the token, or set again by
a theme); a palette step other tokens share is never written. What the code declares nowhere is
added in one block per theme, in the writable stylesheet that declares most tokens. The cost:
under `@theme inline`, a token given a value in place of a shared alias stops following that
variable's other themes.

## Sync works out the case and brings each side together

One Sync reads what the project has (an application, its components, its tokens, a design system,
the newest Figma import) and lays out the steps for its case (`SyncCase`: `scratch`, `code`,
`figma`, `figma-code`, `maintain`); settings that point nowhere put a detection step first. The
plan is worked out again whenever what it reads changes. Detection proposes the application's own
`src/components` when no package is a component library.

Figma's and `DESIGN.md`'s tokens are matched to the design system before anything is compared, so
a file's names and palette never flood the design. Rules take only the certain (same name, or the
one token of the kind with the same value, a semantic colour winning over the palette entry it
points at); an agent matches the rest with the person (`/sync figma`, `/sync design`) and records
them with `map_values`. Matches are kept in the baseline (`sync.matches`, by Figma's id). Taking a
side's value changes the design system, not the code. Exporting to Figma is not done.

## A value off the system is one pick from its nearest token, or one name from a token

`nearestToken` (contracts' `nearest-token`) finds the token of a kind nearest a value in a theme: a
colour by OKLab distance, offered only within 0.1, since past that the "nearest" is plainly another
colour; a length in pixels. A field that takes a
token asks `isOffSystem`, so the field and the off-system check agree on every value. While its
value is off the system it offers **Use nearest** and **New token from this value…**; the new token
and the field's edit are one undo step (`makeTokenFor`, `takeTokenMade`), so every way the editor
sends a field's edit must take a token being made with it.

## A font's source says where its face is had

The editor draws frames in its own page (ADR 0008), where nothing of the repository's code or
stylesheets is loaded, so a design system's font names where its face is had in `source`
(contracts' `font-source`): a Google Fonts stylesheet, a package installed in the project
(`@fontsource-variable/figtree`, or one of its stylesheets, `@fontsource/inter/400.css`), or a file
of the repository from its root, the face itself (`.woff2`, `.woff`, `.ttf`, `.otf`) or a
stylesheet whose `@font-face` rules declare it. The editor links a Google Fonts stylesheet as it
is; it asks the server for the others at `GET /api/font?source=&file=` (`FontFaces`), which answers
a stylesheet with its `@font-face` rules alone, their files asked of the same route, and a face's
file as it is. The server finds a package as Node does, from the package the pages resolve their
imports from upwards, and serves nothing outside that package or the repository, nor any file that
is no face or stylesheet. A face's file is declared under the family the font names first.

A face the design system names that cannot be loaded (no source, a source of no kind the editor
loads, a package not installed, a file not there, a source that declares no such face) is listed
over the Design system place with what to do, and in Problems for an agent to fix
(`DesignSystemState.faces`, ADR 0016); the frames still draw, in a fallback face. A font of the
machine's own (`system-ui`, `Georgia`, `Menlo`, a generic family) needs no source. A picture waits
for the faces it draws (ADR 0008).

A face's problem follows its source as it changes: once the package is installed or the file added,
the design system is sent again without the problem, and once it is removed, with it
(`followPaths`). Only what the sources name is watched, never the project: each folder that is there
on the way to a file, for the next name on it alone, so a package not installed is heard of from its
nearest folder that exists, and one the installer links into its store through both ends of the
link, the store's too while it is not there. The folders are watched anew after each change, since
an install may replace them whole. A source is had once it is whole: a WOFF or WOFF2 file is as long
as its header says, and each `@font-face` rule a package's stylesheet has for the face has one of
its files; a stylesheet of the repository needs one rule that loads. Such a face has its rules that
name a file told one by one, each with whether the file is there (`DesignSystemState.faceRules`), so
a weight that comes or goes sends the design system again; it is no problem of the face, whose text
is drawn in the weights left. A rule is known by an id made of what it says, however it is laid out,
which the editor finds in the address of the rule's file, after the `#`. What changed is looked at
once nothing on the way to it has changed for a moment, and until then whoever asks is told what the
open editors were: an editor opened halfway through an install, and a picture's key, say of the
faces what is drawn.

The editor declares a face while its source is had, since one declared too early fails for good, and
never asks for a loaded face or weight again: when a stylesheet several faces come from gains one,
that face's rules alone are declared anew, and when a face of the repository's stylesheet gains a
weight, that weight's rule alone. A weight whose file is not there is kept out of the page, so the
others draw its text. A page's PNG and a component's thumbnail drawn without a face or a weight are
drawn again once it is had, and so are those drawn before a weight's rule was written, whichever of
the rule and its file came first (ADR 0009). The cost: a PNG drawn by a version that did not say its
rules does not tell of a rule written while no server runs, and is kept until something else of its
page changes. Ruled out: looking again on a timer, or when the window takes focus.

The scan records the source where it finds the face in the project: an `@font-face` in a stylesheet
the code reads (a package's as its name, the repository's by its path), then a Google Fonts
stylesheet the stylesheets or the application's page link, then a fontsource package the project
depends on, `X Variable` from `@fontsource-variable/x` and `X` from `@fontsource/x`. A project set
up before takes the source when it is scanned again.

Ruled out: loading the application's stylesheets into the editor's page for their faces, which
would bring their rules too; and a source the server guesses on every read, which would draw a
face the design system does not say. The cost: a font whose source is wrong is drawn in a fallback
until it is corrected, and the editor's server reads the project's installed packages.

## A screen adds the role the system lacks

A role a screen needs that no token holds (a status, a category's hue) is added to the design
system with a line in `DESIGN.md` saying why, and the person is told; a token the system has but
gets wrong stays theirs to change. A component written into the code waits for Sync to be placed,
and nothing else does: the agent draws with what the system has and says what Sync will bring.
The cost: screens may grow the design system's tokens.

## A text style steps its size and line height at breakpoints

`TextStyle.at` holds, per breakpoint, a size and a line height (`TextStyleStep`,
`TEXT_STYLE_STEP_SETTINGS`), mobile-first as a node's `at`, so a heading that shrinks on a phone is
one style, not an override on every heading. A text's settings resolve as the style's own, its
steps (`textStyleAt`), the text's fields, then the text's `at`. Detaching copies the steps onto the
text; attaching clears the text's own size and line height at every breakpoint, in one undo step.
`apply_operations` warns of a size set over a style (`styleOverrides`). `DESIGN.md`'s front matter
keeps a style's own settings; its prose states the steps. Weight, family and tracking do not step.

## The colours are made from a colour system's few choices

A design system's colours can be made by a **colour system** (contracts' `color-system`) instead of
token by token: its families (the neutral, the primary, the statuses, the accents), a **method**
and a **layout**. From **seeds**, each family's colour is stepped into twelve steps, 0 to 1000 with
700 the seed, the light ones locked to one lightness across hues so a yellow and a blue background
match, on a **scale** that mixes towards white and black or sets the steps evenly apart in
lightness (design-document's `color-palettes`). From a **background**, the page's colour, the
primary and a contrast make every step, solved by WCAG ratios, and the other theme is made as its
twin (`color-background`). Every step is held inside the Display P3 gamut at its own lightness.
The **steps** layout writes the palettes and roles that point at their steps; **roles** writes the
roles alone, each with its light and dark colour.

One table says which step of which family each role is (`colorTokensOf`), so both methods name the
same roles, in the token preset's names, and every role the system components read is there.
Every role that is read reads, whichever method made the steps: a text role takes the first step
from its own towards the strongest that reaches its contrast on every surface it sits on (7:1 for
body text, 4.5:1 for secondary text and links, 3:1 for placeholders), and a fill the step nearest
700 its ink reads on at 4.5:1, its hover the next step. An ink is whichever of white and the
darkest text reads better on its fill. From a background, the surfaces stop where the strongest
text would no longer read on them at 7:1, however high the contrast. A family's **usage** says
when to use its colour and when not, and is how agents read it: it is its main role's description,
and every other role of the family says what it is (its fill under the pointer, the text on it, a
quiet fill) and then the usage, so an agent that picks `color-destructive-hover` reads it too. A **template** (`colorTemplate`) only fills in the choices; any choice can then be changed
on its own.

The design system keeps its colour system as `colorSystem`, and the `setColorSystem` edit
(`withColorSystem`) is the one way it changes, from the editor or an agent: the groups and tokens
the system made before are taken out and the new ones made in their place, first, while the
groups and tokens made by hand stay, a hand token in a group of the same name after the made
ones. With a theme named dark the made colours go to it and the others to the rest, and a dark
theme is added when the design system has none. A system whose names are not kebab case or
repeat, with more than one neutral or primary, or with a colour that does not read, is refused.
Null forgets the system and keeps its colours, to be edited by hand from then on.

In the editor, the colour system's choices sit in the Colour foundation's inspector with nothing
picked, under the boards that draw what they make (ADR 0017): without a system, a template and the
button that makes the colours; with one, the template, the method and what it needs, the layout and
the names, then the families, the neutral and the primary first and the statuses and the accents
under their labels, each with its usage on one line (a usage the whole group shares said once, under
its label) and opened for its name, colours and usage, a status or an accent added from the +. A
choice, a template's too, is drawn on the boards and kept, a colour or the contrast as it is
dragged, without writing a token; Apply makes every choice kept as one `setColorSystem` edit and
one undo step, and Discard lets them go. Above Apply the inspector says how many values set by
hand on the tokens the system made it replaces (`handEditedColorTokens`). The usage is written by an
agent the person sends, from a prompt the editor drafts (ADR 0002). A token the system made says,
when it is picked, that a value set there by hand is lost when the colours are made again.

A system component's parts read **colour variables** of its own (`$button-fill`,
`$select-item-fill-highlighted`), each named for the component and the part it colours, never a
role. Its look's `colors` points each variable at a role (`button-fill`: `color-primary`), and
`lookCss` declares the pointings on the component's root and its portalled parts, so a nested
theme resolves them where they are drawn. The default layer always declares the default
pointings; a project's file overrides them, the copy of a default carrying them, so a file made
before the variables, whose parts read the roles, keeps drawing. Every variable points at a role
each template makes, or at a hover role the system may not make (`color-primary-hover`,
`color-destructive-hover`, `color-secondary-hover`), which falls back to a mix of the roles it
steps from (`ROLE_FALLBACKS`). The `setColor` change points one variable at another token, or
back at the default's role with null, which the file then names, for the editor and agents
alike; a name that is not one of the component's variables, or a role that is not a token's
name, is refused. The code export and DESIGN.md's component tokens write each variable as the
role it points at, and a component reads the tokens its variables point at. The look's inspector
lists every variable of the component, whichever place is picked, each a field over the colour
tokens, and its colour fields offer the variables by name.

What a colour system's change cannot carry on its own (an app component's colours, the product's
code) is brought onto the roles by an agent the person sends, from a prompt the colour system's
inspector drafts (ADR 0002).

The editor's own colours are made the same way, by a colour system of its own on the Linear
template (`apps/web/src/lib/editor-theme.ts`), once for each theme: the theme's background, its
accent as the primary, the danger, warning and success statuses, and its contrast, from 20 to
100. The three for light and the three for dark are a **colour preset**, picked under Colours in Settings ›
Appearance: Paper (a warm off-white and ultramarine, 30, the default), Graphite, Moss, Clay and
Tide, or Custom, the person's own six, which starts as a copy of the preset they were on. An accent
picked before presets existed is kept as a Custom preset on Paper's backgrounds. How much contrast
the person needs is not a colour of theirs: **Contrast** is a preference of its own, System (the
computer's own setting), Standard (the preset's) or High, which raises both themes to at least 70
(`EDITOR_CONTRAST`). A Custom of the person's own has a contrast for each theme, which wins, and
Contrast is not offered beside it. A preset is kept at one of three scopes, picked above the presets: **For me, everywhere**, the
person's in every project (`preferences.appearance`); **For me, in this project**, the person's in one
project (`editorColors:<repo>` in their profile's preferences); and **For everyone in this
project**,
the project's for each person who opens it (`editorColors` in `ultrapaint.config.json`). The person's
own for the project wins, then the project's, then the person's everywhere, then Paper
(`colorPresetInForce`, `apps/web/src/state/project-color-presets.ts`). Each scope shows and edits
its own preset; one that is not in force says which is. The browser makes both themes' roles as the
person changes them, and draws them over `apps/web/src/theme.css`, which holds Paper only:
`pnpm --filter @ultrapaint/web theme` writes it, and a test keeps it equal to what the system makes.
The browser keeps the last colours it drew and draws them again before the editor's code loads, so a
reload starts in the person's colours. `styles.css` keeps only the canvas's own colours. The
chrome's text has four levels: the foreground for names and values, `base-foreground` for what is
read at length, `muted-foreground` for labels and what is not set, and `faint-foreground` for what
is looked up (an age, a key, a count). Each is its role's colour, set by the ratio it has on the
background (about 16, 10, 6 and 3.7 to 1 at the default contrast), never an opacity of another. A
field that is typed in is told by its fill, a step off the surface under it: its edge is only there
under the pointer, a quiet neutral step. A field that is chosen from, a select or a button that opens
one, is told by an outline and its chevron, with no fill, so a column of them says which take the
keys. The focus is the only edge that stands out: one pixel of the accent in an inspector
(`--field-ring`), where thirty fields stand 8px apart, and two elsewhere. On a dark theme, the quiet steps stand past the raised surface, so a
field or a hovered row on a card stands as far from the card as it does from a light page.

Ruled out: a perceptual contrast model, since the checks the editor and agents run elsewhere are
WCAG ratios; roles that differ by method, which would make a design drawn on one method break on
the other; and parts that read the roles straight, which would recolour every component that
reads a role when one component's part is meant to change. The cost: the token groups a colour
system makes are its own, so a hand edit to one is lost when the system makes them again.
