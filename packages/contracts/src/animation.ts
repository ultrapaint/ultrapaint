/**
 * An element's animation (ADR 0012): how it moves into or out of its designed state when its
 * trigger sets it off: its page entering, its page leaving, or an element of its page pressed.
 * Data in the page's document, on the node it moves, so it is copied, undone and read by agents as
 * any field is. A node holds one animation or several, each a track, ordered by when each starts.
 */
import { Schema } from "effect";
import { NonEmptyString } from "./base.ts";

/** A colour an animation passes through: a colour token or a CSS colour. */
const AnimatedColor = (what: string) =>
  Schema.String.annotate({
    description: `${what}: a colour token ("$color-accent") or a CSS colour ("#ff5a1f"); left out, as designed.`,
  });

const poseFields = {
  at: Schema.optional(
    Schema.String.annotate({
      description:
        "The id of another node of the page whose place this end is at: the element moves to it (or from it). x and y add to it.",
    })
  ),
  borderColor: Schema.optional(AnimatedColor("Its border's colour")),
  color: Schema.optional(AnimatedColor("A text's colour")),
  count: Schema.optional(
    Schema.Number.annotate({
      description:
        'The number a text shows in place of the first number in its text, written as that one is written (its separators and decimals): from {"count": 0} up to "1,280 pts".',
    })
  ),
  fill: Schema.optional(AnimatedColor("Its fill")),
  height: Schema.optional(
    Schema.Number.check(Schema.isGreaterThanOrEqualTo(0)).annotate({
      description:
        "Its height in pixels; left out, as designed. What follows it in the layout moves with it.",
    })
  ),
  opacity: Schema.optional(
    Schema.Number.check(Schema.isBetween({ maximum: 1, minimum: 0 }))
  ),
  radius: Schema.optional(
    Schema.Number.check(Schema.isGreaterThanOrEqualTo(0)).annotate({
      description: "Its corner radius in pixels; left out, as designed.",
    })
  ),
  rotate: Schema.optional(
    Schema.Number.annotate({
      description:
        "Degrees, clockwise, about its origin; left out, its designed rotate.",
    })
  ),
  rotateX: Schema.optional(
    Schema.Number.annotate({
      description:
        "Degrees it is turned about its horizontal axis in 3D, its top going away: a card flipping up. Seen through the animation's perspective.",
    })
  ),
  rotateY: Schema.optional(
    Schema.Number.annotate({
      description:
        "Degrees it is turned about its vertical axis in 3D, its right side going away: a card flipping over.",
    })
  ),
  scale: Schema.optional(
    Schema.Number.check(Schema.isGreaterThanOrEqualTo(0)).annotate({
      description:
        "1 is its own size; left out, its designed scale. About its origin.",
    })
  ),
  scaleX: Schema.optional(
    Schema.Number.check(Schema.isGreaterThanOrEqualTo(0)).annotate({
      description:
        "Times its scale across, for a squash or a stretch: 1.2 is a fifth wider.",
    })
  ),
  scaleY: Schema.optional(
    Schema.Number.check(Schema.isGreaterThanOrEqualTo(0)).annotate({
      description: "Times its scale down: 0.8 is a fifth shorter.",
    })
  ),
  text: Schema.optional(
    Schema.String.annotate({
      description:
        "The words a text shows from here on, in place of its own: switched, not blended.",
    })
  ),
  width: Schema.optional(
    Schema.Number.check(Schema.isGreaterThanOrEqualTo(0)).annotate({
      description:
        "Its width in pixels; left out, as designed. What follows it in the layout moves with it.",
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
};

/**
 * One end of an animation: how the element is drawn there. A field left out is the designed one,
 * and an animation moves only the fields one of its ends or stops sets.
 */
export const AnimationPose = Schema.Struct(poseFields);

/** A stop an animation passes through between its ends, at a time of its play. */
export const AnimationStop = Schema.Struct({
  ...poseFields,
  time: Schema.optional(
    Schema.Number.check(Schema.isBetween({ maximum: 1, minimum: 0 })).annotate({
      description:
        "When it is reached, 0 to 1 of the play; left out, the stops are spread evenly between their neighbours.",
    })
  ),
});

/** How an animation plays again. */
export const AnimationRepeat = Schema.Struct({
  count: Schema.optional(
    Schema.Number.check(
      Schema.isInt(),
      Schema.isGreaterThanOrEqualTo(1)
    ).annotate({
      description:
        "How many times it plays in all, the first play included; left out, it plays for ever.",
    })
  ),
  gap: Schema.optional(
    Schema.Number.check(Schema.isGreaterThanOrEqualTo(0)).annotate({
      description: "Milliseconds it waits after each play.",
    })
  ),
  mirror: Schema.optional(
    Schema.Boolean.annotate({
      description:
        "Every other play runs back, from `to` through its stops to `from`, on the same curve: a pulse, a swing.",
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

/**
 * What sets a track off, besides its page entering: its page leaving, or a press of an element of
 * the same page. The same at every breakpoint, as the rest of the animation is.
 */
export const AnimationTrigger = Schema.Union([
  Schema.Literal("leave"),
  Schema.Struct({
    press: NonEmptyString.annotate({
      description:
        "The id of the element of the same page whose press plays it: a toast, a menu, a pressed state.",
    }),
  }),
]).annotate({
  description:
    'What plays it: left out, its page entering; "leave", its page being left, before the next page shows; {"press": "<id>"}, a press of that element of the page.',
});

export const Animation = Schema.Struct({
  delay: Schema.optional(
    Schema.Number.check(Schema.isGreaterThanOrEqualTo(0)).annotate({
      description: "Milliseconds after its trigger (`on`).",
    })
  ),
  from: Schema.optional(AnimationPose),
  on: Schema.optional(AnimationTrigger),
  perspective: Schema.optional(
    Schema.Number.check(Schema.isGreaterThan(0)).annotate({
      description:
        "How far the eye is, in pixels, for rotateX and rotateY: 400 is deep, 1200 flat; 800 when left out.",
    })
  ),
  repeat: Schema.optional(AnimationRepeat),
  to: Schema.optional(AnimationPose),
  transition: Transition,
  via: Schema.optional(
    Schema.Array(AnimationStop).annotate({
      description:
        'Stops between `from` and `to`, in order: {"via": [{"rotate": -8, "time": 0.2}, {"rotate": 8, "time": 0.6}]}. An ease eases between each two; a spring passes through them on its way.',
    })
  ),
});

/**
 * A node's animation: one, or several moving the same element each on its own transition and
 * delay. Where two move the same field, the one that started last holds it.
 */
export const Animations = Schema.Union([
  Animation,
  Schema.Array(Animation).check(Schema.isMinLength(1)),
]).annotate({
  description:
    'How the element moves when its trigger sets it off (`on`: its page entering when left out, "leave", or {"press": "<id>"}), its delay counted from it, from `from` to `to`, each its designed state where left out: {"from": {"y": 24, "opacity": 0}, "transition": {"type": "spring", "duration": 500, "bounce": 0.2}, "delay": 120}. Chain elements by their delays. A list moves one element on several transitions at once (opacity on an ease while it springs up, x and y on two curves for an arc) or one after another; where two move the same field, the one that started last holds it.',
});

/** How one page becomes the next when a link is followed (ADR 0012). */
export const PageChangeStyle = Schema.Literals([
  "cut",
  "fade",
  "push",
  "morph",
]);
export type PageChangeStyle = typeof PageChangeStyle.Type;

/** Which way a push moves the pages: the new page comes in moving that way. */
export const PushDirection = Schema.Literals(["left", "right", "up", "down"]);
export type PushDirection = typeof PushDirection.Type;

/**
 * How the page changes when the node's link to another page of the canvas is followed: kept on the
 * node beside its `link`, the same at every breakpoint. Ignored on a node that leads to no page.
 */
export const PageChange = Schema.Struct({
  direction: Schema.optional(
    PushDirection.annotate({
      description:
        'A push\'s way: "left" (the default) moves the new page in from the right, pushing the old one out to the left, as going forward; "right" as going back; "up" and "down" from below and from above.',
    })
  ),
  pairs: Schema.optional(
    Schema.Record(Schema.String, Schema.NullOr(Schema.String)).annotate({
      description:
        'A morph\'s pairs, each the id of an element of this page to the id of the element of the next page it becomes, or null for none: {"card": "hero", "badge": null}. They win over the matching, which pairs the elements of both pages with the same id, or else with a name and type no other element of either page has.',
    })
  ),
  style: PageChangeStyle.annotate({
    description:
      '"cut": the next page shows at once; "fade": it fades in over the old one; "push": it slides in, pushing the old one out (`direction`); "morph": the elements both pages share move from where they were to where they land, the rest fading.',
  }),
  transition: Schema.optional(
    Transition.annotate({
      description:
        "How the change moves, as a track's transition: a spring, an ease or an instant. An ease of 400 ms when left out; a cut takes none.",
    })
  ),
}).annotate({
  description:
    'How the page changes when this node\'s link to a page of the canvas is followed, after the leaving page\'s exit tracks and before the next page\'s entrance: {"style": "push", "direction": "left", "transition": {"type": "spring", "duration": 450, "bounce": 0}}. Left out, a cut. Only on a node whose `link` names a page.',
});
export type PageChange = typeof PageChange.Type;

export type AnimationPose = typeof AnimationPose.Type;
export type Bezier = typeof Bezier.Type;
export type Transition = typeof Transition.Type;
export type Animation = typeof Animation.Type;
export type AnimationTrigger = typeof AnimationTrigger.Type;
export type AnimationStop = typeof AnimationStop.Type;
export type AnimationRepeat = typeof AnimationRepeat.Type;
export type Animations = typeof Animations.Type;
