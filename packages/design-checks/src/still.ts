/**
 * What moves, held at its end (ADR 0017): the rules that a still frame holds a design's animations
 * with, and the functions that hold a build's before the check reads it, so both are read as they
 * stand, whenever they were caught. Like `record.ts`, each function is sent to the page as its
 * source: plain DOM code that reaches nothing outside itself.
 */

/**
 * The rules for a page whose styles are the editor's own: an animation takes no time and waits for
 * none, and nothing goes over into what it becomes. A build is held by `holdAnimationsInBrowser`
 * instead: a rule put in its page would lose to an `!important` one of its own, would not reach
 * `Element.animate`, and would leave a script waiting for the end of a transition that never ran.
 */
export const STILL_RULES = `transition: none !important;
  animation-duration: 0s !important;
  animation-delay: 0s !important;`;

/** The page's window, where `holdAnimationsInBrowser` keeps whose ends the page is not told of. */
interface HeldWindow {
  heldAnimations?: {
    readonly heard: WeakSet<Document | ShadowRoot>;
    readonly untold: WeakMap<EventTarget, string[]>;
  };
}

/**
 * Holds every animation and transition that runs in the page, and says how many of them the page
 * is told have ended, which it may go on from in its next frame.
 *
 * - One that is short is ended, as if its time had passed.
 * - One that is long is held where it ends, and the page is not told: a message that closes itself
 *   when its bar has run out stays. One that takes its element out of sight at its end, as a message
 *   that fades away, is held where that shows most. How long it is decides, not how much of it is
 *   left, so that it does not turn on when it was caught.
 * - One that never ends has no end to stand at: its element stands as it does without it. Where
 *   that is out of sight, it stands as it does when it shows most, and words that run through a box
 *   that cuts them where they begin at that box's edge. Those shown in one place in turn (the
 *   slides of a carousel) stand as they do when the first of them shows.
 * - One that goes with its element's way through the window stands as it does half way.
 * - A drawing with animations of its own (`<animate>`) stands where the last of them that ends has
 *   ended; where none does as it begins, or, if nothing of it shows then, when most does.
 *
 * One the page has paused, and one that goes with how far the page is scrolled, are left as they
 * stand.
 */
export const holdAnimationsInBrowser = (): number => {
  /** In milliseconds: what a page shows itself with takes less, a message that closes itself more. */
  const mostAnimating = 3000;
  const page = window as HeldWindow;
  page.heldAnimations ??= { heard: new WeakSet(), untold: new WeakMap() };
  const { heard, untold } = page.heldAnimations;

  /** The page, and the shadow trees in it that are open: each knows only its own animations. */
  const treesIn = (tree: Document | ShadowRoot): (Document | ShadowRoot)[] => [
    tree,
    ...[...tree.querySelectorAll("*")].flatMap(({ shadowRoot }) =>
      shadowRoot ? treesIn(shadowRoot) : []
    ),
  ];
  const trees = treesIn(document);

  /** What the page is told has ended: an animation of its styles by its name, or a property. */
  const nameOf = (animation: Animation) => {
    if (animation instanceof CSSAnimation) {
      return animation.animationName;
    }
    return animation instanceof CSSTransition
      ? animation.transitionProperty
      : undefined;
  };
  // The page's own listeners are not reached: this one hears of an end before them.
  const keepUntold = (event: Event) => {
    const names = event.target === null ? undefined : untold.get(event.target);
    const { animationName, propertyName, pseudoElement } =
      event as AnimationEvent & TransitionEvent;
    const at = names?.indexOf(
      `${animationName ?? propertyName}${pseudoElement}`
    );
    if (names && at !== undefined && at >= 0) {
      names.splice(at, 1);
      event.stopImmediatePropagation();
    }
  };
  const putAtEnd = (animation: Animation, effect: KeyframeEffect) => {
    animation.currentTime =
      animation.playbackRate < 0
        ? 0
        : Number(effect.getComputedTiming().endTime);
  };
  /** Holds an animation where it ends, and has the page not told of it. */
  const standAtEnd = (animation: Animation, effect: KeyframeEffect) => {
    const name = nameOf(animation);
    const { pseudoElement, target } = effect;
    if (target && name !== undefined) {
      const tree = target.getRootNode() as Document | ShadowRoot;
      if (!heard.has(tree)) {
        heard.add(tree);
        const from = tree === document ? window : tree;
        from.addEventListener("animationend", keepUntold, true);
        from.addEventListener("transitionend", keepUntold, true);
      }
      const names = untold.get(target) ?? [];
      names.push(`${name}${pseudoElement ?? ""}`);
      untold.set(target, names);
    }
    animation.pause();
    putAtEnd(animation, effect);
  };

  /** How much of an element shows, by what hides it where it stands: 0 for nothing. */
  const shownOf = ({ pseudoElement, target }: KeyframeEffect) => {
    if (!target) {
      return 0;
    }
    const { opacity, scale, transform, visibility } = getComputedStyle(
      target,
      pseudoElement
    );
    const { a, b, c, d } = new DOMMatrix(transform);
    const scales = scale === "none" ? [1] : scale.split(" ").map(Number);
    return visibility === "visible"
      ? Number(opacity) *
          Math.min(
            Math.hypot(a, b),
            Math.hypot(c, d),
            ...scales.slice(0, 2).map(Math.abs)
          )
      : 0;
  };

  /** How far what an element holds stands from where the box that cuts it begins: 0 for no such box. */
  const awayOf = (target: Element) => {
    const held = document.createRange();
    held.selectNodeContents(target);
    const own = held.getBoundingClientRect();
    let cutter = target.parentElement;
    while (cutter && getComputedStyle(cutter).overflowX === "visible") {
      cutter = cutter.parentElement;
    }
    const box = cutter?.getBoundingClientRect() ?? own;
    // What a box that scrolls does not show is further along, not out of sight.
    const { overflowX = "", overflowY = "" } = cutter
      ? getComputedStyle(cutter)
      : {};
    const cuts = ["hidden", "clip"];
    return {
      far: Math.hypot(own.left - box.left, own.top - box.top),
      isOut:
        own.width > 0 &&
        ((cuts.includes(overflowX) &&
          (own.right <= box.left || own.left >= box.right)) ||
          (cuts.includes(overflowY) &&
            (own.bottom <= box.top || own.top >= box.bottom))),
    };
  };
  /** When in a round of `duration` what runs through a box stands nearest to where that begins. */
  const nearestIn = (duration: number, farAt: (moment: number) => number) => {
    const steps = 60;
    let [nearest, least] = [0, Number.POSITIVE_INFINITY];
    for (let step = 0; step < steps; step += 1) {
      const far = farAt((step / steps) * duration);
      if (far < least) {
        [nearest, least] = [(step / steps) * duration, far];
      }
    }
    for (let by = duration / steps / 2; by > duration / 1e6; by /= 2) {
      for (const moment of [nearest - by, nearest + by]) {
        const far = moment < 0 ? least : farAt(moment);
        if (far < least) {
          [nearest, least] = [moment, far];
        }
      }
    }
    return nearest;
  };

  /** Whether two boxes share most of the smaller one. */
  const isOver = (a: DOMRect, b: DOMRect) => {
    const wide = Math.min(a.right, b.right) - Math.max(a.left, b.left);
    const high = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    return (
      wide > Math.min(a.width, b.width) / 2 &&
      high > Math.min(a.height, b.height) / 2
    );
  };

  /** How long a round of a drawing's animation is, in seconds: 0 for one without a duration. */
  const roundOf = (drawn: SVGAnimationElement) => {
    try {
      return drawn.getSimpleDuration();
    } catch {
      return 0;
    }
  };
  /** When it ends on the drawing's clock, in seconds: 0 for never. */
  const endOf = (drawn: SVGAnimationElement) => {
    const repeats = drawn.getAttribute("repeatCount") ?? "1";
    try {
      const end = drawn.getStartTime() + roundOf(drawn) * Number(repeats);
      return Number.isFinite(end) && !drawn.hasAttribute("repeatDur") ? end : 0;
    } catch {
      // One that does not begin by itself.
      return 0;
    }
  };

  /** The time at which an animation is at a moment of its round. */
  const timeOf = (
    { delay = 0, duration }: OptionalEffectTiming,
    moment: number
  ) => {
    const time = delay + moment;
    // One with a delay below 0 begins part-way; two rounds on, as every other one may go back.
    const rounds = 2 * Number(duration);
    return time < 0 ? time + Math.ceil(-time / rounds) * rounds : time;
  };

  /** An animation of an element, and its own timing. */
  interface Moving {
    readonly animation: Animation;
    readonly effect: KeyframeEffect;
    readonly timing: OptionalEffectTiming;
  }
  /** One that never ends, and when it began on the page's clock. */
  interface Endless extends Moving {
    readonly startedAt: number;
  }
  /** Has its element stand as it does without it: past the end of a round that leaves nothing. */
  const standWithout = ({ animation, effect }: Endless) => {
    effect.updateTiming({ fill: "none", iterations: 1 });
    putAtEnd(animation, effect);
  };

  const endless: Endless[] = [];
  const long: Moving[] = [];
  /** Holds one animation, and gives whether the page is told that it has ended. */
  const holdOne = (animation: Animation) => {
    const { currentTime, effect, playbackRate, startTime, timeline } =
      animation;
    if (timeline instanceof ViewTimeline) {
      if (
        animation.playState !== "paused" &&
        startTime instanceof CSSUnitValue
      ) {
        animation.pause();
        animation.currentTime = CSS.percent(50 - startTime.value);
      }
      return false;
    }
    if (
      animation.playState !== "running" ||
      timeline !== document.timeline ||
      playbackRate === 0 ||
      !(effect instanceof KeyframeEffect)
    ) {
      return false;
    }
    const end = Number(effect.getComputedTiming().endTime);
    if (end === Number.POSITIVE_INFINITY) {
      const timing = effect.getTiming() as OptionalEffectTiming;
      if (timing.duration === Number.POSITIVE_INFINITY) {
        // It stays where it begins.
        animation.pause();
        return false;
      }
      const startedAt =
        Number(timeline?.currentTime) - Number(currentTime) / playbackRate;
      const one = { animation, effect, startedAt, timing };
      standWithout(one);
      standAtEnd(animation, effect);
      endless.push(one);
      return false;
    }
    if (end / Math.abs(playbackRate) > mostAnimating) {
      standAtEnd(animation, effect);
      // Where a transition ends is what the element's own style says.
      if (!(animation instanceof CSSTransition)) {
        long.push({
          animation,
          effect,
          timing: effect.getTiming() as OptionalEffectTiming,
        });
      }
      return false;
    }
    animation.finish();
    return true;
  };
  let ended = 0;
  for (const animation of trees.flatMap((tree) => tree.getAnimations())) {
    ended += holdOne(animation) ? 1 : 0;
  }

  /** When in a round of its animation an element shows most: never for one that does not show. */
  const mostShownIn = (
    { animation, effect, timing }: Moving,
    shownBy = shownOf
  ) => {
    const { direction = "normal" } = timing;
    const duration = Number(timing.duration);
    const offsets = effect
      .getKeyframes()
      .map(({ computedOffset }) =>
        direction.endsWith("reverse") ? 1 - computedOffset : computedOffset
      )
      .toSorted((a, b) => a - b);
    let [most, at] = [0, Number.POSITIVE_INFINITY];
    for (const offset of offsets) {
      // At its very end the next round has begun.
      const moment = Math.min(offset * duration, duration - 0.01);
      animation.currentTime = timeOf(timing, moment);
      const shown = shownBy(effect);
      if (shown > most + 0.01) {
        [most, at] = [shown, moment];
      }
    }
    return at;
  };

  /** Whether an element stays in its place in the window while the page scrolls. */
  const isFixed = (target: Element | null): boolean =>
    target !== null &&
    (getComputedStyle(target).position === "fixed" ||
      isFixed(target.parentElement));
  /** How much of an element shows that may have gone where no scrolling reaches, or have shrunk to nothing. */
  const shownInReach = (effect: KeyframeEffect) => {
    const { bottom, height, left, right, top, width } =
      effect.target?.getBoundingClientRect() ?? new DOMRect();
    const isOut =
      width * height === 0 ||
      right <= 0 ||
      left >= innerWidth ||
      bottom + scrollY <= 0 ||
      (top >= innerHeight && isFixed(effect.target));
    return isOut ? 0 : shownOf(effect);
  };
  /** Has an element that its long animation takes out of sight stand where it shows most. */
  const keepShown = (one: Moving) => {
    if (shownInReach(one.effect) > 0) {
      return;
    }
    const moment = mostShownIn(one, shownInReach);
    if (Number.isFinite(moment)) {
      one.animation.currentTime = timeOf(one.timing, moment);
    } else {
      putAtEnd(one.animation, one.effect);
    }
  };
  for (const one of long) {
    keepShown(one);
  }

  // Those animated alike show at the same moment of it.
  const firstShown = new Map<string, number>();
  /** When in a round an element stands that is not read without its animation: never for the rest. */
  const standsAt = (one: Endless) => {
    const { animation, effect, timing } = one;
    const { pseudoElement, target } = effect;
    const duration = Number(timing.duration);
    if (shownOf(effect) > 0) {
      // A sheen that runs over a box holds nothing, and is out of sight where it stands.
      const isRunThrough =
        target !== null &&
        pseudoElement === null &&
        target.textContent?.trim() !== "" &&
        awayOf(target).isOut;
      if (!isRunThrough) {
        return Number.POSITIVE_INFINITY;
      }
      effect.updateTiming(timing);
      const farAt = (now: number) => {
        animation.currentTime = timeOf(timing, now);
        return awayOf(target).far;
      };
      const moment = nearestIn(duration, farAt);
      farAt(moment);
      // Words put out of sight for good (a loader's) do not run through anything.
      const { isOut } = awayOf(target);
      standWithout(one);
      return isOut ? Number.POSITIVE_INFINITY : moment;
    }
    const name = nameOf(animation);
    const kind = [name, duration, timing.direction].join();
    const known = name === undefined ? undefined : firstShown.get(kind);
    if (known !== undefined) {
      return known;
    }
    effect.updateTiming(timing);
    const moment = mostShownIn(one);
    // One that never shows may be in a part of the page that is hidden.
    if (Number.isFinite(moment)) {
      firstShown.set(kind, moment);
    }
    standWithout(one);
    return moment;
  };
  const inTurn = endless
    .map((one) => ({ ...one, moment: standsAt(one) }))
    .filter(({ moment }) => Number.isFinite(moment))
    .map((one) => ({
      ...one,
      at: one.startedAt + timeOf(one.timing, one.moment),
    }));
  // Those in one place are seen one after the other: they stand together at the first's moment.
  const placed: { readonly at: number; readonly box: DOMRect }[] = [];
  for (const one of inTurn.toSorted((a, b) => a.at - b.at)) {
    const { animation, effect, startedAt, timing } = one;
    effect.updateTiming(timing);
    animation.currentTime = one.at - startedAt;
    const box = effect.target?.getBoundingClientRect() ?? new DOMRect();
    const before = placed.find((other) => isOver(box, other.box));
    if (before) {
      animation.currentTime = before.at - startedAt;
    } else {
      placed.push({ at: one.at, box });
    }
  }

  /** The outermost drawing an animation of a drawing is in, whose clock it goes by. */
  const clockOf = (drawn: SVGAnimationElement) => {
    let clock = drawn.ownerSVGElement;
    while (clock?.ownerSVGElement) {
      clock = clock.ownerSVGElement;
    }
    return clock;
  };
  /** How much shows of what a drawing's animations move: 0 for nothing. */
  const drawnBy = (animations: readonly SVGAnimationElement[]) => {
    let shown = 0;
    for (const target of new Set(animations.map((one) => one.targetElement))) {
      if (target) {
        const { height, width } = target.getBoundingClientRect();
        shown += (width + height) * Number(getComputedStyle(target).opacity);
      }
    }
    return shown;
  };
  /** When on a drawing's clock the most shows of one whose animations never end. */
  const mostDrawnIn = (
    clock: SVGSVGElement,
    animations: readonly SVGAnimationElement[]
  ) => {
    const longest = Math.max(...animations.map(roundOf));
    const steps = 30;
    let [most, at] = [0, 0];
    for (let step = 0; step < steps; step += 1) {
      const moment = (step / steps) * longest;
      clock.setCurrentTime(moment);
      const shown = drawnBy(animations);
      if (shown > most + 0.01) {
        [most, at] = [shown, moment];
      }
    }
    return at;
  };
  const clocks = new Map<SVGSVGElement, SVGAnimationElement[]>();
  for (const drawn of trees.flatMap((tree) => [
    ...tree.querySelectorAll<SVGAnimationElement>(
      "animate, animateMotion, animateTransform, set"
    ),
  ])) {
    const clock = clockOf(drawn);
    if (clock && !clock.animationsPaused()) {
      clocks.set(clock, [...(clocks.get(clock) ?? []), drawn]);
    }
  }
  for (const [clock, animations] of clocks) {
    const end = Math.max(...animations.map(endOf));
    clock.pauseAnimations();
    clock.setCurrentTime(end);
    if (end === 0 && drawnBy(animations) === 0) {
      clock.setCurrentTime(mostDrawnIn(clock, animations));
    }
  }
  return ended;
};

/** What `animationsHeldInBrowser` holds the page with. */
export interface HoldAnimations {
  /** `holdAnimationsInBrowser`. */
  readonly hold: () => number;
  /** Waits until the page stops changing. */
  readonly settle: () => Promise<void>;
}

/**
 * Holds the page's animations, and those that begin where others have ended, until the page is not
 * told of an end any more. A page that changed then is given the time to come to rest.
 */
export const animationsHeldInBrowser = async ({
  hold,
  settle,
}: HoldAnimations) => {
  // For a page that begins one where another ends, for ever.
  const mostRounds = 30;
  const holdAll = async () => {
    let rounds = 0;
    while (rounds < mostRounds && hold() > 0) {
      rounds += 1;
      // biome-ignore lint/performance/noAwaitInLoops: the page is told of an end in its next frame.
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      );
    }
  };
  let isChanged = false;
  const changes = new MutationObserver(() => {
    isChanged = true;
  });
  changes.observe(document, {
    attributes: true,
    characterData: true,
    childList: true,
    subtree: true,
  });
  await holdAll();
  changes.disconnect();
  if (isChanged) {
    await settle();
    await holdAll();
  }
};
