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

/** What an element's style says of it, as the import reads it. */
export interface Drawn {
  /** Whether it lays its children out as items, each apart from the words beside it. */
  readonly apart: (element: Element) => boolean;
  /** The way a flex container lays its children out; null for any other box. */
  readonly direction: (element: Element) => "row" | "column" | null;
  /** Whether a node is in a line of words: text, or an inline element holding only words. */
  readonly flows: (node: ChildNode) => boolean;
  /** Whether it is hidden at every width of the page. */
  readonly folded: (element: Element) => boolean;
  /** Whether it formats its words, which a prop's have no formatting. */
  readonly formats: (element: Element) => boolean;
  /** Whether it has a line or a fill of its own. */
  readonly painted: (element: Element) => boolean;
  /** Whether a picture is behind what it holds. */
  readonly pictured: (element: Element) => boolean;
  /** Whether it is positioned out of the flow. */
  readonly placed: (element: Element) => boolean;
  /** Whether it lays its children out from the last to the first. */
  readonly reversed: (element: Element) => boolean;
  /** Whether it shows anything, whatever is around it. */
  readonly shown: (element: Element) => boolean;
}

/** A component that stands for markup, and how many of each thing it leaves out of it. */
export interface Named extends Control {
  readonly left?: Partial<Record<WarningKind, number>>;
}

/** A component that takes some of what an element holds as its props: the rest is its children. */
export interface Holder extends Named {
  readonly taken: readonly Element[];
}

const TEXT = 3;
const SPACE_RE = /\s+/g;
const SPACES_RE = /\s+/;
export const LETTER_RE = /\p{L}/u;
/** What is pressed: a link or a button. */
export const PRESSED = "a, button, [role=button]";
/** What no prop of a menu, a bar or a dialog can say. */
export const HELD =
  "audio, canvas, embed, iframe, img, input:not([type=hidden]), meter, object, picture, progress, select, textarea, video";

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

const textShown = (
  element: Element,
  drawn: Drawn,
  without: ReadonlySet<Element>
): string =>
  [...element.childNodes]
    .map((node) => {
      if (node.nodeType === TEXT) {
        return node.textContent ?? "";
      }
      if (!isElement(node) || without.has(node) || !drawn.shown(node)) {
        return "";
      }
      return node.tagName.toLowerCase() === "br"
        ? " "
        : textShown(node, drawn, without);
    })
    .join("");
/** The words an element shows, those for screen readers alone and those in `without` left out. */
export const shownWords = (
  element: Element,
  drawn: Drawn,
  without: ReadonlySet<Element> = new Set()
): string => collapsed(textShown(element, drawn, without));

/** The element an attribute of another names first by its id, in the same markup. */
export const namedBy = (
  element: Element,
  name: string
): Element | undefined => {
  const [id] = attribute(element, name)?.split(SPACES_RE) ?? [];
  return id === undefined
    ? undefined
    : [...element.ownerDocument.querySelectorAll("[id]")].find(
        (other) => other.id === id
      );
};

/** Whether an element shows, and every box from it out to `root`. */
export const showsIn = (
  element: Element,
  root: Element,
  drawn: Drawn
): boolean =>
  element === root ||
  (drawn.shown(element) &&
    (!element.parentElement || showsIn(element.parentElement, root, drawn)));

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
