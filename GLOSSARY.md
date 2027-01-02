# Glossary

The names this repository's modules are given, for the concepts they own. The decisions behind
them are in `docs/adr/`;
[ADR 0001](docs/adr/0001-the-server-is-effect-services-with-one-module-per-concept.md) says why
each concept has one module.

The file is longer than one read, so search it for a term's bold name or read its section:

- [Design](#design): the design system and its tokens, node styles, animations, pages, routes,
  variations and history.
- [Agents](#agents): threads and turns, tasks, the design skill, the design checks and the review
  loop, outside agents and the setup steps.
- [Preview](#preview): components and their instances, and the frames a design is drawn in.
- [Editor and shell](#editor-and-shell): selection and gestures on the canvas, the panels and the
  rail, the presentation, boards, commands, and the desktop app's projects and tabs.
- [Server](#server): what the server is made of, the open project, and how changes to the designs
  are heard.

## Design

- **Design system**: the tokens and typography a canvas is drawn with, kept in
  `design-system.json` (everything but values) and `design.tokens.json` (every token's value)
  (ADR 0013); the components' looks are their own files (ADR 0015). Read and written by the server's `design-system-files` codec,
  through one write path that reads the files under the journal; after every write the code
  follows what changed (`tokenChangesBetween` of before and after, with `codeTokens: auto`),
  whoever wrote it. Its **themes** (contracts' `themes`): which is the default, what a token holds
  in a theme (the default's when it says nothing, references followed), how a frame is put in one
  and whether one is dark.
- **Beliefs**: the trade-offs the product makes, three to five lines under `### Beliefs` in
  DESIGN.md's Overview, each "X over Y" and why (ADR 0014); they decide wherever the rules and
  patterns leave two good choices, and review quotes the one a page breaks.
  _Avoid_: principles, values, manifesto.
- **Default look**: what a project with no design system of its own is drawn in (ADR 0007), shown
  in the Design system place like any system until the person makes the project's own.
  _Avoid_: neutral look, no design system.
- **Themes line**: the line of DESIGN.md's Colors section that says which themes the product
  ships (`Themes: light and dark. Every screen is designed for each.`, design-md's `withThemes`,
  ADR 0011): drafted once with a design system of two themes or more, the product's authors'
  from then on.
- **Look page**: a look chosen by seeing it (ADR 0007): *I'll pick the look* on the start
  screen, or *A new look* in the Design system place. Its **dials** (`design-document`'s
  `look-dials`: a preset, the brand colour, greys, corners, density, surfaces, the typeface) make
  a design system drawn as a trial over the project's on sample screens; *Use this look* writes
  it, and the prompt that waited for it is sent.
  _Avoid_: theme picker, look wizard.
- **Setup chat**: the chat that checks a folder opened for the first time (ADR 0007), optional,
  suggested by the editor and never started on its own (ADRs 0002 and 0007): while the folder's
  settings are detected and not saved yet, the Agents list with no chats offers *Check settings…*
  and a new chat's starters *Check what Ultrapaint found*, which put `/setup` in a new chat's
  composer for the person to send. In it an agent checks what detection found and saves it with
  `save_setup` (the designs directory, `ultrapaint.config.json` and the **procedure** in
  `AGENTS.md`, no code).
  _Avoid_: setup dialog, first-run setup.
- **First-change save**: a session started in a folder with no configuration (not `--ephemeral`:
  storage's `saveOnChange`) writes `ultrapaint.config.json` into the folder on the first change
  the person makes, a design file written through the editor or by an agent's tool, a prompt
  sent or a setting saved (ADR 0007): `ProjectManager.changed`, once, told to the editor as
  `settings.savedOnChange`, which says where in a toast, or why not. Any folder opens as a
  project but the home directory and the root, and nothing is written into it before that first
  change, which makes its designs directory too.
  _Avoid_: autosave, auto-setup.
- **Token preset**: how a design system names its colour tokens, one per system (ADR 0007):
  **simple** roles (`primary`, `muted-foreground`, shadcn's names) or **detailed** tokens by
  property and meaning (`text.subtle`, `background.success.subtle`), written in
  Tailwind v4's per-property namespaces (`--text-color-subtle`): contracts' `token-presets`, its
  `DETAILED_ROLES` saying which detailed token each role the system components read is.
  _Avoid_: semantic layer, token style.
- **Colour system**: the few choices a design system's colours are made from (ADR 0013), contracts'
  `color-system`: **families** (the neutral, the primary, a **status** such as danger or warning,
  an **accent** for tags and charts, not the `color-accent` role, which is the hovered row), each
  with a colour and a **usage**, when to use it and when not; a **method**, from **seeds** (each
  family stepped into a palette of **steps** 0 to 1000 on a **scale**, mixed or even,
  design-document's `color-palettes`) or from a **background** (every step from the page's colour,
  the primary and a **contrast**, `color-background`); a **layout**, the palettes' steps with
  roles pointing at them or the **roles** alone; and the **template** it started from
  (`colorTemplate`). `colorTokensOf` makes its token groups in the token preset's names.
  _Avoid_: palette generator, colour assistant, theme generator.
- **Colour variable**: a colour a system component's parts read, named for the component and the
  part (`button-fill`, `select-item-fill-highlighted`), which its look's `colors` points at a
  **role** (ADR 0013): the default look's pointing unless the project's file changes it with
  `setColor`. A hover role the colour system may not make falls back to a mix of the roles it
  steps from (contracts' `ROLE_FALLBACKS`).
  _Avoid_: component token, component role, slot colour.
- **Role**: a token the system components draw with, a colour through their **colour variables**
  (`color-primary`, `color-ring`, `radius-md`): system-components' `SYSTEM_ROLES`, the neutral
  palette's colours and the radii the default looks read. `/init` gives each the product's token
  that plays it, as a `var()` of it, or the person's answer (ADR 0007); one it does not give keeps
  the default look's value. The **status roles** (`color-warning`, `color-success`, `color-info`,
  each with its `-foreground`, `STATUS_COLORS`) are the ones Badge's statuses draw with; Problems
  names one a placed member needs that the design system lacks (ADR 0015).
  _Avoid_: role token, semantic token.
- **Foundations**: the design system's values as the Design system place lists them (ADR 0016):
  Color, Typography, Spacing, Radius, Elevation, Motion and Breakpoints, each shown only when the
  design system has data for it, each opened as its boards. The **Guidelines** are DESIGN.md's
  sections (ADR 0014), listed under them and each opened as a document to read and edit.
  Both are changed through `designSystem.edit`, a list of typed operations (a value in a theme,
  a description, a token added, taken out or moved, a group added or renamed, a text style set
  or taken out) applied by design-document's `applyEdits` in one undo step. This is the one
  operation language for values: Sync gives what it takes as operations too (`editsOf`).
- **Pattern**: how the product handles a situation it meets on more than one screen (removing
  something, a long job, a form that saves), a part of the design system of its own (ADR 0014):
  `<designs>/patterns/<slug>.pattern.json` (contracts' `Pattern`). Its **situation** is `when`;
  its **decision** is ordered **cases** (`if`, `answer`), the first that holds taken, one without
  `if` the otherwise; `uses`, `words`, `do` and `dont` say what it is made of and says; its
  **examples** are pages that show it, in order, its flow. An agent is told each by name and
  situation and reads the one its task meets (`read_design_system`, `patterns:<name>`); listed
  under Patterns in the Design system place, each opened as its boards. An example marked `dont`
  is a **pictured Don't**, a page on the canvas "Pattern Don'ts" showing what not to do.
  _Avoid_: behaviour, recipe, flow (alone), interaction spec.
- **Flow walk**: pages walked in order as the person would go through them, the journey judged
  rather than each page (ADR 0022): `/flow <pages | pattern>`, or Walk the flow on a pattern.
  _Avoid_: end-to-end review, flow review.
- **Token**: a named value of the design system (`color-primary`, `text-xl`, `radius-md`), of a
  **kind** its name's prefix says. The **token table** (contracts' `token-table`) says which list
  of the design system holds each kind; the **spacing base** is the token named `spacing`. The
  **spacing scale** is the base's multiples: a **step** (`spacing-4`, a class's `p-4`) is 4 × the
  base, which no list holds and only a named spacing (`spacing-gutter`) overrides; the **named
  steps** are the ones a designer is offered. A token's **short name** is its name without its
  kind's prefix (`card` for `color-card`). **The tokens with a value** are the tokens of a kind
  that hold it, by the token value's notion of the same value, in the design's order
  (`tokensByValue`); which of several to take is the caller's (Figma and the usage inventory the
  first, Sync only one). The **nearest token** to a value is the token of its kind nearest to it,
  each read in a theme: a colour within 0.1 in OKLab, a length in pixels, a weight or a unitless
  line height as a number, a spacing a whole or half step of the scale unless a named spacing is
  nearer; a font family and a shadow have none (contracts' `nearest-token`). A field whose value
  is outside the design system offers two **ways onto the system** at the top of its list: **Use
  nearest**, and **New token from this value…**, which makes the token and sets the field to it
  in one undo step (`designSystem.edit` carrying the field's edit, ADR 0013). A palette's **shade**
  is a colour token's step of a ramp, 50 to 950 (`shadeOf`, beside the ramp's steps). A colour
  field draws each palette (a ramp, `isRamp`, its shades each at a step of their own) as a row of
  its shades' **swatches** under the
  other colours while nothing is typed, the steps lined up across the palettes (`splitPalettes`,
  ADR 0024). The code declares a token in Tailwind's `@theme` or, as a **variable-only** token, in a
  plain root block (`:root { --color-panel: … }`), of which Tailwind makes no utility class
  (`SourceToken.variableOnly`, ADR 0013).
- **Type scale**: the text sizes a new application starts from, each with its line height
  (system-components' `type-scale.ts`, `TYPE_SCALE`). The default look lists it, and a system
  component's text whose look names a size on it has that size's line height (ADR 0015).
- **Token naming**: how a token another tool writes (a Figma variable or style, a Design Tokens
  file's token) becomes one of the design's: its **foreign path** (`Color/Text/Primary`,
  `font.size.sm`) and a **value hint** (what the tool says the value is) give its kind and name
  (contracts' `token-naming`). A hint that names a value type decides the kind; for a dimension,
  a number or a text the path's words do. The name is the kind's prefix and the path's words
  without the kind's own (`Corner/sm` is `radius-sm`, `Gap/md` `spacing-gap-md`); a number of a
  length kind is in pixels. A path no word or type places is **left out**, with a note.
- **Token value**: what a token holds, read as a colour, a length, a duration, a number or text
  (contracts' `token-value`), with one notion of the same value, a length in pixels, and the
  code's `var()` and `calc()` worked out.
- **Side**: somewhere else a design system's tokens live: the code, Figma, DESIGN.md (ADRs 0013 and 0014). Each is compared with the design against its **baseline**, what the two last
  agreed on; the **agreement** rule gives a token's outcome. A **conflict** is one of two cases,
  said apart everywhere (`conflictSaid`): **changed on both sides** since the two agreed, or
  **never agreed**. A new application's **starting values** (`startedWith`), what its code said
  before the design system gave those tokens values of its own, are kept beside the agreement
  and make no conflict. A baseline moves one way, outside the undo history, under the design
  system's one write path (`moveBaseline`); an edit or an undo keeps the file's baselines as
  they are. The **sync engine** compares any
  side, with what each side is to it in `sync-readings`; a **side adapter** (`sync-sides`) says
  how one side is read, matched and kept. Each side owns what it knows: the **code side**
  (`CodeSide`) the code's tokens, read once for every caller, its stylesheets written all or
  nothing, its agreement and the preview's CSS. Its **export** writes the design's values in the
  stylesheets' own form, each change a **token write** (`TokenWrite`: changed, added, taken out
  or left as it was, ADR 0013), which a dry run shows in Sync's list before Export; `DesignMd` the document, its **mirror** of the
  tokens, its baseline and its lint (a pure `lintDocument`); `FigmaBaseline` Figma's baseline while there is no design
  system. The **target tokens** a side is matched to are the design's, else the code's own. The
  **sync plan** (`sync-plan`) is the steps that bring the design system and the code together;
  its **drift** is the tokens the code's comparison finds new in the code.
- **Animation**: what plays as one, an item of the **Animations** place with a **Stage** and a
  **timeline** (ADR 0012; design-document's `animation-run`, `AnimationRef`): a page's
  **entrance** (the tracks its page entering sets off), a **press** on a page (the tracks a press
  of one element of it sets off, from the press) or a page's **exit** (the tracks its page leaving
  sets off), each listed only when it moves something (`animationsOfPage`), or a **saved
  animation**. Its key names it in the URL and the list (`animationKey`: `entrance:<page id>`,
  `press:<page id>#<node id>`, `exit:<page id>`, `saved:<id>`), and its **run** (`runOf`, given
  the canvas's `RunLinks`: where a link goes and what a saved animation holds) is what the Stage,
  the timeline and the player draw from, none keeping timing of its own: its pages, its presses,
  its **segments** in order, each a page and the tracks one trigger sets off there from a time of
  the run or a **page change** between two pages, the pose of each element at any time
  (`segmentPoseAt`) and the pages in view with their poses (`inViewAt`).
- **Saved animation**: a named path through a canvas's pages that the person makes in Animations,
  a start page and the presses that follow, each `after` some milliseconds (ADR 0012;
  `SavedAnimation` in canvas.json's `animations`, `apps/web/src/state/saved-animations.ts`): it
  plays the start page's entrance, then each press, and where a press's element links to a page, the
  leaving tracks, the page change and the next page's entrance. It holds no timing of its own but
  when each press comes, and every change to it is one undo step (`canvas.setAnimations`).
- **Page change**: how the page changes when a node's link to a page of the canvas is followed,
  its `pageChange` (ADR 0012; `packages/contracts/src/animation.ts`, design-document's
  `page-change`, `changeOf`, `changePoseAt`): a cut when left out, a fade, a push from a
  `direction`, or a **morph**; over a `transition`, the same at every breakpoint. Played by the
  presentation when the link is followed and in reverse going back over it, and on a saved
  animation's player. Set in the Presentation tab's **Page change**, written by the Code tab as a
  View Transition or as Reanimated's entering and exiting (`page-change-code`).
- **Morph**: a page change that moves each element both pages share from where it was to where it
  lands, the page left fading out and the rest of the next page fading in (ADR 0012;
  design-document's `page-change`, `morphPairsOf`, `morphPoseAt`; the editor's
  `apps/web/src/animations/morph.ts`). The elements are paired by the link's `pairs` first (an
  element to one of the next page, or to null for none), then by the same id, then by a name and
  type no other element of either page has. Set per element in the Presentation tab's **Morphs
  into**; written as a shared `view-transition-name` and Reanimated's `sharedTransitionTag`.
  _Avoid_: shared element transition, smart animate.
- **Track**: one element's part of an animation, its node's `animation` field, one or a list (the
  field keeps its name, and the Design tab calls each the element's animation; ADR 0012;
  `packages/contracts/src/animation.ts`, design-document's `animation`, `animationsOf`, `tracksOf`):
  how the element moves into or out of its designed state when its **trigger** sets it off. Two
  ends, `from` and `to`, with **stops** between them (`via`), a `delay` from its trigger, a
  **repeat** and a **transition**, a spring (duration and bounce, one physics for the editor, Motion
  and Reanimated: `springPhysics`), an ease (duration and cubic-bezier curve) or instant. An end or
  a stop sets offsets (`x`, `y`, or `at` another element's place), `scale`, `scaleX`, `scaleY`,
  `rotate`, `rotateX` and `rotateY` (seen through the track's `perspective`), `opacity`, `width`,
  `height`, `radius`, `fill`, `color`, `borderColor`, a **count** and `text`; it moves only the
  fields its ends and stops set, each its designed value where an end leaves it out. Each is a row
  of its animation's timeline (`tracksOf`), chained by delays; where two of a node's move one field,
  the one that started last holds it.
- **Trigger**: what sets a track off, its `on` (ADR 0012; design-document's `Trigger`,
  `triggerOf`): left out, its page entering; `"leave"`, its page being left, before the next page
  shows; `{ press: <node id> }`, a press of that element of the same page, itself among them. The
  same at every breakpoint. Hover, gestures and scroll are none: they stay a note beside the page.
- **Stop**: a pose a track passes through between its ends, at a `time` from 0 to 1 of its
  play, spread evenly where left out (`stopTimes`). An ease eases between each two; a spring
  passes them on its way. A field a stop leaves out passes it by.
- **Repeat**: how a track plays again (`repeat`): a `count` of plays in all, for ever when
  left out, a `gap` after each, and `mirror`, every other play run back.
- **Count**: a text's number counted while it plays (`count`), written as the text writes its
  first number, its separators and decimals (design-document's `number-format`).
- **Pose at a time**: where every field an element's tracks move is at a time of the
  timeline (design-document's `animation-pose`, `poseAt`; in a run, `segmentPoseAt`), each track resolved first
  against the element at rest (`resolveAnimation`). The editor draws it; the Code tab writes the
  same stops and curves (`animation-code`).
- **Node style**: what a node's fields mean, as CSS declarations at the base and at each
  breakpoint, tokens kept by name (design-document's `declarationsOf`). The canvas draws them,
  over what it draws besides (`baseStyle`); a style system's **class writer** writes them as its
  classes, Tailwind's with its `md:` and `max-md:` variants (ADR 0013). Its **class reader** goes
  the other way, an element's classes back into declarations (style-tailwind-v4's
  `class-reader`): a class naming a token of the design system as that token, a default of
  Tailwind's theme the design system does not declare as its value (`default-theme`), and the
  classes with a variant or a utility it does not know named and left unread.
- **Parent place**: where a node sits, as much of its parent as its size and place turn on
  (design-document's `ParentPlace`): the parent's layout and `crossAlign`, whether its height is its
  own, whether it wraps. `placeOf` gives it for a node's children, `slotPlaceOf` for what fills a
  system component's slot, `placesInInstance` for what fills an app component's slots, as the
  instance draws them, and `parentPlaceOf` for a node or a layer on its own, at the base and at
  each breakpoint that changes it; `parentPlaceHolding` gives that one where chosen breakpoints
  and variants of the component it is in hold at once. The parent places a child across it,
  whatever way the child's size is given (ADR 0009).
- **Style fields**: the fields of a node that are its look, per type (design-document's
  `style-fields`): a box's fill, border, radius, shadow, opacity, padding and backdrop blur; a
  row's or column's gap, alignment, alignment across and wrap; a text's text style and its own
  settings over it, and its case, text wrap and lines; an image's fit and tint. Never what it says, its size, margin, place, identity
  or direction. **Copy style** keeps a node's as its view draws them, for the editor's session
  alone; **Paste style** writes them onto the nodes selected, clearing what the copy leaves unset,
  each taking only its own kind's. Not the node style, which is what fields mean as CSS.
- **Font source**: where a design system's face is had, a font's `source` (ADR 0013; contracts'
  `font-source`): a Google Fonts stylesheet, a package installed in the project, or a file of the
  repository, the face or a stylesheet declaring it. The editor links a Google Fonts stylesheet and
  asks the server for the rest (`FontFaces`, `GET /api/font?source=&file=`). A source is **had** when
  the face can be loaded from it: the package or the file is there, whole, and has the face. A face
  that cannot be loaded is a **face problem** (`DesignSystemState.faces`), which follows its source
  as it changes, listed over the Design system place and in Problems.
- **Face rule**: an `@font-face` rule that a stylesheet of the repository has for a face the design
  system names (ADR 0013; contracts' `FaceRule`, `DesignSystemState.faceRules`): one weight or style
  of it, or a part of its characters; a **weight** of the face, for short. It is had when a file it
  names is there; one that names only addresses elsewhere always is, and is not told. A face is had
  while one of its rules is, so a rule that is not had is no face problem: its text is drawn in the
  others.
- **Text style**: a named size, weight and line height (and family and tracking) a text is set in
  as one thing (contracts' `TextStyle`, design-document's `text-styles`): attached, the text takes
  them all; detached, it carries them as its own fields. Its **steps** (ADR 0013) are its size and
  line height from a breakpoint up, mobile-first as a node's `at`: a text in the style is drawn at
  the step for its frame's width and written with the step's prefixed classes, and a size or line
  height the text sets itself **overrides** the style there (`styleOverrides`). _Avoid_:
  responsive style, style breakpoint.
- **Text run**: a stretch of a text's words with a link or an underline of its own (ADR 0009;
  contracts' `TextRun`, design-document's `text-runs`), in the text's `runs`, whose words joined
  are its `text`. A run that sets neither is plain words; a text whose runs set nothing is a
  plain text. Edited in place as words, each edit mapped onto the runs by its offsets; ⌘U
  underlines, ⌘K asks where the words lead. _Avoid_: span, rich text, inline style.
- **Border side**: one side of a box's border, its colour and width (ADR 0009; contracts'
  `BorderSide`, design-document's `border`). A border is the same on every side (`{ color,
  width, style }`) or **side by side** (`{ style, top, right, bottom, left }`), as padding is a
  length or its sides; a side left out has none, and the style is the box's. Sides that all
  agree are written as one border. In code, a side is its own classes (`border-b`,
  `border-b-<colour>`). _Avoid_: stroke (a vector's line), divider, edge.
- **Fill layer**: one of the layers a box's `fill` is read as (ADR 0009; design-document's
  `fill`), the top one first: a **colour**, a **gradient**, an **image** (ADR 0009: its file, a
  path in the canvas, and its **fit**, cover, contain or fill, centred and drawn once), or, for a
  value the editor cannot read, the whole fill **kept as written** (the `css` kind). A gradient
  has its **shape** (linear, radial or conic), its **stops** (each a token or a CSS colour, and
  where it sits), its angle or side, its **geometry** (a radial one's shape, size and centre, a
  conic one's centre, as written) and its **colour space** (`interpolation`, the space its stops
  mix in). The document holds the CSS; the layers are the editor's reading of it. A token stands
  anywhere in a fill but in a comment, a URL or a quoted string; past a value's start only there
  and in a **shadow list**.
  _Avoid_: paint, background stack.
- **Shadow list**: a box's `shadow` read as its shadows (design-document's `shadow`), split on
  its top-level commas, the one drawn on top first, as CSS paints a box-shadow list. Each shadow
  is a token (`$shadow-md`) or CSS, drop or inner (`inset`); the document holds the one string,
  and the Effects section shows a row per shadow. In code, one shadow is its utility and several
  are one arbitrary `shadow-[…]` in their order.
  _Avoid_: shadow layers, shadow stack.
- **Vector**: a node of SVG paths (ADR 0027; contracts' `VectorNode`, design-document's
  `vector-path` and `vector-draw`): `paths` in path data, each with paint of its own over the
  vector's, scaled from its `viewBox` into its box. A **shape** (rectangle, ellipse, line,
  polygon, star) is drawn from its box until its points are edited; a **combined** vector is its
  `children` combined by `combine` (union, subtract, intersect, exclude) and **flattened** into
  paths. Its **stroke** is the line drawn along its paths (`stroke`, `strokeWidth`, its align,
  cap and join), unlike a box's **border**, which follows the box. **Edit mode** opens one for
  its points: an **anchor** with its handles, a **corner** or **smooth** point, rounded by its own
  radius in `corners` when both its segments are straight. While its points are edited, each
  rounded corner shows its radius in a **radius label**; **Select rounded corners** and **Select
  corners with this radius** select them by radius, and **Turn into rounded corners**
  (`cornersFromCurves` for agents) makes curves that draw a rounded corner a corner point again.
  _Avoid_: shape layer, boolean group, icon node.
- **Blur behind**: a box's `backdropBlur`, how much what is behind it is blurred where its fill
  lets it through (frosted glass): a **blur** token (`$blur-md`, of the token table's `blur`
  kind, listed in the design system's `blurs`) or a length. A design system that lists no blurs
  is offered Tailwind's seven (contracts' `DEFAULT_BLURS`), and a blur it does not list is drawn
  with Tailwind's value. The canvas draws it as `backdrop-filter: blur()`, the code as
  `backdrop-blur-*`; the Effects section shows it as a row its + adds.
  _Avoid_: backdrop blur, background blur (Figma's name, which the import reads).
- **Turn**: a box's designed `rotate` (degrees clockwise) and `scale`, about its **origin**
  (`origin`, one of nine points of its box, its centre when absent), held in the still and in
  every frame (ADR 0009). The canvas draws them as CSS `rotate`, `scale` and `transform-origin`,
  the code as `rotate-*`, `scale-[…]` and `origin-*`; the Appearance section shows them as its
  Turn row, and Origin while either is set or the element moves. Its place in the layout stays.
  _Avoid_: transform, rotation (the field is `rotate`).
- **Clip**: a box's `clip`, what is inside it drawn only within its box and its rounded corners
  (ADR 0009): CSS `overflow: hidden`, `overflow-hidden` in code, Clip content in the Appearance
  section of what holds children.
  _Avoid_: overflow, mask.
- **Lines**: how many lines a text takes (its `lines`, contracts' `document`): every one (`all`,
  as unset), one line cut at its box's edge with an ellipsis (`1`), or two or more, clamped with
  an ellipsis at the end. With a text's **case** (`case`: capitals or lower case laid over the
  words as typed, which stay as written) and its **text wrap** (`textWrap`: lines balanced to
  even lengths, or never broken), a text field set at a breakpoint and on an instance's layer like
  the others, each default written only at a breakpoint over a base that sets another. What they
  mean as CSS is design-document's `declarationsOf`; the canvas lifts the cut while the text is
  edited in place (preview-core's `frame`), the inspector sets them in Formatting (the web's
  `node-fields`), and the code writes Tailwind's `uppercase`, `text-balance`, `text-nowrap`,
  `truncate` and `line-clamp-2`.
  _Avoid_: truncate (Tailwind's name for one line cut), wrap alone (a stack's).
- **Utility vocabulary**: Tailwind's utilities as the class writer and every reader of classes
  in the style adapter speak them (style-tailwind-v4's `utilities`): how a class is written (its
  variants, `!`, sign, utility and value, a colour's opacity, an **arbitrary value** and its
  type), the steps of Tailwind's default scales, and the keywords each utility takes as Tailwind
  compiles them, both ways (`w-full` is `100%`; a gap takes none, `gap-[100%]`). What a class means stays the reader's: a look's field, DESIGN.md's
  token, the usage inventory's kind.
- **HTML import**: pasted markup made layers by fixed rules (html-import's `convertHtml`, ADR
  0010). An element's **element style** is its inline style over its classes, as the class
  reader reads them, folded so each field has one property. The rules make rows, columns, groups, texts,
  images and, for the form controls, measures, dialogs, menus, bars and sections that open HTML names,
  system components of it, as for a control the page draws itself over a hidden one, by its
  **drawing** (one box, or a **base** and the **mark** placed over it; a **mark** of a Waterfall is
  another thing), and for one drawn by its `role`, whose hidden one is its **twin**; they write each value with a token as that token, and count by kind what they cannot
  carry, its **warnings**. The editor's paste reads the clipboard for it in the web's
  `paste-markup`: its own nodes first, image files left to the canvas, then `text/plain` that is
  markup, then `text/html`. _Avoid_: HTML parser, converter.
- **Copy as code**: an element's code put on the clipboard from its menu, under Copy as › Code
  (the web's `copy-code`, ADR 0010), as JSX, the Code tab's without its imports, or as **HTML**: the same
  tree with the same classes, written by design-document's `toHtml`, every app component's
  instance as its layers, in the styles the canvas draws it with (design-document's
  `instance-place`), and every system component's as the markup its view renders **at
  rest** (closed, unhovered, in the instance's variant; system-components' `restingMarkupOf`),
  each part with its look's classes. _Avoid_: export (a format of the whole project), static
  markup alone.
- **Copy as PNG**: an element's picture put on the clipboard from its menu, under Copy as › PNG
  1×–4× (the web's `copy-png`, ADR 0010), or a whole page from the page's menu: its frame's own
  picture on the canvas at the scale chosen, several elements as one crop of the smallest box
  holding them, its size in pixels said and its undrawn images named. _Avoid_: screenshot (an
  agent's or the composer's picture), export (Export screens…, files of whole pages).
- **Page**: a design document, `.page.json`, of a **canvas** (ADRs 0009 and 0011). Its root is
  the screen's own container, a column or a row (`direction`, ADR 0011); a row or column under it
  that only fills it is a **wrapper**, which folds into it (design-document's `foldOps`). The page
  selected as a whole is its root selected (`selectedPageOf`), one selection for both, moved by a
  press inside it that travels (ADR 0024). A page is
  drawn in a **frame**, and in **views** beside it, each at another width, in another theme or
  both (ADR 0011); an edit lands at the **breakpoint** of the view it is made in once the
  page is drawn at more than one width (contracts' `drawnAtWidths`). What a page is pictured and
  checked at counts the frame among its views (the server's `viewsOf`, ADR 0017). A page's **theme** is its own
  (`FrameLayout.theme`), else its canvas's (`defaults.theme`), else the design system's default
  (contracts' `defaultTheme`), and a view's its own else its page's (`frameThemeOf`), a page's or view's one the design
  system lacks drawn in its default. The breakpoint a frame is at is the one its width falls in, a node on the canvas's its own fixed width (the web's `frameBreakpoint`),
  whose frame is as large as the node is drawn there (`nodeFrameLayout`). A page's **family** is its base page with its
  **page states** (`orders@empty.page.json`), which are named after it and move and go with it
  (`familyOf`), and which only the editor's New state makes: an agent draws a state as a page of its
  own beside the page, named for the state ("Orders, empty", UP-233); the name after a page file's `@` is its **suffix** (shared's `suffixOf`). Another way to draw a page is one of its **variations**: a **page variant**
  (`pricing@bold.page.json`, ADR 0011) is one from before ADR 0021, read as a variation and folded
  into its page's variations (`apps/server/src/services/page-variants.ts`). _Avoid_ "variant" or
  "state" alone where a component's could be meant: a component has **variants** and **interaction
  states** of its own.
- **Paper**: what a page with no fill lies on where the editor draws it, in place of the
  application's own background, and what the picture of an element or a component lies on (ADR
  0011): white in a light theme, the design system's `color-background` in a dark one, or the
  default look's where it has none (design-document's `paper.ts`, drawn by the preview). In a dark
  theme, or in any theme while the editor is dark, a variation of a part of a page or of a component
  lies on it too, beside the page or the board. Never in the document, nor told to an agent as the
  page's fill. _Avoid_ "background" and "fill" for it.
- **Route**: the URL a page serves in its canvas's **presentation** (`canvas.json`'s `routes`, ADR
  0011), its states serving none. A route serves one page, drawn as its variations in use
  draw it (ADR 0021). The presentation shows the routes
  alone, listed in its Routes panel (`apps/web/src/panels/routes.tsx`), and a route is shown over
  its page's frame. A page without one is a **draft** (the web's `isDraft`): drawn and edited on the
  canvas, never in the presentation; a link to it is given a route when it is picked. _Avoid_ "URL"
  for it in the editor's words; the URL is what a route is written as.
- **Variation**: another way to draw something on the canvas (a page, a container, a component's
  main tree, a text, an image), kept with it (ADR 0021). Of a thing's variations one is **in use**
  (none once it is deleted, the thing staying as it is drawn), the **original** first; each keeps
  its own edits. Made by Ask an agent or the inspector's +,
  chosen among them laid out beside the page or the board, with the thing there as the **variation
  preview** (not the editor's Preview), where choosing writes only on Use this; kept in a designs
  file beside the page (`notes.variations.json`, the server's `variations` module, the web's
  `apps/web/src/state/variations.ts`). Page variants are folded into it. An agent reads and changes
  one not in use by its name, `variation` on `read_page` and `apply_operations` (ADR 0003). _Avoid_
  "variant" for it: a component's members are its variants.
  - A **take** is one variation an agent makes on a `Variations` task (`/variations
    <document>#<node> [2-4] [start=… keep=…] [what should vary]`, ADR 0021); the takes of one request are a **round**
    (`apps/server/src/services/variation-rounds.ts`). Each take is made in a **working copy**: a
    page file the server makes before the turn in the designs directory's `.working-copies/`, which
    the page list, the canvas layout, the history, the undo journal and git never read
    (`apps/server/src/services/working-copies.ts`). The agent hands a take in by renaming its copy
    ("Editorial · Tone of the copy"), which saves it into the set and removes the copy; a copy still
    unnamed when the turn ends is a failed take, a red box with Try again.
  - A **part** of a variation is one of its nodes, selected with a double-click beside the page
    and shown read-only in the right panel. **Use in preview** puts it in place of the preview's
    node with its id, **Add to preview** in the same place in its parent; the preview is then a
    **mix** ("Original with Editorial's heading", `apps/web/src/state/variation-parts.ts`), which
    Use this puts in use as a variation of its own.
  - While they are open, the frames in their way are drawn **aside**, past them, nothing written
    (the store's `room`, contracts' `roomFor`, ADR 0021), and the preview's controls start with
    the **switch in place**, which steps the preview through them as ← and → do.
  - A round's **distance** is where its takes start (ADR 0021; a text's or an image's are always
    This design), the person's **Start from**: **This design** (a copy changed in place),
    **Different** (a copy whose layout each take changes) or **Fresh** (an empty copy drawn from
    the content brief alone, in a new chat that is never given the original). That chat is a
    **Fresh chat** for as long as it lives: `read_page`, `get_screenshot` and `handoff`'s `read`
    and `check` refuse it the original (the thread's `withheld`). A Fresh round's **Keep** says what of the design system
    its takes keep: the **design system**, or the **brand only** (colours, typeface, logo). Each take follows a **direction** the agent names in its plan before the
    first take: a different layout model or main thing, or another answer to what should vary.
  - The **content brief** is a page, container or instance as words, written by the server for
    a Different or Fresh round (design-document's `contentBrief`): the page it is on and its URL,
    its texts in reading order, images by their asset and alt, components with their props in
    words, links, the page's states, and one line on today's layout as what to avoid. _Avoid_
    "inventory" for it: the review's inventory and the usage inventory are other lists.
- **Placed layer**: a group's child with an `x` and a `y` of its own (ADR 0009; design-document's
  `isPlaced`), drawn at that point from its group's top left (`position: absolute`, the group
  `relative`); a group's children without one stack. Only a group places: under a row, a column or
  a page a node has no position, and the operations clear it there.
  _Avoid_: positioned layer, absolute layer.
- **Operation**: one change to a document (contracts' `DocOp`, design-document's `applyOps`),
  one undo step per request: insert, remove, move, update, set props, wrap, unwrap, duplicate,
  and **replace**, which puts a node where sibling nodes were (an instance drawn as now, detached
  from its component by `instance-place`'s `detachedOf`, which keeps its look and its layers at every
  breakpoint and in every variant of the component it is in, each one a **level** the layers are worked
  out at (`across-levels`), or made one of nodes by `appComponentFrom`, both keeping one list of
  where a node sits, at every breakpoint). A **document change** is how the editors are
  told of one (ADR 0015): a **patch** of the nodes it made new or changed since the **version** they have (`from`),
  each with its children by id (`changedNodes`, put into a copy by `withChangedNodes`), or the
  whole document when it cannot be said; a copy at another version reads the document again. The
  editor keeps the nodes that did not change as the objects it had (`shareUnchanged` for a whole
  document), so what is drawn of them is not drawn again. A tree's
  **outline** is what an agent reads of it first: in `read_page` a line a node (**page outline**), in
  a task and a brief its first levels with every field, a node at the last counting its children
  (`outlineOf`). An agent's `apply_operations` is answered
  with its **copies**, each node a duplicate or an insert whose ids were taken gave a new id, by
  the id it had (`applyOps`' `copies`), and its **inert fields**, as `ignored`: each field it set
  that did nothing, with why (a field the node's type lacks, by contracts' `NODE_FIELDS`, a gap or
  wrap with one node to space, a breakpoint's value that is the node's own with no smaller
  breakpoint setting it otherwise, a value already set; a layer of an instance, updated or set in
  the overrides of an instance put in, as its instance draws it, by its id on the page), reported
  and never refused (`packages/design-document/src/inert-fields.ts`).
- **Canvas layout**: where frames go on a canvas, with one gap (contracts' `canvas-layout`): a
  new frame right after its **source page** on that page's row, the row's frames past it sliding
  right to make room in the same undo step (`anchorOf`, `placeBeside`, ADR 0021), or past every
  frame and its views when that would still lie over one; a copy right after its page, a state at
  the end of its page's row (`placeAtRowEnd`), a page brought from another canvas at the place it
  was drawn when it lies over nothing there (`placeArrivals`), each placed against every frame
  drawn, saved or not (ADR 0011); a page the layout does not place yet where the editor draws it,
  and saved there once a step saves a frame (`pinnedFrames`); a new view beside its page and the
  view's name; the canvas's **grid** (`GRID`, 8 px, `onGrid`), a frame's **bounds** (the box it
  takes with its views, `boundsOf`), a frame's **row** (the frames sharing some of its height),
  and the frames a moved one lies over (`overlapsOf`). An agent **arranges** a canvas with
  `set_frame`: the frames of one call sized and placed in one undo step, a move onto another frame
  refused (ADR 0003), a frame sized over the next on its row sliding that row (`roomForGrown`).
- **Source page**: the page a thread's turn is about, which a new frame goes beside (ADR 0021,
  the server's `SourcePages`): the page its agent last read or edited in the turn, else the page
  the prompt's selection is on; for an agent outside the editor, the first page in the editor's
  selection. A prompt that opens a turn starts it again.
- **History**: Ultrapaint's own record of how the design files changed (ADR 0018), git or not:
  a list of **points**, each the designs right after the person's edits, an agent's **turn**,
  files changed from **outside**, or a **restore**, kept in the `history` namespace of the tool's
  **snapshot store** and never let go of (`History`, the server's `history`). The person's edits
  not in a point yet are **pending** (`PendingEdits`), closed two minutes after the last one,
  every ten minutes, and before anything else writes. A **version** is a point the person named.
  A point's pages before and after are a `PageChange`; one opened on the canvas is a `PointView`.
  The editor follows the points and the pending edits as the server publishes them (`history`,
  `history.pending`; `apps/web/src/state/history.ts`). A snapshot (ADR 0011) and a checkpoint (ADR
  0018) are what versions and turns' points were before; the ones kept were brought in as `imported`
  points.

## Agents

- **Thread**: a conversation with an agent about a scope; a **turn** is one prompt and what the
  agent does with it (`turn`: on its way to the agent, at the agent, or none; the one place a turn
  ends or fails). `ThreadSessions` creates and deletes threads and gives a thread's **session**
  (`ThreadSession`), which holds its live state and status, and switches its agent;
  a thread is **busy** while a turn runs or is being stopped (`isBusy`). A stop the agent has not
  confirmed in 10 seconds leaves the thread **unresponsive** (a status), and **Force stop**
  (`forceStop`) ends the turn and the agent's process (ADR 0002). How a thread is shown
  (busy, waiting on the user, failed, and the word a list, a dot or a badge says) is the web's
  `threadView`; what a prompt carries for its chips, a comment sent to an agent's included, is
  `attachmentsOf`. Each change to a thread is numbered by its **sequence** (`ThreadStore`, kept
  in its file); the chat **follows** the thread open in it (`threads.follow`, `followOpen`): a
  **snapshot** at a sequence or the changes after the last one it **applied**, then
  `synchronized` and each change as made, from the last applied again after a reconnect; the
  numbers are of the server's **run**, and a resume from another run gets a snapshot. A
  request that changes a thread carries a **command id** the editor made, and one sent again is
  answered with the first one's result (`ThreadSessions.command`, ADR 0019). A row of the chat
  list says its **row state** (`rowState`, ADR 0019): Your turn, Not responding, Working or
  Reviewing with how long, Stopped or Done until the chat is opened, else its age. What a
  composer holds and has not sent is the thread's **unsent draft** (`apps/web/src/state/drafts.ts`,
  a pen before its title in the list), not a page's draft. A **settled** chat is one the designer
  put aside (`settledAt`, ADR 0019), in the list's Settled group until it is un-settled or needs
  them again; how the list groups the rest is their **Group chats** preference (`chatGrouping`).
- **Queue**: the prompts sent while the agent works, in the thread's `queued` list in the order
  the person keeps (ADR 0019). The turn's end sends the first, unless the turn was stopped
  or failed, or a queued prompt is **being edited** (`editing`, `threads.editQueued`): then the
  queue waits. **Send now** (`threads.sendQueued`, `ThreadSession.sendNow`, the web's `sendNow`)
  sends one at once.
- **Started chat**: a chat another chat's agent started with `chats` because the person's prompt
  asked (ADR 0002): an ordinary chat that remembers who started it (`Thread.startedBy`). The chat
  that started it can `send` it prompts, `wait` for its turn's end inside its own turn, and `stop`
  it; a started chat starts none. Any chat `list`s and `read`s every chat of the project, started
  or not (ADR 0002). A prompt one chat sends another carries its sender
  (`from`, a `ChatSender`) and is drawn apart from the person's, under the sender's title.
- **Steer**: a prompt sent into the turn the agent works on rather than starting one (ADR 0019):
  ACP's `_session/steering`, for an agent whose `initialize` says it steers
  (`Negotiated.steering`), delivered once the turn's running tool calls end (`Turn.stepEnded`).
  While it waits it is the queue's first prompt, marked `steering`; once sent it is a user item
  marked `steer`. A prompt's **follow-up** (`followUp: "steer" | "queue"`) says which one the
  composer sent.
- **File from disk**: a picture or a text file pasted, dropped or picked into a prompt (ADR 0019),
  read by the web's `attach-files` (`readFiles`, `admit` for a prompt's limits) into an image chip
  or a **text attachment** (`kind: "text"`, at most `TEXT_ATTACHMENT_LIMIT`), which the agent gets
  in the prompt's text; any other file is refused with what to do instead.
- **A turn's files**: the files the folder's stamps found changed during a turn (ADR 0005), told
  apart by its **witness** (`turn-witness`), which hears who each file was written for
  (`DesignFiles.writes`) and the files the agent's tool calls edit. When nothing else changed files
  meanwhile they are all the agent's (`changedFiles`), its shell's included; when another thread's
  turn overlapped or a file was written for the user or another thread, only those the agent was
  seen writing are, and the rest were **changed during the turn** (`changedDuring`).
- **Card**: what the agent waits on the user for, a permission or a question
  (`PendingCards`, ADR 0003). The editor never answers a permission from memory: "always" is the
  agent's own option. A card is answerable exactly while an agent waits on it (ADR 0003). A card
  the agent withdraws reads cancelled, a question No longer asked (ADR 0003), and so does the older
  copy of questions the agent asks again. An answer reads Answered once it is **written** to the
  agent, and **undelivered** when it could not be. At start, a permission left open is
  **expired** and a question an agent waited on is answered by the next prompt (`restartedAt`).
  Each card keeps when and how it was **settled** (`CardEnd`): answered, declined, withdrawn,
  released, repeated, expired or undelivered.
- **Answer of one's own**: what the person types in the composer for an agent's question instead
  of picking an option; every question takes one (ADR 0003). A form carries it in the **paired
  field**, a text field beside the question's options under a name each agent gives it
  (`<id>:other`, `_custom`, `_note`, `__other`), which the card never asks as a question of its
  own (`apps/server/src/services/threads/elicitation.ts`).
- **Agent launcher**: the seam an agent is started through: its sandboxed process (ADR 0002,
  unless the person turned the sandbox off, ADR 0002),
  or, in tests, a scripted in-memory agent or a **replay agent** playing a transcript of a real
  agent's messages, recorded or written from its code (`packages/acp/src/replay-agent.ts`, ADR
  0003). It is given a **host** (the cards, the paths, what the agent may write) and builds the
  editor's side of the launch from it, the terminals confined. Each adapter keeps the order of the
  agent's updates itself (acp's `updates`), and a prompt returns once its turn's updates are
  handled.
- **What the agent advertised** (acp's `negotiated`): what an agent said of itself when it
  started, and the decisions taken from it: how a thread is **reopened** (`session/resume` before
  `session/load`, whose replay the adapter drops), what a prompt may carry (a file embedded or
  linked, a picture or a note of it), whether it is offered the editor's MCP server, and how it
  signs in (never by the editor on its own).
- **Built-in agent**: an agent that ships with the tool (Claude Code, Codex), each one
  **descriptor** in acp's `built-in`: how the command launches it through `npx`, the ACP adapter
  the desktop app bundles in its place, its program and the oldest version of it the adapter runs
  with, how it is asked whether it is signed in and what its answer says, a sign-in through its
  adapter, the variable a key goes in, and its variables by where the app found it (ADRs 0002 and
  0005). Their ids are contracts' `BuiltInAgentId`; any other agent is a JSON file of the user's.
- **Task**: what the editor asks an agent to do (implement a page, a setup step, a sync), named
  by a typed **task request**; a **slash command** is a request written as text. A thread's purpose
  (design or implement, which its briefing and review follow; both write the repository) is read from the request before its session
  opens (`purposeFor`), and the task's text is written once the session says what the agent
  takes. The agent's own
  slash commands are offered after the editor's (`agentCommands`). What a prompt carries to the
  agent (its text, a task's pictures, its attachments as content blocks) is `prompt-content`'s: a selected node goes
  as a line with the nodes it sits in and its node reference, read from its document
  (`placeOfSelection`), its file linked and never sent; a page goes whole only when attached. An
  Implement task's pictures show the page and its states at each view (`design-pictures`).
- **Design target**: what `/implement` and `handoff` name a design by (the server's
  `design-targets`, by `designTargetNamed` beside `pageNamed`): `component:Button`, or a bare
  component name, is a component's file; anything else is a page by the page rule, a canvas written first
  (`marketing:/pricing`), a node reference's node kept (`/orders#c_8`). A miss says which kind it
  looked for and lists that kind. The other tools name a page by the page half of the rule
  (`pageTargetNamed`), a miss worded the same (`pageMissed`). The link to the code keys it by its **canonical target**, a
  page's id or `component:<Name>`. A design's **behaviour notes** (ADR 0017) are read and added
  through it whichever way they are kept: a page's are comments pinned on it, resolved when done
  (written through a tool, with no **spot**, `hasSpot`, they are not pinned on the canvas: ADR
  0024), and listed in the inspector's Behaviour section of what they are on (ADR 0024);
  a component's are in its file, deleted when done. A **departure** is where an implementation's
  code moved away from the design (a difference left, a step added, a block left out), written on the page's node as a
  plain comment (`handoff`'s `note` with `plain`, UP-235), never a behaviour note, which the next
  implementation would take for a requirement. A design not marked ready and not
  implemented is a **draft** of the link (ADR 0017), which `handoff`'s list gives after the
  others: not a page without a route, the **draft** of the presentation. A page an agent judged no
  code draws, a board of specs, sketches or options, is an **exploration** of the link (ADR
  0017, `ImplementationEntry.exploration`), recorded by `handoff`'s `mark` with `files: []` and
  listed after the drafts; a canvas's Update from code leaves it out until it is named, marked
  ready or implemented, or marked not an exploration.
- **Update from code**: a page or a component brought up to date from the code that draws it (ADR
  0017), by an agent the person sends: rewritten in place to show what the code draws now,
  the design's own changes since it was implemented reconciled with the code's rather than
  dropped, its old version kept in the history, and marked implemented with its files (the
  implementation link, ADR 0017). It takes the pages whose code changed and those not linked yet,
  by their canonical targets or a canvas, and the components whose code changed
  (`component:<Name>`), whose pages follow through their instances; its task request is
  `UpdateFromCode`, its command `/update-from-code`, its text the page tasks' (`updateFromCode`).
  Offered in the Code tab's Implementation section, a canvas's menu, the menu of several pages
  picked, and a component's board and menus; never run on its own.
- **Agent ways**: how an agent does what a task or the briefing asks of it, with the editor's MCP
  tools or without them (`agent-ways`), decided per session: the server offers its tools and the
  agent said it takes them (`mcpHttp`). Each capability is worded both ways (ask the user, save
  the design system, mark a design implemented, start another chat only when the person's prompt
  asks, with `chats`, ADR 0002), and the tools by their own names (`tools`, typed
  from the toolkits, none without the server). A text names a tool only through them. What an
  agent reads says each thing once, compactly (ADR 0015): the page model and the component files'
  format are paragraphs of `agent-docs` that the connect-time instructions, the briefing and the
  tasks compose; a component in one line (`componentLine`), a schema compacted (`compactSchema`),
  a tool's schema without JSON Schema's defaults (`leanSchema`), a tree too big to give whole as
  its outline in fields (`treeForAgent`, for `/implement` and for `read_page` asked for every field).
  The design skills go only to threads that draw designs or make the design system (`toldTheDesignSkill`), and to any agent
  as MCP resources (`skill://ultrapaint/SKILL.md`, `skill://ultrapaint/references/<path>`, a
  project's own `skill://ultrapaint/<name>`), the design skill listed to an agent outside the
  editor through MCP's **Skills extension**, in a folder with no project too (ADR 0003): the core
  whole, or, with the setting `skills.briefing: "summaries"`, by their titles and summaries with
  where each is read whole (`SkillsTold`); the slash commands are MCP prompts too.
- **Design skill**: what the tool teaches agents about designing interfaces and their design
  systems, one skill, `skills/ultrapaint/` in its own repository (`ultrapaint/skills`), named
  `ultrapaint` in the settings (server's `skills/`, `SkillsService`). It has its own version, its
  front matter's `metadata.version`, and the editor pins one release as the package
  `@ultrapaint/skills` (ADR 0022). The server reads its files at startup (`DesignSkill`), from the
  copy its build ships beside the bundle, the pinned package's from the sources, or the folder
  `ULTRAPAINT_SKILL_DIR` names. Its **core**, `SKILL.md`, holds every rule as a line with its value, the steps
  of its four jobs (a screen or page, reviewing one, the design system, the words alone) and the
  table of **kinds**; a design thread is told it whole. Its **references**, `references/…`, hold
  what a rule line cannot: a topic's detail (`layout.md`, `surfaces.md`), a kind of screen
  (`kinds/dialog.md`) or of public page (`pages/landing.md`), making the system (`system/`), the
  words (`words/`). The **editor's references** (`system/figma.md`, in
  `apps/server/src/skills/editor/`) are added to the editor's copy only, for its own tasks. A
  **kind** is the one file the agent names in step 2 and opens before the first element. The skill
  speaks the web's terms and names nothing of the editor but its own name (ADR 0022); the briefing
  says what they are in the editor (`skillTerms`). A **capability** is what an agent may have beyond
  files and a reply (a question tool, another agent, a reviewer that sends findings, a view at a
  width, the design system's store, a component's documentation), named once in the core's "Where
  you work" and used by its steps in those words; `skillTerms` says what the editor gives for each,
  and the review loop is the reviewer where it runs. It is written whole to
  `~/.cache/ultrapaint/skills/<hash>/`, each mention of a reference named there, and the project's
  own skills turned on are told after it (ADR 0022). How a review judges (what first, its scope, the
  severities, the sign-off, a second look) is the skill's `references/review.md`, before its rows
  (ADR 0020). A review **category** names a concern, held by one file of the skill (contracts'
  `CATEGORY_FILES`).
  _Avoid_: router, part, override (the per-part skills, replaced or extended by a project's file,
  before the core).
- **Project skills**: a project's own skills (ADR 0022; `SkillsService`): the folders with a
  `SKILL.md` in `.claude/skills/`, `.agents/skills/` and `skills/`, listed in Settings › Skills and
  told to the project's chats only once turned on (`skills.enabled`, by their `SKILL.md`'s path).
  The design skill is the tool's own and on by default; **saved in the repository**
  (`skills.install`) it is a copy for agents outside the tool. The designs directory holds no
  skills.
- **Project's copy** (of the design skill): the design skill a project keeps in
  `.agents/skills/ultrapaint/`, else `.claude/skills/ultrapaint/` (`DESIGN_SKILL_COPIES`), told to
  its chats in place of Ultrapaint's once `skills.designSkill` is `"project"` (ADR 0022;
  `SkillsService.designSkill`); Settings › Skills calls the choice **Copy used**. A copy's
  **compatibility** (`compatibilityOf`) is what of it the editor can't use: capability names the
  briefing has nothing for, files the editor relies on (`FILES_RELIED_ON`) that it lacks. A chosen
  copy that can't be read or is gone is not told: Ultrapaint's is.
  _Avoid_: override, fork (a copy is the whole skill, never a part of it).
- **Content**: the words of a design, and the design skill's references for them (ADR 0022):
  `references/words/` (`voice.md`, `interface.md`, `pages.md`), followed with a design or alone
  when a task writes only the words. What a product chose for its words (how they sound, the one
  name of each thing and the words never used for it, its formats) is DESIGN.md's Content
  section, which this tool adds to the format's eight (design-md's `SECTIONS`); a rule for any
  product stays in the skill (ADR 0014).
  _Avoid_: copy skill, voice file.
- **Design checks**: what a program decides of a rendered page with no model and no judgement
  (ADR 0020), each with a threshold from the skill or the design system: the package
  `design-checks` (`packages/design-checks/src/in-page.ts` runs in the page,
  `packages/design-checks/src/findings.ts` reads what it gave). The editor runs them on the page it
  draws for the review (ADR 0020); a check reaches an agent only once it rarely raises a false
  alarm. The groups' check reads a block that is **boxed** (a border on every side, a shadow, or a
  fill apart from what it sits on) or starts a **region** (it scrolls on its own, is fixed or
  sticky, or is a filled or bordered band across the page at its parent's top or bottom), and a
  block made only of such blocks, as set apart by its edges, and measures it against no neighbour
  (`LaidBlock`, UP-219).
- **Page companion**: a file the server keeps of a page while a setting says so (ADR 0009;
  `page-companions`): its PNG (`<name>.page.png`, `PagePngs`) and its **page brief**. The server
  knows its own from another's by what is written in it, and writes over and removes only those.
- **In the repository**, **On this computer**: the two places a page's PNG is kept (ADR 0009;
  `pagePngsPlace`): beside the page's file (`pagePngs`), or in the project's state directory, which
  git ignores (`localPagePngs`). _Avoid_: local, committed.
- **Up to date**, **waiting to be drawn**, **from an earlier version**, **not saved by Ultrapaint**:
  what a page's PNG is (ADR 0009; `PagePngsState`), the last two told from the file alone
  (`page-png`). **Redraw all** (`pages.redrawPngs`) draws the PNGs of the other three, those of the
  last only after the person's yes.
- **PNGs run**: one run of `ultrapaint pngs` in the project's server (ADR 0009; `pngs-run`,
  `POST /api/pngs`): it changes the place (`--keep`), redraws (`--redraw`, with each file `--replace`
  names as the person's yes) and answers how the PNGs stand and which files it changed. A server the
  command started itself is **quiet** (`ServerConfig.quiet`): it moves and draws no PNG until asked.
- **Page brief**: `<name>.page.md`, a page in words for an agent with a shell and the repository
  only (ADR 0017; `PageBriefs`, `briefOf`), kept while `pageBriefs` is on: among the rest, the
  values of the tokens it relies on, as the design system's own files hold them (`inFiles`).
  _Avoid_: brief alone beside a round's **content brief** or a thread's **brief**.
- **Procedure**: the paragraph setup adds to a project's `AGENTS.md` or `CLAUDE.md` on how its
  designs are built and checked, with the editor and without it (ADR 0017; `procedure`).
- **Build check**: a running build held against its page's design by what each shows (ADR 0017):
  `handoff`'s `check` and `ultrapaint check`, the pairing and comparing in `design-checks`'
  `build-check.ts` over the elements `record.ts` reads on both sides, the build read by the
  server's `BuildBrowser`. A **reading** is those elements as the build shows them at one moment: as
  it opens, and once **scrolled through**, taken down its page and back to where it opened; the
  one nearer the design is the build's (`build-readings.ts`). Where an element **hides again** as it
  leaves the window, there is a third, with it shown (`hidden-again.ts`). Before each, and before its
  picture, the build is **held**: what moves in it stands at its end, as in a **still frame**
  (`still.ts`, which has the frame's rules too). What scrolling **brought** that a design seldom
  shows, a bar held in the window or a list's last new rows, is left out of the last two
  (`scroll.ts`). The check reports each **difference** by the design's layer and id with the two
  values, its **knock-ons** listed under the mistake they follow from, an order by the **stretch**
  of children that moved, and a side-by-side picture, the differences numbered on both. A thing's
  **place** is where in its box the layout holds it, its start, middle or end, as it is seen
  (`awayBy`), and of a layer a group places, how far it is from the group's sides (`shiftsIn`). A **line** of a row is what stands side by side where the row breaks, the lines read
  from the top (`lines.ts`). The **sides** of two borders are compared one by one, and a side is lost
  only where nothing draws a line along that edge (`edges.ts`). An icon's **ink** is the one colour it is seen in, whether a mask cuts it out of a
  fill (`cutOut`) or an inline drawing is painted in it. A picture's **glyph** is what it is
  drawn from, its shapes, its file or its sign, whatever its colour (`glyph.ts`); a
  layer that surely shows another's differs in its **picture** (`shownInsteadOf`). A **styled
  picture** is one the styles of an element draw beside what it shows or alone in it, an icon after
  a button's word, a select's chevron or a checkbox's tick (`styled`), or a plain **shape**, a
  radio's dot, a switch's thumb or a status dot beside a word, read as an element of its own where
  the build has no other for the design's (`withStyledPictures`). An image or an
  inline drawing that draws nothing else is compared where it is **drawn**, inside its padding
  and its clear border (`drawn`). A **ring** is a
  line a shadow or an outline draws all around the edge of an element. That of an element with no
  border (`ringOf` records it) is read as its border where it looks like one (`readRings`). That beside
  a border is a **halo** (`haloOf` records it): a second line around the box, as the one around the
  card that is chosen, compared by itself and told of as a `ring` (`compareRings`). So is a ring that a
  gap sets off from its box, with a border or none (`setOffIn`): the offset of an outline, or a ring
  in the colour behind it, which is not compared. A border that styles draw **before or after** an
  element, at its edge, is its border where it has no line of its own (`edgeBeside` records it), and
  a fill drawn so, edge to edge behind what it shows, is its fill where it has none (`fillBeside`);
  `readBoxesBeside` reads the box that is all an element shows. A **divider** is a thin line with an
  element of its own, and nothing else seen of it: one that is filled on one side and a border on
  the other is read as that border (`readDividers`). A **rim** is all that is seen of a filled box
  around the filled box in it, read as the border of one box where the other side has one there, and
  as that of the outer box where both sides draw the two (`readRims`). A **soft shadow** is one
  around a box with a blur, or with an offset and no blur, that is no ring and no line on a side
  (`record.ts`'s `shadowOf` records how
  much of it is seen on each side, `soft-shadows.ts` whether it shows; an element's `level`, which
  its `levelOf` records where that is not in the order of the page, says what is painted over it;
  `passes`, that it leaves what it holds to be placed by a box around it; `cuts`, on a box that hides
  what stands out of it, what of that is seen; and `pinned`, that it stays in the window while the
  page moves under it); only whether a box has one is compared (`compareShadows`). A **lattice** is a grid of cells that one even line parts, drawn
  by a filled box that shows between them or by borders, read alike whichever boxes have these: the
  cells, their rows or what is around them (`lattice.ts`, `readLattices`). A photo's **frame** is the
  line around it, whether the photo draws it, the box that holds it alone or one laid over it
  (`readFrames`). The corners it is **seen with** are its own or those of a box around it that cuts
  it there, whichever is rounder (`seenCorners`).
  It **covers** the fills and inner shadows it is drawn over whole, which are then recorded apart from
  the looks (`covered`) where its file can hold nothing clear (`opaque.ts`), and marked as **behind**
  it where that is not known (`behind`), as of one not loaded yet.
  What the build **lays over** the page, out of its layout (`placed`), is a text it
  adds and nothing more, unless the page makes room for it, as for an application's own bar
  (`makesRoom`). An **application's frame** is what it draws around the page without words, a bar, a
  sidebar or a thin rim, which is no part of the page (`isFrame`). A field's **edge** is the element
  of the build that draws the box seen around its words (`edgeOf`). Here a **part** is what a component
  draws that is no layer, told of on the layer that shows it, whether it is lost or in other looks
  or of another size; what the build **adds** is a text, a box or a picture the design has not, told
  of on the layer around it, or, a layer's own picture,
  on that layer. What the build has nothing for is **missing**; a group of the design's that draws
  nothing is **left out** where the build has no element for it but draws what it holds
  (`leftOut`), which is no difference. A row is **full** where something in it fills
  what is left of it, or where it is as wide as what it holds (`isFullRow`); one of a width of its
  own that is only just reached across is not. A row's **items** are its icons and icon buttons,
  what it holds that shows pictures and no words (`itemsOf`), by which one more in the build is told
  from the design's (`pairBesideAdded`). A row's **cells** are what it holds, in whatever
  wraps them, and a fill or a line they draw over the whole of it is the row's where the other
  side's row draws one and it draws none (`cells.ts`). What a text **leaves over** in its row
  (`isLeftOver`) is the space its element or its field has beside its words, which is no gap, but in
  a row that is not full and sets what it holds at its end or in its middle. **Unread** is where
  something is drawn that the record reads nowhere, as a native select's arrow (`unread`), with its
  `fill` and `corners` where it is an empty box of one colour that styles draw, and
  **edged** the colours of the lines a shadow or an outline draws (`edged`). A text is **unseen**
  where the page keeps it and shows none of it (`unseen`, `seen.ts`); **clipped** says the same of a
  box (`clipped`). A box is **evened** where the layout says how high it is and leaves room in it
  (`spare`), under what it holds or in what grows there, as a shorter card in a row of cards of one
  height (`layoutIn`). An end side, the bottom or the right, is **reached** where what a box holds
  ends there with only its padding and its last margin between, so the layout leaves no room there
  (`reached`): never the right of a box whose own words end there. Given a PNG of the build it
  compares pictures only. Not one of the **design checks**, which measure a drawn page against rules.
- **Check's finding**: a finding a check measured, not one a review model judged (ADR 0020;
  contracts' `CheckKind`, `apps/server/src/services/review/check-findings.ts`): groups set too close
  and rounded or filled rows touching, measured by the editor on the page it draws for the review,
  and the values a page's document sets **off the system**, one finding a kind of value. A
  kind trusted to be real goes to the designer after the reviewers' findings,
  marked as a check's, and never to a review model (`SENT_CHECKS`: groups set too close is
  measured and not sent since UP-219, ADR 0020); it is minor, never holds back approval, and is declined by the designer alone, never
  asked of the person (ADR 0020). The checks
  read what changed since each page's **before**: its tree before the first of the turns since
  the thread's last round that changed it, read from the designs' history (the server's
  `apps/server/src/services/review/turn-befores.ts`). A check's finding keeps its
  **places** (contracts' `CheckPlace`: the page, the node and its fields the check read): a
  decline holds in the thread while each reads the same, and is **carried** into the round it
  held something back in, listed and never sent again (ADR 0020).
- **Review loop**: reviewers that look at a design inside its build, look and adjust loop, their
  findings sent back into the designer's thread to fix or decline (ADR 0020). It reviews within
  the designer's request; what only a design-system component would fix is a **system note**, set
  apart from the findings.
- **Review models**: the models a design is reviewed by, the person's choice, in the order they
  take turns (ADR 0020; called the **council** before): each a **review model**, an agent,
  one of its models, found by the name it had when chosen, and its effort (contracts'
  `ReviewModel`, `offeredReviewModel`). They have no score of their own:
  each scores the design out of 100, overall and per **category** (a concern the design skill
  holds rules for), from its own findings, each with a **severity**; one that gave no review has **no
  score**. A page no picture could be drawn of is **reviewed without its picture**, from its
  document: a finding in a **visual category** (how a page looks, contracts' `VISUAL_CATEGORIES`)
  counts as minor on it at most (UP-221). None chosen, the strongest model of each agent reviews; one its account refuses is
  **passed over** until the server restarts or the agent is signed in again in the editor, its
  agent's next model reviewing (`strongestOf`, UP-222). A **goal** says when the loop stops:
  every review model reaches its target score, or, with none asked, every one **approves** (its
  sign-off); a cap ends a loop that isn't converging. **Each round** says who of them reviews while the designer works (one, in turn,
  all), **approval** who must approve at the end (all, or the round's own) (ADR 0020). Contracts'
  `review` (`sectionScore`, `pageScore`, `verdictOf`, `ReviewSettings`, `reviewersOfRound`).
- **Review level**: a name for the usual review (ADR 0020): Off, Quick (the first model looks, then
  checks the fixes), Standard (one model looks, in turn; then all check the fixes), Thorough (all
  look, then all check), or Custom for any other settings or a goal (contracts' `levelOf`,
  `withLevel`). A **first look** sends the designer blockers and majors only; the **second look**
  says which of them aren't fixed, gives back one the designer declined only as a blocker, and adds
  only new blockers and the majors a fix caused; two rounds at most. A review model gives every
  blocker and major and at most three minors a page. A round of more than five pages is given to
  each model in **parts** of at most five, each a session with its own time limit, merged as its one
  answer (`partsOf`, `partsResult`, UP-249). A satisfied first look while every model is to approve
  hands the pages to the **closing round**, the models that weren't in it; a designer that declined
  every finding and changed no page ends the run **declined** (ADR 0020). A round looks at the pages
  whose tree the turns it covers changed, a page only moved, renamed or copied left out, and is told
  the **touched nodes** on each (design-document's `touchedNodes`), which a first look judges, and
  the **fixes asked for before** on them, not to be undone (`fixedBeforeOf`, ADR 0020). Set per
  project in Settings › Settings › Review and per design by the **Review chip** in the composer's
  tray.
- **Design run**: a design thread's work from the person's prompt to the design approved: its
  plan as **Outline** and **Build** steps and the **review rounds** (`review` items) the editor's
  review loop adds, shown together as the **run card** (`apps/web/src/lib/design-run.ts`). A round
  waits while a question of the turn just ended **waits for the answers** (contracts'
  `waitsForAnswers`, ADR 0020): the round after the turn they begin looks at both turns' pages.
- **What the product chose** (told a review): DESIGN.md's sections without its tokens and the
  design system's components, told the review models after the skill's rules as the designer is
  told them, capped (contracts' `toldProductChoices`, design-md's `proseOf`, ADR 0020); what it
  decides is not a finding unless it fails accessibility, and a finding against it quotes its line.
- **Request** (of a review): what the review models keep to, what the person said since the
  thread's **brief** (its last prompt that is a task the editor knows, variations aside, else
  its first), oldest
  first: their prompts, the newest marked as the turn's, and their answers to the designer's
  questions; a round's findings prompt is not one of them (the server's `requestOf`,
  `shownRequest`, ADR 0020).
- **Decline**: a finding the designer leaves unfixed, with its reason, written at the end of its
  reply (`Declined: <number> — <reason>`; the server's `declinedOf`, `Decline`). A review model's
  finding it would decline while declining it leaves on the page what the finding says is wrong
  is **asked**: put to the person on the question tool before the reply ends, the designer's call
  first ("Keep it as it is") and the fix second (ADR 0020). One the person keeps is **decided by**
  them (contracts' `DecidedBy`, written `Declined by the user:`), on the round's finding and in
  the findings log; any other decline, a check's always, is the designer's.
- **Turn card**: how a design chat shows a turn (ADR 0019, `apps/web/src/lib/thread-turns.ts`): the
  prompt, one card (the page the turn works on, the run's steps while it goes or its review waits
  for the answers, the review's line, the chats it **started**, each with its row state and Open,
  ADR 0002, the questions it **asked** that no longer wait as one row, ADR 0019, the agent's
  **steps** folded
  and named in words) and the agent's last message, its **answer**.
  **Show every step** (the person's `everyStep`) shows the transcript as the agent reported it.
- **Prompt token**: a name in the composer's text that is moved, copied and deleted as one piece
  (ADR 0019, `apps/web/src/lib/prompt-tokens.ts`): a place chosen with `@` or `#`, which is one of
  the prompt's attachments for as long as it is named, or the command the prompt starts with. The
  draft holds it as text (`@Home`, `/implement`).
  _Avoid_: token (alone), which is the design system's.
- **Input token**: a name in the text of a TokenInput, the system component, that is moved, copied
  and deleted as one piece (ADR 0015). The component's `value` holds it as text,
  `[@Ada Lovelace](person:ada)`: its label, its kind and what it stands for.
  _Avoid_: token (alone), which is the design system's; a prompt token, which is the composer's.
- **Composer tray**: the strip hung under a design chat's composer with its **Skills** picker and
  its Review chip. A chat's **skills** are the design skills its briefing tells (`Thread.skills`,
  the project's defaults when absent, none for **No design skill**); `toldSkills` is what was told.
- **General check**: a rule written once for every screen that code decides on the document or
  the rendered page, with a threshold (ADR 0020): values **off the system** (design-document's
  `offSystemValues`: spacing off the base's steps, a raw radius, colour or type size where a
  token was due; in a fill of several fill layers, each raw stop or colour layer on its own), and
  the rendered checks of `design-checks`.
- **Value match**: the nodes holding a value, a token (`$color-primary`), CSS or pixels, as an agent
  finds them with `read_page`'s `match`: on one page, or on every page of a canvas as its variations
  in use draw it and among the nodes beside the pages, a page that cannot be read passed by and
  named (design-document's `valueMatcher`, ADRs 0021, 0015 and 0013). It reads the fields the off-system
  check reads, an image's tint, and an instance's own fields and overrides. Values are compared in
  the default theme, the tokens they name followed; a token matched is found by its name and its
  value, and a value written by hand whose nearest token comes to it is a **near** hit.
- **Colours used**: the inspector's list of every colour a selection's trees use, one row per
  value with its count of uses (design-document's `coloursUsed`, the web's `inspector-colours`),
  for a container, one app component's instance or several elements. It reads a fill colour by
  colour, a text's colour, an image's tint and a border's colour, at each breakpoint and in an
  instance's overrides (ADRs 0011 and 0015); a token is one value by its name, raw colours one value
  when they are the same colour. Changing a row changes every use in one undo step.
  _Avoid_: selection colours, which are the canvas's highlights (ADR 0019).
- **Outline**: a design's sections, words, actions and states in text, written before the first
  node (ADR 0020).
- **Findings log**: the review models' findings from every project, appended to
  `~/.ultrapaint/findings/<project>.jsonl` while the person keeps findings (their profile's
  `keepFindings`, ADR 0020; contracts' `LoggedFinding`), each with its category, the rule it cites
  or none, and what the designer did.
- **Where** (MCP's lookup): one resolver for what a tool is pointed at, a page, a node on the
  canvas beside the pages, or a node of either, by route, file, node reference or **editor link**
  (`where`).
- **Editor link**: the editor's URL to a page or to a node of it (`…?canvas=redesign&route=/vibe&node=c_1`,
  `page=` for a page without a URL), which the editor copies (`linkToNode`) and opens on it, and
  which agents take wherever a node reference is taken (shared's `parseEditorLink`). A link
  copied before ADR 0021 may say a page variant (`variant=bold`): it opens its page with its
  variations laid out and that one in the preview; a reference to a page variant's file
  (`vibe@bold.page.json#c_1`) names its page (`pageNamed`).
- **App link**: the address a browser hands a project over to the desktop app with
  (`ultrapaint://app/?canvas=…&route=…&project=…&machine=…&host=…`, contracts' `appLink`,
  `readAppLink`): an editor link under the app's scheme that also says which machine the project is
  on, and the host the browser reached it at (ADR 0005). Its `place` is where in the project it
  leads, the path and query of an editor's address, and not the **project's place**.
  The app opens it at its **link target** (`linkTarget`): a project of its list, a folder of this
  machine to ask about, or a folder on another machine to connect to.
- **Outside agent**: an agent not started by the editor (a terminal's, another app's), which reaches
  a project through **`ultrapaint mcp`**, a stdio command it starts, or a hub starts for it: the
  folder it works in, which every tool takes as `cwd` (or a project named by an editor link),
  says which project, and the command passes the messages to that project's server's `/mcp` with
  the project's token (ADR 0003); with no server running there, `initialize` it answers itself, as
  that server would, and starts the server meanwhile (ADR 0003). The command is the **relay**
  (`apps/relay`), a small Rust program the process the agent started becomes; what it says of its
  own is its **facts** (`relay.json`), written by the server's build (`relayFacts`). An outside
  agent asks `get_context` for the **editor selection** (`EditorSelection`): what the editor last said is
  selected (`editor.select`), each node by its reference and name.
  **Connect** (Settings › Connections, `OutsideAgents`) registers Claude Code or Codex by running
  the agent's own line on the server's machine; the agent's own `mcp get ultrapaint` says
  whether it is **connected**, and nothing else records it (ADR 0003).
- **Filter**: a jq program an agent passes `read_page` to ask something of many pages, or of one,
  without reading them (ADR 0003): run on each page a **value match** searches, in a worker that
  sees the designs alone, and answered with what it gives by page (`makeDesignFilter`).
- **Design system part**: what `read_design_system` answers with when asked, by one string
  (ADR 0003; `apps/server/src/services/mcp/design-system-parts.ts`): a token kind as
  `design-system.json` names it (`colors`), one of its groups (`colors:Brand`, `typography:sizes`),
  `textStyles`, `designMd` or one of its sections (`designMd:Colors`), or `findings`. Asked for
  nothing, the tool answers the **summary**, each part on a line as it is asked for; a part past
  `WHOLE_LIMIT` is answered with its groups.
- **Page outline**: a page as `read_page` answers it unless asked for more: a line a node, indented
  in its parent, with its id, what it is, its name and the start of its words (design-document's
  `outlineText`). One too long gives its upper levels, each node at the last counting what is inside.
  It is sent as plain text, once, as a filter's answer, the list of pages and the index of the
  document format are (`TOOL_TEXT`, ADR 0003).
- **Format part**: a part of the document format as `get_document_format` lists and gives it: a type
  of node, what every node may have (`box`), `animation`, `pageChange`, or a key of the design
  system and the `edits` on it (`formatIndex`, `formatParts`).
- **Tool kind**: whether an MCP tool reads, edits or takes something away, and whether doing it
  twice is doing it once (`doing`), which sets its hints; the editor is a closed world. A tool
  answered with a picture or a form is a **raw tool** (`rawTool`), decoded and failed the same
  way. A failure is worded for the agent by its kind (a stale hash: read the page again).
- **Setup step**: one of the design system's five set-up steps (ADR 0007), run with its thread
  by `SetupSteps`; how a step moves (started, finished, stopped, resumed) is one pure rule
  (`stepAfter`). The **usage inventory** the first step takes is what the code's classes use, by
  kind (colour, spacing, size, weight, radius, shadow, layer), each value on the system, close to
  it or off it; the style system names whose defaults count as its own (`defaultsOf`).

## Preview

- **Component**: what an instance places (ADR 0015), of two origins, each kept as
  `components/<Name>.component.json` in the designs directory in one envelope (its name, origin,
  description, category and behaviour notes) with a body of its origin's: contracts' `components`.
  The only home of a component's description (ADR 0001). The server's **component-files** codec
  reads, writes and checks a file (names unique among its properties, slots and members; a system
  component's look styling only the parts, variant members and states its catalogue entry has) and
  changes it: a **component change** (`ComponentChange`: a property added, set, renamed or taken
  out, a member renamed, a slot added, taken out or made the default, one thing of a system
  component's look — a part's style at a place, an optional part left out, a slot's content, the
  item template — or a note added or taken out) is made by `ComponentService.change` on the file
  as it is in the step, a rename followed into the variants its tree and its variations keep
  (`variantsFollowed`), the properties of the components around an instance that set it
  (`settersFollowed`) and what every instance is given, in its props or in an instance override
  (`documentFollowed`), in every document and its variations not in use as they are in the step
  (`ApplyStep.follow`), in one undo step: from the editor, and from an agent through `handoff`'s
  "change" (ADR 0017). A system component with no file is changed from its default look, its file
  started in the same step. Every write of a component's file reads it inside the step.
- **Usage**: when the product reaches for a component (ADR 0015), its file's `usage`: `use`,
  `avoid` (each with what instead) and `defaults`, short lines `get_component` returns and a
  `setUsage` change saves; written by `/usage` and `/init`, shown in the component's inspector.
  _Avoid_: guidelines (DESIGN.md's sections), when-to-use, docs.
- **Catalogue**: what a design can place, the system components then the app components that
  read (system-components' `catalogueOf`, over the component files; ADR 0001): each entry's props,
  variant axes, slots and their layout, and the example a new instance starts with. The server
  gives it to the agents (`ComponentService.catalogue`), the web's components store makes it from
  the files it holds; `metaOf` finds an instance's entry by its name and origin. A prop is a name,
  a type and a default; a list prop has a **form** where its items are more than labels (headings
  and separators among them, items inside others by their names) or say more (`details`: a link, keys,
  a description, a time; `detailsIn` where only a section's items do), and a prop that names items by their labels says so (`names`: any item,
  those that hold others, or headings). A component **takes children** when it has a default slot
  (`componentTakesChildren`): a node inserted or dropped into an instance fills that slot. The
  application's file and part names for a component are `applicationFileOf` and
  `applicationNameOf`, which the Code tab and the starter application share.
- **Address** (of an item, or of a component that is a link): where it leads, its `href` (ADR 0015): a
  URL of the canvas with its parameters, a place in the page (`#prices`) or another site, as a browser
  follows it.
  One that leads to a page follows it when the page's URL changes (`addressAt`, `withAddresses`).
  A node's link is another thing: it names a page's file, and may go back (`describeAddress`,
  `describeLink`).
- **Starter component**: a component of the starter application (`ultrapaint new --template
  starter`; framework-react-vite's `starter-components.ts`): the application's own counterpart of
  one system component, with its name, props, parts, variant axes and sizes, on ui-sdk where that is
  (ADR 0015).
- **Section** (of a list): the items of a list prop after a **heading**, a label that ends in a colon
  (`File:`): a Menubar's menu, a NavigationMenu's panel, a Command's group. A **separator** is the
  item `-` (`sectionsOf`, `isSeparator`, ADR 0015). A **section** of an Accordion is another thing:
  one of its items, a title and the panel it opens.
- **Path** (of a Tree's item): the names it goes through from the top, between slashes
  (`src/lib/format.ts`), which is how the Tree's list prop says what is inside what. A **branch** is
  an item with others under it, made by the paths through it or by one that ends in `/` (ADR 0015).
- **Time span** (of a Waterfall): an item of its list, from its `start` for its `duration`, in
  milliseconds, drawn as a bar. Its **whole name** goes through those it is inside, between spaced
  slashes (`Checkout / Charge the card`). A **mark** is a moment across every row (ADR 0015).
- **System component**: one of the editor's own components (`packages/system-components`, ADR
  0015): Button, Field, Input, Slider, Select, Menu, Dialog, Toast and the rest, on
  ui-sdk, run by the editor's React. An instance names one with `from: "@ultrapaint/system"`; `from`
  is one of the two origins (`InstanceFrom`), and a page that names anything else does not read. Its
  entry in the catalogue's source (`SYSTEM_COMPONENTS`) says its props, variant axes, parts (`data-slot`, the optional ones a look
  may leave out), slots and **interaction states** (hover, focus, disabled…; hover and press shown on every part, or, for a bar or a row of parts, on the part under the pointer: `pointedByPart`), whether what it opens is part of the page and so as open at rest as the design has it (`opensInPlace`), which of its states are of what it opens alone, so that its board draws it open in them (`openedStates`), whether it takes the width it is given and has none of its own (`takesWidth`, and `boardWidth`, how wide its board draws it, or the page it opens over), how deep its parts are when it goes inside another of its own (`partsWithin`), and its **family** (`fields`, `choices`, `pickers`…) the directory its catalogue entry, view, look and starter component are written in. Its **look** is its file: style fields per part at its
  base, in each variant, in each state and in a **state in a variant** (`variantStates`, ADR
  0015: an outline button's hover), the more specific winning and disabled over the other
  states, layout per part, content for a slot given nothing, the
  optional parts left out, the item template of one that lists items (a Select, a Menu…), and its **own members**; without
  a file, its default look (`packages/system-components/src/defaults.ts`, drawn by `look.ts` through
  `lookCss`, and through `lookLineHeightsCss` the line height each text's size has). Its behavioural
  parts are fixed.
- **Own member**: a variant member a system component's look adds (`members.<axis>.add`, ADR
  0015), offered after the catalogue's, or an axis it lacks, the product's own axis, its first
  member the default; appearance alone. A built-in member the look takes out
  (`members.<axis>.remove`) is a **removed member**: no longer offered, its instances kept and
  listed in Problems to be moved. `systemMetaIn` makes the component as its look has it. _Avoid_
  "custom variant".
- **Later member**: a built-in member the catalogue gained after projects could take a look over
  (Badge's `warning`, `success` and `info`; `LATER_MEMBERS` in
  `packages/system-components/src/defaults.ts`, ADR 0015). A project's look that does not style one
  draws it as the default look does, so a look written before it came still draws it in its role.
- **App component**: one of the project's own components (ADR 0015), built from system
  components and other app components; an instance names one with `from: "#app"`. Its file is a
  **tree**, its **properties** and its **slots**, drawn in an instance's place by
  `expandAppInstance`. Edited **in place** (`apps/web/src/state/isolation.ts`), its tree is a
  document of its own, `component:<Name>`, that the frame's selection and edits go to. The editor's
  words call it the **main component** where it stands against an **instance**: "Edit main
  component" changes every instance, an instance's props and its instance overrides change that one
  alone. It is edited only when asked (ADR 0015), a level at a time, the breadcrumb at the top of
  the inspector naming each, its nodes outlined in the component colour (ADR 0015); a click past a
  slot's node goes to what the slot holds, at the level it belongs to (ADR 0015). An agent reads and
  changes its tree with `read_page` and `apply_operations`, route `component:<Name>`, and makes one
  of a page's nodes with `makeComponent` (ADR 0003).
- **Instance override**: a field of a layer of an app component changed on one instance alone
  (ADR 0015): kept on the instance (`overrides`), keyed by the layer's id in the component, a
  nested instance's layer by the way to it (`nav/label`), any field but never the structure
  (Delete hides the layer there), a nested instance's `component` too (a **swap**, ADR 0015);
  the main component's value holds wherever the instance did not change it, and a field a
  property targets is set as the property instead (`throughProperties`). Reset, applied to the main component, or made a property; a prop of the
  component in its code. _Avoid_ "override" alone: a variant's **overrides** are its members'
  values in a node's `at`.
- **Swap**: an instance made an instance of another component in its place (ADR 0015,
  `apps/web/src/lib/swap.ts`): by a Library drag let go with Alt held over it (the page's instance
  under the pointer; with ⌘/Ctrl too, the innermost, an instance layer) or **Swap component…** in
  its menu, which picks from the catalogue (`apps/web/src/components/component-picker.tsx`). The new
  instance keeps the old one's id, where it sits, its size and its name, the props the new component
  takes by name and value, and its children and text when the new component takes a default slot; an
  instance layer is swapped for its instance alone, as its instance override's `component`. One undo
  step; it joins Recent. _Avoid_: replace (the document's operation), exchange.
- **Instance layer**: a layer of an app component as an instance on a page draws it, selected and
  edited there (design-document's `instance-layers`, ADR 0015): named by the way to it from the
  page's instance (`shell/side`, `shell/nav/label`), found by `layerPath`, the same object while
  the instance and the component stay the same.
- **Property**: what an instance of an app component sets, by name (its `props`): a text, a
  boolean, an image or a choice of members, with a default, set on the nodes it **targets**, a
  node's own field for its kind or a prop of the instance a node is.
- **Parts moved**: what an edit that detaches an instance inside an app component says of what
  named it: the layer each of its layers became, for the instance overrides of every document
  (`overridesFollowing`), and the layers each of that component's properties and slots names from
  then on (contracts' `PartsMoved`, design-document's `withPartsMoved`, ADR 0015). A property's
  targets and a slot's node are the component file's parts, not the parts of a system component's
  look.
- **Variant**: a member of a system component's axis (`variant`, `size`), or of an app
  component's choice, whose overrides its nodes keep in their `at` under `<property>=<member>`,
  beside the breakpoints', so a change to the component itself lands in every variant. _Avoid_
  for a page's alternate (a **page variant**) and for Tailwind's `md:` (a class's **prefix**).
- **Slot**: a part of a component that holds nodes (a Dialog's `trigger`, `dialog-header`,
  `dialog-content`, `dialog-footer`; an Input's `input-icon`, ADR 0015; a container of an app
  component's tree): an instance's child
  fills the slot it names (`slot`), the rest fill the **default** slot. A Carousel's holds each child in a part of
  its own, a **slide** (`wrapsEach`). **Filling slots** is one
  rule for both origins (design-document's `fillSlots`): a child naming a slot the component lacks
  is in the default one, and a slot given nothing holds the component's own **content**. A slot's
  **layout** is how it lays out what it holds, the catalogue's with a look's `direction`, or an
  app component's container turned in a member or at a breakpoint, over it in the instance's
  variant and at the breakpoints that hold where it is drawn (`slotLayoutOf`): what `fill` and `hug` are relative to on the canvas
  (with how the slot aligns, the **parent place**), in the Code tab and in the fill warnings. A node inserted or dropped into an instance fills its
  default slot; a component whose slots are all named is filled from the inspector.
- **Element**: a layout, text or image node, what is not a component, which the tools' **Insert**
  menu offers (`ElementId`, `newElement`, `INSERTED_ELEMENTS`); the Library offers the components.
- **Preview**: what draws the editor's frames (preview-core's `Preview`): the frames, a renderer
  mounted through the core's seam `RenderToCanvas` (the React renderer, or the scripted one of the
  tests), the system components. Nothing of the repository's runs in it.
- **Stalled preview**: the editors' preview once a picture went unanswered after it had drawn one
  (`Screenshots`, `PreviewState`): still asked, but waited for 5 seconds, not 30, and the agent
  told to have the person reload the editor, until a picture is drawn again. Before its first
  picture it is _starting_, and an unanswered request says it may be.
- **Server's browser**: the browser the server holds to draw pictures while no editor is open
  (ADR 0008, `PictureBrowser`): the **picture window** when the desktop app started the server, else
  one the server starts, _the server's own_. Its own is the person's Chrome, Chromium or Edge, else a pinned
  headless Chrome downloaded once into `~/.cache/ultrapaint/browsers`. It shows the **picture
  page** (`picture.html`, `servePictures`), which draws with an editor's code and is no editor
  (`/ws?pictures`). It stops a quiet minute after the last picture. _Avoid_ "headless editor": the
  page has no editor in it.
- **Picture window**: the hidden window the desktop app opens on the picture page for a server it
  started, in place of a browser of the server's own (ADR 0008, `Shell.openPictureWindow`).
  The server asks for it, and lets it go, with a line on its stdout (`PictureWindowRequest`).
- **Undrawn image**: an image a picture could not have (ADR 0008, `undrawn`): a mask or a
  fill's image drawn clear, a photo grey, and named by the design's `src` or URL in the picture's
  answer and in `get_screenshot`'s. snapdom takes a picture's images (`pictureOf`), one from the
  web as a **remote file**.
- **Layer map**: where each layer of a picture is, in the picture's own pixels, and what each is by
  token (ADR 0008, `LayerMap` in the server's `layer-map.ts`): made of what the frame measured
  (`PictureLayers`, `layersIn`) and the design it was drawn from. `get_screenshot`'s `at` answers
  from the map of a **given picture**, the last one it gave the same agent of that page or node
  (`GivenPictures`), known by its number; `ultrapaint inspect` from the map a page's PNG carries.
- **Remote file**: a file from the web a picture draws, which the server fetches for the editor
  alone (ADR 0008, `RemoteFiles`, `GET /api/remote-file?url=`): an image, or a web font's
  stylesheet or file, so that a picture draws a design system's Google Font as the canvas does, in
  the desktop app too (ADR 0005).
- **Export screens**: a canvas's pages, or the pages picked, as PNG files at 2× (ADR 0008,
  contracts' `screen-export`): each page at its frame's width and each of its views', in the
  canvas's **reading order** (rows top to bottom, each left to right, `readingOrder`), named
  `<nn>-<page>@<width>.png` (`screensOf`). The editor's Export screens… downloads them as one zip
  (`exportScreens`, `zipOf`); an agent writes them into a folder of the repository with
  `get_screenshot`'s `saveTo`. A picture request's **scale** is the image pixels to a CSS pixel it
  is drawn at (`ScreenshotRequest.scale`). _Avoid_: export alone, which is the design system's
  values written to code; `pagePngs`, `localPagePngs` and `pageBriefs`, which keep a page's **companions**.
- **The design's look**: the project's components and the stylesheet drawn from them and the
  design system (`designCss`), set once on the preview (`setLook`, which `followLook` keeps
  current) and shared by every frame; a board's own `css` is the only other stylesheet a frame
  draws. _Avoid_ "look" alone where a system component's look (its file) could be meant. A look
  is edited live: the part's style being typed is laid
  over the saved files as a **look draft** (`draftStyle`), drawn by every frame, until it is
  committed as one `setStyle`.
- **Editor frame**: a frame as the editor opens it, with the holder its host goes in and the pool
  that parks it (`editor-frame`).
- **A frame's request**: what a view tells a frame to draw (`RenderRequest`): the tree, the mode,
  the design system, the canvas's defaults, a board's `css` when it has one, the nodes of a board
  that are each a frame of their own (`frames`), and what is said
  in place of a page; the renderer is told it as a **drawing**, with the look's components. `useFrameDrawing` draws it once the frame is open, whenever it changes and in a frame
  opened anew; a page's, for the canvas and the presentation, is `pageRequest`'s: the page at the
  frame's width, a node on the canvas at its own fixed width's breakpoint (`ownWidthOf`), or while
  it is held at the size it is held at and that width's, its own's still where a breakpoint sets its width.
- **A frame's host**: the element a frame's shadow root is on, the page's `<html>`; the editor
  places it, the core writes it (`frame-host`), its one writer. The editor says how the frame is
  **shown** (class, style, title, input, away, still). An event is **from a frame** when a host the core drew is on its
  path. A frame **runs** while it takes input (the presentation, interact mode): its system components
  behave, kept to the frame; designed, it is inert and its overlays are open where the design says.
- **Still frame**: a frame whose animations finish at once, whose transitions are cut and which is
  cut to its box, not scrolling (`FrameShown.still`, the host's `data-ed-still`, ADR 0008): what a
  picture is taken of, and a frame of the page canvas (a page's, a variation's beside it) while it
  is a picture, out of interact mode. A skeleton's shimmer moves even so. A build that is checked
  against its design is **held** where a still frame would stand, by other means (**Build check**).
- **Page error**: what went wrong drawing a frame's page (preview-core's `PageError`): a part
  threw. The editor frame keeps its latest, whoever listens and on screen or parked, until the
  frame draws again.

## Editor and shell

- **Location**: where the editor is: canvas, page, route, board view, with the URL. A navigation from a board view leaves it as part of arriving (`goTo`, `toPageCanvas`), one
  entry of the history. One made in the presentation says how many steps lie behind it
  (`stepsBehind`), which its Back walks and never passes (`goBack`, ADR 0012).
- **Frame ref**: what a frame's id names, a page, a view of one, a node on the canvas or a board
  (the web's `frame-ref`), and what each allows: comments, presentation links, the document shown,
  the width its breakpoint is read at.
- **Comment**: a note left on the page canvas, kept in the canvas's `comments.json`: on a page, in
  the frame it was left in, the page's own or one of its views (`view`); or on the canvas itself
  (`page` null), on a node beside the pages, which it moves with, or at a point of the canvas. Each
  is drawn in one place (`commentFrame`, ADR 0024). A behaviour note (ADR 0017) is a page's.
- **Agent tag**: `@Ultrapaint` in a comment or a reply (`comment-tag`), matched in any case as a
  whole word. Posted, the comment goes to an agent at once, as Send to an agent sends it, and the
  agent answers in the comment's thread; the comment remembers the chat (`agentThread`), which a
  tagged reply goes on in (ADR 0002). A behaviour note takes none.
- **Surface**: the main area, the page canvas, a board view or a **Stage** (the web's `surface`,
  three adapters): its frames, which take a selection, its tools, rail and right panel, its
  background, the commands it offers, what a press or a drop on its ground does, and its step back
  on Escape. All draw the same ground (`CanvasGround`) and frame headers.
- **Page layout**: where the page canvas's frames and views are drawn, a gesture's frame against
  a layout pushed meanwhile, and the saves in flight (the web's `page-layout`).
- **Server data**: what the editor holds of the server's, each **piece** declared by its store
  with `follow` (how it is read, what the store does with it, the events that bring news of it)
  and followed by one module, `server-data`: the events reach it, it is read again at every
  connection open once asked for, the project's first, an answer for a canvas no longer open
  is dropped, and so is an answer older than one taken or than an event that brings the whole
  piece (`whole`: the checkpoints, the snapshots, git's status). A snapshot on screen is the
  other **source** of what it keeps (the pages, the documents, the layouts), whose news waits
  until the editor goes back to now (ADR 0011).
- **Dropped request**: a request its connection could not carry, cut off by a socket that closed
  or went away under it, or made while none was open (the client's `RequestError` with the code
  `dropped`, in its own words, never the socket's or the fibers'). A command is sent again once
  the connection opens (ADR 0019); a read of the **server data** is no failure, and is read again
  at that open; any other request tells the person to try again.
- **Pointer gesture**: what a press on the canvas begins and its release ends, a marquee, a drag,
  a frame gesture, a group or text drawn, a link drawn out, a pan (the web's `pointer-gesture`, ADR 0024): followed
  on the window by the pointer that pressed, whatever it crosses, let go on its release or its
  first move with no button held; put back with a cancelled pointer, when the window loses the
  focus, by Escape or by the next press: what it moved or picked as it was, a pan keeping the view
  it reached. One at a time.
  _Avoid_: cancelled gesture, drag session.
- **Throw**: a pan let go of fast, which goes on the way it went and slows to a stop (the web's
  `throwView`, ADR 0024), until the next press, wheel, key or zoom.
- **Findable**: a frame designed whose texts the browser's find in page can reach, being not inert
  while the find field has the focus (`letFind`, ADRs 0008 and 0024).
- **Select layer**: what a frame lays over its page while the select tool is on and Space is not
  held (the web's `SelectLayer`): where a press, a hover or a click in the page is heard. It goes
  while Space is held, so nothing a press begins may depend on it (ADR 0024). Not the element
  menu's Select layer submenu, which lists the **layers under the pointer**.
- **Layers under the pointer**: the nodes a right-click on the canvas landed in (the web's
  `layersUnder`, ADR 0024): the hit test's chain at that point, cut at the first locked node as a
  click's is, the hidden left out, the deepest first and the frame's root last. The element's menu
  lists them in its Select layer submenu, a pick selecting one alone in the view right-clicked in.
- **Frame gesture**: moving or sizing a page's frame, or sizing a node on the canvas, from the
  press on its name or corner to the release (the web's `frame-gesture`), or moving the frames
  selected as wholes from a press inside one that travels (`movesFrames`, ADR 0024), or sizing
  those picked together by their box (`beginPicksResize`), a **pointer gesture**:
  drawn as it goes, saved once when let go (a page's frame rounded to the pixel, a node in one
  "Resize" edit). A cancelled pointer or Escape puts back whatever the pointer is doing, a drag or
  a group being drawn too, and saves nothing.
- **Carried**: what a frame gesture or an arrow key moves or sizes, from the first step to the last
  (the web's `Carried`, ADR 0024): shown as it goes, then saved once, or put back. The pointer's
  gestures and the keys (`frame-keys`: `moveByKey`, `sizeByKey`) carry the same way, so both write
  the same.
- **Corner handle**: the button on each corner of what is selected, or of the box around the frames
  picked together (the web's `CornerHandle`, ADR 0024), dragged by the pointer, or moved by the arrows once Tab gives it the focus.
- **Link handle**: the round button beside an element of a page while the Presentation tab is open
  (the web's `LinkHandle`, ADR 0012), dragged onto the page the element goes to, or pressed with
  Enter to choose it with the arrows.
  _Avoid_: port, connector; hotspot (what can be pressed in the presentation).
- **Space pan**: the hand Space held over a canvas gives, whatever the tool (`spacePan`, ADR 0024):
  the key is the pan's alone while it pans, never a focused control's, and the pan ends on its
  release, when the window loses the focus or when the page is hidden. The Pan tool (H) is the same
  hand, kept until another tool is picked. With the focus in the **timeline**, Space plays it
  instead; while **held keys** are, it is a character.
- **Held keys**: what is typed from the press that places a text until its frame has drawn it and
  opens it (the web's `HeldKeys`, `canvas/placed-text.ts`, ADR 0024): no shortcut runs, and they
  become the text's words.
- **Pointer tools**: Select, Pan and Interact, one button in the canvas's tools with a caret
  beside it (the web's `PointerTools`, ADR 0024): the button shows the one in use, else the one
  last used, and the caret's menu picks another. Space held shows Pan in it while it pans.
- **Selection**: the nodes of a page the user picked, which every view of the page shows, by one
  rule and changed by one module (the web's `selection`: `select`, `selectMany`,
  `toggleSelected`, `selectPage`, `selectForMenu`): a Shift-click in another view adds to it. It is in the view it was
  made in, whose breakpoint its fields are shown and edited at; a node of it Shift-clicked or
  right-clicked in another view takes it there. A drag of one of several nodes selected carries
  them all, landing together in their order (ADR 0024). The inspector, the outlines and Layers read the selected nodes as that view draws them, and what several share as one value
  or `MIXED`.
- **Frames picked together**: the pages and canvas nodes a marquee over the canvas's ground picks,
  or Shift or ⌘/Ctrl adds by a click on a frame (the web's `canvas-picks`), outlined as it is drawn and, once let go, inspected and edited as
  their roots, what they share as one value or `MIXED` (ADR 0024); moved by any one's name or by
  a press inside any one that travels (ADR 0024), sized as one by the box around them (the web's
  `picks-box`), each keeping its share of it, and deleted together. A move or a size of them is
  one undo step: pages alone through `canvas.set`, nodes alone through `documents.apply`, both
  together through `canvas.place`. Any other selection lets them go.
- **Selection chrome**: what the selection carries on the canvas, as Figma draws it (the web's
  `selection-chrome`, ADR 0024): a handle on each corner of an element inside a page, which
  sizes it (`beginNodeResize`, drawn at its **held size** until the document has it); its size
  under it ("52 Hug × 15 Hug", `sizeLabel`); a stack's **spacing bands**, which drag its gap and
  padding (ADR 0024); and the agent's ✦ button on its top-left edge
  while the pointer is over it, which opens **Ask an agent** (`ask-agent`): a prompt sent in a
  new chat with the selection attached, or a round of variations (Start from on one page,
  container or instance, a Fresh round's Make more going to the round's own chat). Under it, the **chat button** (`chat-button`, ADR 0019)
  adds the selection to the open chat, or takes it out once it is in. A click with the **chat
  key** (S held, on every platform; `click-keys`' `addsToChat`, ADR 0019) does the same for the
  element under the pointer, which shows its chat button lit while the key is held. Only what is added
  goes with a prompt, never the selection alone. Only a page is named on the canvas, by its
  frame's header; its fields are the inspector's, but for the size and the spacing the canvas drags.
- **Spacing band**: a space of a selected row, column or page the pointer drags on the canvas
  (the web's `spacing-bands` and `beginSpacingDrag`, ADR 0024): one for each gap between two
  children next to each other in a line, none where the alignment spreads them, and one for each
  side of its padding. Hatched in the selection's colour under the pointer, with a handle and a
  pill naming its value ("Gap 16 · spacing-4"); dragged, it snaps to the spacing scale's named
  steps and the named spacings (the pixel with ⌘/Ctrl, both sides of an axis with Shift), the
  stack drawn with it as its **held size** is (`node-sizing`) until the document has it, and
  saved as the inspector writes it.
- **Measurement**: the distances ⌥ held draws from the selection to the element the pointer is
  over in the same frame, or to the selection's parent while it points at the selection itself
  (the web's `measure`, `measure-overlay`, and `measure-key` for ⌥ held, ADR 0019): lines
  between facing or matching edges, each with its length in the frame's pixels, in `--measure`,
  the canvas colour kept for it.
- **Snap guide**: the line a page's frame moved by its name, or a corner of the box around the
  frames picked together, snaps to, drawn while it snaps (the
  web's `snap`, `snap-guides` and `snap-overlay`, ADR 0024): the matched edge across the frame and
  every frame with an edge on it, the space to the nearest in a pill, in canvas pixels, in
  `--measure`.
- **Field**: one of a node's fields that the inspector edits (align,
  text style, colour, fill, tint, radius, shadow, blur behind, gap; the gap dragged on the canvas
  too, by its **spacing bands**), declared once in the web's `node-fields`:
  how the nodes selected read as one value, what a node without it is drawn with (a text's
  align is `start`), what setting a value writes (`null` takes it off), its undo label and the
  kind of token it offers. An edit lands at the view's breakpoint, where
  unset is the value a node is drawn with.
- **Formatting**: the popover the inspector's Text section opens from its header (the web's
  `inspector-text`): a text's settings changed less often than its type, its role first, then
  its case, text wrap and lines, as the inspector's own rows. The section's override mark for them is on its button (ADR 0015).
- **Layers' tree**: the Layers panel's rows as data (the web's `layer-tree`): what a filter leaves
  of them, their **folds** (the rows flipped from pages open and layers folded, or folded among
  what a filter finds), the way down to the selection a reveal opens, and where a row
  lands, dragged or moved one **step** by a key (up, down, in or out: `stepOf`), as a node-actions
  `Place`; what it lists, an isolated tree, a board's or the pages (`layerScope`). The panel draws it and forwards its events.
- **Showing a panel**: one verb a side, which brings a panel put away back and leaves the
  presentation (ADR 0016): `showRightPanel(tab)`, and `showLeftPanel` a tab of the rail's with what
  it is asked to show there, a **request** (a thread and its draft, a file's changes, a node to
  rename in its Layers row) that waits until the panel takes it up (`useRequest`). The open
  panel's rail item, clicked again, takes it back to where it starts (`showLeftPanelStart`,
  ADR 0024).
- **Rail**: the column of places at the left card's edge, one list on the page canvas and every
  board view (ADR 0016; `railTabs`, `apps/web/src/components/rail.tsx`): Agents, Layers, Components,
  Design system, Animations, Comments, then Problems while there are some and Changes at its foot.
  Opening a place never changes the main area, but Animations docks its **timeline** at the
  canvas's foot while the page it plays moves (ADR 0012). _Avoid_: mode, Canvas mode, Design
  System mode (ADR 0016's, superseded).
- **Back to canvas**: the floating button at the top left of the canvas while a **board view** or a
  **Stage** is shown, and Escape there with nothing picked or selected (ADR 0016;
  `apps/web/src/components/back-to-canvas.tsx`, `showPageCanvas`): the page canvas taken back as it
  was left, its camera and its selection.
- **Play**: the button at the top right, beside the right panel's toggle, that opens the
  presentation, drawn whether the right panel is out, put away or not drawn (ADR 0016;
  `PlayButton`, `PlayCorner`); in the presentation its place holds **Close presentation**, back to the
  page canvas as it was left.
- **Presentation**: the workspace where a canvas's routes are clicked through, one page at a time
  in one frame, entered by **Play** and left by **Close presentation** (ADRs 0011, 0016 and 0012;
  `apps/web/src/canvas/presentation.tsx`, `Workspace` `"presentation"`, `?mode=presentation`). It
  plays the design's motion as it is pressed through (`apps/web/src/canvas/presentation-motion.ts`,
  its run built by `stepRun`): each page's entrance on arriving, a press's tracks, and on following
  an element's link the leaving page's exit, the **page change** (the page coming in drawn in its
  **change frame**, `changeFrameOf`, while it fades or pushes in) and the next page's entrance; the
  change that led to a page is played in reverse going back. Under reduced motion it cuts and draws
  everything at rest.
  _Avoid_: prototype, its name before ADR 0012.
- **Presentation tab**: the right panel's third tab, beside Design and Code (ADR 0016;
  `apps/web/src/panels/inspector-presentation.tsx`): what the presentation follows for the
  selection, a page's **route** or where the elements selected go when pressed ("Goes to"), and
  otherwise what to select. Not on a board view, whose right panel is its inspector.
- **Animations**: the rail's place where motion is designed (ADR 0012; `leftTab` `"animations"`,
  `apps/web/src/animations/`): its panel lists the canvas's **animations**, for each page its
  entrance, each press ("Press Buy") and its exit (`animationItemsOf`, `animationLabel`), then each
  element's **tracks** in it, each said by what it moves (`whatMoves`). Opening an item shows its
  **Stage**. On the page canvas its **timeline** is docked at the canvas's foot while the page it
  plays has an entrance: the page the selection is in, or the page the editor is on
  (`useAnimationsFrame`). Above them come the **saved animations**, each with its presses, made
  from the page the editor is on and pressed on by selecting an element. The Design tab's
  animation section sets each track's trigger in **Plays in**, said as the list says its
  animation. _Avoid_: Prototype, its name until the place held
  animations; the presentation, which it was named before ADR 0012.
- **Stage**: an animation open in the page canvas's place, a third **surface** (ADR 0012;
  `apps/web/src/animations/stage.tsx`, `StagePlace`, `openStage`,
  `?view=stage&item=<animation key>`): the real frames of the pages it passes through, in order and
  nothing else, each in the page's own frame so what is selected and edited there is the page's.
  What the animation does not move is dimmed by a stylesheet of the Stage's own (`stageCss`,
  `stillIn`), never written into the design, and still selected and edited: on a press's Stage, what
  only the entrance moves is dimmed too. A page where the animation moves nothing is drawn as it is,
  undimmed. A saved animation's Stage puts its **player frame** first (`playerFrameOf`): a frame as
  large as the start page that shows the pages one after another as pictures, each changing to the
  next as its page change says, and takes no selection. Its timeline plays the animation, a press's
  from the press. Layers lists its pages alone until **Show all layers** lists the canvas's whole
  tree, a layer not on the Stage shown on the page canvas when it is picked. Back to canvas, Escape
  and the browser's history leave it as they leave a board view.
- **Timeline**: in the editor, the Animations place's player under the canvas's toolbar
  (`apps/web/src/animations/timeline.tsx`), drawn from an animation's run: on a Stage, its
  animation's, named after its page and what it is there ("Home · Press Buy"), a saved animation by
  its name; on the page canvas, the entrance of the page it plays while it has one, named after its
  page. Play (Space, while the focus is in it), steps of a frame or 100 ms, speed, loop, and a row
  per **track**, at its segment's time, whose bar is moved for its delay (body) or its duration (end), dragged to the ruler's marks
  or by the arrow keys (`timeline-spans.ts`), a spring's settling a faint tail after it, and each
  repeated play a faint bar after it. A saved animation's timeline has a row per page change
  ("Home → Paid") and a marker per press on its ruler, moved the same way for the press's `after`.
  Its one **clock** (`apps/web/src/state/animations.ts`) is a time in ms of the run that each
  frame's own elements are drawn at, as inline styles (`apps/web/src/animations/player.ts`,
  `playRun`, ADR 0012). The system component of that name is another thing: a list of events in
  order, an activity feed (ADR 0015).
- **Solo**: an element's tracks played alone and looped, from a row of the timeline, shown at rest
  on the selected element's row (`useAnimations`'s `setSolo`).
- **Number field**: an input for a number typed, scrubbed by dragging its label, stepped with
  ↑/↓ (Shift ten steps, Alt the fine step), never a range slider
  (`apps/web/src/components/number-field.tsx`, ADR 0012).
- **Problems**: what needs fixing in the design system's files, the sync and the components, the
  rail's place for it, shown while there are some (ADR 0016; `apps/web/src/lib/problems.ts`,
  `apps/web/src/panels/problems.tsx`): the sync's waiting steps, a file that does not read, what the
  tokens file left out, DESIGN.md's linter findings in Ultrapaint's words, and the instances of a
  **removed member** (ADR 0015, `apps/web/src/lib/removed-members.ts`), and the status roles a
  placed member needs that the design system lacks (ADR 0015, `apps/web/src/lib/missing-roles.ts`),
  and the pages' PNGs **from an earlier version** or **not saved by Ultrapaint** (ADR 0009); each
  with its fix (Review, Fix with agent, Move to…, Redraw all), and Fix all with agent. A warning can be
  **ignored** for the person or for the project (`ignoredProblems`), listed in Settings › Design
  system with Show again.
- **Editor theme**: light, dark or the system's, the person's pick kept in the browser (ADR 0016;
  `apps/web/src/state/theme.ts`); the editor's chrome only, never a design's theme.
- **Preferences**: how the editor looks and behaves for the person, in every project, drawn on
  the root as data attributes (ADR 0004; `apps/web/src/state/preferences.ts`): the **colour preset**
  (a background, an accent and a **contrast** from 20 to 100 for light and three for dark, which
  make the chrome's colours, drawn as a stylesheet, ADR 0013; Paper, Graphite, Moss, Clay, Tide, or
  the person's own, **Custom**; kept at a **scope**: Me everywhere, Me in this project or
  Everyone in this project, `apps/web/src/state/project-color-presets.ts`; _Avoid_: look, which is a
  component's or the Look page's), the **text size**, **motion**, the **scroll wheel**, **clicking a component**
  (ADR 0016; not drawn on the root, the Library reads it), **notifications** and
  **agents at work** (Animated, a light passing through what an agent changes, or Calm, a still
  outline; read by the canvas's overlays, not drawn on the root, ADR 0019). The chrome only,
  never a design. With the theme, the send key, the grid and comments shown and the
  person's keys, they are kept in the profile (`profile.json`'s `preferences`,
  `apps/web/src/state/person-preferences.ts`), which carries them from one project's page to the
  next, and in the browser, which draws them before the server answers.
- **Settings sections**: the dialog's pages under whose they are (ADR 0004;
  `apps/web/src/panels/settings-sections.ts`): **You** (General, Appearance, Canvas, Chats,
  Shortcuts), **Project** (Name and icon, Sources, Design system, Review, Skills), **This
  computer** (Agents, Connections, About).
  The **settings search** finds a setting by its name or the words it is looked for by
  (`SETTINGS_INDEX`) and outlines its row.
- **Library**: the components as the rail's **Components** place lists them (ADR 0016;
  `library` in the code): **App components**, then **System components**, one panel whatever
  the main area shows: the **insert list** (a click opens the component's board or inserts it
  into the selection, as the person's **Clicking a component** says, the other being the row's
  action on hover, and on a board view opens its board; a drag places anywhere, with Alt over an
  instance a **swap** (ADR 0015); its menu has both;
  + New makes an app component; ADR 0016), led by **Recent**, the four components
  placed from it last in this project, while there are any and nothing is searched
  (`apps/web/src/state/recent-components.ts`), under an **Overview** of every component in its
  default look; the board open is lit. The elements are not in it: the tools'
  **Insert** menu offers them.
- **Board**: a generated document drawn as a frame, by the renderer that draws pages, to show one
  item of the design system or the Library (ADR 0016): a palette's ramps in a theme, a type
  scale, a system component in every variant and state (open, in a frame of its own, where
  its catalogue entry says it opens: `opensOf`), an app component in one variant. Its
  nodes are named for what they stand for, by one grammar (`boards/pick`), so a click on one
  **picks** it (a token, a group, a text style, a cell, a variant), and the right panel is the
  inspector of what is picked. A pick sent to the chat is a
  **board attachment**: what it is, what it is now and its file, told to the agent in a sentence
  (`boardPickText`), with no tool added.
- **Board view**: the main area in the page canvas's place, a Design system or Components item
  open (ADR 0016; a **Stage** takes the same place, its URL and history the same way), until **Back to canvas**: the
  canvas's pan and zoom over that item's boards only, on a tinted dotted background of its own
  and with a camera of its own, no selection chrome, the URL saying the item
  (`?view=system&item=color`, `?view=library&item=Button`). Leaving it goes back to the page and
  its camera as they were. Its boards are laid out in its own state (`showBoards`,
  `setBoardSize`), and it is started explicitly (`startBoardView`): nothing subscribes at
  import.
- **Revealing**: bringing a page's frame or a node into view, the canvas's counterpart of showing
  a panel (the web's `reveal`): the canvas it is on is opened, the presentation left, it is
  selected, and the camera glides to it once its frame is **laid out**, the canvas on screen and
  the frame's box known (a node beside the pages once its document is read), drawn or not. A move
  of the camera meanwhile, another reveal's included, gives it up.
- **Command**: something the editor does, in one list the Actions bar, the shortcut sheet and the
  menus read (ADR 0016), offered as the surface says; a **binding** is a command's chord and the
  scope it works in. Escape is one command, one step back at a time (`stepBack`: a gesture
  cancelled, a tree left, a card dismissed, the surface's own step, the parent selected).
- **Actions bar**: the tools' row turned into one field by ⌘K or the tools' **Actions** button
  (`apps/web/src/canvas/actions-bar.tsx`, ADR 0016): what is typed searches the commands (**All**)
  or the Library's components (**Assets**), listed over it, the ones used last first (**Recents**,
  kept in the browser); **Agent suggestions** are prompts for the selection that fill the field;
  what nothing is found for is **asked** of an agent, in a new chat or the open one as the person
  chooses, the selection attached while its chip is kept.
  _Avoid_: command palette, command menu.
- **Default keys** and **the person's keys**: a command's chords in the list are its defaults;
  the person's own replace them, or take them away (ADR 0004), kept in the browser
  (`apps/web/src/state/keybindings.ts`, an **override** per command id) and read by everything that
  matches or shows keys (`keysNow`, `chordsNow`). **Recording** a shortcut takes the next chord
  pressed (`chordOf`) in Settings › Shortcuts (`ShortcutsSection`); `apps/web/src/lib/rebind.ts`
  says which chords are **refused** (another command's, the browser's, one that would type) and
  which commands' keys are **fixed** (the clipboard's, the arrows that move or walk).
  _Avoid_: keymap (the key handler, `apps/web/src/lib/keymap.ts`), hotkey.
- **Menu action**: what a context-menu item does, a typed value run by `runMenuAction`.
- **Opening**: a project from the click until its editor is ready, and what the splash shows of
  it: the steps with their times, the estimate from the project's last open, the log, and why it
  failed (`Opening` in `@ultrapaint/contracts/opening`, ADR 0005), with what the person can change
  for it to open (`change`: the connection, or a folder gone, ADR 0005). The desktop app's
  `OpenProjects` holds one per project opening (the bridge's `opening`, told that project view), the
  editor finishes it with its own steps; drawn by `OpeningSplash`. _Avoid_: loading screen.
- **Splash paint**: what the pointer paints over the opening's splash while it waits, drying in
  two seconds (`PaintLayer`, and `index.html`'s first frame). In the desktop app each page leaves
  its strokes with the app (`splashPaint`, `SplashStroke`), and the tab's next page lays them
  again as they have dried since (ADR 0005).
- **Project's place**: where the desktop app finds a project: a folder on this machine, or a host,
  a folder there and the command that runs the server there (`ProjectPlace`). Changed in place by
  **Edit connection…** (Change folder… and Choose folder… for a folder here), keeping the project's
  id, name, icon, tab and session; a project open in a tab opens again there from its new place
  (ADR 0005; `ProjectStore.edit`, the bridge's `projects.edit`). _Avoid_: location, address.
- **Open projects**: the projects open in the desktop app, one **tab** each in the order they
  were opened (ADR 0005; `OpenProjects`, `apps/desktop/src/open-projects.ts`). Each keeps its
  server, started the first time its tab is shown and stopped when the tab closes, the app quits or
  the project rests, so a **switch** between tabs stops nothing; one change to a tab's server at a time, and a restart
  of every server (or the person's folder moving) waits for those under way. Each has its **project
  view**, its editor in a view of its own, at most five kept loaded, the one seen least recently let
  go past them. The tabs, and the one shown, are kept in `projects.json` and
  come back at the next start, only the shown one started. A project view's bridge calls are
  answered for its own project (`Caller`), and what its editor keeps in the browser is keyed by the
  project's id (`projectId`). _Avoid_: page (a design document), workspace, window (there is one).
- **Project at rest**: an open project nobody uses, its tab still there (ADR 0005): its project
  view let go after a while out of sight, then its server stopped once nothing uses it. Showing its
  tab starts it again where it was left, Undo included. One that holds something **unsent** (a
  message, a comment, an answer, colours not applied; `state/unsent.ts`) keeps its view, and a
  server with an agent at work, one waiting on the person or an agent outside using it goes on: a
  server says for how long nothing has used it (`ServerUse`, `apps/server/src/server-use.ts`; the
  health's `unusedFor`). A project whose server the app did not start does not rest.
  _Avoid_: suspended, asleep, closed (its tab is not).
- **Tab strip**: the tabs over the desktop app's window (ADR 0005): Home, the start page, then a
  tab per open project with its icon and name, a dot while an agent there waits on the person (a
  question, a permission), else a spinner while one works there, and the shown one's ×, then the
  **+**, whose menu opens what is chosen in a new tab (Recent, each with a pencil that edits its
  place and a × that takes it off the list, Open folder…, Open over SSH…, New project…) and never a
  project by itself. The web app's own page
  (`tabs.html`, `apps/web/src/components/tab-strip.tsx`), in a view over the project views, fed by
  the bridge's `tabs`; the window's title bar on a Mac. _Avoid_: tab bar, project switcher (gone).
- **Project notice**: the desktop app's news of an agent in an open project not on screen that
  asks the person something, finished, or stopped on an error (ADR 0005; `ProjectNotice`, the
  bridge's `projectNotice`): learnt from each server's health (`working`, `waiting`, and the turns `finished` and `failed` since it started), so
  a project whose view was let go still tells it. A toast over the view on screen (the editor, or
  Home's start page) with Go to it, which shows that project's tab, while the window is in front,
  taken back from every view once it closes; the system's notification, its sound or both under
  the person's Notifications preference while the window is behind. A project on screen since the
  last poll tells its own agents' news from its editor (`apps/web/src/lib/agent-notifications.ts`),
  so one event is told once. _Avoid_: notice (what the app found missing on the machine), alert.
- **Project's name and icon**: how a project is shown on its tab and in the title row, kept in
  its configuration (`name`, `icon`) so the team sees the same (ADR 0005): an icon of the set in
  one of nine colours, or an image file of the project. Without them, the folder's name, and the
  **default icon**: the first favicon or app icon found in the project, else the name's initial in
  a colour taken from the name. The server resolves both into the project info (`name`, `icon`,
  `apps/server/src/services/project-images.ts`) and serves the project's images
  (`/api/project-image`); the editor draws the icon with one component (`ProjectIcon`) and edits
  both in Settings › Name and icon. A rename leaves the project open: they say how it is shown, not
  what it runs.
- **Title row**: the top of the left card, the same in the desktop app and in a browser (ADR
  0005): the mark, which opens nothing, a thin vertical rule, and the project's icon and
  name opening the **project menu** (Project settings, in the desktop app Edit connection… or
  Change folder…, Show in Finder where the folder is on this machine, Copy path, in a browser Open in the desktop
  app), which opens no other project and closes none, an edited place opening the same project again
  (`apps/web/src/components/title-bar.tsx`, `apps/web/src/components/project-menu.tsx`).
- **Shell bridge**: the desktop shell's capabilities, one table the web's `Platform` is typed
  from (ADR 0005).
- **Failed load**: a panel whose content could not be read, said where the content would be in
  its empty state's form, with Try again (`PanelFailed` in `apps/web/src/components/panel.tsx`, ADR
  0023); never the red box, which is for what the person can read and fix (git's words, a file's
  problem).
- **Notice**: what the desktop app tells the editor it found missing on this machine, one line
  over it with Details opening the settings' section that says the rest, until dismissed or the
  editor loads again (`Platform.notices`, the desktop's `Notices`, ADR 0005): Node.js.
- **Node status**: the person's Node.js as the desktop app finds it on the login shell's `PATH`:
  ready, too old, failed (a `node` that did not say its version, with why) or missing
  (`NodeStatus`, `Platform.node.status`, `apps/desktop/src/node-check.ts`); Settings › About's
  Node.js row (ADR 0005).
- **App update**: a newer release of the desktop app, once there is something to do about it:
  a restart into the release it downloaded, or a download by hand where this copy cannot replace
  itself (`Platform.update`, the desktop's `Updater`, `updates.ts`;
  `apps/web/src/components/app-update.tsx`, ADR 0006). Its **release notes** are what comes before
  the release's install mark: the release's **highlights** (one to five, each a bold name and one
  sentence, from its section of `CHANGELOG.md`), how many more fixes and improvements it brings, and
  a link to all its changes on GitHub. Ultrapaint Dev's App update is `main` ahead of its checkout:
  the commits it lacks, pulled on a restart (`pull`), or why it cannot be (`manual`: changes not
  committed, another branch, commits of its own; ADR 0005).
- **Ultrapaint Dev**: the desktop app run from a checkout of Ultrapaint (`pnpm desktop:dev`, and on a
  Mac its own `Ultrapaint Dev.app`, which that command makes in the checkout), beside the release (ADR
  0005; `Edition` in `apps/desktop/src/edition.ts`). Its own name, data folder (first filled with
  the release's projects, none open) and Keychain entry; each local project runs the checkout's
  `ultrapaint --dev` and opens in the editor that serves, live; its App update pulls `main`, through
  its runner (`apps/desktop/scripts/dev.ts`), which builds what changed and starts it again (opened
  from the Dock, it has none and starts one); the blueprint under the
  tab strip and its icon tell it apart; it leaves the `ultrapaint` command to the release. The editor
  learns it from the bridge's `dev`. _Avoid_: dev mode (`ultrapaint --dev`), nightly, the dev
  build.
- **The person's folder**: what is the person's in every project, kept in a folder named
  `.ultrapaint` (their name, findings, chat preferences, custom agents), in the home folder
  unless moved (ADR 0004): the server's `ServerConfig.userDir`, placed by `--user-dir`
  (`ULTRAPAINT_USER_DIR`, the folder it is in); the desktop app keeps where it is (`Folders`,
  `folders.json`), passes it to every local server and moves it (`folders.moveUser`). Not a
  project's **state folder**, `<project>/.ultrapaint`, its chats, history and caches. The project
  info names both (`folders`); Settings › About shows them (`FoldersGroup`).
- **App's own editor**: the desktop app's copy of the editor, served under its scheme at
  `ultrapaint://app/`, which every project whose server runs the app's version opens in, talking
  to that server for data only (`apps/desktop/src/app-editor.ts`, the bridge's `editorServer`, ADR
  0005). A project's opening shows on it from the click, the page waiting to be told its server
  (`nextPage`, `waitsForServer`).
- **New projects' folder**: where the desktop app's start screen makes a new project,
  `~/Ultrapaint` unless the person changed it (ADR 0004; `Folders`, `folders.setNewProjects`,
  `newDesign.folderFor`).

## Server

- **Compiled code**: the server's own code as V8 compiled it, kept between two starts in
  `ultrapaint/compiled/<version>` of the system's per-user state folder (`systemStateFolder`), which
  no confined agent writes (`apps/server/src/entry.ts`, ADR 0001). A release's goes 30 days after its
  last start. Not a project's **state folder**.
- **Composition root**: what the server is made of, each service on the ones below it, in
  `apps/server/src/composition.ts`: the foundation, the open project's layer, the threads and the
  application layer. It is built with **adapters**, the seams that have a test's second one: the
  agents' launcher with its sandbox and the designs' changes. `ProjectTest` builds the same
  application in a test, a project open on a fixture; `ProjectRpc` asks it the editor's requests
  through an in-memory client; `callTool` calls an MCP tool's handler in-process.
- **Open project**: the services and scope of the project open now (`OpenProject`: `use`,
  `service`, `scope`), whoever asks for them.
- **Designs' changes**: every change to the designs, whoever made it (the journal, an agent, a
  checkout), sorted once by kind (a page, the canvases, a component, the design system, its
  tokens, the notes, a skill, the link to the code, the comments) and told once per content
  (`DesignFiles`); its adapters are a watch of the designs directory (looked for each second
  until a first change makes it, then what is in it told, and looked for again once removed), or what a test reports. The
  wire's `file.changed` is one output of it. A change is told with its **writer** (`Writer`): a
  thread's agent (a file the editor wrote for it, an MCP call it made), the editor's user, or
  nobody known (what the watcher sees).
- **Undo journal**: the project's steps back and forward (`services/edit.ts`), one for every editor
  open on it. It outlives the server: written to the state folder as `undo.json` when the server
  stops and taken from there when it starts, once (`apps/server/src/services/undo-journal.ts`,
  ADR 0005), so a **project at rest** opens with its steps.
- **Read under the journal**: what a step writes from a file, it reads inside the step, under the
  journal's lock (`tx.read`, `tx.readDocument` with a file's codec, `updateFile`), so an undo or
  another edit lands before it or after it and no module needs a lock of its own. Each file has
  one codec: `canvas-files`, `comments-file`, `document-file`, `implementation-files`,
  `component-files`, `design-system-files`. The layouts of `canvas.json` read and written last are
  kept by the open project, one per canvas and read-only (`CanvasFiles`).
- **A page's move**: a page renamed, moved to another canvas or taken out takes its followers
  with it in one step (`movePages`): its files, comments, frames, URL, the canvas's home, the
  links to it (in pages and app components' trees) and its link to the code.
- **Settings in force**: the settings the open project runs, which `ProjectManager` alone puts
  in force, whoever asks (a save, a session saved to a file, a file renamed or changed by someone
  else, detection at start): the project is opened, opened again when it runs other settings, or
  left as it is, by one rule. It tells the editor the project's info, the settings in force
  among it, whenever what the info is made of changes. The editor saves through
  `settings-actions`, which reads the project again.
- **ProjectPaths**: the service that resolves a path the project names
  (`apps/server/src/services/project-paths.ts`, ADR 0028): repository-relative, `name:path` in a
  code source outside the repository, or absolute, each kept inside the root it names. Its
  `codeRoots` are the code sources outside the repository on this computer.
  _Avoid_: RepoPaths.
- **Source**: where something of the project is kept (ADR 0028): a **storage provider** and a
  place in it.
  The project has three kinds. Its **designs** are a folder (`designsDir`, with `pagePngs`,
  `localPagePngs` and `pageBriefs`). Its
  **code sources** (`code`, contracts' `sources`) are folders of the repository, `.` the
  repository itself, each with its applications, the first the main one, and the folders of its
  components and its stylesheets, all from the code source's own folder; others are named
  folders outside it, a shared repository by its `remote` or a folder of the person's, written
  `name:path` in links. Its **references** are
  material agents read before they design, with what each is for. `code: []` is a project of
  designs only. Settings › Sources shows them, with the project file first.
  _Avoid_: data source, provider, integration.
- **Storage provider**: what keeps a source (ADR 0028), a reference's `storage` and *Storage* in
  Add source and **Move…**: today **Folder**, a folder of this computer; **GitHub**
  (`storage: "git"`), a repository or a folder of one; **S3-compatible** (`storage: "s3"`), a
  bucket or a folder of one, both read through a **copy reference**; and **MCP server**, a
  server agents call (an **MCP reference**). A code source outside
  the repository is kept by git instead, shown by its remote (*GitHub · acme/api*). Not the
  `Storage` service, which keeps the project's own state (`managed`, `file`, `ephemeral`).
  _Avoid_: backend, adapter, storage (alone).
- **MCP reference**: a reference that is an MCP server (ADR 0028, `storage: "mcp"`): a name, an
  address or a command, what it is for, and its keys (`secrets`). The person's own, or shared in
  the settings file; each chat is given the ones that are on.
  _Avoid_: integration, connector, tool server.
- **Copy reference**: a reference of a git repository or an S3-compatible bucket (ADR 0028,
  contracts' `CopyReference`), read by agents from a copy the editor keeps in the person's folder
  (`projects/<id>/references/`; `services/reference-copies.ts`), made when it is added, on
  **Refresh**, and again as a chat starts once it is an hour old. Its `copy` says when it was made
  and why the last try failed; it is told, never saved.
  _Avoid_: mirror, cache, sync (for the reference).
- **Secret reference**: where a key of an MCP reference or a bucket comes from (ADR 0028, contracts'
  `SecretRef`): `store`, the person's **secret store** (the keychain, or files of their folder
  where there is none; `secret-store`); `env`, a variable of the editor's environment; or
  `command`, a command that prints it. The settings file holds only the reference, and a shared
  server or bucket only `store` ones.
  _Avoid_: credential, token (for the reference), vault.
- **Key keeping**: where the person's secret store keeps their keys on this computer (ADR 0028,
  `settings.keyKeeping`): `keychain`, the computer's own through the tool `ServerConfig.keychain`
  names, or `file`, files of their folder, which are not encrypted. Add source and the key dialog
  say which.
  _Avoid_: vault, backend.
- **Reference gateway**: the editor's route agents reach an MCP reference at an address through
  (ADR 0028, `/mcp-gateway/<name>`, `services/mcp/reference-gateway.ts`): each session gets a
  token, and the gateway adds the person's keys to what it forwards, so the agent is never told a
  key. Not the relay of `ultrapaint mcp` (ADR 0003), which serves the editor's own tools.
  _Avoid_: proxy, relay (for this).
- **Your layer**: what is the person's alone for a project (ADR 0028), in their folder under the
  project's **id** (`projects/<id>/you.json`, mode 0600), never in the settings file a team
  shares: their references, their own code sources (`code`), the folder each shared code
  source is cloned in (`clones`, by remote) and the shared references they turned off (`off`). The settings on the wire carry them in
  `references` and `code`, and the server splits them out on save (`your-layer`). The id (`p_` and twelve letters and digits)
  is written into the settings file on its first save.
  _Avoid_: user config, local settings, personal overrides.
- **Project file**: the settings file and who gets the project from it (`settings.projectFile`,
  `project-file`): *Not saved yet*, *Not committed*, *Committed*, *Changes not committed*, or
  *This computer only* when it is outside any repository or ignored.
- **Clone** and **Locate…** (a code source): how a shared code source that is *Not on this
  computer* comes to be on it (ADR 0028, `code-sources`): Clone makes a clone of its remote in a
  folder the person picks; Locate… takes a clone they have, refused unless its remote is the
  same repository. Either is kept in their layer.
  _Avoid_: checkout, link, mount.
- **Move…** (the designs): the designs, their history and the settings file taken to another
  place (ADR 0028, `designs-move`): a folder in a repository (the file at its root), a folder
  anywhere else (the file beside `designs/`), or the person's own Ultrapaint folder. The old
  designs folder is kept; the project opens at the new place.
  _Avoid_: relocate, export, migrate.
