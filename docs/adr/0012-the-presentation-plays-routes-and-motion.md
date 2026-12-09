# The presentation clicks through routes, and the prototype is where motion is designed

This area covers the two ways a design is played: the **presentation**, where a canvas's routes
are clicked through, and the **prototype**, a place where an element's animations are tuned frame
by frame. Motion is a node's field like any other, drawn by the editor itself and written as
Reanimated or Motion code that moves the same way.

## The presentation is the workspace where routes are clicked through

The workspace is `"presentation"` in code, commands (`workspace:presentation`) and links
(`?mode=presentation`), freeing "prototype" for motion. Old names still read: `?mode=prototype`,
keys bound to `workspace:prototype` and `ultrapaint:prototype-device`. Nothing on the wire or in a
page file was named after either. The presentation does not play animations.

## An animation is a node's field, and a page's timeline is its animated nodes

`animation` (`packages/contracts/src/animation.ts`) is one animation or a list (`animationsOf`
reads both), each a **track** with `from`, `to` and stops (`via`, each at a `time` from 0 to 1),
a `delay`, a `transition` (spring, ease or instant) and a `repeat` (`count`, `gap`, `mirror`).
What an end or stop sets is what moves: offsets and `at` (another element's centre), scale,
rotation (2D, and 3D through a `perspective`), opacity, size, radius, colours, a text's `count`
and its words. Where two tracks move one field, the one that started last holds it. It is read and
written as any field, the same at every breakpoint (`FIXED_FIELDS`). No timeline
or keyframe object is stored: the timeline is the tracks, ordered by start (`tracksOf`). Agents
read it from the schema's descriptions; the design skill speaks the web's terms and `skillTerms`
translates them.

## One spring draws the same curve in the editor, Reanimated and Motion

A spring is a visible `duration` and a `bounce` from 0 to 1, turned into stiffness, damping and
mass by one formula (`springPhysics`) used by the editor and written into the code; a test holds
it to Reanimated's own. A bounce is never below 0, since Reanimated draws an overdamped spring as
critically damped. Colours blend with a gamma of 2.2, as Reanimated does.

## The editor draws any time itself, as inline styles

The player resolves each element's animations once against how the frame draws it at rest
(`resolveAnimation`), then draws any time without the frames before it (`poseAt`,
`animation-pose`) as inline styles. A paused frame is exactly the frame played through, and the
canvas, which measures elements when their attributes change, sees where a moving element is.
Stopping puts each style back unless the canvas wrote it meanwhile. The editor loads no animation
library. The cost: motion that depends on gestures, scroll or state is out of scope, and so are
several timelines on one page.

## The Prototype place adds a timeline to the main area

The prototype is a rail place (`leftTab` `"prototype"`). Its panel lists every page of the canvas
that moves, with its animated elements, since most pages have none. The place plays one page: the
one the selection is in, or the page the editor is on. While that page moves, its timeline is
docked at the canvas's foot: the one place whose opening adds to the main area (ADR 0016); a
page where nothing moves has none. Values are typed in number fields (`number-field.tsx`), never
range sliders, as tuning needs exact values. Edits in the place change the design as anywhere
else.

## The Code tab writes each animation as a progress along its stops

Reanimated (`withTiming` stop to stop or `withSpring`, `withRepeat`, `interpolate`,
`interpolateColor`) or Motion (`animate` on a motion value, `useTransform`). Sizes, colours and
`at` ends are written as measured on the frame. Where several animations hold one field, the code
reads the one whose progress left 0 last, so a mirrored play that returns exactly to 0 hands its
fields back to an earlier animation, where the editor keeps them with the one that started last.
