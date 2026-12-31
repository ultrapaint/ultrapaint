/**
 * Scrolls a build's page through before the check reads it (ADR 0017), as a person who has seen
 * all of it has, for what appears or loads only then. Like `record.ts`, each function is sent to
 * the page as its source: plain DOM code that reaches nothing outside itself.
 */

/** How far the page is scrolled through, and the functions of this module it does that with. */
export interface ScrollThrough {
  /** `animationsEndInBrowser`. */
  readonly animationsEnd: () => Promise<void>;
  /** How tall the design is, where it is known: a list the build grew is read as far as that. */
  readonly designHeight?: number | undefined;
  /** How far down it goes, in CSS pixels from the page's top, where the page goes further. */
  readonly end: number;
  /** `keepStorageInBrowser`. */
  readonly keepStorage: () => () => void;
  /** Waits until the page stops changing. */
  readonly settle: () => Promise<void>;
  /** `watchBroughtInBrowser`. */
  readonly watchBrought: (designHeight?: number) => () => number;
}

/**
 * Goes down the page and back to where it stood, waits for what that began, and leaves out what
 * a design seldom shows of it (`watchBroughtInBrowser`): it says how many elements that is, or null
 * for a page that fits in its window, which has nowhere to go and is left as it is.
 *
 * It goes half a window at a time, so that each part of the page is once well inside the window:
 * many pages show a part only there.
 */
export const scrollThroughInBrowser = async ({
  animationsEnd,
  designHeight,
  end,
  keepStorage,
  settle,
  watchBrought,
}: ScrollThrough): Promise<number | null> => {
  // Each in milliseconds: the whole way down;
  const mostScrolling = 10_000;
  // what a list that is shorter than the design has to go on, where it fetches its rows;
  const mostGrowing = 1000;
  // the end of the way, for a page that waits for the scrolling to pause;
  const pause = 250;
  // the photos seen on the way.
  const mostLoading = 5000;

  const root = document.scrollingElement ?? document.documentElement;
  const { innerHeight, scrollX, scrollY } = window;
  if (root.scrollHeight <= innerHeight) {
    return null;
  }
  const putStorageBack = keepStorage();
  const leaveOutBrought = watchBrought(designHeight);
  const heightAtOpening = root.scrollHeight;
  const designEnd = Math.min(designHeight ?? 0, end);
  // To where the page ended, or further as a list grows, down to where the design ends.
  const until = () =>
    Math.min(
      Math.max(heightAtOpening, Math.min(root.scrollHeight, designEnd)),
      end
    );
  const wait = (ms: number) =>
    new Promise<void>((resolve) => setTimeout(resolve, ms));
  // Two frames: the page's observers are told of what a frame shows only after it.
  const drawn = () =>
    new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
    );
  const goTo = (top: number) =>
    window.scrollTo({ behavior: "instant", left: scrollX, top });
  /** Whether the way ends at `top`, once a list that is shorter than the design has had its time. */
  const endsAt = async (top: number) => {
    const reachedAt = performance.now();
    const isEnd = () => top + innerHeight >= until();
    while (
      isEnd() &&
      root.scrollHeight < designEnd - 1 &&
      performance.now() - reachedAt < mostGrowing
    ) {
      // biome-ignore lint/performance/noAwaitInLoops: it looks again each time, until it grew.
      await wait(50);
    }
    return isEnd();
  };

  const seen = new Set<HTMLImageElement>();
  const watch = new IntersectionObserver((entries) => {
    for (const { isIntersecting, target } of entries) {
      if (isIntersecting) {
        seen.add(target as HTMLImageElement);
      }
    }
  });

  // A page that snaps to its parts would pass over what is between them.
  const { style } = document.documentElement;
  const ownSnap = [
    style.getPropertyValue("scroll-snap-type"),
    style.getPropertyPriority("scroll-snap-type"),
  ] as const;
  style.setProperty("scroll-snap-type", "none", "important");
  const startedAt = performance.now();
  for (
    let top = 0;
    performance.now() - startedAt < mostScrolling;
    top += innerHeight / 2
  ) {
    goTo(top);
    // Those a list brought as it grew too: one observed already is not observed twice.
    for (const image of document.images) {
      watch.observe(image);
    }
    // biome-ignore lint/performance/noAwaitInLoops: each part is seen before the next is gone to.
    await drawn();
    if (await endsAt(top)) {
      break;
    }
  }
  await wait(pause);
  goTo(scrollY);
  style.setProperty("scroll-snap-type", ...ownSnap);
  await drawn();
  watch.disconnect();

  const loading = [...seen].filter((image) => !image.complete);
  await Promise.race([
    // A photo that does not load is one the page does not have.
    Promise.allSettled(loading.map((image) => image.decode())),
    wait(mostLoading),
  ]);
  await settle();
  await animationsEnd();
  const leftOut = leaveOutBrought();
  // A row taken out and put back enters the page again.
  await animationsEnd();
  putStorageBack();
  return leftOut;
};

/** Waits for the animations that run and end soon. */
export const animationsEndInBrowser = async () => {
  /** In milliseconds. */
  const mostAnimating = 2000;
  const ending = document.getAnimations().filter((animation) => {
    const { endTime } = animation.effect?.getComputedTiming() ?? {};
    // One that never ends, that goes with the scrolling or that is long is read as it stands.
    return (
      animation.playState === "running" &&
      animation.timeline === document.timeline &&
      Number(endTime) - Number(animation.currentTime) <= mostAnimating
    );
  });
  await Promise.race([
    Promise.allSettled(ending.map(({ finished }) => finished)),
    new Promise((resolve) => setTimeout(resolve, mostAnimating)),
  ]);
  // The page shows how they ended only in its next frame.
  await new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
  );
};

/**
 * Notes what the page keeps in the browser, and gives what puts that back: a page that keeps how it
 * was scrolled (a menu it closed then) opens the next time as it did this time.
 */
export const keepStorageInBrowser = () => {
  const stored = () => {
    try {
      return new Map<string, string>(Object.entries(localStorage));
    } catch {
      // A page that is let keep nothing.
      return new Map<string, string>();
    }
  };
  const atOpening = stored();
  return () => {
    const now = stored();
    for (const key of now.keys()) {
      if (!atOpening.has(key)) {
        localStorage.removeItem(key);
      }
    }
    for (const [key, value] of atOpening) {
      if (now.get(key) !== value) {
        localStorage.setItem(key, value);
      }
    }
  };
};

/** One thing that scrolling brought, and what leaves it out of the page and puts it back. */
interface Brought {
  readonly leaveOut: () => void;
  readonly putBack: () => void;
}

/** The page's window, where `watchBroughtInBrowser` keeps what it left out, in order. */
interface BroughtWindow {
  broughtByScrolling?: readonly Brought[];
}

/**
 * Notes how the page opened, and gives what leaves out of it what scrolling brought that a design
 * seldom shows: what came to be held in the window and stays (a button back to the top, a dialog
 * for a newsletter), and the last rows of a list that grew longer than the design. It says how many
 * they are, and `showBroughtInBrowser` shows them again.
 */
export const watchBroughtInBrowser = (designHeight?: number) => {
  const root = document.scrollingElement ?? document.documentElement;
  // What shows in the window and is held there, or is inside what is held there: each element, with
  // its place, as a page may draw the same bar anew as another element.
  const heldInWindow = () => {
    const fixed = new Set<Element | null>();
    const held = new Map<HTMLElement, string>();
    for (const el of document.querySelectorAll<HTMLElement>("body *")) {
      if (
        !fixed.has(el.parentElement) &&
        getComputedStyle(el).position !== "fixed"
      ) {
        continue;
      }
      fixed.add(el);
      const { bottom, height, left, right, top, width } =
        el.getBoundingClientRect();
      if (
        el.checkVisibility({
          opacityProperty: true,
          visibilityProperty: true,
        }) &&
        width * height > 0 &&
        bottom > 0 &&
        right > 0 &&
        top < window.innerHeight &&
        left < window.innerWidth
      ) {
        held.set(el, [el.tagName, left, top, width, height].join());
      }
    }
    return held;
  };
  const heldAtOpening = heldInWindow();
  const placesAtOpening = new Set(heldAtOpening.values());
  /** Each element the page opened with, and how many it held. */
  const childrenAtOpening = new Map(
    [...document.querySelectorAll("body, body *")].map(
      (el) => [el, el.childElementCount] as const
    )
  );

  /** Hidden, not taken out: the page may still take it out itself. */
  const hidden = (el: HTMLElement): Brought => {
    const own = el.style.cssText;
    return {
      leaveOut: () => el.style.setProperty("display", "none", "important"),
      putBack: () => {
        el.style.cssText = own;
      },
    };
  };
  /** Taken out, so that the row before it is the list's last, which many lists draw otherwise. */
  const takenOut = (row: Element): Brought => {
    const { nextSibling, parentNode } = row;
    return {
      leaveOut: () => row.remove(),
      putBack: () => parentNode?.insertBefore(row, nextSibling),
    };
  };
  /** The elements like its own that a list has more of than it opened with: the last ones. */
  const newRows = (list: Element, count: number, held: Set<Element>) => {
    const children = [...list.children].filter((el) => !held.has(el));
    const tags = new Set(
      children.filter((el) => childrenAtOpening.has(el)).map((el) => el.tagName)
    );
    return children.length > count
      ? children
          .filter((el) => !childrenAtOpening.has(el) && tags.has(el.tagName))
          .slice(count - children.length)
      : [];
  };
  // How many of the new rows the design has is told by its height alone: as many of the last are
  // left out as bring the page's height nearest the design's.
  const leaveOutRows = (rows: readonly Element[], height: number) => {
    const heightAway = () => Math.abs(root.scrollHeight - height);
    // By how many of the last are left out: none, one, two…
    const away = [heightAway()];
    const taken: Brought[] = [];
    for (const row of rows.toReversed()) {
      const brought = takenOut(row);
      brought.leaveOut();
      taken.push(brought);
      away.push(heightAway());
    }
    const nearest = Math.min(...away);
    // The cards of one line of a grid are as near with one of them as with none, and then the list
    // is as it opened. Rows that make the page no taller stay.
    const asOpened = away.at(-1) === nearest && nearest !== away[0];
    const out = asOpened ? rows.length : away.indexOf(nearest);
    for (const { putBack } of taken.slice(out).toReversed()) {
      putBack();
    }
    return taken.slice(0, out);
  };

  return () => {
    const held = [...heldInWindow()]
      .filter(
        ([el, place]) => !(heldAtOpening.has(el) || placesAtOpening.has(place))
      )
      .map(([el]) => el);
    const brought = held.map(hidden);
    for (const { leaveOut } of brought) {
      leaveOut();
    }
    if (designHeight !== undefined) {
      const notRows = new Set<Element>(held);
      for (const [list, count] of [...childrenAtOpening].toReversed()) {
        brought.push(
          ...leaveOutRows(newRows(list, count, notRows), designHeight)
        );
      }
    }
    (window as BroughtWindow).broughtByScrolling = brought;
    return brought.length;
  };
};

/** Shows what `watchBroughtInBrowser` left out, or leaves it out again. */
export const showBroughtInBrowser = (shown: boolean) => {
  const { broughtByScrolling = [] } = window as BroughtWindow;
  if (shown) {
    // The last first: a row is put back before the one that was taken out ahead of it.
    for (const { putBack } of broughtByScrolling.toReversed()) {
      putBack();
    }
    return;
  }
  for (const { leaveOut } of broughtByScrolling) {
    leaveOut();
  }
};
