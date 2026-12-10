/**
 * The content brief (ADR 0021): a page or a container as words, for a round of variations that
 * starts from a different layout or from nothing. It holds what a take must keep (every text in
 * reading order, images by asset and alt, components with the props that are words, where each
 * link leads, the page's states) and one line on today's layout, given as what to avoid. A text
 * or an image has none: its takes are always of this design.
 */
import type { DesignNode, InstanceNode } from "@ultrapaint/contracts/document";
import { childrenOf, isContainer } from "./tree.ts";

/** The page a thing is drawn in, as the brief names it. */
export interface BriefPage {
  readonly name: string;
  /** The URL it serves; absent for none. */
  readonly route?: string | undefined;
  /** Its states, by name (`orders@empty.page.json` is `empty`). */
  readonly states: readonly string[];
}

/** One node met on the walk, and whether it or a node around it is hidden. */
interface Met {
  readonly hidden: boolean;
  readonly node: DesignNode;
}

function* reading(node: DesignNode, hidden = false): Generator<Met> {
  const now = hidden || node.hidden === true;
  yield { hidden: now, node };
  for (const child of childrenOf(node)) {
    yield* reading(child, now);
  }
}

const quoted = (words: string) => JSON.stringify(words.trim());
const marked = (line: string, hidden: boolean) =>
  hidden ? `${line} (hidden)` : line;

/** A short name of what a node is, as the layout line and the texts list say it. */
const kindOf = (node: DesignNode): string => {
  switch (node.type) {
    case "text":
      return node.role === "heading" ? `heading ${node.level ?? 1}` : "text";
    case "instance":
      return node.component;
    case "image":
      return "image";
    default:
      return node.type;
  }
};

/** How a thing lays its content out, as the layout line opens: "a column". */
const arrangementOf = (node: DesignNode): string =>
  node.type === "page" ? (node.direction ?? "column") : kindOf(node);

/** Equal neighbours said once with how many: "column ×2". */
const counted = (items: readonly string[]): string[] => {
  const out: { item: string; n: number }[] = [];
  for (const item of items) {
    const last = out.at(-1);
    if (last?.item === item) {
      last.n += 1;
    } else {
      out.push({ item, n: 1 });
    }
  }
  return out.map(({ item, n }) => (n > 1 ? `${item} ×${n}` : item));
};

/** The top two levels of a thing and the components there, named as what to avoid. */
const layoutLine = (thing: DesignNode): string => {
  const children = childrenOf(thing);
  if (children.length === 0) {
    return `Today's layout, to avoid: a ${arrangementOf(thing)}, empty.`;
  }
  const parts = children.map((child) => {
    const inside = childrenOf(child);
    return isContainer(child) && inside.length > 0
      ? `a ${kindOf(child)} (${counted(inside.map(kindOf)).join(", ")})`
      : kindOf(child);
  });
  return `Today's layout, to avoid: a ${arrangementOf(thing)} of ${counted(parts).join(", ")}.`;
};

/** An instance's props whose values are words, tokens left out: `variant: primary`. */
const wordProps = (node: InstanceNode): string[] =>
  Object.entries(node.props ?? {})
    .filter(
      (entry): entry is [string, string] =>
        typeof entry[1] === "string" &&
        entry[1].trim() !== "" &&
        !entry[1].startsWith("$")
    )
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([name, value]) => `${name}: ${value}`);

const componentLine = (node: InstanceNode) => {
  const props = wordProps(node);
  return [
    node.component,
    node.text?.trim() ? quoted(node.text) : "",
    props.length > 0 ? `(${props.join(", ")})` : "",
  ]
    .filter(Boolean)
    .join(" ");
};

/** What a link is pressed on, as a person reads it. */
const linkLabel = (node: DesignNode) => {
  if (node.type === "text" || (node.type === "instance" && node.text)) {
    return quoted(node.text ?? "");
  }
  return node.name ? node.name : `a ${kindOf(node)}`;
};

/** Where a thing is drawn: on a page, in a component's main tree, or beside the pages (null). */
export type BriefPlace = BriefPage | { readonly component: string } | null;

/** Where the thing is: its page and URL, its component, or beside the pages. */
const whereLine = (thing: DesignNode, place: BriefPlace) => {
  if (place === null) {
    return "Beside the pages, on no page.";
  }
  if ("component" in place) {
    return `In the component ${place.component}'s main tree.`;
  }
  const page = place;
  const at = page.route === undefined ? "which has no URL" : `at ${page.route}`;
  const whole = thing.type === "page";
  const states =
    page.states.length > 0
      ? ` ${whole ? "Its" : "The page's"} states: ${page.states.join(", ")}.`
      : "";
  return `${whole ? "The page" : "On the page"} ${page.name}, ${at}.${states}`;
};

const section = (title: string, lines: readonly string[]) =>
  lines.length > 0 ? [title, ...lines.map((l) => `- ${l}`)] : [];

/** The lists a brief gathers on its walk. */
interface Lists {
  readonly components: string[];
  readonly images: string[];
  readonly links: string[];
  readonly texts: string[];
}

/** Where a node's links lead: its words' and its own. */
const linksOf = (node: DesignNode): string[] => [
  ...(node.type === "text"
    ? (node.runs ?? []).flatMap((run) =>
        run.link ? [`${quoted(run.text)} → ${run.link}`] : []
      )
    : []),
  ...(node.link ? [`${linkLabel(node)} → ${node.link}`] : []),
];

/** A node met on the walk, written into the list it belongs in. */
const note = (lists: Lists, { hidden, node }: Met) => {
  if (node.type === "text" && node.text.trim() !== "") {
    const kind = kindOf(node);
    const words =
      kind === "text" ? quoted(node.text) : `${kind}: ${quoted(node.text)}`;
    lists.texts.push(marked(words, hidden));
  } else if (node.type === "image") {
    const alt = node.alt?.trim() ? `alt ${quoted(node.alt)}` : "no alt";
    lists.images.push(marked(`${node.src}, ${alt}`, hidden));
  } else if (node.type === "instance") {
    lists.components.push(marked(componentLine(node), hidden));
  }
  lists.links.push(...linksOf(node));
};

/**
 * The content brief of a page, a container or an instance, where it is drawn; null for a text or
 * an image.
 */
export const contentBrief = (
  thing: DesignNode,
  place: BriefPlace
): string | null => {
  if (thing.type === "text" || thing.type === "image") {
    return null;
  }
  const lists: Lists = { components: [], images: [], links: [], texts: [] };
  for (const met of reading(thing)) {
    note(lists, met);
  }
  return [
    whereLine(thing, place),
    ...section("Texts, in reading order:", lists.texts),
    ...section("Images:", lists.images),
    ...section("Components:", counted(lists.components)),
    ...section("Links:", lists.links),
    layoutLine(thing),
  ].join("\n");
};

/**
 * What a Fresh take starts from (ADR 0021): the thing emptied, its id, type and size alone, and
 * its place in a group, so that nothing of today's design is there to copy. An instance empties
 * to a column, its component being today's design too. A text or an image is given back as it
 * is: its takes are of this design.
 */
export const emptiedForFresh = (thing: DesignNode): DesignNode => {
  if (thing.type === "text" || thing.type === "image") {
    return thing;
  }
  const { height, id, width, x, y } = thing;
  return {
    children: [],
    id,
    type: thing.type === "instance" ? "column" : thing.type,
    ...(width !== undefined && { width }),
    ...(height !== undefined && { height }),
    ...(x !== undefined && { x }),
    ...(y !== undefined && { y }),
  } as DesignNode;
};
