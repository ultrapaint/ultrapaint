/**
 * The elements of a build that hide again when they leave the window (ADR 0017). A page shows such
 * an element when one of its `IntersectionObserver`s tells it that the element is in the window, and
 * hides it when told that it left. Once the page was scrolled through and is back where it opened, it
 * is told once more of each that hid so, as it was in the window, and the rest stands as it does
 * there.
 * Like `record.ts`, each function is sent to the page as its source: plain DOM code that reaches
 * nothing outside itself.
 */

/** The page's window, where `hearObserversInBrowser` keeps what the other functions here call. */
interface ObserversWindow {
  hiddenAgain?: {
    readonly show: () => Promise<boolean>;
    /** Gives what ends it. */
    readonly watch: () => () => void;
  };
}

/**
 * Hears what the page's observers of the window tell it, from before the page's own scripts run.
 * The page is told all of it, as it comes: an observer is the browser's own, and only the function
 * it calls is called through this one.
 */
export const hearObserversInBrowser = () => {
  const { document, IntersectionObserver: Native } = window;

  /** How much an element shows, by what can hide it or take it out of its place. */
  interface Sight {
    readonly isVisible: boolean;
    /** How far each of `MOVES` takes it from how it is without it. */
    readonly moved: Readonly<Record<(typeof MOVES)[number], number>>;
    readonly opacity: number;
    /** Its box in CSS pixels, 0 for what has none: a bar of a chart may grow as it is seen. */
    readonly size: readonly [width: number, height: number];
  }
  /** The sight of what is around an element, of the element and of what is in it, in that order. */
  type Sights = readonly Sight[];
  /** One observer's function, and what it was told of each element. */
  interface Hearing {
    /**
     * What it was told when most of the element was in the window. Observers of the same options
     * share it: a page may make its observer anew each time it is told, and the one it has at last
     * was told only that the element left. One of other options may be told of more of the element
     * than this one ever is.
     */
    readonly inWindow: Map<Element, IntersectionObserverEntry>;
    readonly last: Map<Element, IntersectionObserverEntry>;
    readonly tell: (entries: IntersectionObserverEntry[]) => void;
  }

  const MOVES = [
    "clipPath",
    "filter",
    "rotate",
    "scale",
    "strokeDashoffset",
    "transform",
    "translate",
  ] as const;
  /** What a value of 1 leaves as it is. */
  const OF_ONE = ["brightness", "contrast", "opacity", "saturate", "scale"];
  /** More than any shape's measure, in its own units: what is cut by none is moved by 0. */
  const WHOLE = 1e9;
  const hearings = new Map<IntersectionObserver, Hearing>();
  /** The `inWindow` of each kind of observer: those of the same options. */
  const inWindowBy = new Map<string, Hearing["inWindow"]>();
  /** The most each element showed as the page was told that it was leaving the window. */
  const mostOf = new Map<Element, Sights>();
  let isWatching = false;
  /** Whether the page is as it is read, and its observers of the window tell it no more. */
  let isSilent = false;

  /** How far a value takes an element from how it is without it: 0 for no move, a scale of 1. */
  const movedBy = (name: string, value: string) => {
    if (value === "none") {
      return 0;
    }
    const calls = [...value.matchAll(/([\w-]+)\(([^()]*)\)/g)];
    return (calls.length > 0 ? calls : [["", name, value]])
      .map(([, kind = "", args = ""]) => {
        // Where a circle stands says nothing of how large it is.
        const [measures = ""] = args.split("at ");
        const numbers =
          measures.match(/(?<![\w.])-?[\d.]+/g)?.map(Number) ?? [];
        // A shape cuts away what is outside it: the smaller it is, the more.
        if (kind === "circle" || kind === "ellipse") {
          return (
            WHOLE - Math.min(...numbers.slice(0, kind === "circle" ? 1 : 2))
          );
        }
        if (kind === "polygon") {
          const twice = numbers.reduce((sum, number, at) => {
            const next = numbers[(at + 3) % numbers.length] ?? 0;
            const across = numbers[(at + 1) % numbers.length] ?? 0;
            const onward = numbers[(at + 2) % numbers.length] ?? 0;
            return at % 2 === 0 ? sum + number * next - across * onward : sum;
          }, 0);
          return WHOLE - Math.abs(twice) / 2;
        }
        // `matrix()` has its two scales at 0 and 3, `matrix3d()` its four at 0, 5, 10 and 15.
        const step = kind === "matrix" ? 3 : 5;
        return numbers
          .map((number, at) =>
            OF_ONE.some((scale) => kind.startsWith(scale)) ||
            (kind.startsWith("matrix") && at % step === 0)
              ? number - 1
              : number
          )
          .reduce((sum, number) => sum + Math.abs(number), 0);
      })
      .reduce((sum, number) => sum + number, 0);
  };

  /** The frame an animation ends at, which one that is played back or turned round begins with. */
  const endOf = (animation: Animation) => {
    const { effect, playbackRate, playState } = animation;
    // One that has ended, or is held at its end, is in the element's own style.
    if (
      playState !== "running" ||
      !(effect instanceof KeyframeEffect && effect.pseudoElement === null)
    ) {
      return;
    }
    const { direction = "normal", iterations = 1 } = effect.getTiming();
    const isTurned = direction.endsWith("reverse");
    const isEven = direction.startsWith("alternate") && iterations % 2 === 0;
    const isAtFirst = playbackRate < 0 ? !isTurned : isTurned !== isEven;
    return effect.getKeyframes().at(isAtFirst ? 0 : -1);
  };
  /** Where each element of the document that moves now ends. */
  const endsNow = () => {
    const ends = new Map<Element, ComputedKeyframe[]>();
    for (const animation of document.getAnimations()) {
      const end = endOf(animation);
      const { target } = (animation.effect ?? {}) as Partial<KeyframeEffect>;
      if (end && target) {
        ends.set(target, [...(ends.get(target) ?? []), end]);
      }
    }
    return ends;
  };
  /**
   * An element's sight now, or where its animations end: whichever shows more of it, or only the
   * end where `isAtEnd`.
   */
  const sightOf = (
    el: Element,
    ends: readonly ComputedKeyframe[],
    isAtEnd: boolean
  ): Sight => {
    const style = getComputedStyle(el);
    const valuesOf = (
      name:
        | (typeof MOVES)[number]
        | "height"
        | "opacity"
        | "visibility"
        | "width"
    ) => {
      const atEnd = ends.flatMap(({ [name]: end }) =>
        end === undefined || end === null ? [] : [String(end)]
      );
      return isAtEnd && atEnd.length > 0 ? atEnd : [style[name], ...atEnd];
    };
    const moved = (name: (typeof MOVES)[number]) =>
      Math.min(...valuesOf(name).map((value) => movedBy(name, value)));
    const long = (name: "height" | "width") =>
      Math.max(
        0,
        ...valuesOf(name)
          .filter((value) => value.endsWith("px"))
          .map(Number.parseFloat)
      );
    return {
      isVisible:
        style.display !== "none" && valuesOf("visibility").includes("visible"),
      moved: {
        clipPath: moved("clipPath"),
        filter: moved("filter"),
        rotate: moved("rotate"),
        scale: moved("scale"),
        strokeDashoffset: moved("strokeDashoffset"),
        transform: moved("transform"),
        translate: moved("translate"),
      },
      opacity: Math.max(...valuesOf("opacity").map(Number)),
      size: [long("width"), long("height")],
    };
  };
  const sightsOf = (
    element: Element,
    ends: ReturnType<typeof endsNow>,
    isAtEnd = false
  ) => {
    const elements = [element, ...element.querySelectorAll("*")];
    let around = element.parentElement;
    while (around && around !== document.body) {
      elements.unshift(around);
      around = around.parentElement;
    }
    return elements.map((el) => sightOf(el, ends.get(el) ?? [], isAtEnd));
  };

  /** Whether one of the elements shows less than it did, or is no longer there. */
  const showsLess = (now: Sights, then: Sights) =>
    now.length < then.length ||
    then.some((was, at) => {
      const is = now[at];
      return (
        is !== undefined &&
        was.isVisible &&
        (!is.isVisible ||
          is.opacity < was.opacity ||
          is.size.some((long, side) => long < (was.size[side] ?? 0) - 1) ||
          MOVES.some((name) => is.moved[name] > was.moved[name] + 0.01))
      );
    });

  const hear = (
    { inWindow, last }: Hearing,
    entries: readonly IntersectionObserverEntry[]
  ) => {
    let ends: ReturnType<typeof endsNow> | undefined;
    for (const entry of entries) {
      const { intersectionRatio, isIntersecting, target } = entry;
      const before = last.get(target);
      last.set(target, entry);
      if (
        isIntersecting &&
        intersectionRatio >= (inWindow.get(target)?.intersectionRatio ?? 0)
      ) {
        inWindow.set(target, entry);
      }
      // Before the page is told, and hides it.
      if (
        isWatching &&
        before?.isIntersecting &&
        (!isIntersecting || intersectionRatio < before.intersectionRatio)
      ) {
        ends ??= endsNow();
        const sights = sightsOf(target, ends);
        const most = mostOf.get(target);
        if (!(most && showsLess(sights, most))) {
          mostOf.set(target, sights);
        }
      }
    }
  };

  window.IntersectionObserver = new Proxy(Native, {
    construct: (native, [callback, ...options], made) => {
      if (typeof callback !== "function") {
        return Reflect.construct(native, [callback, ...options], made);
      }
      const observer: IntersectionObserver = Reflect.construct(
        native,
        [
          (entries: IntersectionObserverEntry[]) => {
            const hearing = hearings.get(observer);
            if (hearing) {
              if (isSilent) {
                return;
              }
              hear(hearing, entries);
            }
            return callback.call(observer, entries, observer);
          },
          ...options,
        ],
        made
      );
      if (observer.root === null || observer.root === document) {
        const kind = `${observer.rootMargin} ${observer.thresholds}`;
        const inWindow = inWindowBy.get(kind) ?? new Map();
        inWindowBy.set(kind, inWindow);
        hearings.set(observer, {
          inWindow,
          last: new Map(),
          tell: (entries) => callback.call(observer, entries, observer),
        });
      }
      return observer;
    },
  });
  // What the page has an observer forget, it is not told of again.
  const { disconnect, unobserve } = Native.prototype;
  Native.prototype.disconnect = function disconnectHeard() {
    hearings.get(this)?.last.clear();
    disconnect.call(this);
  };
  Native.prototype.unobserve = function unobserveHeard(target) {
    hearings.get(this)?.last.delete(target);
    unobserve.call(this, target);
  };

  /** Two frames: what the page draws after it was told is drawn by then. */
  const drawn = () =>
    new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
    );
  /** Tells the page of each element what one of its observers could have told it. */
  const tellAll = (
    told: readonly (readonly [Hearing, IntersectionObserverEntry])[]
  ) => {
    for (const hearing of new Set(told.map(([asked]) => asked))) {
      const entries = told
        .filter(([asked]) => asked === hearing)
        .map(([, entry]) => entry);
      try {
        hearing.tell(entries);
      } catch (error) {
        // The page's own mistake, as it would be if the browser had told it.
        reportError(error);
      }
    }
  };

  /** An element that hid again, and the observers that may have told the page that it was leaving. */
  interface Hidden {
    readonly element: Element;
    readonly hearings: readonly Hearing[];
    readonly most: Sights;
    readonly sights: Sights;
  }
  const hiddenNow = () => {
    const ends = endsNow();
    const hidden: Hidden[] = [];
    for (const [element, most] of mostOf) {
      if (!element.isConnected) {
        continue;
      }
      const told = [...hearings.values()].filter(({ inWindow, last }) => {
        const now = last.get(element);
        const then = inWindow.get(element);
        return (
          now &&
          then &&
          !(
            now.isIntersecting &&
            now.intersectionRatio >= then.intersectionRatio
          )
        );
      });
      if (told.length > 0) {
        const sights = sightsOf(element, ends);
        if (showsLess(sights, most)) {
          hidden.push({ element, hearings: told, most, sights });
        }
      }
    }
    return hidden;
  };

  /** Notes what changes in the page, and gives what puts back all of it but the elements shown. */
  const watchChanges = () => {
    const changes: MutationRecord[] = [];
    /** Where each box that scrolls stands, the page too: a strip may follow the part it heard of. */
    const scrolledTo = [...document.querySelectorAll("*")]
      .filter(
        (el) =>
          el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight
      )
      .map((el) => [el, [el.scrollLeft, el.scrollTop]] as const);
    const observer = new MutationObserver((records) => {
      changes.push(...records);
    });
    observer.observe(document.body, {
      attributeOldValue: true,
      attributes: true,
      characterData: true,
      characterDataOldValue: true,
      childList: true,
      subtree: true,
    });
    observer.observe(document.documentElement, {
      attributeOldValue: true,
      attributes: true,
    });
    const changed = () => {
      changes.push(...observer.takeRecords());
      return changes;
    };
    const setAttribute = (
      el: Element,
      { attributeName, attributeNamespace }: MutationRecord,
      value: string | null
    ) => {
      const name = attributeName ?? "";
      if (value === null) {
        el.removeAttributeNS(attributeNamespace, name);
      } else if (name === "style" && "style" in el) {
        // A page may refuse a `style` that is written as an attribute.
        (el as HTMLElement).style.cssText = value;
      } else {
        el.setAttributeNS(attributeNamespace, name, value);
      }
    };
    const putBack = (change: MutationRecord) => {
      const { addedNodes, nextSibling, oldValue, removedNodes, target } =
        change;
      if (change.type === "attributes") {
        setAttribute(target as Element, change, oldValue);
      } else if (change.type === "characterData") {
        (target as CharacterData).data = oldValue ?? "";
      } else {
        for (const node of addedNodes) {
          node.parentNode?.removeChild(node);
        }
        const before = nextSibling?.parentNode === target ? nextSibling : null;
        for (const node of removedNodes) {
          target.insertBefore(node, before);
        }
      }
    };
    /** Puts back a change around elements that are shown, and gives what sets it again. */
    const putBackAround = (change: MutationRecord) => {
      const { attributeName, attributeNamespace } = change;
      const el = change.target as Element;
      const now = el.getAttributeNS(attributeNamespace, attributeName ?? "");
      putBack(change);
      return () => setAttribute(el, change, now);
    };
    /** Sets again what is around each element shown, the nearest first, until it shows as it did. */
    const setAgainFor = (
      shown: readonly (readonly [Element, Sights])[],
      around: Map<Node, (() => void)[]>
    ) => {
      let ends = endsNow();
      for (const [element, then] of shown) {
        let holder = element.parentElement;
        while (
          holder &&
          around.size > 0 &&
          showsLess(sightsOf(element, ends, true), then)
        ) {
          const setAgain = around.get(holder) ?? [];
          around.delete(holder);
          for (const set of setAgain) {
            set();
          }
          if (setAgain.length > 0) {
            ends = endsNow();
          }
          holder = holder.parentElement;
        }
      }
    };
    /**
     * The same function of the page may show an element and change something else: its link in a
     * list of contents, a bar that makes way for it, the page's own colour. What shows an element
     * may be set on one around it, and that stays.
     */
    const putBackOthers = (shown: readonly Element[]) => {
      const others = changed().filter(
        ({ target }) => !shown.some((element) => element.contains(target))
      );
      observer.disconnect();
      const ends = endsNow();
      const sights = shown.map((element) => sightsOf(element, ends, true));
      const holdsShown = (node: Node) =>
        shown.some((element) => node.contains(element));
      const around = new Map<Node, (() => void)[]>();
      for (const change of others.reverse()) {
        const { addedNodes, removedNodes, target, type } = change;
        if (type === "attributes" && holdsShown(target)) {
          const setAgain = putBackAround(change);
          around.set(target, [setAgain, ...(around.get(target) ?? [])]);
        } else if (![...addedNodes, ...removedNodes].some(holdsShown)) {
          putBack(change);
        }
      }
      setAgainFor(
        shown.map((element, at) => [element, sights[at] ?? []] as const),
        around
      );
      for (const [el, [left, top]] of scrolledTo) {
        el.scrollTo({ behavior: "instant", left, top });
      }
    };
    /** Puts back what changed in an element since there were as many changes as `before`. */
    const putBackIn = (element: Element, before: number) => {
      const inside = changed()
        .slice(before)
        .filter(({ target }) => element.contains(target));
      for (const change of inside.reverse()) {
        putBack(change);
      }
    };
    return { changed, putBackIn, putBackOthers };
  };

  /** Has the page show the elements that hid again, and says whether there were any. */
  const show = async () => {
    // In milliseconds: what a page that waits a moment before it shows an element has for it.
    const mostWaiting = 1000;
    const hidden = hiddenNow();
    if (hidden.length === 0) {
      return false;
    }
    // One that moves as it is shown has the browser tell the page that it is out of the window.
    isSilent = true;
    const { changed, putBackIn, putBackOthers } = watchChanges();
    // One observer of each at a time: another may mark its link in a list of contents.
    let waiting = hidden.map((one) => ({ ...one, turn: 0 }));
    while (waiting.length > 0) {
      // What is in another first: with it shown, the other may be as it was.
      const around = new Set<Element>();
      for (const { element } of waiting) {
        let holder = element.parentElement;
        while (holder && !around.has(holder)) {
          around.add(holder);
          holder = holder.parentElement;
        }
      }
      const asked = waiting.flatMap((one) => {
        const hearing = one.hearings[one.turn];
        return hearing && !around.has(one.element) ? [{ ...one, hearing }] : [];
      });
      const areOthersLeft = asked.length < waiting.length;
      const changedBefore = changed().length;
      const askedAt = performance.now();
      tellAll(
        asked.flatMap(({ element, hearing }) => {
          const then = hearing.inWindow.get(element);
          return then ? [[hearing, then] as const] : [];
        })
      );
      let now: readonly ((typeof asked)[number] & { isMore: boolean })[] = [];
      do {
        // biome-ignore lint/performance/noAwaitInLoops: it looks again each time, until all show.
        await drawn();
        const ends = endsNow();
        now = asked
          .map((one) => {
            const sights = sightsOf(one.element, ends);
            return { ...one, isMore: showsLess(one.sights, sights), sights };
          })
          .filter(({ most, sights }) => showsLess(sights, most));
      } while (
        now.length > 0 &&
        performance.now() - askedAt < mostWaiting &&
        // What this observer was for, where the page did something else, and another is left to ask,
        // or where each shows more, and what is around it is left.
        !(
          changed().length > changedBefore &&
          now.every(
            ({ hearings: all, isMore, turn }) =>
              all.length > turn + 1 || (isMore && areOthersLeft)
          )
        )
      );
      const forNothing = now.filter(({ isMore }) => !isMore);
      tellAll(
        forNothing.flatMap(({ element, hearing }) => {
          const left = hearing.last.get(element);
          return left ? [[hearing, left] as const] : [];
        })
      );
      for (const { element } of forNothing) {
        putBackIn(element, changedBefore);
      }
      const ends = endsNow();
      const still = new Map(now.map((one) => [one.element, one]));
      const wasAsked = new Set(asked.map(({ element }) => element));
      waiting = waiting.flatMap((one) => {
        if (wasAsked.has(one.element)) {
          const { sights } = still.get(one.element) ?? one;
          const turn = one.turn + 1;
          return still.has(one.element) && one.hearings[turn]
            ? [{ ...one, sights, turn }]
            : [];
        }
        const sights = sightsOf(one.element, ends);
        return showsLess(sights, one.most) ? [{ ...one, sights }] : [];
      });
    }
    await drawn();
    putBackOthers(hidden.map(({ element }) => element));
    return true;
  };

  (window as ObserversWindow).hiddenAgain = {
    show,
    watch: () => {
      isWatching = true;
      return () => {
        isWatching = false;
      };
    },
  };
};

/**
 * Notes, while the page is scrolled, how much each element its observers watch shows in the window:
 * it gives what ends that.
 */
export const watchHiddenAgainInBrowser = () => {
  const { hiddenAgain } = window as ObserversWindow;
  if (!hiddenAgain) {
    throw new Error("The page's observers were not heard from its start.");
  }
  return hiddenAgain.watch();
};

/** What `showHiddenAgainInBrowser` does its work with. */
export interface ShowHiddenAgain {
  /** `animationsHeldInBrowser`. */
  readonly animationsHeld: () => Promise<void>;
  /** `keepStorageInBrowser`. */
  readonly keepStorage: () => () => void;
  /** `leaveOutBroughtInBrowser`. */
  readonly leaveOutBrought: () => number;
  /** Waits until the page stops changing. */
  readonly settle: () => Promise<void>;
  /** `showBroughtInBrowser`. */
  readonly showBrought: (shown: boolean) => void;
}

/**
 * Has a page that was scrolled through show what hid again as it left the window, and leaves out of
 * it again what scrolling brought: it says how many elements that is, or null where nothing hid.
 */
export const showHiddenAgainInBrowser = async ({
  animationsHeld,
  keepStorage,
  leaveOutBrought,
  settle,
  showBrought,
}: ShowHiddenAgain): Promise<number | null> => {
  const putStorageBack = keepStorage();
  try {
    const isShown = await (window as ObserversWindow).hiddenAgain?.show();
    if (!isShown) {
      return null;
    }
    await settle();
    // What was left out is measured anew, in the page as tall as it is now, and where it comes to.
    showBrought(true);
    await animationsHeld();
    const leftOut = leaveOutBrought();
    await animationsHeld();
    return leftOut;
  } finally {
    putStorageBack();
  }
};
