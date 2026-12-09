# The presentation clicks through routes, and Animations is where motion is designed

This area covers the two ways a design is played: the **presentation**, where a canvas's routes
are clicked through, and **Animations**, a place where each animation is tuned frame by frame on
its Stage. Motion is a node's field like any other, drawn by the editor itself and written as
Reanimated or Motion code that moves the same way.

## The presentation is the workspace where routes are clicked through

The workspace is `"presentation"` in code, commands (`workspace:presentation`) and links
(`?mode=presentation`), freeing "prototype" for motion. Old names still read: `?mode=prototype`,
keys bound to `workspace:prototype` and `ultrapaint:prototype-device`. Nothing on the wire or in a
page file was named after either. The presentation does not play animations.

## A track is a node's field, and an animation is what plays as one

A node's `animation` field (`packages/contracts/src/animation.ts`) is one **track** or a list
(`animationsOf` reads both), each with `from`, `to` and stops (`via`, each at a `time` from 0 to 1),
a `delay`, a `transition` (spring, ease or instant) and a `repeat` (`count`, `gap`, `mirror`).
What an end or stop sets is what moves: offsets and `at` (another element's centre), scale,
rotation (2D, and 3D through a `perspective`), opacity, size, radius, colours, a text's `count`
and its words. Where two tracks move one field, the one that started last holds it. It is read and
written as any field, the same at every breakpoint (`FIXED_FIELDS`). No timeline
or keyframe object is stored: the timeline is the tracks, ordered by start (`tracksOf`). Agents
read it from the schema's descriptions; the design skill speaks the web's terms and `skillTerms`
translates them.

An **animation** is what plays as one, an item of the Animations place; for now a page's
**entrance**, its tracks played as the page starts, named `entrance:<page id>` (`animationKey`).
One module turns an animation into its **run**: design-document's `animation-run` (`runOf`), its
segments in order, each a page and the tracks that play there from a time of the run, and the
pose of each element at any time of it (`segmentPoseAt`). The Stage, the timeline and the player
draw from the run and keep no timing of their own, so an animation that passes through several
pages is the same shape as an entrance.

## One spring draws the same curve in the editor, Reanimated and Motion

A spring is a visible `duration` and a `bounce` from 0 to 1, turned into stiffness, damping and
mass by one formula (`springPhysics`) used by the editor and written into the code; a test holds
it to Reanimated's own. A bounce is never below 0, since Reanimated draws an overdamped spring as
critically damped. Colours blend with a gamma of 2.2, as Reanimated does.

## The editor draws any time itself, as inline styles

The player resolves each element's tracks once against how the frame draws it at rest
(`resolveAnimation`), then draws any time without the frames before it (`poseAt`,
`animation-pose`) as inline styles, each segment of a run on the frame its page is drawn in
(`playRun`). A paused frame is exactly the frame played through, and the
canvas, which measures elements when their attributes change, sees where a moving element is.
Stopping puts each style back unless the canvas wrote it meanwhile. The editor loads no animation
library. The cost: motion that depends on gestures, scroll or state is out of scope, and so are
several timelines on one page.

## The Animations place opens each animation on its Stage

Animations is a rail place (`leftTab` `"animations"`; keys bound to `panel:prototype` read as
`panel:animations`). Its panel lists the canvas's animations, each page that moves as its
entrance, with its animated elements, since most pages have none. On the page canvas the place
plays one page: the one the selection is in, or the page the editor is on. While that page moves,
its timeline is docked at the canvas's foot: the one place whose opening adds to the main area
(ADR 0016); a page where nothing moves has none.

Opening an item shows its **Stage** in the page canvas's place, a third surface (ADR 0016): the
real frames of the pages the animation passes through, in order and nothing else, laid out in a
row as large as on the page canvas. Each page is drawn in the page's own frame, so what is
selected and edited there is the page's and the Stage is never a copy that drifts; a page is
therefore on a Stage once. What the animation does not move is dimmed by a stylesheet of the
Stage's own (`stageCss`: each still node at a third of its own opacity), never written into the
design, and stays selectable. Its tools are select and pan. Its timeline is docked at the canvas's
foot and plays the animation. The URL names it (`?view=stage&item=<animation key>`), and Back to
canvas, Escape with nothing selected and the browser's history leave it as they leave a board.
Layers on a Stage lists the Stage's pages alone; **Show all layers** (`showAllLayers`) lists the
canvas's whole tree as on the page canvas, and each Stage opens without it. A layer of a page on
the Stage is selected there; one that is not (`offStage`) is shown on the page canvas, the Stage
left for it as Back to canvas leaves it, selected and brought into view (`reveal`).

Values are typed in number fields (`number-field.tsx`), never range sliders, as tuning needs exact
values. Edits in the place change the design as anywhere else.

## The Code tab writes each track as a progress along its stops

Reanimated (`withTiming` stop to stop or `withSpring`, `withRepeat`, `interpolate`,
`interpolateColor`) or Motion (`animate` on a motion value, `useTransform`). Sizes, colours and
`at` ends are written as measured on the frame. Where several tracks hold one field, the code
reads the one whose progress left 0 last, so a mirrored play that returns exactly to 0 hands its
fields back to an earlier track, where the editor keeps them with the one that started last.
