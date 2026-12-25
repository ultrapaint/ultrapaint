/**
 * The sizes a stylesheet declares for an element, in pixels: happy-dom knows no layer and no
 * nested rule, so the cascade is worked out here, as far as the canvas's stylesheet and the
 * starter's go. What only a layout gives (a width that follows the text) is not known here:
 * `pnpm measure:components` measures it in a browser.
 */
import {
  parseNumber,
  ROOT_PX,
  resolveCalc,
  resolveVars,
  toPx,
} from "@ultrapaint/contracts/token-value";
import postcss, { type ChildNode, type Container } from "postcss";

/** The screen the media queries are asked about, in pixels. */
const SCREEN = 1024;
const INHERITED = new Set(["font-size", "line-height"]);
/** The variables Tailwind registers as not inherited. */
const NOT_INHERITED = "--tw-";
const SIDES = ["top", "right", "bottom", "left"] as const;
const PADDINGS = SIDES.map((side) => `padding-${side}`);
const SIZES = [
  "height",
  "width",
  "min-height",
  "min-width",
  "max-height",
  "max-width",
] as const;
/** The sizes that are none where nothing declares them. */
const NONE_AT_FIRST = [...PADDINGS, "min-height", "min-width"];
const READ = new Set<string>([...INHERITED, ...PADDINGS, ...SIZES]);

interface Rule {
  readonly declared: ReadonlyMap<string, string>;
  /** What the element itself must have, asked before the whole selector is. */
  readonly key: { readonly class?: string; readonly slot?: string };
  /** The rules' order: what is `!important` last, then by layer, by weight and by place. */
  readonly rank: readonly [
    important: number,
    layer: number,
    weight: number,
    place: number,
  ];
  readonly selector: string;
}

/** `text` cut at each `mark` outside brackets. */
const splitAt = (text: string, mark: string): string[] => {
  const out = [""];
  let depth = 0;
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i] ?? "";
    if (c === "\\") {
      out[out.length - 1] += c + (text[i + 1] ?? "");
      i += 1;
      continue;
    }
    if ("([".includes(c)) {
      depth += 1;
    } else if (")]".includes(c)) {
      depth -= 1;
    }
    if (c === mark && depth === 0) {
      out.push("");
    } else {
      out[out.length - 1] += c;
    }
  }
  return out.map((s) => s.trim());
};

const SIMPLE_RE =
  /\\.|\[[^\]]*\]|#[\w-]+|\.(?:\\.|[\w-])+|::?[\w-]+|(?<![\w-])[a-z][\w-]*/gi;
const PSEUDO_OF_LIST_RE = /:(is|not|has|where)\(/;

/** The part of `text` inside the bracket opened before `from`, and where it is closed. */
const insideFrom = (text: string, from: number) => {
  let depth = 1;
  let to = from;
  while (depth > 0 && to < text.length) {
    const c = text[to];
    depth += Number(c === "(") - Number(c === ")");
    to += 1;
  }
  return { inside: text.slice(from, to - 1), to };
};

/** A selector's weight: ids, then classes, attributes and states, then names. */
const weightOf = (selector: string): number => {
  const list = selector.match(PSEUDO_OF_LIST_RE);
  if (list) {
    const { inside, to } = insideFrom(
      selector,
      (list.index ?? 0) + list[0].length
    );
    const inner =
      list[1] === "where" ? 0 : Math.max(...splitAt(inside, ",").map(weightOf));
    return (
      inner + weightOf(`${selector.slice(0, list.index)} ${selector.slice(to)}`)
    );
  }
  return (selector.match(SIMPLE_RE) ?? []).reduce((sum, simple) => {
    if (simple.startsWith("\\")) {
      return sum;
    }
    if (simple.startsWith("#")) {
      return sum + 10_000;
    }
    return sum + (".[:".includes(simple[0] ?? "") ? 100 : 1);
  }, 0);
};

/** The four sides of a shorthand's value. */
const sidesOf = (value: string) => {
  const [top = "", right = top, bottom = top, left = right] = splitAt(
    value,
    " "
  );
  return [top, right, bottom, left];
};

/** A declaration as those of the sizes read, the script being written from left to right. */
const longhandsOf = (name: string, value: string): [string, string][] => {
  const [start = "", end = start] = splitAt(value, " ");
  switch (name) {
    case "padding":
      return sidesOf(value).map((v, i) => [PADDINGS[i] ?? "", v]);
    case "padding-block":
      return [
        ["padding-top", start],
        ["padding-bottom", end],
      ];
    case "padding-inline":
      return [
        ["padding-left", start],
        ["padding-right", end],
      ];
    case "padding-inline-start":
      return [["padding-left", value]];
    case "padding-inline-end":
      return [["padding-right", value]];
    case "font":
      return value === "inherit"
        ? [...INHERITED].map((n) => [n, "inherit"])
        : [];
    default:
      return READ.has(name) || name.startsWith("--") ? [[name, value]] : [];
  }
};

/** Whether an element is what a compound says, by happy-dom and, for a list in it, by {@link matches}. */
const isCompound = (el: Element, compound: string): boolean => {
  const list = compound.match(PSEUDO_OF_LIST_RE);
  if (!list) {
    return el.matches(compound || "*");
  }
  const { inside, to } = insideFrom(
    compound,
    (list.index ?? 0) + list[0].length
  );
  const isListed =
    list[1] === "has"
      ? [...el.querySelectorAll("*")].some((inner) => matches(inner, inside))
      : matches(el, inside) === (list[1] !== "not");
  return (
    isListed &&
    isCompound(el, compound.slice(0, list.index) + compound.slice(to))
  );
};

/** Each selector's list as the compounds and marks of its members: a rule is asked about every element. */
const stepsBySelector = new Map<string, readonly (readonly string[])[]>();
const stepsOf = (selector: string) => {
  const before = stepsBySelector.get(selector);
  if (before) {
    return before;
  }
  const steps = splitAt(selector, ",").map((whole) =>
    splitAt(whole, " ").filter(Boolean)
  );
  stepsBySelector.set(selector, steps);
  return steps;
};

/** The elements the steps before a mark may be: the ones a compound is under, or its one neighbour. */
const beforeOf = (el: Element, mark: string): Element[] => {
  if (mark === ">" || mark === "+") {
    const one = mark === ">" ? el.parentElement : el.previousElementSibling;
    return one ? [one] : [];
  }
  const outer: Element[] = [];
  for (let up = el.parentElement; up; up = up.parentElement) {
    outer.push(up);
  }
  return outer;
};

/** Whether an element is the last of the steps, with the others before it. */
const isAtEndOf = (steps: readonly string[], el: Element): boolean => {
  const mark = steps.at(-2);
  return (
    isCompound(el, steps.at(-1) ?? "*") &&
    (mark === undefined ||
      beforeOf(el, mark).some((at) =>
        isAtEndOf(steps.slice(0, mark === ">" || mark === "+" ? -2 : -1), at)
      ))
  );
};

/** Whether an element matches a selector: happy-dom knows no list of whole selectors in `:is`. */
const matches = (el: Element, selector: string): boolean =>
  stepsOf(selector).some((steps) => isAtEndOf(steps, el));

const WIDTH_RE = /^\(width >= ([\d.]+)rem\)$/;
/** Whether a query holds on the screen, with nothing hovered. */
const holds = (query: string) =>
  Number(query.match(WIDTH_RE)?.[1] ?? Number.POSITIVE_INFINITY) * ROOT_PX <=
  SCREEN;

const KEY_RE = /^(?:\.((?:\\.|[\w-])+)|\[data-slot="([\w-]+)"\])/;
/** What a selector's last compound asks of the element itself. */
const keyOf = (selector: string): Rule["key"] => {
  const last = splitAt(selector, " ").at(-1) ?? "";
  const [, name, slot] = last.match(KEY_RE) ?? [];
  return {
    ...(name ? { class: name.replaceAll("\\", "") } : {}),
    ...(slot ? { slot } : {}),
  };
};

/** What a rule's own declarations say of the sizes, the `!important` ones or the others. */
const declaredIn = (nodes: readonly ChildNode[], important: boolean) =>
  new Map(
    nodes.flatMap((node) =>
      node.type === "decl" && Boolean(node.important) === important
        ? longhandsOf(node.prop, node.value)
        : []
    )
  );

/** The selectors of a rule in others, without those of what is no element. */
const nestedIn = (outer: readonly string[], selector: string) => {
  const own = splitAt(selector, ",").filter((s) => !s.includes("::"));
  return outer.length === 0
    ? own
    : own.flatMap((s) =>
        outer.map((o) => (s.includes("&") ? s.replaceAll("&", o) : `${o} ${s}`))
      );
};

/** The rules of a stylesheet that say something of a size, for {@link sizesIn}. */
export const rulesOf = (css: string): readonly Rule[] => {
  const layers: string[] = [];
  const rules: Rule[] = [];
  /** Takes what is declared at one place, once per selector it is declared for. */
  const take = (
    nodes: readonly ChildNode[],
    selectors: readonly string[],
    layer: string | null
  ) => {
    for (const important of [false, true]) {
      const declared = declaredIn(nodes, important);
      if (declared.size === 0) {
        continue;
      }
      const at =
        layer === null ? Number.MAX_SAFE_INTEGER : layers.indexOf(layer);
      rules.push(
        ...selectors.map((selector, i) => ({
          declared,
          key: keyOf(selector),
          rank: [
            Number(important),
            at,
            weightOf(selector),
            rules.length + i,
          ] as const,
          selector,
        }))
      );
    }
  };
  const visit = (
    nodes: Container["nodes"] | undefined,
    selectors: readonly string[],
    layer: string | null
  ) => {
    take(nodes ?? [], selectors, layer);
    for (const node of nodes ?? []) {
      if (node.type === "rule") {
        visit(node.nodes, nestedIn(selectors, node.selector), layer);
      } else if (node.type === "atrule" && node.name === "layer") {
        const names = splitAt(node.params, ",");
        layers.push(...names.filter((n) => !layers.includes(n)));
        visit(node.nodes, selectors, names[0] ?? null);
      } else if (
        node.type === "atrule" &&
        node.name === "media" &&
        holds(node.params)
      ) {
        visit(node.nodes, selectors, layer);
      }
    }
  };
  visit(postcss.parse(css).nodes, [], null);
  return rules.toSorted(({ rank: a }, { rank: b }) => {
    const at = a.findIndex((n, i) => n !== b[i]);
    return (a[at] ?? 0) - (b[at] ?? 0);
  });
};

/** A length in pixels, or a plain number. */
const numberOf = (text: string, em: number): number | undefined =>
  toPx(text, { em }) ?? parseNumber(text) ?? undefined;

/** The innermost brackets of a sum, with the function they are of. */
const INNERMOST_RE = /(calc|max|min)?\(([^()]*)\)/;

/** What a value with no variable comes to, `1.4286` or `20px`; undefined for what only a layout knows. */
const workedOut = (value: string, em: number): string | undefined => {
  let text = value;
  for (
    let found = text.match(INNERMOST_RE);
    found;
    found = text.match(INNERMOST_RE)
  ) {
    const [whole, name, inside = ""] = found;
    const sums = inside.split(",").map((part) => resolveCalc(`calc(${part})`));
    const numbers = sums.map((part) => numberOf(part ?? "", em) ?? Number.NaN);
    const wanted = name === "min" ? Math.min(...numbers) : Math.max(...numbers);
    const sum = sums[numbers.indexOf(wanted)];
    if (!sum) {
      return;
    }
    text = text.replace(whole, () => sum);
  }
  return numberOf(text, em) === undefined ? undefined : text;
};

/** In pixels, or `laid out` for one declared that only a layout knows: `max-content`, a share. */
export type Size = number | "laid out";

interface Computed {
  readonly fontSize: number;
  /** In pixels, or how many times the text size: a number is inherited as one. */
  readonly line: { readonly by: "size" | "pixels"; readonly value: number };
  readonly named: ReadonlyMap<string, string>;
  /** What is declared, by name. */
  readonly sizes: ReadonlyMap<string, Size>;
}

/** The page the element is on: 16 pixels, on lines of half as much again. */
const PAGE: Computed = {
  fontSize: ROOT_PX,
  line: { by: "size", value: 1.5 },
  named: new Map(),
  sizes: new Map(),
};

/** The sizes an element is declared to have, by name, without those nothing declares. */
export type Sizes = Readonly<Record<string, Size>>;

/** Reads the sizes a stylesheet's rules declare for elements. */
export const sizesIn = (rules: readonly Rule[]) => {
  const seen = new WeakMap<Element, Computed>();
  // A frame's variables are its host's, and so its outermost element's here.
  const root = new Map(
    rules
      .filter((r) => r.selector === ":root" || r.selector === ":host")
      .flatMap((r) => [...r.declared])
  );
  const holdsFor = (el: Element, { key, selector }: Rule) =>
    (key.class === undefined || el.classList.contains(key.class)) &&
    (key.slot === undefined || el.getAttribute("data-slot") === key.slot) &&
    matches(el, selector);

  const computed = (el: Element): Computed => {
    const before = seen.get(el);
    if (before) {
      return before;
    }
    const outer = el.parentElement
      ? computed(el.parentElement)
      : { ...PAGE, named: root };
    const declared = new Map(
      rules.flatMap((rule) => (holdsFor(el, rule) ? [...rule.declared] : []))
    );
    const named = new Map(
      [...outer.named, ...declared].filter(
        ([name]) =>
          name.startsWith("--") &&
          (!name.startsWith(NOT_INHERITED) || declared.has(name))
      )
    );
    const read = (name: string, em: number) => {
      const value = declared.get(name);
      if (value === undefined) {
        return;
      }
      const text = workedOut(
        resolveVars(value, (variable) => named.get(variable)?.trim()),
        em
      );
      return text === undefined
        ? undefined
        : {
            isNumber: parseNumber(text) !== null,
            value: numberOf(text, em) ?? 0,
          };
    };
    const fontSize = read("font-size", outer.fontSize)?.value ?? outer.fontSize;
    const line = read("line-height", fontSize);
    const own: Computed = {
      fontSize,
      line: line
        ? {
            by: line.isNumber ? "size" : "pixels",
            value: line.value,
          }
        : outer.line,
      named,
      sizes: new Map(
        [...PADDINGS, ...SIZES].flatMap((name) => {
          const value =
            declared.get(name) === "inherit"
              ? (outer.sizes.get(name) ?? 0)
              : (read(name, fontSize)?.value ?? "laid out");
          return declared.has(name) ? [[name, value] as const] : [];
        })
      ),
    };
    seen.set(el, own);
    return own;
  };

  return (el: Element): Sizes => {
    const { fontSize, line, sizes } = computed(el);
    return {
      "font-size": fontSize,
      "line-height": line.by === "size" ? line.value * fontSize : line.value,
      ...Object.fromEntries(NONE_AT_FIRST.map((name) => [name, 0])),
      ...Object.fromEntries(sizes),
    };
  };
};
