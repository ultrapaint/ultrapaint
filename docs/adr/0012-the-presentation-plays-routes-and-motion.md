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

Each track has a **trigger**, its `on`: left out, its page entering, so every track written before
triggers keeps playing as it did and nothing is converted; `"leave"`, its page being left; or
`{ press: <node id> }`, a press of an element of the same page, itself among them. Its `delay`
counts from its trigger. Hover, gestures and scroll-linked motion are not triggers: an agent writes
them as a note beside the page, and the briefing tells it that a press or a page leaving is a
track's `on` instead.

An **animation** is what plays as one, an item of the Animations place: a page's **entrance**
(`entrance:<page id>`), a **press** on a page (`press:<page id>#<node id>`), the tracks one
element's press sets off, played from the press, or a page's **exit** (`exit:<page id>`), its
leaving tracks, listed so they can be tuned on a Stage of their own (`animationKey`,
`animationsOfPage`). One module turns an animation into its **run**: design-document's
`animation-run` (`runOf`), its segments in order, each a page and the tracks one trigger sets off
there from a time of the run, and the pose of each element at any time of it (`segmentPoseAt`).
A run is built from the animation's parts (`partsOf`), each a trigger on a page; an animation has
one part, its own trigger on its page. The Stage, the timeline and the player draw from the run
and keep no timing of their own, so an animation that passes through several pages is the same
shape as an entrance.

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
`panel:animations`). Its panel lists the canvas's animations, for each page its entrance, each
press said by the element pressed ("Press Buy") and its exit, with their animated elements, since
most pages have none. On the page canvas the place plays one page's entrance: the page the
selection is in, or the page the editor is on. While that page has one, its timeline is docked at
the canvas's foot: the one place whose opening adds to the main area (ADR 0016); a page where
nothing moves as it enters has none. The Design tab sets a track's trigger in **Plays in**, said
as the list says its animation: Entrance, Exit, or Press and an element of the page, from a menu
of the page's elements.

Opening an item shows its **Stage** in the page canvas's place, a third surface (ADR 0016): the
real frames of the pages the animation passes through, in order and nothing else, laid out in a
row as large as on the page canvas. Each page is drawn in the page's own frame, so what is
selected and edited there is the page's and the Stage is never a copy that drifts; a page is
therefore on a Stage once. What the animation does not move is dimmed by a stylesheet of the
Stage's own (`stageCss`: each still node at a third of its own opacity), never written into the
design, and stays selectable: each animation dims by its own tracks, so a press's Stage dims what
only the entrance moves. Its tools are select and pan. Its timeline is docked at the canvas's
foot and plays the animation, a press's from the press. The URL names it (`?view=stage&item=<animation key>`), and Back to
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
reads the one whose progress left 0 last, a press's after the entrance's, so a mirrored play that
returns exactly to 0 hands its fields back to an earlier track, where the editor keeps them with
the one that started last.

Each trigger is written as the app sets it off: entering plays as the screen does; a press's
tracks are a `play()` the pressed element's `onPress` (Reanimated) or `onClick` (Motion) calls,
named after it when several elements' presses move the element; leaving tracks are the element's
exit, Reanimated's `exiting` layout animation and Motion's `exit` inside `AnimatePresence`, each
field animated through its own stops on the track that holds it. An exit animates styles only, a
text's words left out of it; Reanimated's `exiting` leaves out a repeat's gap, and Motion's `exit`
a spring's stops, since it springs between two values only.
