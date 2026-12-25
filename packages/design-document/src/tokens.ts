/**
 * Design tokens in documents. A value that starts with `$` names a Tailwind v4 theme variable
 * without its dashes: `$color-primary` is `--color-primary`, `$radius-lg` is `--radius-lg`. The
 * preview draws it as that variable, with the value the design system recorded as the fallback,
 * so a variable Tailwind left out of the stylesheet still shows; the utility it becomes in code
 * follows from the same name.
 */

import {
  APP_FROM,
  type ComponentFile,
  SYSTEM_FROM,
} from "@ultrapaint/contracts/components";
import {
  DEFAULT_BLURS,
  type DesignSystem,
} from "@ultrapaint/contracts/design-system";
import type {
  DesignNode,
  InstanceNode,
  TextNode,
} from "@ultrapaint/contracts/document";
import {
  defaultTheme,
  themeSelector,
  themeWord,
} from "@ultrapaint/contracts/themes";
import {
  DETAILED_ROLES,
  detailedTokenOf,
} from "@ultrapaint/contracts/token-presets";
import {
  allTokens,
  DEFAULT_FONT,
  DEFAULT_SPACING_BASE,
  lineHeightName,
  SPACING_BASE,
  spacingStepOf,
  tokenKindOf,
  variableOf,
} from "@ultrapaint/contracts/token-table";
import { resolveFillTokens, tokensInFill } from "./fill.ts";
import { mapShadows, tokensInShadow } from "./shadow.ts";
import { childrenOf } from "./tree.ts";

const TOKEN_PREFIX = "$";

export const isToken = (value: unknown): value is string =>
  typeof value === "string" && value.startsWith(TOKEN_PREFIX);

/** `$color-primary` → `color-primary`. */
export const tokenName = (value: string): string =>
  value.slice(TOKEN_PREFIX.length);

/** `color-primary` → `$color-primary`. */
export const tokenRef = (name: string): string => `${TOKEN_PREFIX}${name}`;

/**
 * Every token the design system defines, by name, with its default value: the spacing base as
 * `spacing`, and a font size's line height as `text-sm--line-height`.
 */
export const tokenValues = (
  ds: DesignSystem | null | undefined
): Map<string, string> => {
  const values = new Map<string, string>();
  for (const token of ds ? allTokens(ds) : []) {
    values.set(token.name, token.value);
    if (token.lineHeight) {
      values.set(lineHeightName(token.name), token.lineHeight);
    }
  }
  return values;
};

export interface TokenResolver {
  /** CSS for a value: a token becomes its variable, a number pixels, anything else stays. */
  readonly css: (value: string | number) => string;
  /** CSS for a fill: every token in it becomes its variable, a gradient's stops among them. */
  readonly fill: (value: string | number) => string;
  /** CSS for a shadow: each shadow of its list that is a token becomes its variable. */
  readonly shadow: (value: string | number) => string;
  /** The design system's value for a token name, when it has one. */
  readonly valueOf: (name: string) => string | undefined;
}

export const makeTokenResolver = (
  ds: DesignSystem | null | undefined
): TokenResolver => {
  const values = tokenValues(ds);
  // A blur the design system does not list is drawn with Tailwind's, which its every theme defines.
  for (const blur of DEFAULT_BLURS) {
    if (!values.has(blur.name)) {
      values.set(blur.name, blur.value);
    }
  }
  // So is a step of the spacing scale where a project has no design system yet.
  if (!values.has(SPACING_BASE)) {
    values.set(SPACING_BASE, DEFAULT_SPACING_BASE);
  }
  const variable = (name: string) => {
    const fallback = values.get(name);
    return fallback === undefined
      ? `var(${variableOf(name)})`
      : `var(${variableOf(name)}, ${fallback})`;
  };
  const css = (value: string | number): string => {
    if (typeof value === "number") {
      return `${value}px`;
    }
    if (!isToken(value)) {
      return value;
    }
    const name = tokenName(value);
    // Tailwind v4 has no variable per spacing step: `p-4` is four times `--spacing`.
    const step = spacingStepOf(name);
    if (step !== null && !values.has(name)) {
      return `calc(${variable(SPACING_BASE)} * ${step})`;
    }
    return variable(name);
  };
  const fill = (value: string | number): string =>
    typeof value === "number" ? css(value) : resolveFillTokens(value, variable);
  const shadow = (value: string | number): string =>
    typeof value === "number" ? css(value) : mapShadows(value, css);
  return { css, fill, shadow, valueOf: (name) => values.get(name) };
};

const TOKEN_REF_RE = /^\$([a-z0-9][\w.-]*)/i;

/**
 * The fields whose value is CSS that may name tokens past its start, each with how it is read
 * (ADR 0009): a fill's gradient stops, and each shadow of a shadow list. Every other value names a
 * token only at its start, so that a text saying "Save $20" or "Hi, $name" names none.
 */
const TOKENS_INSIDE: Record<string, (value: string) => readonly string[]> = {
  fill: tokensInFill,
  shadow: tokensInShadow,
};

const addToken = (name: string, into: Set<string>) => {
  into.add(name);
  // A step of the spacing scale is a multiple of `--spacing`, which is the token behind it.
  if (spacingStepOf(name) !== null) {
    into.add(SPACING_BASE);
  }
};

/**
 * Every token a value names, however deep in it: `"$color-primary"` anywhere, by name; in a fill,
 * every token it names wherever in it.
 */
export const tokensIn = (
  value: unknown,
  into: Set<string> = new Set()
): Set<string> => walkTokens(value, into, true);

/**
 * The tokens of a value, however deep; `fields` reads a CSS-valued field's anywhere in it, which
 * a property an instance sets never is, whatever its name (`props.fill` holding "Save $20").
 */
const walkTokens = (
  value: unknown,
  into: Set<string>,
  fields: boolean
): Set<string> => {
  if (typeof value === "string") {
    const found: RegExpExecArray | null = TOKEN_REF_RE.exec(value);
    const name = found ? found[1] : undefined;
    if (name) {
      addToken(name, into);
    }
  } else if (Array.isArray(value)) {
    for (const item of value) {
      walkTokens(item, into, fields);
    }
  } else if (typeof value === "object" && value !== null) {
    for (const [key, item] of Object.entries(value)) {
      fieldTokensIn(key, item, into, fields);
    }
  }
  return into;
};

/** The tokens of one field of an object: a CSS-valued one's anywhere in it, another's as any value's. */
const fieldTokensIn = (
  key: string,
  value: unknown,
  into: Set<string>,
  fields: boolean
) => {
  const inside =
    fields && Object.hasOwn(TOKENS_INSIDE, key)
      ? TOKENS_INSIDE[key]
      : undefined;
  if (inside && typeof value === "string") {
    for (const name of inside(value)) {
      addToken(name, into);
    }
  } else {
    walkTokens(value, into, fields && key !== "props");
  }
};

/**
 * The tokens a component's file names: a system component's colour variables as the roles they
 * point at (`$button-fill` read as `color-primary`, ADR 0013), its other values as `tokensIn`
 * reads them.
 */
export const componentTokensIn = (
  file: ComponentFile,
  into: Set<string> = new Set()
): Set<string> => {
  if (file.origin === "app" || file.colors === undefined) {
    return tokensIn(file, into);
  }
  const { colors, ...rest } = file;
  for (const name of tokensIn(rest)) {
    addToken(colors[name] ?? name, into);
  }
  return into;
};

/** What a design's text is drawn in where it names no font, for `tokensUsed`. */
export interface InheritedFont {
  /**
   * Whether a system component, as it is placed, draws words of its own: the catalogue's to say
   * (`drawsWords`, `@ultrapaint/system-components/catalogue`). Without it, none is said to.
   */
  readonly drawsWords?: ((instance: InstanceNode) => boolean) | undefined;
  /** The font, a token or CSS: the canvas's (`PageDefaults`), else the page's own (`font-sans`). */
  readonly font?: string | undefined;
}

/**
 * The tokens a design relies on (ADR 0013): those its nodes name, those of the text styles its
 * texts are set in, those of the system components' looks the project owns that it places, and
 * those of the app components it places, their trees included; and the font it inherits, where a
 * text or a system component's words are in no other. What the code's own classes use is the
 * code's.
 */
export const tokensUsed = (
  root: DesignNode | null | undefined,
  ds: DesignSystem | null | undefined,
  components: readonly ComponentFile[] = [],
  { drawsWords, font = tokenRef(DEFAULT_FONT) }: InheritedFont = {}
): Set<string> => {
  const used = tokensIn(root);
  if (!root) {
    return used;
  }
  const styles = new Map(
    (ds?.typography.styles ?? []).map((s) => [s.name, s] as const)
  );
  const byKind = new Map<string, ComponentFile>(
    components.map(
      (c) =>
        [
          `${c.origin === "app" ? APP_FROM : SYSTEM_FROM}\0${c.name}`,
          c,
        ] as const
    )
  );
  const styleOf = (node: TextNode) =>
    node.textStyle ? styles.get(node.textStyle) : undefined;
  const inheritsFont = (node: DesignNode) =>
    node.type === "text"
      ? (node.font ?? styleOf(node)?.font) === undefined
      : node.type === "instance" &&
        node.from === SYSTEM_FROM &&
        drawsWords?.(node) === true;
  const seen = new Set<string>();
  const visit = (node: DesignNode) => {
    if (node.type === "text") {
      tokensIn(styleOf(node), used);
    }
    if (inheritsFont(node)) {
      tokensIn(font, used);
    }
    if (node.type === "instance") {
      const key = `${node.from}\0${node.component}`;
      const file = byKind.get(key);
      if (file && !seen.has(key)) {
        seen.add(key);
        componentTokensIn(file, used);
        if (file.origin === "app") {
          visit(file.tree);
        }
      }
    }
    for (const child of childrenOf(node)) {
      visit(child);
    }
  };
  visit(root);
  return used;
};

/**
 * In a detailed system (ADR 0007), the roles the system components read, each the detailed token
 * the preset names, where the system does not give the role a value of its own.
 */
const roleAliases = (ds: DesignSystem, names: ReadonlySet<string>) =>
  ds.tokenPreset === "detailed"
    ? Object.keys(DETAILED_ROLES).flatMap((role) => {
        const token = detailedTokenOf(role, names);
        return token !== undefined && names.has(token) && !names.has(role)
          ? [`  ${variableOf(role)}: var(${variableOf(token)});`]
          : [];
      })
    : [];

/**
 * Every token of the design system as the custom property it is (`--color-primary`), on the
 * frame's root (`:host`, a frame being a shadow root, ADR 0001), and each other theme's values
 * under that theme, a default that is `dark` under its own name too (ADR 0015): the frames draw
 * with the design's values alone, the system components' look and every node's style alike. A font size's
 * line height is `--text-sm--line-height`, as Tailwind names it. A detailed system's roles are its
 * detailed tokens, and the icons' stroke is `--icon-stroke`.
 */
export const designTokenCss = (ds: DesignSystem | null | undefined): string => {
  if (!ds) {
    return "";
  }
  const tokens = allTokens(ds).filter((t) => t.value !== "");
  const names = new Set(tokens.map((t) => t.name));
  const aliases = roleAliases(ds, names);
  const base: string[] = [];
  for (const token of tokens) {
    base.push(`  ${variableOf(token.name)}: ${token.value};`);
    const { lineHeight } = token as { lineHeight?: string };
    if (lineHeight) {
      base.push(`  ${variableOf(lineHeightName(token.name))}: ${lineHeight};`);
    }
  }
  base.push(...aliases);
  if (ds.icons?.stroke !== undefined) {
    base.push(`  --icon-stroke: ${ds.icons.stroke};`);
  }
  // Every other theme declares every colour again, its own value or the default's: a token the
  // design gives in one theme only is the same in the others, never the neutral look's value
  // for that theme, which is declared on the theme's element and so wins over what it inherits.
  // A role is declared again too, so it reads the theme's token rather than the one it inherited.
  // A default that is `dark` declares its own there as well: the default look has values for it.
  // Values left under any other default's name, from when it was not the default, are not its own
  // (`valueInTheme`), so they are not declared; `light`'s are, as they have always been.
  const first = defaultTheme(ds);
  const darkFirst = themeWord(first) === "dark";
  const themes = new Set([
    ...(darkFirst ? [first] : []),
    ...(ds.themes ?? []).slice(1),
    ...tokens.flatMap((t) => Object.keys(t.values ?? {})),
  ]);
  if (!darkFirst && first !== "light") {
    themes.delete(first);
  }
  const themed = [...themes].map((theme) => {
    const declarations = tokens.flatMap((t) => {
      const own = darkFirst && theme === first ? undefined : t.values?.[theme];
      return own !== undefined || tokenKindOf(t.name) === "color"
        ? [`  ${variableOf(t.name)}: ${own ?? t.value};`]
        : [];
    });
    return `${themeSelector(theme)} {\n${[...declarations, ...aliases].join("\n")}\n}`;
  });
  return [
    ...(base.length > 0 ? [`:host {\n${base.join("\n")}\n}`] : []),
    ...themed,
  ].join("\n\n");
};
