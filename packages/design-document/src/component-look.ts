/**
 * A system component's look drawn over it (ADR 0015). The renderer marks every
 * instance of a system component with the component it is and the variant props it was given; a look, the style fields
 * of each part at its base, in each variant, in each state and in each state of one variant
 * (ADR 0015), becomes a stylesheet keyed on those marks, so the component keeps its behaviour and takes the design's look. The project's
 * looks are unlayered and come after the default looks' layer, so they win over it without
 * `!important`, and a property a look does not set stays the default's.
 */

import {
  COMPONENT_STATES,
  ROOT_SLOT,
} from "@ultrapaint/contracts/component-names";
import type {
  ComponentState,
  PartStyle,
  PartStyles,
  StateStyles,
} from "@ultrapaint/contracts/components";
import type { Border, Padding } from "@ultrapaint/contracts/document";
import type {
  Declarations,
  DeclaredValue,
} from "@ultrapaint/contracts/node-style";
import { ROLE_FALLBACKS } from "@ultrapaint/contracts/token-presets";
import { ITEMS, JUSTIFY, type StyleContext } from "./css.ts";

/** A system component's look as it is drawn: its file's fields, with what the catalogue says of it. */
export interface ComponentLook {
  /** Style fields every instance starts from, per part. */
  readonly base: PartStyles;
  /** The role each of its colour variables reads, by the variable's name (ADR 0013). */
  readonly colors?: Readonly<Record<string, string>> | undefined;
  readonly component: string;
  /** The member each variant axis starts in when an instance does not say. */
  readonly defaults: Readonly<Record<string, string>>;
  /** The optional parts it leaves out. */
  readonly hidden?: readonly string[] | undefined;
  /** Its parts, the root first: the order their rules are written in. */
  readonly parts: readonly string[];
  /** How deep in its root its parts are, for one that goes inside another of its own (`innerParts`). */
  readonly partsWithin?: number | undefined;
  /** A pointer on the component is on none of its parts but the one it is over. */
  readonly pointedByPart?: boolean | undefined;
  /** Style fields per state, per part. */
  readonly states: StateStyles;
  /** Style fields per variant axis, per member, per state, per part. */
  readonly variantStates?:
    | Readonly<Record<string, Readonly<Record<string, StateStyles>>>>
    | undefined;
  /** Style fields per variant axis, per member, per part. */
  readonly variants: Readonly<
    Record<string, Readonly<Record<string, PartStyles>>>
  >;
}

/** The attribute values the renderer puts on the root of a system component's instance. */
export const COMPONENT_ATTRIBUTE = "data-ed-c";
export const VARIANT_ATTRIBUTE = "data-ed-v";
export const STATE_ATTRIBUTE = "data-ed-state";
/**
 * What a system component's part outside its instance's element carries (ADR 0015): an overlay's popup,
 * portalled into the frame's body, is the component's as a portal, not as its root.
 */
const PORTAL_ATTRIBUTE = "data-ed-p";

const WHITESPACE_RE = /\s+/g;
const CSS_STRING_RE = /["\\\n\r\f]/g;

/** Props that are content, not a variant. */
const NOT_VARIANTS: ReadonlySet<string> = new Set(["children"]);

/**
 * `variant:outline size:sm` from an instance's props: every string, number and boolean prop,
 * whitespace in values replaced by `_`, sorted by key, so a look can match one token of it.
 */
export const variantAttributeOf = (
  props: Readonly<Record<string, unknown>> | undefined
): string =>
  Object.entries(props ?? {})
    .filter(
      ([key, value]) =>
        !NOT_VARIANTS.has(key) &&
        (typeof value === "string" ||
          typeof value === "number" ||
          typeof value === "boolean")
    )
    // An object's keys are distinct, so no two compare equal.
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(
      ([key, value]) =>
        `${key.replace(WHITESPACE_RE, "_")}:${String(value).replace(WHITESPACE_RE, "_")}`
    )
    .join(" ");

/** A value as the inside of a double-quoted CSS string. */
const cssString = (value: string): string =>
  value.replace(CSS_STRING_RE, (c) =>
    c === '"' || c === "\\" ? `\\${c}` : `\\${c.charCodeAt(0).toString(16)} `
  );

const attribute = (name: string, op: "" | "~" | "^" | "*", value: string) =>
  `[${name}${op}="${cssString(value)}"]`;

/** Padding on every side at once, or side by side. */
const paddingCss = (
  value: Padding,
  css: (v: string | number) => string
): Record<string, string> => {
  if (typeof value === "number" || typeof value === "string") {
    return { padding: css(value) };
  }
  const out: Record<string, string> = {};
  for (const side of ["top", "right", "bottom", "left"] as const) {
    const length = value[side];
    if (length !== undefined) {
      out[`padding-${side}`] = css(length);
    }
  }
  return out;
};

/**
 * A border. A width draws a line the way a node's border does, solid unless it says otherwise;
 * a colour alone recolours the code's own border without adding one.
 */
const borderCss = (
  border: Border,
  css: (v: string | number) => string
): Record<string, string> => {
  const out: Record<string, string> = {};
  if (border.color !== undefined) {
    out["border-color"] = css(border.color);
  }
  if (border.width !== undefined) {
    out["border-width"] = css(border.width);
  }
  if (border.style !== undefined || border.width !== undefined) {
    out["border-style"] = border.style ?? "solid";
  }
  return out;
};

/** The CSS of one part's style as declarations, kebab-case property to value, tokens resolved. */
const partStyleCss = (
  style: PartStyle,
  ctx: StyleContext
): Record<string, string> => {
  const { css } = ctx.resolver;
  const out: Record<string, string> = {};
  if (style.fill !== undefined) {
    out["background-color"] = css(style.fill);
  }
  if (style.color !== undefined) {
    out.color = css(style.color);
  }
  if (style.border) {
    Object.assign(out, borderCss(style.border, css));
  }
  if (style.radius !== undefined) {
    out["border-radius"] = css(style.radius);
  }
  if (style.padding !== undefined) {
    Object.assign(out, paddingCss(style.padding, css));
  }
  if (style.height !== undefined) {
    out.height = css(style.height);
  }
  if (style.width !== undefined) {
    out.width = css(style.width);
  }
  if (style.gap !== undefined) {
    out.gap = css(style.gap);
  }
  if (style.opacity !== undefined) {
    out.opacity = String(style.opacity);
  }
  if (style.shadow !== undefined) {
    out["box-shadow"] = ctx.resolver.shadow(style.shadow);
  }
  if (style.fontSize !== undefined) {
    out["font-size"] = css(style.fontSize);
  }
  if (style.fontWeight !== undefined) {
    out["font-weight"] =
      typeof style.fontWeight === "number"
        ? String(style.fontWeight)
        : css(style.fontWeight);
  }
  Object.assign(out, layoutCss(style));
  return out;
};

/** How a part lays out what it holds, and where it goes among its siblings. */
const layoutCss = (style: PartStyle): Record<string, string> => {
  const out: Record<string, string> = {};
  if (style.direction !== undefined) {
    out.display = "flex";
    out["flex-direction"] = style.direction;
  }
  if (style.align !== undefined) {
    out["justify-content"] = JUSTIFY[style.align] ?? "flex-start";
  }
  if (style.crossAlign !== undefined) {
    out["align-items"] = ITEMS[style.crossAlign] ?? "stretch";
  }
  if (style.order !== undefined) {
    out.order = String(style.order);
  }
  return out;
};

/**
 * What a state is in the DOM: its pseudo-class and the attributes the headless libraries set
 * (ui-sdk, Base UI, Radix, React Aria). `data-ed-state` pins it on the instance for the look's matrix.
 */
const STATE_SELECTORS: Record<ComponentState, readonly string[]> = {
  // A tab that is the selected one is active: ui-sdk marks it selected, Base UI active.
  active: [":active", "[data-pressed]", "[data-selected]", "[data-active]"],
  checked: [
    "[data-checked]",
    '[data-state="checked"]',
    '[aria-checked="true"]',
    // A toggle that is on.
    '[aria-pressed="true"]',
    ":checked",
  ],
  disabled: [":disabled", "[data-disabled]", '[aria-disabled="true"]'],
  focus: [":focus-visible", "[data-focus-visible]"],
  highlighted: ["[data-highlighted]"],
  hover: [":hover", "[data-hovered]"],
  invalid: ['[aria-invalid="true"]', "[data-invalid]"],
  open: [
    "[data-open]",
    "[data-popup-open]",
    '[data-state="open"]',
    '[aria-expanded="true"]',
  ],
};

/** The states but disabled, in the order their rules are written; disabled comes after them all. */
const STATES_BUT_DISABLED: readonly ComponentState[] = COMPONENT_STATES.filter(
  (s) => s !== "disabled"
);

/**
 * What the pointer does shows only on a component that can be used: a disabled button keeps its
 * look when hovered or pressed. Inside `:where()`, so it adds nothing to a rule's specificity.
 */
const USABLE = ":where(:not(:disabled, [data-disabled]))";
const POINTER_STATES: ReadonlySet<ComponentState> = new Set([
  "hover",
  "active",
]);

/**
 * Where a rule matches. `host` is added to the element the renderer marks (the component's root,
 * or the wrapper drawn around it); `target` to the component's own root element, where its
 * pseudo-classes and the headless libraries' attributes are; `part` to the part itself, where
 * ui-sdk puts a part's own state (a checkbox's `data-checked`, a tab's `data-selected`, an item's
 * `data-highlighted`).
 */
interface Match {
  readonly host: string;
  readonly part?: string;
  /** `target` says what the pointer does (hover, active). */
  readonly pointer?: boolean;
  readonly target: string;
}

/**
 * A part inside a root in a variant or a state: any below it, or, for a component that goes inside
 * another of its own, those of this one alone, with no other root on the way to them.
 */
const innerParts = (
  root: string,
  part: string,
  { component, partsWithin }: ComponentLook
): string[] => {
  if (partsWithin === undefined) {
    return [`${root} ${part}`];
  }
  const step = `:where(:not(${attribute(COMPONENT_ATTRIBUTE, "", component)})) > `;
  return Array.from(
    { length: partsWithin },
    (_, between) => `${root} > ${step.repeat(between)}${part}`
  );
};

/**
 * The selectors of a slot under one match: the root, or a part inside it. A part is also found
 * in a portal of the component's (an overlay's popup), inside it or as the portalled
 * element itself; only as the element itself under a pointer, which is over one part of a popup.
 * One of a component `pointedByPart` is not lit by a pointer elsewhere on the component either.
 */
const selectorsOf = (
  look: ComponentLook,
  slot: string,
  { host, part: onPart = "", pointer = false, target }: Match
): string[] => {
  const { component, pointedByPart = false } = look;
  const marked = attribute(COMPONENT_ATTRIBUTE, "", component);
  if (slot === ROOT_SLOT) {
    // The root is the part: a state on it is the root's.
    const own = `${target}${onPart}`;
    return [`${marked}${host}${own}`];
  }
  const part = `${attribute("data-slot", "", slot)}${onPart}`;
  const portal = attribute(PORTAL_ATTRIBUTE, "", component);
  const inside =
    host || target
      ? innerParts(`${marked}${host}${target}`, part, look)
      : [`${marked} ${part}`];
  return [
    ...(pointer && pointedByPart ? [] : inside),
    ...(pointer ? [] : [`${portal}${host}${target} ${part}`]),
    `${portal}${host}${target}${part}`,
  ];
};

/** The parts a style record sets, the look's own order first. */
const slotsOf = (look: ComponentLook, styles: PartStyles): string[] => {
  const named = [ROOT_SLOT, ...look.parts];
  const keys = Object.keys(styles);
  return [...new Set([...named.filter((n) => keys.includes(n)), ...keys])];
};

const ruleOf = (
  selectors: readonly string[],
  declarations: Record<string, string>
): string | null => {
  const body = Object.entries(declarations);
  if (body.length === 0) {
    return null;
  }
  return `${selectors.join(",\n")} {\n${body
    .map(([property, value]) => `  ${property}: ${value};`)
    .join("\n")}\n}`;
};

/** What a stylesheet says of each part a look styles, and how strongly its selectors hold. */
interface RuleKind {
  readonly declare: (style: PartStyle) => Record<string, string>;
  readonly scope: (selectors: readonly string[]) => readonly string[];
}

/** The rules of one style record, a rule per slot, matched by any of `matches`. */
const rulesOf = (
  look: ComponentLook,
  styles: PartStyles | undefined,
  matches: readonly Match[],
  { declare, scope }: RuleKind
): string[] => {
  if (!styles) {
    return [];
  }
  return slotsOf(look, styles).flatMap((slot) => {
    const style = styles[slot];
    const rule =
      style &&
      ruleOf(
        scope([...new Set(matches.flatMap((m) => selectorsOf(look, slot, m)))]),
        declare(style)
      );
    return rule ? [rule] : [];
  });
};

/**
 * One member of a variant axis. The axis' default also matches an instance that does not set
 * the axis: no token of `data-ed-v` starts with `axis:`. Both negations sit in one `:not()`,
 * so the default is exactly as specific as a member named outright, and a state still wins.
 */
const variantHosts = (
  axis: string,
  member: string,
  isDefault: boolean
): string[] => {
  const named = attribute(VARIANT_ATTRIBUTE, "~", `${axis}:${member}`);
  if (!isDefault) {
    return [named];
  }
  return [
    named,
    `:not(${attribute(VARIANT_ATTRIBUTE, "^", `${axis}:`)}, ${attribute(VARIANT_ATTRIBUTE, "*", ` ${axis}:`)})`,
  ];
};

/**
 * A state as its selectors on the component's root, on the part itself, and pinned on the
 * instance; a pointer's state only on a component that can be used.
 */
const stateMatches = (state: ComponentState): Match[] => {
  const pointer = POINTER_STATES.has(state);
  const usable = pointer ? USABLE : "";
  return [
    ...STATE_SELECTORS[state].map((target) => ({
      host: usable,
      pointer,
      target,
    })),
    ...STATE_SELECTORS[state].map((part) => ({
      host: usable,
      part,
      target: "",
    })),
    { host: `${attribute(STATE_ATTRIBUTE, "~", state)}${usable}`, target: "" },
  ];
};

/**
 * A state in one variant member: the state's matches on an instance in that member, the member
 * inside `:where()` so the rule is as specific as the state's own and wins over it by coming
 * after it.
 */
const variantStateMatches = (
  hosts: readonly string[],
  state: ComponentState
): Match[] =>
  hosts.flatMap((variant) =>
    stateMatches(state).map((m) => ({
      ...m,
      host: `:where(${variant})${m.host}`,
    }))
  );

/** The rules of every member's style for a state, axis by axis. */
const variantStateRules = (
  look: ComponentLook,
  state: ComponentState,
  kind: RuleKind
): string[] =>
  Object.entries(look.variantStates ?? {}).flatMap(([axis, members]) =>
    Object.entries(members).flatMap(([member, states]) =>
      rulesOf(
        look,
        states[state],
        variantStateMatches(
          variantHosts(axis, member, look.defaults[axis] === member),
          state
        ),
        kind
      )
    )
  );

/** A colour variable's name and a role's: a file's own names reach the stylesheet only as these. */
const COLOR_NAME = /^[a-z][a-z0-9-]*$/;

/**
 * A look's colour variables, each reading its role on the component and in its portals, so each
 * theme an instance sits in gives it its own value; a role a system may lack mixed meanwhile from
 * roles it has (`ROLE_FALLBACKS`).
 */

const colorRules = (look: ComponentLook, ctx: StyleContext): string[] => {
  const roleCss = (role: string): string => {
    const fallback = ROLE_FALLBACKS[role];
    return ctx.resolver.valueOf(role) === undefined && fallback !== undefined
      ? `var(--${role}, ${fallback})`
      : ctx.resolver.css(`$${role}`);
  };
  const rule = ruleOf(
    [
      attribute(COMPONENT_ATTRIBUTE, "", look.component),
      attribute(PORTAL_ATTRIBUTE, "", look.component),
    ],
    Object.fromEntries(
      Object.entries(look.colors ?? {}).flatMap(([variable, role]) =>
        COLOR_NAME.test(variable) && COLOR_NAME.test(role)
          ? [[`--${variable}`, roleCss(role)]]
          : []
      )
    )
  );
  return rule ? [rule] : [];
};

/**
 * What a look says of its parts, each later rule winning over an earlier one as specific: the
 * base, the variant members, the states, the states in a member, and disabled last, its own in a
 * member after it.
 */
const partRules = (look: ComponentLook, kind: RuleKind): string[] => [
  ...rulesOf(look, look.base, [{ host: "", target: "" }], kind),
  ...Object.entries(look.variants).flatMap(([axis, members]) =>
    Object.entries(members).flatMap(([member, styles]) =>
      rulesOf(
        look,
        styles,
        variantHosts(axis, member, look.defaults[axis] === member).map(
          (host) => ({ host, target: "" })
        ),
        kind
      )
    )
  ),
  ...STATES_BUT_DISABLED.flatMap((state) =>
    rulesOf(look, look.states[state], stateMatches(state), kind)
  ),
  ...STATES_BUT_DISABLED.flatMap((state) =>
    variantStateRules(look, state, kind)
  ),
  ...rulesOf(look, look.states.disabled, stateMatches("disabled"), kind),
  ...variantStateRules(look, "disabled", kind),
];

/** The optional parts a look leaves out, drawn as nothing. */
const hiddenRules = (look: ComponentLook): string[] => {
  const parts = (look.hidden ?? []).filter((p) => p !== ROOT_SLOT);
  if (parts.length === 0) {
    return [];
  }
  const rule = ruleOf(
    parts.flatMap((p) => selectorsOf(look, p, { host: "", target: "" })),
    { display: "none" }
  );
  return rule ? [rule] : [];
};

const sheetOf = (rules: readonly string[]): string =>
  rules.length === 0 ? "" : `${rules.join("\n\n")}\n`;

/**
 * The stylesheet that draws looks over their components: each look's colour variables, its base,
 * then each variant axis' members, then the states, then the states in a member, with disabled
 * last, and the parts it leaves out.
 */
export const lookCss = (
  looks: readonly ComponentLook[],
  ctx: StyleContext
): string => {
  const kind: RuleKind = {
    declare: (style) => partStyleCss(style, ctx),
    scope: (selectors) => selectors,
  };
  return sheetOf(
    looks.flatMap((look) => [
      ...colorRules(look, ctx),
      ...partRules(look, kind),
      ...hiddenRules(look),
    ])
  );
};

/**
 * The line height of each text whose size looks set (ADR 0015), as `lineHeightOf` gives it for the
 * size. A look has no field for one, so nobody chose it: its rules weigh nothing (`:where()`), and
 * any rule of the same layer that sets a part's line height wins.
 */
export const lookLineHeightsCss = (
  looks: readonly ComponentLook[],
  lineHeightOf: (fontSize: string | number) => string | undefined
): string => {
  const kind: RuleKind = {
    declare: ({ fontSize }): Record<string, string> => {
      const lineHeight =
        fontSize === undefined ? undefined : lineHeightOf(fontSize);
      return lineHeight === undefined ? {} : { "line-height": lineHeight };
    },
    scope: (selectors) => [`:where(${selectors.join(", ")})`],
  };
  return sheetOf(looks.flatMap((look) => partRules(look, kind)));
};

// ---- A look at rest, as declarations ----

type Declared = Record<string, DeclaredValue>;

/** What a field declares when it is set; nothing when it is not. */
const when = <V>(value: V | undefined, declare: (value: V) => Declared) =>
  value === undefined ? {} : declare(value);

/** Padding on every side at once, or side by side. */
const paddingDeclared = (padding: Padding): Declared => {
  if (typeof padding === "number" || typeof padding === "string") {
    return { padding };
  }
  const out: Declared = {};
  for (const [side, property] of [
    ["top", "paddingTop"],
    ["right", "paddingRight"],
    ["bottom", "paddingBottom"],
    ["left", "paddingLeft"],
  ] as const) {
    const length = padding[side];
    if (length !== undefined) {
      out[property] = length;
    }
  }
  return out;
};

/** A border as `borderCss` draws it: a width draws a line, a colour alone recolours one. */
const borderDeclared = (border: Border): Declared => ({
  ...when(border.width, (width) => ({ borderWidth: width })),
  ...(border.style !== undefined || border.width !== undefined
    ? { borderStyle: border.style ?? "solid" }
    : {}),
  ...when(border.color, (color) => ({ borderColor: color })),
});

/**
 * What each of a part's fields declares, in the order the code lists a node's: layout, size and
 * spacing, type, then appearance.
 */
const PART_DECLARED: readonly ((style: PartStyle) => Declared)[] = [
  (s) => when(s.direction, (d) => ({ display: "flex", flexDirection: d })),
  (s) => when(s.align, (a) => ({ justifyContent: JUSTIFY[a] ?? "flex-start" })),
  (s) => when(s.crossAlign, (a) => ({ alignItems: ITEMS[a] ?? "stretch" })),
  (s) => when(s.order, (order) => ({ order: String(order) })),
  (s) => when(s.width, (width) => ({ width })),
  (s) => when(s.height, (height) => ({ height })),
  (s) => when(s.gap, (gap) => ({ gap })),
  (s) => when(s.padding, paddingDeclared),
  (s) => when(s.fontSize, (fontSize) => ({ fontSize })),
  (s) => when(s.fontWeight, (weight) => ({ fontWeight: String(weight) })),
  (s) => when(s.color, (color) => ({ color })),
  (s) => when(s.fill, (fill) => ({ background: fill })),
  (s) => when(s.border, borderDeclared),
  (s) => when(s.radius, (radius) => ({ borderRadius: radius })),
  (s) => when(s.shadow, (shadow) => ({ boxShadow: shadow })),
  (s) => when(s.opacity, (opacity) => ({ opacity: String(opacity) })),
];

/**
 * One part's style as the declarations a style system writes as classes (ADR 0013): camelCased,
 * tokens kept by name, as a node's are (`declarationsOf`). What it means is `partStyleCss`'s.
 */
export const partDeclarations = (style: PartStyle): Declarations =>
  Object.assign({}, ...PART_DECLARED.map((declare) => declare(style)));

/**
 * The member of each of a look's axes an instance is in: its prop as its mark has it, else the
 * member the axis starts in (`defaults`, the last look's that says, ADR 0015).
 */
const membersIn = (
  look: ComponentLook,
  props: Readonly<Record<string, unknown>> | undefined,
  defaults: Readonly<Record<string, string>>
): (readonly [string, string])[] => {
  const marked = new Map(
    variantAttributeOf(props)
      .split(" ")
      .filter(Boolean)
      .map((token) => {
        const at = token.indexOf(":");
        return [token.slice(0, at), token.slice(at + 1)] as const;
      })
  );
  return Object.keys(look.variants).flatMap((axis) => {
    const member = marked.get(axis) ?? defaults[axis];
    return member === undefined ? [] : [[axis, member] as const];
  });
};

/**
 * A part's declarations at rest, in an instance's variant (ADR 0015): each look's base, then its
 * axes' members, the looks in the order the canvas lays them, a later one's property winning
 * over an earlier one's as its rule does. An axis the instance does not set is in the member the
 * last look starts it in, in every look, as the canvas marks it (ADR 0015). A state, a hover or
 * an open, is not at rest. A colour variable is written as the role it points at (ADR 0013).
 */
export const restingDeclarations = (
  looks: readonly ComponentLook[],
  props: Readonly<Record<string, unknown>> | undefined,
  part: string
): Declarations => {
  const out: Record<string, DeclaredValue> = {};
  const defaults: Record<string, string> = Object.assign(
    {},
    ...looks.map((l) => l.defaults)
  );
  for (const look of looks) {
    const members = membersIn(look, props, defaults);
    const styles = [
      look.base[part],
      ...members.map(([axis, member]) => look.variants[axis]?.[member]?.[part]),
    ];
    for (const style of styles) {
      if (style) {
        Object.assign(out, partDeclarations(style));
      }
    }
  }
  // A colour variable is the component's own: the code reads the role it points at.
  const colors: Record<string, string> = Object.assign(
    {},
    ...looks.map((l) => l.colors)
  );
  for (const [property, value] of Object.entries(out)) {
    const role =
      typeof value === "string" && value.startsWith("$")
        ? colors[value.slice(1)]
        : undefined;
    if (role !== undefined) {
      out[property] = `$${role}`;
    }
  }
  return out;
};
