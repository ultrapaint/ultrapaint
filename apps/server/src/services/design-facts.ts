/**
 * What an agent building a page is told of its design besides the tree: the widths and themes it
 * is drawn in, where its elements lead and where a note is pinned, which the Implement task and the
 * page's brief say alike (ADR 0017), and the values of the tokens it relies on, which the brief
 * says.
 */
import { frameThemeOf } from "@ultrapaint/contracts/canvas-layout";
import type { DesignSystem } from "@ultrapaint/contracts/design-system";
import type { DesignNode } from "@ultrapaint/contracts/document";
import { type FrameLayout, presetSize } from "@ultrapaint/contracts/pages";
import { themesOf, valueInTheme } from "@ultrapaint/contracts/themes";
import { detailedTokenOf } from "@ultrapaint/contracts/token-presets";
import {
  allTokens,
  isTokenName,
  nameOfVariable,
  spacingStepOf,
  tokenKindOf,
  tokenOf,
} from "@ultrapaint/contracts/token-table";
import { linksOfNode } from "@ultrapaint/design-document/text-runs";
import { tokenName } from "@ultrapaint/design-document/tokens";
import { nodeLabel, walk } from "@ultrapaint/design-document/tree";
import { type Alias, aliasesOf } from "./dtcg.ts";
import type { Note } from "./implementation.ts";

/**
 * The widths a page is drawn at: its frame's, then its views'. A page the canvas has no frame
 * for yet is drawn at the desktop size, as its picture is.
 */
export const widthsOf = (frame: FrameLayout | undefined) =>
  frame
    ? [frame.width, ...(frame.views ?? []).map((v) => v.width)]
    : [presetSize.desktop.width];

/**
 * The themes a page and its views are drawn in (ADR 0011), each once, the page's first: a frame
 * that names none is in the design system's default, the first of `themes`.
 */
export const themesDrawnOf = (
  frame: FrameLayout | undefined,
  canvas: string | undefined,
  themes: readonly string[]
): string[] => [
  ...new Set(
    [null, ...(frame?.views ?? []).map((v) => v.id)].flatMap((view) => {
      const drawnIn = frameThemeOf(frame, view, canvas, themes);
      // A canvas's theme the design system lacks is drawn in its default too.
      const theme =
        drawnIn !== undefined && themes.includes(drawnIn) ? drawnIn : themes[0];
      return theme === undefined ? [] : [theme];
    })
  ),
];

/** The nodes of a page that lead somewhere in the presentation, and where. */
export const linksOf = (root: DesignNode | null | undefined) =>
  root
    ? [...walk(root)].flatMap((node) =>
        linksOfNode(node).map(
          (link) => `${nodeLabel(node)} (${node.id}) → ${link}`
        )
      )
    : [];

/** A token a design relies on, with what the design system holds for it. */
export interface TokenFact {
  /** A font size's. */
  readonly lineHeight: string | undefined;
  readonly name: string;
  /** The roles the design names it by, in a detailed system: `color-primary`. */
  readonly roles: readonly string[];
  /**
   * Its value in each theme, the default's first; one of no theme where every theme has the same;
   * none where the design system gives it no value.
   */
  readonly values: readonly TokenValue[];
}

interface TokenValue {
  /** The token its value is, when it is another one. */
  readonly alias: Alias | undefined;
  readonly theme: string | undefined;
  /** Empty in a theme it has no value in, while it has one in another. */
  readonly value: string;
}

const VARIABLES_RE = /var\(\s*--([\w-]+)/g;
const LINE_HEIGHT_RE = /--line-height$/;

/** The tokens a token's value names in turn, as `color-primary` names `color-moss-600`. */
const namedBy = (value: string): string[] =>
  value.startsWith("$")
    ? [tokenName(value)]
    : [...value.matchAll(VARIABLES_RE)].flatMap(([, variable]) =>
        variable === undefined ? [] : [nameOfVariable(variable)]
      );

const isNamespaced = (name: string) =>
  isTokenName(name) && tokenKindOf(name) !== "other";

/**
 * The tokens a design relies on (`tokensUsed`) with their values as the design system holds them,
 * sorted by name: a role of a detailed system as the token it is (ADR 0007), a step of the
 * spacing scale as `spacing`, a size's line height as the size, and the tokens their values are
 * made of too. A name the design system does not have is one only in a token's namespace: a
 * text's `$24` is a price.
 */
export const tokenFactsOf = (
  used: ReadonlySet<string>,
  ds: DesignSystem
): TokenFact[] => {
  const known = new Set(allTokens(ds).map(({ name }) => name));
  const themes = themesOf(ds);
  const aliasOf = aliasesOf(ds);
  const roles = new Map<string, Set<string>>();
  const facts = new Map<string, Omit<TokenFact, "roles">>();
  const add = (name: string) => {
    if (facts.has(name)) {
      return;
    }
    const held = themes.map((theme): TokenValue => {
      const value = valueInTheme(ds, name, theme) ?? "";
      return { alias: aliasOf(value), theme, value };
    });
    const lineHeight = tokenOf(ds, name)?.lineHeight;
    const [first] = held;
    facts.set(name, {
      lineHeight,
      name,
      values:
        first !== undefined && held.every(({ value }) => value === first.value)
          ? [{ ...first, theme: undefined }].filter(({ value }) => value)
          : held,
    });
    for (const css of [...held.map(({ value }) => value), lineHeight ?? ""]) {
      for (const inner of namedBy(css)) {
        addHeld(inner);
      }
    }
  };
  /** Adds the token the design system has for a name, and says whether it has one. */
  const addHeld = (name: string): boolean => {
    if (known.has(name)) {
      add(name);
      return true;
    }
    const detailed =
      ds.tokenPreset === "detailed" && isNamespaced(name)
        ? detailedTokenOf(name, known)
        : undefined;
    if (detailed === undefined) {
      return false;
    }
    add(detailed);
    roles.set(detailed, (roles.get(detailed) ?? new Set()).add(name));
    return true;
  };
  for (const written of used) {
    const name = written.replace(LINE_HEIGHT_RE, "");
    if (!addHeld(name) && isNamespaced(name) && spacingStepOf(name) === null) {
      add(name);
    }
  }
  return [...facts.values()]
    .map((fact) => ({
      ...fact,
      roles: [...(roles.get(fact.name) ?? [])].sort(),
    }))
    .sort((a, b) => (a.name < b.name ? -1 : 1));
};

/** Where a note or a comment is pinned, as a task's list starts its line: `on Hello (heading): `. */
export const pinnedOn = (n: Note) => {
  if (!n.element) {
    return n.nodeId ? `on ${n.nodeId}: ` : "";
  }
  return n.nodeId ? `on ${n.element} (${n.nodeId}): ` : `on ${n.element}: `;
};
