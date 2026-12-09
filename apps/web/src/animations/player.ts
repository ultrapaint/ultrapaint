/**
 * Plays an animation's run on its frames' own elements (ADR 0012): each page's segments on every
 * frame its page is drawn in, its own and a Stage's player's. Each element's animations are
 * resolved once against how it is drawn at rest (its size, colours, words, the places of the
 * elements it moves to), then any time the Animations place's clock gives is drawn from them
 * (`segmentPoseAt`) as inline styles: a played time and a scrubbed one are drawn the same, and the
 * canvas measures a moving element where it is drawn. An element several segments of its page
 * move (an entrance, then a press) is drawn as the segments that have started leave it, from the
 * last time its page was entered.
 */
import type { Animation } from "@ultrapaint/contracts/animation";
import type { DesignNode } from "@ultrapaint/contracts/document";
import { variableOf } from "@ultrapaint/contracts/token-table";
import {
  animationsOf,
  type Track,
} from "@ultrapaint/design-document/animation";
import type { CodeContext } from "@ultrapaint/design-document/animation-code";
import {
  type Designed,
  type Field,
  type Fields,
  perspectiveOf,
  type Resolved,
  type Rgba,
  resolveAnimation,
  rgbaCss,
} from "@ultrapaint/design-document/animation-pose";
import {
  type PageSegment,
  pageSegmentsOf,
  type Run,
  segmentPoseAt,
} from "@ultrapaint/design-document/animation-run";
import {
  formatCount,
  type NumberFormat,
  numberFormatOf,
} from "@ultrapaint/design-document/number-format";
import { isToken, tokenName } from "@ultrapaint/design-document/tokens";
import { findNode } from "@ultrapaint/design-document/tree";
import { elementsOf } from "@ultrapaint/preview-core/dom";

/** The shadow root a frame draws its page in. */
export const frameRoot = (frameId: string): ShadowRoot | null =>
  document.querySelector<HTMLElement>(
    `[data-ed-frame-host="${CSS.escape(frameId)}"]`
  )?.shadowRoot ?? null;

/** The element a node is drawn as in a frame, the first when it is drawn as several. */
const elementOf = (root: ParentNode, id: string): HTMLElement | null => {
  const [first] = elementsOf(id, root);
  return first instanceof HTMLElement ? first : null;
};

/**
 * How far another element's centre is from this one's, in the page's own pixels: what an end
 * `at` that element moves by. Measured as drawn, the canvas's zoom taken out.
 */
const offsetTo = (el: HTMLElement, other: HTMLElement) => {
  const a = el.getBoundingClientRect();
  const b = other.getBoundingClientRect();
  const zoom = el.offsetWidth > 0 ? a.width / el.offsetWidth : 1;
  return {
    x: (b.left + b.width / 2 - (a.left + a.width / 2)) / (zoom || 1),
    y: (b.top + b.height / 2 - (a.top + a.height / 2)) / (zoom || 1),
  };
};

let paint: CanvasRenderingContext2D | null | undefined;

/** A CSS colour as its sRGB channels, read off one painted pixel: any notation the page uses. */
const channelsOf = (color: string): Rgba | undefined => {
  if (paint === undefined) {
    paint =
      document
        .createElement("canvas")
        .getContext("2d", { willReadFrequently: true }) ?? null;
  }
  if (!(paint && color) || color === "transparent") {
    return color === "transparent" ? [0, 0, 0, 0] : undefined;
  }
  paint.clearRect(0, 0, 1, 1);
  paint.fillStyle = "#000";
  paint.fillStyle = color;
  paint.fillRect(0, 0, 1, 1);
  const [r = 0, g = 0, b = 0, a = 0] = paint.getImageData(0, 0, 1, 1).data;
  return [r, g, b, a / 255];
};

/** A colour token or CSS colour as drawn inside `el`, its tokens read from the frame's theme. */
const colorIn = (el: HTMLElement, value: string): Rgba | undefined => {
  const css = isToken(value) ? `var(${variableOf(tokenName(value))})` : value;
  const probe = document.createElement("span");
  probe.style.color = css;
  probe.style.display = "none";
  el.append(probe);
  const drawn = getComputedStyle(probe).color;
  probe.remove();
  return channelsOf(drawn);
};

const TEXT_SHOWN = 4;

/** The words an element draws, in the order they read. */
const textNodesOf = (el: HTMLElement): Text[] => {
  const out: Text[] = [];
  const walker = document.createTreeWalker(el, TEXT_SHOWN);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    out.push(n as Text);
  }
  return out;
};

const lengthOf = (length: string, basis: number) =>
  length.endsWith("%")
    ? (Number.parseFloat(length) / 100) * basis
    : Number.parseFloat(length) || 0;

/** What an element is drawn with at rest, for each field an animation moves. */
const designedOf = (el: HTMLElement) => {
  const style = getComputedStyle(el);
  const words = () => el.textContent ?? "";
  return <F extends Field>(field: F): Fields[F] | undefined => {
    const value = (() => {
      switch (field) {
        case "opacity":
          return style.opacity === "" ? 1 : Number(style.opacity);
        case "rotate":
          return style.rotate && style.rotate !== "none"
            ? Number.parseFloat(style.rotate)
            : 0;
        case "scale":
          return style.scale && style.scale !== "none"
            ? Number.parseFloat(style.scale)
            : 1;
        case "width":
          return el.offsetWidth;
        case "height":
          return el.offsetHeight;
        case "radius":
          return lengthOf(
            style.borderTopLeftRadius,
            Math.min(el.offsetWidth, el.offsetHeight)
          );
        case "fill":
          return channelsOf(style.backgroundColor);
        case "color":
          return channelsOf(style.color);
        case "borderColor":
          return channelsOf(style.borderTopColor);
        case "count":
          return numberFormatOf(words())?.value;
        case "text":
          return words();
        default:
          return;
      }
    })();
    return value as Fields[F] | undefined;
  };
};

/** A node's animations resolved on one of its elements, as the frame draws it at rest. */
const resolveOn = (
  root: ParentNode,
  el: HTMLElement,
  animations: readonly { animation: Animation; index: number }[]
): Resolved[] => {
  const designed = designedOf(el);
  return animations.map(({ animation, index }) =>
    resolveAnimation(animation, index, {
      anchor: (id) => {
        const other = elementOf(root, id);
        return other ? offsetTo(el, other) : undefined;
      },
      color: (value) => colorIn(el, value),
      designed,
    })
  );
};

/** What the Code tab writes an element's animations from: resolved as the frame draws them. */
export interface Measured extends CodeContext {
  readonly resolved: readonly Resolved[];
}

/**
 * Each element a frame plays, resolved when it started: an anchor, a size or a colour is measured
 * with every element at rest, which a played frame no longer is.
 */
const measured = new Map<string, Map<string, Measured>>();

/**
 * A node's animations resolved for its code: as the frame playing it resolved them, or on the
 * frame as drawn when it is not played, which is then at rest. An element not drawn resolves its
 * ends and stops alone, a field it cannot measure left out, a count from the document's words.
 */
export const measuredOf = (
  frameId: string,
  nodeId: string,
  node: DesignNode
): Measured => {
  const played = measured.get(frameId)?.get(nodeId);
  if (played) {
    return played;
  }
  const list = animationsOf(node.animation).map((animation, index) => ({
    animation,
    index,
  }));
  const root = frameRoot(frameId);
  const el = root ? elementOf(root, nodeId) : null;
  if (!(root && el)) {
    // Its words are the document's: a count is written as they write their number.
    const count = node.type === "text" ? numberFormatOf(node.text) : undefined;
    return {
      count,
      resolved: list.map(({ animation, index }) =>
        resolveAnimation(animation, index, {
          color: () => undefined,
          designed: ((field: Field) =>
            field === "count" ? count?.value : undefined) as Designed,
        })
      ),
    };
  }
  return {
    count: numberFormatOf(el.textContent ?? ""),
    resolved: resolveOn(root, el, list),
  };
};

/** One inline property the player writes: what it was before, and what the player last wrote. */
interface Written {
  last: string;
  original: string;
}

/**
 * An element's inline styles and words as the player writes them, each put back as it was unless
 * the canvas wrote it since (an edit while the page played), which then stays.
 */
const keeper = (el: HTMLElement) => {
  const styles = new Map<string, Written>();
  const words = new Map<Text, Written>();
  /** What the draw under way wrote. */
  const touched = new Set<string | Text>();
  const putBackStyle = (property: string, w: Written) => {
    if (el.style.getPropertyValue(property) === w.last) {
      if (w.original === "") {
        el.style.removeProperty(property);
      } else {
        el.style.setProperty(property, w.original);
      }
    }
  };
  const putBackWords = (node: Text, w: Written) => {
    if (node.data === w.last) {
      node.data = w.original;
    }
  };
  return {
    restore: () => {
      for (const [property, w] of styles) {
        putBackStyle(property, w);
      }
      for (const [node, w] of words) {
        putBackWords(node, w);
      }
    },
    /** Puts back what an earlier draw wrote and the one just made did not. */
    settle: () => {
      for (const [property, w] of styles) {
        if (!touched.has(property)) {
          putBackStyle(property, w);
          styles.delete(property);
        }
      }
      for (const [node, w] of words) {
        if (!touched.has(node)) {
          putBackWords(node, w);
          words.delete(node);
        }
      }
      touched.clear();
    },
    style: (property: string, value: string) => {
      touched.add(property);
      const now = el.style.getPropertyValue(property);
      const kept = styles.get(property);
      if (!kept) {
        styles.set(property, { last: now, original: now });
      } else if (now !== kept.last) {
        kept.original = now;
      }
      el.style.setProperty(property, value);
      const w = styles.get(property);
      if (w) {
        w.last = el.style.getPropertyValue(property);
      }
    },
    text: (node: Text, value: string) => {
      touched.add(node);
      const kept = words.get(node);
      if (!kept) {
        words.set(node, { last: node.data, original: node.data });
      } else if (node.data !== kept.last) {
        kept.original = node.data;
      }
      node.data = value;
      const w = words.get(node);
      if (w) {
        w.last = node.data;
      }
    },
  };
};

const CORNERS = [
  "border-top-left-radius",
  "border-top-right-radius",
  "border-bottom-right-radius",
  "border-bottom-left-radius",
];

const SIDES = [
  "border-top-color",
  "border-right-color",
  "border-bottom-color",
  "border-left-color",
];

/** A segment that moves an element, with the element's tracks in it resolved. */
interface MoverPart {
  readonly resolved: readonly Resolved[];
  readonly segment: PageSegment;
}

/** One element of the frame, moved by its node's animations. */
interface Mover {
  readonly el: HTMLElement;
  /** The words it draws and how they write their number, as at rest. */
  readonly format: NumberFormat | undefined;
  readonly keep: ReturnType<typeof keeper>;
  /** The segments that move it, in the run's order. */
  readonly parts: readonly MoverPart[];
  readonly perspective: number;
  readonly rest: { readonly scale: number; readonly transform: string };
  readonly words: readonly Text[];
}

/** Where the element is drawn, turned and scaled. */
const drawPlace = (m: Mover, f: Partial<Fields>) => {
  const { keep } = m;
  if (f.x !== undefined || f.y !== undefined) {
    keep.style("translate", `${f.x ?? 0}px ${f.y ?? 0}px`);
  }
  if (f.rotate !== undefined) {
    keep.style("rotate", `${f.rotate}deg`);
  }
  if (
    f.scale !== undefined ||
    f.scaleX !== undefined ||
    f.scaleY !== undefined
  ) {
    const s = f.scale ?? m.rest.scale;
    keep.style("scale", `${s * (f.scaleX ?? 1)} ${s * (f.scaleY ?? 1)}`);
  }
  if (f.rotateX !== undefined || f.rotateY !== undefined) {
    const own = m.rest.transform === "none" ? "" : `${m.rest.transform} `;
    keep.style(
      "transform",
      `${own}perspective(${m.perspective}px) rotateX(${f.rotateX ?? 0}deg) rotateY(${f.rotateY ?? 0}deg)`
    );
  }
};

/** How the element looks: its opacity, size, corners and colours. */
const drawLook = (m: Mover, f: Partial<Fields>) => {
  const { keep } = m;
  if (f.opacity !== undefined) {
    keep.style("opacity", String(Math.min(Math.max(f.opacity, 0), 1)));
  }
  if (f.width !== undefined) {
    keep.style("width", `${Math.max(f.width, 0)}px`);
  }
  if (f.height !== undefined) {
    keep.style("height", `${Math.max(f.height, 0)}px`);
  }
  if (f.radius !== undefined) {
    for (const corner of CORNERS) {
      keep.style(corner, `${Math.max(f.radius, 0)}px`);
    }
  }
  if (f.fill) {
    keep.style("background-color", rgbaCss(f.fill));
  }
  if (f.color) {
    keep.style("color", rgbaCss(f.color));
  }
  if (f.borderColor) {
    for (const side of SIDES) {
      keep.style(side, rgbaCss(f.borderColor));
    }
  }
};

/**
 * The parts that draw an element at `time`: those started since its page was last entered, or
 * its first before any has.
 */
const partsAt = (parts: readonly MoverPart[], time: number) => {
  const started = parts.filter((p) => time >= p.segment.start);
  if (started.length === 0) {
    return parts.slice(0, 1);
  }
  const entered = started.findLastIndex((p) => p.segment.on.kind === "enter");
  return started.slice(Math.max(entered, 0));
};

/**
 * Draws an element's fields at the run's `time` as inline styles, and its words: each part's
 * pose over the one before, what none of them moves now put back as it was.
 */
const drawMover = (m: Mover, time: number) => {
  const f: Partial<Fields> = Object.assign(
    {},
    ...partsAt(m.parts, time).map((p) =>
      segmentPoseAt(p.segment, p.resolved, time)
    )
  );
  drawPlace(m, f);
  drawLook(m, f);
  drawWords(m, f.text, f.count);
  m.keep.settle();
};

/**
 * A text's words at a time: its words switched to a stop's, its number counted in the format it
 * is written in. A count alone changes only the words that hold the number, keeping its runs.
 */
const drawWords = (
  m: Mover,
  text: string | undefined,
  count: number | undefined
) => {
  const [first, ...rest] = m.words;
  if (!first) {
    return;
  }
  if (text !== undefined) {
    const format = count === undefined ? undefined : numberFormatOf(text);
    m.keep.text(
      first,
      format && count !== undefined ? formatCount(count, format) : text
    );
    for (const other of rest) {
      m.keep.text(other, "");
    }
    return;
  }
  if (count === undefined) {
    return;
  }
  const holder = m.words.find((w) => numberFormatOf(w.data) !== undefined);
  const format = holder ? numberFormatOf(holder.data) : undefined;
  if (holder && format) {
    m.keep.text(holder, formatCount(count, { ...format, ...shape(m.format) }));
  }
};

/** The separators and decimals of a text's number at rest, which a count keeps while it counts. */
const shape = (format: NumberFormat | undefined) =>
  format
    ? {
        decimal: format.decimal,
        decimals: format.decimals,
        group: format.group,
      }
    : {};

/** An animation's elements held on its frames, drawn at the time the clock gives. */
export interface Playing {
  /** Draws the run at `time` ms. */
  readonly draw: (time: number) => void;
  /**
   * Whether the frame now draws the moving elements as others than the ones held: drawn after the
   * page started playing (a frame drawn once the camera reached it), or drawn anew.
   */
  readonly stale: () => boolean;
  /** Stops and puts every element back as it is drawn at rest. */
  readonly stop: () => void;
}

/** The tracks of each node, as its animations with their places in its list. */
const byNode = (tracks: readonly Track[]) => {
  const out = new Map<string, { animation: Animation; index: number }[]>();
  for (const t of tracks) {
    const list = out.get(t.id) ?? [];
    list.push({ animation: t.animation, index: t.index });
    out.set(t.id, list);
  }
  for (const list of out.values()) {
    list.sort((a, b) => a.index - b.index);
  }
  return out;
};

/**
 * A page's segments ready to draw on a frame its page is drawn in; null when the frame is not
 * drawn.
 */
const playPage = (
  frameId: string,
  page: DesignNode,
  segments: readonly PageSegment[]
): Playing | null => {
  const root = frameRoot(frameId);
  const tracks = segments.flatMap((s) => s.tracks);
  if (!root || tracks.length === 0) {
    return null;
  }
  const nodes = byNode(tracks);
  // A node drawn as several elements (a list's repeated row) moves as each of them.
  const found = [...nodes].flatMap(([id, list]) =>
    elementsOf(id, root).flatMap((el) =>
      el instanceof HTMLElement ? [{ el, id, list }] : []
    )
  );
  const ends = new Map<string, Measured>();
  // Every element is resolved at rest before any is drawn: an anchor is a designed place.
  const movers: Mover[] = found.map(({ el, id, list }) => {
    // Every track of the node, whatever sets it off, for its code; the segments' for its moves.
    const every = resolveOn(
      root,
      el,
      animationsOf(findNode(page, id)?.animation).map((animation, index) => ({
        animation,
        index,
      }))
    );
    const played = new Set(list.map((a) => a.index));
    const resolved = every.filter((r) => played.has(r.index));
    const parts = segments.flatMap((segment) => {
      const own = new Set(
        segment.tracks.filter((t) => t.id === id).map((t) => t.index)
      );
      return own.size > 0
        ? [{ resolved: every.filter((r) => own.has(r.index)), segment }]
        : [];
    });
    const style = getComputedStyle(el);
    const format = numberFormatOf(el.textContent ?? "");
    if (!ends.has(id)) {
      ends.set(id, { count: format, resolved: every });
    }
    return {
      el,
      format,
      keep: keeper(el),
      parts,
      perspective: perspectiveOf(resolved),
      rest: {
        scale:
          style.scale && style.scale !== "none"
            ? Number.parseFloat(style.scale)
            : (findNode(page, id)?.scale ?? 1),
        transform: el.style.transform,
      },
      words: textNodesOf(el),
    };
  });
  measured.set(frameId, ends);
  const held = found.map(({ el }) => el);
  return {
    draw: (time) => {
      for (const m of movers) {
        drawMover(m, time);
      }
    },
    stale: () => {
      const now = frameRoot(frameId);
      if (now !== root) {
        return true;
      }
      const drawn = [...nodes.keys()].flatMap((id) =>
        elementsOf(id, now).filter((el) => el instanceof HTMLElement)
      );
      return (
        drawn.length !== held.length || drawn.some((el, i) => el !== held[i])
      );
    },
    stop: () => {
      if (measured.get(frameId) === ends) {
        measured.delete(frameId);
      }
      for (const m of movers) {
        m.keep.restore();
      }
    },
  };
};

/**
 * A run ready to draw: each page's segments on every frame `framesOf` gives its page, its elements
 * as `rootOf` reads that page. Null when none of its frames is drawn; a frame not drawn yet is
 * left out, and `stale` binds the run again once it is.
 */
export const playRun = (
  run: Pick<Run, "segments">,
  framesOf: (page: string) => readonly string[],
  rootOf: (page: string) => DesignNode | null
): Playing | null => {
  const byPage = new Map<string, PageSegment[]>();
  for (const segment of pageSegmentsOf(run)) {
    if (segment.tracks.length > 0) {
      byPage.set(segment.page, [...(byPage.get(segment.page) ?? []), segment]);
    }
  }
  const parts = [...byPage].flatMap(([page, segments]) => {
    const root = rootOf(page);
    return root
      ? framesOf(page).map((frame) => ({
          frame,
          playing: playPage(frame, root, segments),
        }))
      : [];
  });
  const held = parts.flatMap((p) => (p.playing ? [p.playing] : []));
  if (held.length === 0) {
    return null;
  }
  // Read but not drawn yet: drawn later, the run binds again.
  const missing = parts.flatMap((p) => (p.playing ? [] : [p.frame]));
  return {
    draw: (time) => {
      for (const p of held) {
        p.draw(time);
      }
    },
    stale: () =>
      held.some((p) => p.stale()) ||
      missing.some((frame) => frameRoot(frame) !== null),
    stop: () => {
      for (const p of held) {
        p.stop();
      }
    },
  };
};
