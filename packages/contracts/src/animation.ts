/**
 * An element's animation (ADR 0201): how it moves into or out of its designed state when its page
 * plays. Data in the page's document, on the node it moves, so it is copied, undone and read by
 * agents as any field is. The page's timeline is every animated node of it, by when each starts.
 */
import { Schema } from "effect";

/**
 * One end of an animation: how the element is drawn there, against its designed state. A field
 * left out is the designed one.
 */
export const AnimationPose = Schema.Struct({
  at: Schema.optional(
    Schema.String.annotate({
      description:
        "The id of another node of the page whose place this end is at: the element moves to it (or from it). x and y add to it.",
    })
  ),
  opacity: Schema.optional(
    Schema.Number.check(Schema.isBetween({ maximum: 1, minimum: 0 }))
  ),
  rotate: Schema.optional(
    Schema.Number.annotate({ description: "Degrees, clockwise." })
  ),
  scale: Schema.optional(
    Schema.Number.check(Schema.isGreaterThanOrEqualTo(0)).annotate({
      description: "1 is the designed size.",
    })
  ),
  x: Schema.optional(
    Schema.Number.annotate({
      description: "Pixels right of where it is designed.",
    })
  ),
  y: Schema.optional(
    Schema.Number.annotate({
      description: "Pixels below where it is designed.",
    })
  ),
});

/** A cubic Bézier easing as CSS `cubic-bezier()` and Reanimated's `Easing.bezier` take it. */
export const Bezier = Schema.Tuple([
  Schema.Number.check(Schema.isBetween({ maximum: 1, minimum: 0 })),
  Schema.Number,
  Schema.Number.check(Schema.isBetween({ maximum: 1, minimum: 0 })),
  Schema.Number,
]);

export const TransitionType = Schema.Literals(["spring", "ease", "instant"]);
export type TransitionType = typeof TransitionType.Type;

/**
 * How it moves from one end to the other. Every field stays whatever the type, so a switch from
 * spring to ease and back keeps both tunings.
 */
export const Transition = Schema.Struct({
  bounce: Schema.optional(
    Schema.Number.check(Schema.isBetween({ maximum: 1, minimum: 0 })).annotate({
      description:
        "A spring's overshoot, 0 to 1: 0 arrives without passing its end, 0.3 is lively.",
    })
  ),
  curve: Schema.optional(
    Bezier.annotate({
      description:
        "An ease's cubic-bezier, [x1, y1, x2, y2]: [0.22, 1, 0.36, 1] eases out.",
    })
  ),
  duration: Schema.optional(
    Schema.Number.check(Schema.isGreaterThanOrEqualTo(0)).annotate({
      description:
        "Milliseconds: an ease's length, or the time a spring takes to visibly arrive.",
    })
  ),
  type: TransitionType,
});

export const Animation = Schema.Struct({
  delay: Schema.optional(
    Schema.Number.check(Schema.isGreaterThanOrEqualTo(0)).annotate({
      description: "Milliseconds after the page starts playing.",
    })
  ),
  from: Schema.optional(AnimationPose),
  to: Schema.optional(AnimationPose),
  transition: Transition,
}).annotate({
  description:
    'How the element moves when its page plays, from `from` to `to`, each its designed state where left out: {"from": {"y": 24, "opacity": 0}, "transition": {"type": "spring", "duration": 500, "bounce": 0.2}, "delay": 120}. Chain elements by their delays.',
});

export type AnimationPose = typeof AnimationPose.Type;
export type Bezier = typeof Bezier.Type;
export type Transition = typeof Transition.Type;
export type Animation = typeof Animation.Type;
