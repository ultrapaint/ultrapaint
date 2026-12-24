# The presentation clicks through routes, and Animations is where motion is designed

This area covers the two ways a design is played: the **presentation**, where a canvas's routes
are clicked through, and **Animations**, a place where each animation is tuned frame by frame on
its Stage. Motion is a node's field like any other, drawn by the editor itself and written as
Reanimated or Motion code that moves the same way.

## The presentation is the workspace where routes are clicked through

The workspace is `"presentation"` in code, commands (`workspace:presentation`) and links
(`?mode=presentation`); motion has a place of its own, Animations (below). Old names still read:
`?mode=prototype`, keys bound to `workspace:prototype` and `ultrapaint:prototype-device`. Nothing
on the wire or in a page file was named after either. The presentation plays the design's motion as it is pressed
through (below).

Its bar, at the bottom where the canvas has its tools, is one stop of Tab: the arrows go through the
history, the address (left from the ends of its text), the devices, the hotspots and Comment.

The browser's history is the presentation's, and the browser's own back and forward walk it
whichever way it leads. The bar's **Back**, and a design's `back` link, stay in the presentation:
they go through the routes it has shown, to the first and no further, since the entry before that
one may be another page than the editor. There the bar's Back is disabled, in its place, and a
`back` link leads nowhere. A Back that closed the presentation on its first route was rejected: one
button would do two things. How many steps there are is kept in the history itself, each entry the
presentation puts there saying one more than the entry behind it, so a reload and the browser's own
back and forward find it; the history's length counts other pages too, and cannot say it. Closed and
played again on the same route, the presentation goes on from there; another place reached on the
canvas in between is the first one of the next Play.

## A link is made in a field or on the canvas

While the Presentation tab is open, an element of a page selected alone has a **link handle** at its
right edge (`link-handle`). Dragged onto a page's frame, anywhere on it, it links the element to that
page; let go over nothing or over its own page, it writes nothing. From the keyboard, Enter on the
handle begins the link, the arrows go from page to page, Enter links and Escape cancels. Both write
what **Goes to** writes: the page's file, a draft being given its route first. The
handle is not offered where Goes to is not: on a page, beside the pages, and on a text whose words
link. It belongs to the Presentation tab because a line out of every element selected would be in
the way of designing it.

Which page an arrow goes to is ui-sdk's (`nearestInDirection`). Its whole connect joins elements
of the document near their middles, and a page off the screen has none.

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
shape as an entrance. Where a link leads and what a saved animation holds reach `runOf` as the
canvas's `RunLinks`, so the module stays pure.

## A page change is the link's, and a saved animation is a path through the pages

How the page changes when a link to a page of the canvas is followed is the linking node's
`pageChange`: a cut when left out, a `fade`, a `push` with a `direction` (the next page coming in
from the side opposite, `left` by default) or a `morph` of `pairs`, over a `transition` (an ease of
400 ms when left out). It sits on the link because a link is where a page changes, and it is the
same at every breakpoint. A link that is followed back or leaves the canvas has none. One pure
module turns it into the pose of the leaving and the coming page at any progress
(`page-change`, `changePoseAt`). In a run a page change is a segment of its own between the
leaving page's exit and the next page's entrance, a cut one of no length. The Presentation tab
sets it in **Page change**, for a link to a page only: Cut, Fade, Push or Morph.

## A morph moves what both pages share, matched by id, then by name and type

A **morph** moves each element both pages share from where it is on the page left to where it
lands on the next, while the page left fades out under the next page and what of the next page
is not shared fades in. The elements are matched in `page-change` (`morphPairsOf`), each in one
pair at most and the pages themselves in none: first the pairs the link's `pairs` sets, then an
element with the same id on both pages, then one whose name and type no other element of either
page has; an ambiguous name is matched by nothing, so that a wrong match is never guessed.
`pairs` maps an element of the page left to one of the next, or to `null` for none: null breaks
the match the editor would make, absent leaves the element to the matching. A pair of a page
left that is not there, or to an element the next page does not have, is ignored.

The morph's pose is pure too (`morphPoseAt`): from each pair's two boxes and looks measured at
rest, at any progress, the next page's element drawn from the old element's box to its own (moved
and scaled from its top left), its opacity, radius and fill blended between both, and the opacity
of the rest of the next page; an element inside another pair's is posed inside it, so its holder's
move is not drawn twice. The old element is hidden while its partner flies. It is seekable at any
progress, so going back plays it run back. The editor measures and draws it on the two frames of
a change drawn one over the other, each in a screen marked `data-change-screen`
(`apps/web/src/animations/morph.ts`, `playMorph`): a Stage's player and the presentation, through
the same run and `playRun` as every track, each element written through one keeper so that a track
and the morph leave it as it was. What of the next page is not shared fades by a `filter` of its
own, which a track never writes, and what holds a flying element fades only its fill; outside the
change both pages are drawn at rest.

The Presentation tab's **Morph** section, on an element of a page a morph link leaves, says what
it **morphs into** on the next page: Automatic (naming the match, or none), None, or an element of
that page picked by hand, a row per morph link of the page. It is set on the element that leaves
because that is the one a designer sees go wrong; it writes the link's `pairs`.

A **saved animation** is canvas.json's `animations`: an `id`, a `name`, a `start` page by its path
as a link names it (so moving or renaming the page carries it, as links are carried) and its
`presses`, each an element's id and `after`, the milliseconds after the part before it ends. It
plays the start page's entrance, then each press: the press's tracks and, where the element links
to a page, the page's exit, the page change and the next page's entrance. A press without a link
stays on its page. A saved animation keeps nothing the pages already say, so tuning a track tunes
every animation that plays it. Animations lists them above the canvas's own; new, rename, delete,
adding a press by selecting an element on the page last reached, removing one and moving one on
the timeline each write the whole list as one undo step (`canvas.setAnimations`). A saved
animation that moves nothing still plays its pages. A saved animation is its canvas's: moving its
start page to another canvas leaves it behind, as a link stays in its canvas (ADR 0011), and the
pages its later presses reach would stay behind anyway.

Its Stage puts a **player frame** first: a frame as large as the start page drawing each page as a
picture, posed as the run says at the timeline's time, so the path is watched as the app would
show it, its pages beside it as on any Stage. The player frame takes no selection. Its timeline has a
row per page change and a marker per press on the ruler, moved as a bar is for its `after`.

## The presentation plays what is pressed, from the same run

The presentation plays the tracks and page changes as a person meets them, drawn from
`animation-run` like a Stage: its run is built step by step (`stepRun`), each step played on from
the time it happens, and drawn by `playRun` and `inViewAt` on its own clock
(`apps/web/src/canvas/presentation-motion.ts`). Arriving at a page, whichever way, plays its
entrance. A press plays the tracks it sets off over what the page still plays, each element drawn by
what started last. Following an element's link to a page plays its press, then the leaving page's
exit, the link's page change and the next page's entrance, each from the end of the part before. A
link inside a line of text, a link a component draws and any other way of arriving cut, the next
page's entrance still played.

The editor goes to the next page at the press, not once the change has played: the URL and the
history say where the person is going, so a reload or a shared link lands there and back walks
from there, as an app's router commits before its exit and its transition play. The presentation
keeps drawing the page left until its exit is over, while the editor already holds the next one.

Going back over a change plays it in reverse: the presentation keeps the last change that led to
each page and the page it came from, so a `back` link or the browser's back from that page plays
it back, and forward to it again plays it forward; any other way back cuts. A page changing in by
a fade, a push or a morph is drawn in the presentation's change frame (`changeFrameOf`), a picture
that takes no input, posed with the page it leaves as the change has them; once the change is over
the presentation's own frame draws it and the change frame is put away. A cut needs no change
frame.

A press while the presentation is between two pages (the leaving page's exit, the change) ends
that at once, the next page shown as it is when its entrance ends, and does nothing else: what it
pressed was on the page left. Under reduced motion (`motionReduced`) every page is cut to and drawn
at rest, and nothing plays. Leaving the presentation stops what plays and puts every element back.
Saved animations are not played there: they are a Stage's, and the presentation follows what is
pressed.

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
library. The cost: motion that depends on gestures, hover, scroll or state is out of scope; a
track plays on its page entering, its page leaving or a press, and nothing else.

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
Stage's own (`stageCss`: each still node at 30% of its own opacity), never written into the
design, and stays selectable: each animation dims by its own tracks, so a press's Stage dims what
only the entrance moves, and a page where it moves nothing, a page a saved animation passes
through on its way, is drawn as it is, undimmed. Its frames carry what a page's frame carries: a
page's comment pins, and an element's variations opened beside its page where the Stage lays it
out, the frames in their way drawn aside as on the page canvas (ADR 0021); the comments of the
canvas itself, beside the pages, stay on the page canvas. Until the page canvas's layout is read
and no page of the Stage is laid out, it says its pages are loading rather than showing an empty
board. Its tools are select and pan. Its timeline is docked at the canvas's foot and plays the
animation, a press's from the press; Space plays and pauses it while the focus is in it, in place of
the pan (ADR 0024). A bar moves and resizes, and a press mark moves, by keyboard
too, announced, on ui-sdk's spans (`createSpans`): a drag goes to the ruler's marks, or anywhere
with Alt; the arrows go 10 ms, 100 with Shift and 1 with Alt; and each drag, and each key let go,
is one undo step. The marks, a span's limits and the keys are the timeline's own
(`apps/web/src/animations/timeline-spans.ts`): ui-sdk's step is also the shortest a span may be,
and its keys save each press. The URL names it (`?view=stage&item=<animation key>`), and Back to
canvas, Escape with nothing selected and the browser's history leave it as they leave a board.
Layers on a Stage lists the Stage's pages alone; **Show all layers** (`showAllLayers`) lists the
canvas's whole tree as on the page canvas, and each Stage opens without it. A layer of a page on
the Stage is selected there; one that is not (`offStage`) is shown on the page canvas, the Stage
left for it as Back to canvas leaves it, selected and brought into view (`reveal`).

Values are typed in number fields (`apps/web/src/components/number-field.tsx`), never range sliders,
as tuning needs exact values. Edits in the place change the design as anywhere else.

## The Code tab writes each track as a progress along its stops

Reanimated (`withTiming` stop to stop or `withSpring`, `withRepeat`, `interpolate`,
`interpolateColor`) or Motion (`animate` on a motion value, `useTransform`). Sizes, colours and
`at` ends are written as measured on the frame. Where several tracks hold one field, the code
reads the one whose progress left 0 last, a press's after the entrance's, so a mirrored play that
returns exactly to 0 hands its fields back to an earlier track, where the editor keeps them with
the one that started last. A field, a text's words or a count that only presses move is written as
designed until the first press, as the presentation draws it.
Where the presses of two elements move one field, the code writes the press that started last,
and where two leaving tracks move one field, the exit writes the one that started last, since
Motion's `exit` holds one curve per field; the editor plays both.

Each trigger is written as the app sets it off: entering plays as the screen does; a press's
tracks are a `play()` the pressed element's `onPress` (Reanimated) or `onClick` (Motion) calls,
named after it when several elements' presses move the element; leaving tracks are the element's
exit, Reanimated's `exiting` layout animation and Motion's `exit` inside `AnimatePresence`, each
field animated through its own stops on the track that holds it. An exit animates styles only, a
text's words left out of it; Reanimated's `exiting` leaves out a repeat's gap, and Motion's `exit`
a spring's stops, since it springs between two values only.

A page change is written beside the link: for the web as a View Transition
(`document.startViewTransition` with the change's type and the `::view-transition` keyframes over
the same curve), and for Reanimated as the next screen's `entering` and the leaving one's
`exiting` (`page-change-code`). A morph marks each shared element alike on both pages
(`data-morph`), which its CSS gives one `view-transition-name` during the morph alone, and gives it
Reanimated's `sharedTransitionTag` with a `SharedTransition` moving its box on the change's
transition; the screens fade as for a fade. The Code tab shows it on a node that has one.
