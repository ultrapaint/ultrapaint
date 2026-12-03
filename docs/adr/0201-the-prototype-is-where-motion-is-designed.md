# ADR 0201: The prototype is where motion is designed

Status: accepted, 2026-12-03. Amends 0185 (what opening a place does to the main area). Follows
0200 (the name freed), 0102 (the editor designed with the design skill) and 0179 (still frames).

## Context

The person designs apps whose screens move: a reward card springs in, a ring turns, a coin flies
from one element to another. They tune that motion frame by frame until it feels natural, then
build it in React Native with Reanimated and on the web. Until now Ultrapaint drew still pages
only. Tuning motion needs the real elements of the page (sized, styled and laid out as designed),
a clock that can be stopped on any frame, typed values rather than sliders, and code that moves
the same way once it is built. Agents need to read and write it the way they read and write
everything else on a page.

## Decision

- **An animation is a node's field.** `animation` (`packages/contracts/src/animation.ts`) says
  how an element moves into or out of its designed state when its page plays. `from` and `to`
  are its ends: `x` and `y` in pixels, `scale`, `rotate` in degrees and `opacity`, each its
  designed value where left out. `at` places an end at another element's centre, so A moves to
  B's place. `delay` is in ms from the page's start. `transition` is a **spring** (a `duration`
  in which it visibly arrives, and a `bounce` from 0 to 1), an **ease** (a `duration` and a
  cubic-bezier `curve`) or **instant**. Every transition field stays whatever the type, so
  switching type keeps both tunings. The field is set like any other: it is copied and undone
  with the node, read by `read_page` and set by `apply_operations`' `update`. It is the same at
  every breakpoint (`FIXED_FIELDS`).
- **A page's timeline is its animated nodes.** Each animated node is a **track**, ordered by
  when it starts (`tracksOf`), and elements are chained by their delays. Nothing else is stored:
  no timeline object, no keyframes.
- **One spring, three ways.** A spring's duration and bounce become stiffness, damping and mass
  through Motion's visual-duration formula (`springPhysics`). The same numbers are passed to
  Motion when it plays and written into the Reanimated (`withSpring`) and Motion code, so all
  three draw one curve. A test holds Motion's spring to Reanimated's own formulas. A bounce is
  never below 0: Reanimated draws any spring damped past critical as critically damped, so an
  overdamped one would move one way in the editor and another in the app.
  An ease is `withTiming` with `Easing.bezier`, or Motion's `ease`; a delay is `withDelay`, or
  Motion's `delay`.
- **The Prototype place.** It is a rail item after Design system (`leftTab` `"prototype"`),
  whose panel lists the page's tracks, each from when it starts to when it arrives. While it is
  open on the page canvas, a **timeline** is docked at the canvas's foot under the toolbar. This
  amends 0185's "opening a place never changes the main area": this one place adds to the main
  area and takes nothing away from it. The timeline holds:
  - play, pause, a frame back or forward (←/→, Shift for 100 ms), the start and the end, a speed
    of 0.1×, 0.25×, 0.5× or 1×, and loop;
  - one row per track. Dragging a bar's body sets its delay and dragging its end sets its
    duration, snapped to 10 ms and undoable. A spring's settling after its duration is drawn as a
    faint tail;
  - **solo** on a row, which loops that element's stretch alone.
- **One clock.** The place's clock (`state/prototype.ts`) is a time in ms. Playing advances it
  by the time played times the speed, and a scrub or a step sets it. The page's tracks are one
  Motion sequence on the frame's own elements, kept paused, and its time is set from the clock.
  A paused frame is therefore exactly the frame played through. Motion is loaded the first time a
  page is played: with the place shut, the editor loads none of it and runs no frame loop.
- **Edits in the place change the design.** The canvas and the Design tab change the page as
  everywhere, the rest state the animation ends in. An animation is changed in the Design tab's
  **Animation** section, shown for one element when it has an animation or the place is open.
  It holds the type, the duration, the bounce, or the curve (presets ease in, ease out, ease
  in-out, linear and emphasized; an editor with draggable handles; the four numbers typed), then
  the delay and both ends, each `at` another element or its own place.
- **Precise inputs.** The section's values are **number fields** (`components/number-field.tsx`):
  typed, scrubbed by dragging the label, ↑/↓ by a step, Shift by ten steps, Alt by the fine step.
  There are no range sliders.
- **Code.** The Code tab writes the selected node's animation under its JSX as Reanimated or
  Motion code, with a copy button. An `at` end is written as the offset measured on the frame:
  as the playing frame measured it with every element in place, or on the frame at rest.
- **Agents.** The schema's descriptions are the format agents read
  (`get_document_format`, the page schema without the server). The agents' ways say in one
  sentence that a node's animation is set as any field. The design skill says nothing of it: it
  speaks only the web's terms, and the skill's terms in the editor (`skillTerms`) translate them:
  a transition the page plays as it shows (an entrance, a reward, steps chained by delay) is the
  moving node's animation, so a design made with the skill opens in this place ready to tune; one
  an action triggers (a hover, a menu opening) stays a line of text beside the page.

## Consequences

- An animation plays on the canvas the editor draws, not in the app's own code: motion that
  depends on gestures, scroll or state is out of scope until a later decision.
- Still frames (0179) stop CSS animations, not this place's, which Motion draws as styles.
- `rotate` and `scale` are about the element's centre on the web and in React Native alike.
  Neither the format nor the code export has an origin.
- The Presentation does not play animations yet.
