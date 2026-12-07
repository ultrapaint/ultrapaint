# Motion

Whether a change moves, and when it does, the curve, duration, stagger and gating to write down
for it. Curves and durations are the design system's motion tokens, or the values below, used
exactly as written. A public page's file (`pages/`) gives its own recipes for that page's
entrances and reveals: there they are used as that file writes them, and the values below hold
for everything else.

## Writing it down

A static design shows the end state of each transition. Write each one as a line beside the
design: trigger · what moves · duration · curve ("Open · menu · opacity 0→1, scale(0.95)→1 ·
`200ms` · `cubic-bezier(0.23, 1, 0.32, 1)`"). In code it ships as written.

## Should it move

Motion is drawn when it tells the user something they would otherwise miss. How much a change
gets depends on how often the user sets it off:

| The change | Its motion |
| --- | --- |
| Once in a while: a first run, a first finished task, a public page's sections arriving | The most it gets: a stagger, a longer entrance |
| A surface the user opens (a menu, a dialog, a sheet, a toast) | The curves and durations below |
| A small state under the pointer (a hover, a tab, a list row) | A colour or opacity change, or none |
| Many times a minute: typing, a shortcut, the command menu, a selection moved with the keys | None |

Keyboard input shows its result on the next frame, a keyboard-moved selection included. The
content shows without waiting: no intro holds it back and no preloader runs unless a 3D scene must
load. Smooth-scroll libraries and scroll-linked motion only when the brief asks for them.

Each motion names its purpose: feedback, origin (where it came from or went), state, continuity
(content that would otherwise jump), explanation (onboarding and marketing only) or delight (a moment
that happens once only). Data the user is reading stays still, with no loop behind it.

## What moves

`height` is animated only for an accordion. A dialog grows from the centre, a sheet slides from
its edge, a toast from its corner. Content entering a public page rises from `translateY(16–24px)`
with opacity `0`, once, as it scrolls into view, never replaying on the way back up. Bigger moves
further and longer: small items `16px` in `400ms`, blocks `24px` in `500ms`, hero lines `40px` in
`800ms`. A hover names each property (`color`, `background-color`, `opacity`); `transform` only on
a card or a pressed button.

## Curves

| Situation | Curve |
| --- | --- |
| Entering or leaving, a sheet or drawer included | `cubic-bezier(0.23, 1, 0.32, 1)` |
| Moving or morphing on screen | `cubic-bezier(0.77, 0, 0.175, 1)` |
| Hover and colour | `ease` |
| Spinners, progress, marquees | `linear` |

The keywords are other curves: `ease-out` is `cubic-bezier(0, 0, 0.58, 1)`, `ease` is
`cubic-bezier(0.25, 0.1, 0.25, 1)`, `ease-in` `cubic-bezier(0.42, 0, 1, 1)`. An interface element
never enters on `ease-in`, which starts slowly just when the eye looks for it. A system that names one house curve uses it for every entrance and
hover.

## Durations

| Element | Duration |
| --- | --- |
| Press, hover, toggle in a product | `100–150ms` |
| Colour hover on a public page | `150–200ms` |
| Tooltip, small popover | `125–200ms` |
| Menu, select | `150–250ms` |
| Dialog, sheet | `200–300ms` |
| Content entering a public page on scroll | `500–800ms` |
| A spinner's turn | `1000ms`, `linear` |

Only content entering a public page passes `300ms`. Exits retrace the path they came in on and run
shorter: `150ms` where the entrance took `200–250ms`.

## Stagger and loops

- **Stagger** only on a moment that happens once (a scroll reveal is one): `80ms` between
  blocks, `20ms` between the words of a display headline, at most six steps, the last of them
  starting within `500ms` (the delays add up to it; each step then takes its own duration).
- **A marquee or ambient drift**: `linear`, `20000ms` or more per cycle, slow enough to read; on a
  public page only, one per screen, paused off screen. Loops side by side fall out of step by
  duration, not delay; a negative delay starts them mid-cycle on first paint.

## Transitions and springs

A change the user can set off again before it ends (a toggle, a toast, a hover) is written as a
CSS transition, so a second trigger reverses it from where it is. Keyframe animations are kept
for sequences that run once and for loaders. A drag or a gesture follows a spring; only
drag-to-dismiss bounces.

## Reduced and gated

Under `prefers-reduced-motion: reduce`, movement becomes a short opacity fade and what aids
comprehension stays; opacity-only fades may stay. Hover motion runs only under
`@media (hover: hover)`. Every state a motion shows is also visible without it, as a colour, an
icon or a label. Nothing flashes more than three times a second.

## Check

| You see | Fix |
| --- | --- |
| A designed transition with no line written for it | Trigger · what moves · duration · curve |
| `transition: all` | Name each property |
| `ease-out` written where the entering curve was meant | `cubic-bezier(0.23, 1, 0.32, 1)` |
| `width`, `height`, `top` or `left` animated | `transform`; `height` only for an accordion |
| An intro or preloader holding the content back | Show the content at once |
| A selection fill that fades as the keyboard moves it | Instant; a fade only on hover |
| A cascade whose last step starts after `500ms`, or a stagger in a product's daily screen | Shorter delays or fewer steps; none in a product's daily screen |
| A scroll reveal that replays on scrolling up | Once |
| Movement still running under reduced motion | An opacity fade |
| Hover motion on a touch device | Gate it on `(hover: hover)` |
