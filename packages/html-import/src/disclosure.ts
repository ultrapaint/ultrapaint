/**
 * What opens and closes in its page (`details`) as the system component Collapsible, and a run of
 * them as one Accordion (ADR 0010): a summary its label, what is under it the words of a section or
 * the component's children. What is closed is carried too, as the browser holds it. Pure, and reads
 * the DOM it is given.
 */
import {
  attribute,
  collapsed,
  control,
  type Drawn,
  every,
  HELD,
  type Holder,
  isElement,
  PRESSED,
} from "./markup.ts";

const DETAILS = "details";
/** What a browser calls one with no summary. */
const UNNAMED = "Details";
/** What a line of words is not, wherever it is in what a section holds. */
const NOT_WORDS = `blockquote, dl, h1, h2, h3, h4, h5, h6, hr, ol, pre, svg, table, ul, ${HELD}, ${PRESSED}, ${DETAILS}`;
const SAYS_RE = /[\p{L}\p{N}]/u;
/** What a summary draws for the arrow of its component: one sign alone (`+`, `▾`). */
const MARK_RE = /^[^\p{L}\p{N}\p{Emoji_Presentation}]\uFE0F?$/u;

const isDetails = (element: Element | null | undefined): element is Element =>
  element?.tagName.toLowerCase() === DETAILS;

const shownNodes = (element: Element, drawn: Drawn): ChildNode[] =>
  [...element.childNodes].filter((node) =>
    isElement(node) ? drawn.shown(node) : node.nodeType === element.TEXT_NODE
  );

const isSvg = (element: Element) => element.tagName.toLowerCase() === "svg";

/** Whether a picture in a summary comes before its words: an icon, not the arrow at its end. */
const isIcon = (svg: Element, summary: Element) => {
  for (
    let at: Element | null = svg;
    at && at !== summary;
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

/** The lines of words nodes show, a `<br>` the end of one, a drawing left out. */
const linesOf = (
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
    } else if (node.tagName.toLowerCase() === "br") {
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

interface Section {
  /** What it holds, when that is one line of words or nothing; null for what its children are. */
  readonly body: string | null;
  readonly details: Element;
  /** How many formatted words its label and its body hold. */
  readonly formatted: number;
  /** How many icons its label has, which the component's has no place for. */
  readonly icons: number;
  readonly label: string;
  readonly open: boolean;
  readonly summary: Element | undefined;
}

const leftOf = (sections: readonly Section[]) => ({
  inline: sections.reduce((sum, section) => sum + section.formatted, 0),
  svg: sections.reduce((sum, section) => sum + section.icons, 0),
});

const sectionOf = (
  details: Element,
  drawn: Drawn,
  /** Whether its words can be a prop, as a section of an Accordion has them. */
  says: boolean
): Section | null => {
  const summary = [...details.children].find(
    (child) => child.tagName.toLowerCase() === "summary"
  );
  const lines = summary
    ? linesOf(shownNodes(summary, drawn), drawn.apart(summary), drawn).filter(
        (line) => !MARK_RE.test(line)
      )
    : [UNNAMED];
  const label = lines.at(0);
  if (
    label === undefined ||
    lines.length > 1 ||
    summary?.querySelector(`${HELD}, ${PRESSED}`)
  ) {
    return null;
  }
  const inside = shownNodes(details, drawn).filter((node) => node !== summary);
  const words = linesOf(inside, drawn.apart(details), drawn);
  const held =
    says &&
    inside
      .filter(isElement)
      .flatMap((element) => [element, ...element.querySelectorAll("*")])
      .some((element) => element.matches(NOT_WORDS) || drawn.pictured(element));
  const body = !says || held || words.length > 1 ? null : (words[0] ?? "");
  const formatted = (element: Element | undefined) =>
    element
      ? [...element.querySelectorAll("*")].filter(drawn.formats).length
      : 0;
  return {
    body,
    details,
    // What it holds as its children says its own formatting as it comes in.
    formatted: formatted(body === null ? summary : details),
    icons: [...(summary?.querySelectorAll("svg") ?? [])].filter(
      (svg) => summary && drawn.shown(svg) && isIcon(svg, summary)
    ).length,
    label,
    open: details.hasAttribute("open"),
    summary,
  };
};

/** The one shown right beside a `details`, when it is another and nothing is between them. */
const beside = (
  details: Element,
  way: "nextSibling" | "previousSibling",
  drawn: Drawn
): Element | undefined => {
  let node = details[way];
  while (
    node &&
    (isElement(node)
      ? !drawn.shown(node)
      : node.nodeType !== details.TEXT_NODE ||
        collapsed(node.textContent) === "")
  ) {
    node = node[way];
  }
  return node && isElement(node) && isDetails(node) && !drawn.placed(node)
    ? node
    : undefined;
};

/** What a disclosure comes in as. */
export interface Disclosure extends Holder {
  /** The `details` whose content is the component's children; undefined when its props say it all. */
  readonly holder?: Element;
  /** The `details` it stands for, in their order. */
  readonly sections: readonly Element[];
}

/**
 * A run of `details`, one under the other, as one Accordion. Null for a run the Accordion cannot
 * say: its children go in one section, the first that is open or else the first, so any other
 * holds one line of words or nothing.
 */
const accordionOf = (
  run: readonly Element[],
  drawn: Drawn
): Disclosure | null => {
  const sections = every(run.map((details) => sectionOf(details, drawn, true)));
  if (!sections) {
    return null;
  }
  const open = sections.filter((section) => section.open);
  const holder = open[0] ?? sections[0];
  const labels = new Set(sections.map((section) => section.label));
  if (
    labels.size < run.length ||
    sections.some((section) => section.body === null && section !== holder)
  ) {
    return null;
  }
  // A browser closes the others only where all share a name.
  const names = new Set(run.map((details) => attribute(details, "name")));
  const multiple = names.size > 1 || names.has(undefined);
  const value = (multiple ? open : open.slice(0, 1)).map(({ label }) => label);
  return {
    ...control("Accordion", {
      items: sections.map(({ body, label }) =>
        body ? { description: body, label } : label
      ),
      multiple: multiple || undefined,
      value: value.length > 0 ? value : undefined,
    }),
    holder: holder?.body === null ? holder.details : undefined,
    left: leftOf(sections),
    sections: run,
    taken: sections.flatMap(({ body, details, summary }) => [
      ...(summary ? [summary] : []),
      ...(body === null ? [] : [...details.children]),
    ]),
  };
};

/**
 * A `details` as what it comes in as: the Accordion its run starts where `inRuns`, when the project
 * has one and they are laid one under the other, or a Collapsible. Null for any other element, and for one
 * whose summary holds more than a line of words.
 */
export const disclosureOf = (
  element: Element,
  inRuns: boolean,
  drawn: Drawn
): Disclosure | null => {
  if (!isDetails(element)) {
    return null;
  }
  if (
    inRuns &&
    !drawn.placed(element) &&
    !beside(element, "previousSibling", drawn)
  ) {
    const run = [element];
    for (
      let next = beside(element, "nextSibling", drawn);
      next;
      next = beside(next, "nextSibling", drawn)
    ) {
      run.push(next);
    }
    const accordion = run.length > 1 ? accordionOf(run, drawn) : null;
    if (accordion) {
      return accordion;
    }
  }
  const section = sectionOf(element, drawn, false);
  return (
    section && {
      ...control("Collapsible", {
        label: section.label,
        open: section.open || undefined,
      }),
      holder: element,
      left: leftOf([section]),
      sections: [element],
      taken: section.summary ? [section.summary] : [],
    }
  );
};
