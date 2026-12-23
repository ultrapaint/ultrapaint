/**
 * How the import reads markup that HTML names for a system component (ADR 0010): an element's
 * words, what it names by id, and whether it holds anything its component could not say. Pure,
 * and reads the DOM it is given.
 */
import type { JsonValue } from "@ultrapaint/contracts/base";
import type { WarningKind } from "./warnings.ts";

export type Props = Readonly<Record<string, JsonValue | undefined>>;

/** A system component that stands for markup, and what the markup sets of it. */
export interface Control {
  readonly component: string;
  readonly props: Readonly<Record<string, JsonValue>>;
}

/** One thing across and the same down: a place, a room, how a container puts its items. */
export interface PerAxis<T> {
  readonly x: T;
  readonly y: T;
}

/** Where a container puts its items along an axis; null for any other place. */
export type Start = "start" | "middle" | null;

/**
 * Where a style places a box along an axis: in pixels, or at the middle of what is around it.
 * Undefined where no style says it, and null where it is said in another way.
 */
export type Place = number | "middle" | null | undefined;

/** What an element's style says of it, as the import reads it. */
export interface Drawn {
  /** Whether what is placed in it is placed from its own edges. */
  readonly anchors: (element: Element) => boolean;
  /** Whether it lays its children out as items, each apart from the words beside it. */
  readonly apart: (element: Element) => boolean;
  /** Where it puts what it holds: at its left and its top, in its middle, or elsewhere. */
  readonly begins: (element: Element) => PerAxis<Start>;
  /** The way a flex container lays its children out; null for any other box. */
  readonly direction: (element: Element) => "row" | "column" | null;
  /** What it is filled with, as its style writes it. */
  readonly fill: (element: Element) => string;
  /** Whether a node is in a line of words: text, or an inline element holding only words. */
  readonly flows: (node: ChildNode) => boolean;
  /** Whether it is hidden at every width of the page. */
  readonly folded: (element: Element) => boolean;
  /** Whether it formats its words, which a prop's have no formatting. */
  readonly formats: (element: Element) => boolean;
  /** How tall its style makes it, in pixels: undefined where none says, null for no length. */
  readonly height: (element: Element) => number | null | undefined;
  /** Whether it has a line around it. */
  readonly lined: (element: Element) => boolean;
  /** The room it leaves on its left and above it; null where that is no length. */
  readonly margin: (element: Element) => PerAxis<number | null>;
  /** Whether its own style takes it from where what is around it puts it. */
  readonly moved: (element: Element) => boolean;
  /** The room it leaves on the left and at the top of what it holds; null where that is no length. */
  readonly padding: (element: Element) => PerAxis<number | null>;
  /** Whether it has a line or a fill of its own. */
  readonly painted: (element: Element) => boolean;
  /** Whether a picture is behind what it holds. */
  readonly pictured: (element: Element) => boolean;
  /** Whether it is positioned out of the flow. */
  readonly placed: (element: Element) => boolean;
  /** Where one out of the flow is drawn, from the left and the top of what is around it. */
  readonly placedAt: (element: Element) => PerAxis<Place>;
  /** Whether it lays its children out from the last to the first. */
  readonly reversed: (element: Element) => boolean;
  /** Whether it shows anything, whatever is around it. */
  readonly shown: (element: Element) => boolean;
  /** How wide and how tall it is drawn in pixels; null where either is not said in a length. */
  readonly size: (
    element: Element
  ) => { readonly height: number; readonly width: number } | null;
  /** Whether the page draws it for a control. */
  readonly stands: (element: Element) => boolean;
  /** Whether nobody sees it: it shows nothing, is see-through, or is a pixel large at most. */
  readonly unseen: (element: Element) => boolean;
}

/** A component that stands for markup, and how many of each thing it leaves out of it. */
export interface Named extends Control {
  readonly left?: Partial<Record<WarningKind, number>>;
  /** Whether it has a look of its own that no style says. */
  readonly looks?: boolean;
  /** What the page has beside it that comes in as it: the control it hides for it, a tick over its box. */
  readonly stoodInFor?: readonly Element[];
}

/** A component that takes some of what an element holds as its props: the rest is its children. */
export interface Holder extends Named {
  readonly taken: readonly Element[];
}

const TEXT = 3;
const SAYS_RE = /[\p{L}\p{N}]/u;
/** What is drawn for the arrow of a component: one sign alone (`+`, `▾`). */
export const MARK_RE = /^[^\p{L}\p{N}\p{Emoji_Presentation}]\uFE0F?$/u;
const SPACE_RE = /\s+/g;
const SPACES_RE = /\s+/;
export const LETTER_RE = /\p{L}/u;
/** What is pressed: a link or a button. */
export const PRESSED = "a, button, [role=button]";
/** What a browser draws itself: a field, a measure, a picture or a player. */
export const NATIVE =
  "audio, canvas, embed, iframe, img, input:not([type=hidden]), meter, object, picture, progress, select, textarea, video";
/** What no prop of a menu, a bar or a dialog can say. */
export const HELD = `${NATIVE}, [role=checkbox], [role=radio], [role=switch]`;

export const collapsed = (text: string | null) =>
  (text ?? "").replace(SPACE_RE, " ").trim();
/** An attribute as it is written, its ends trimmed; undefined for an empty one. */
export const written = (element: Element, name: string): string | undefined =>
  element.getAttribute(name)?.trim() || undefined;
/** An attribute read as a line of words. */
export const attribute = (element: Element, name: string): string | undefined =>
  collapsed(element.getAttribute(name)) || undefined;
export const isElement = <T extends Node>(node: T): node is Element & T =>
  "tagName" in node;

export const tagOf = (element: Element) => element.tagName.toLowerCase();

/** The text of an element's elements that `reads` takes, a new line a space. */
const textIn = (
  element: Element,
  reads: (element: Element) => boolean
): string =>
  [...element.childNodes]
    .map((node) => {
      if (node.nodeType === TEXT) {
        return node.textContent ?? "";
      }
      if (!(isElement(node) && reads(node))) {
        return "";
      }
      return tagOf(node) === "br" ? " " : textIn(node, reads);
    })
    .join("");
/** The words an element shows, those for screen readers alone and those in `without` left out. */
export const shownWords = (
  element: Element,
  drawn: Drawn,
  without: ReadonlySet<Element> = new Set()
): string =>
  collapsed(
    textIn(element, (inner) => !without.has(inner) && drawn.shown(inner))
  );

/** What an element shows: its elements that are shown, and its text. */
export const shownNodes = (element: Element, drawn: Drawn): ChildNode[] =>
  [...element.childNodes].filter((node) =>
    isElement(node) ? drawn.shown(node) : node.nodeType === element.TEXT_NODE
  );

export const isSvg = (element: Element) => tagOf(element) === "svg";

/** The lines of words nodes show, a `<br>` the end of one, a drawing left out. */
export const linesOf = (
  nodes: readonly ChildNode[],
  apart: boolean,
  drawn: Drawn
): string[] => {
  const lines: string[] = [];
  let line = "";
  const end = () => {
    lines.push(collapsed(line));
    line = "";
  };
  const read = (node: ChildNode, isApart: boolean) => {
    const breaks = isApart || !drawn.flows(node);
    if (breaks) {
      end();
    }
    if (!isElement(node)) {
      line += node.textContent ?? "";
    } else if (tagOf(node) === "br") {
      end();
    } else if (!isSvg(node)) {
      const isApartInside = drawn.apart(node);
      for (const child of shownNodes(node, drawn)) {
        read(child, isApartInside);
      }
    }
    if (breaks) {
      end();
    }
  };
  for (const node of nodes) {
    read(node, apart);
  }
  end();
  return lines.filter((words) => words !== "");
};

/** Whether a picture in an element comes before its words: an icon, not the arrow at its end. */
export const isIcon = (svg: Element, around: Element) => {
  for (
    let at: Element | null = svg;
    at && at !== around;
    at = at.parentElement
  ) {
    for (let next = at.nextSibling; next; next = next.nextSibling) {
      if (SAYS_RE.test(next.textContent ?? "")) {
        return true;
      }
    }
  }
  return false;
};

/** What each id an attribute of another names is of, in the same markup. */
const ofIdsIn = (element: Element, name: string): (Element | undefined)[] => {
  const ids = attribute(element, name)?.split(SPACES_RE);
  const known = ids && [...element.ownerDocument.querySelectorAll("[id]")];
  return ids?.map((id) => known?.find((other) => other.id === id)) ?? [];
};

/** The element an attribute of another names first by its id. */
export const namedBy = (element: Element, name: string): Element | undefined =>
  ofIdsIn(element, name)[0];

/** An element and all it shows, in their order. */
export const shownInside = (element: Element, drawn: Drawn): Element[] => [
  element,
  ...[...element.children]
    .filter(drawn.shown)
    .flatMap((child) => shownInside(child, drawn)),
];

/** Whether an element shows, and every box from it out to `root`. */
export const showsIn = (
  element: Element,
  root: Element,
  drawn: Drawn
): boolean =>
  element === root ||
  (drawn.shown(element) &&
    (!element.parentElement || showsIn(element.parentElement, root, drawn)));

/** The labels of a field: those for its id, and the one around it. */
export const labelsOf = (field: Element): Element[] => {
  const around = field.closest("label");
  return [
    ...(field.id === ""
      ? []
      : [...field.ownerDocument.getElementsByTagName("label")].filter(
          (label) => label.getAttribute("for") === field.id
        )),
    ...(around ? [around] : []),
  ];
};

/** The elements the names of a control are in, by the ids it gives. */
const namesOf = (field: Element) =>
  ofIdsIn(field, "aria-labelledby").filter((found) => found !== undefined);

/** Whether words that are shown name a control. */
export const isNamedInView = (field: Element, drawn: Drawn): boolean => {
  const { body } = field.ownerDocument;
  const itself = new Set([field]);
  return [...namesOf(field), ...labelsOf(field)].some(
    (label) =>
      showsIn(label, body, drawn) && shownWords(label, drawn, itself) !== ""
  );
};

/**
 * What a control is called for screen readers alone; undefined where words that are shown name it, or
 * none do. What a field holds is no name: it may be a secret.
 */
export const hiddenNameOf = (
  field: Element,
  drawn: Drawn
): string | undefined => {
  const words = (elements: readonly Element[]) =>
    collapsed(
      elements
        .map((label) => textIn(label, (inner) => !inner.matches(HELD)))
        .join(" ")
    );
  return isNamedInView(field, drawn)
    ? undefined
    : words(namesOf(field)) ||
        attribute(field, "aria-label") ||
        words(labelsOf(field)) ||
        undefined;
};

/** Whether all an element shows is in the `known` ones: no other words, nor anything pressed or filled in. */
export const holdsOnly = (
  element: Element,
  known: ReadonlySet<Element>,
  drawn: Drawn
): boolean =>
  [...element.childNodes].every((node) => {
    if (node.nodeType === TEXT) {
      return collapsed(node.textContent) === "";
    }
    return (
      !isElement(node) ||
      known.has(node) ||
      !drawn.shown(node) ||
      (!node.matches(`${HELD}, ${PRESSED}`) && holdsOnly(node, known, drawn))
    );
  });

/** Every one of a list, or null when one of them is null. */
export const every = <T>(list: readonly (T | null)[]): T[] | null => {
  const found = list.filter((one) => one !== null);
  return found.length === list.length ? found : null;
};

/** A component with the props that say something. */
export const control = (component: string, props: Props): Control => ({
  component,
  props: Object.fromEntries(
    Object.entries(props).filter(
      (entry): entry is [string, JsonValue] => entry[1] !== undefined
    )
  ),
});
