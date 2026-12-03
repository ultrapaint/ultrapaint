/**
 * The design system as `read_design_system` gives it, a part at a time (UP-238): a summary that
 * names every part as it is asked for, then the part an agent asks for. A part is a key of
 * `design-system.json` (`colors`, `color` too), one of its groups (`colors:Brand`,
 * `typography:sizes`), `textStyles`, `designMd` or one of its sections (`designMd:Colors`), or
 * `findings`, or `patterns` and one of them (`patterns:Remove something`, ADR 0194). A part past `WHOLE_LIMIT` is answered with its groups to ask for instead, never
 * cut; one without groups is given whole.
 */
import type { DesignSystem } from "@ultrapaint/contracts/design-system";
import { type Pattern, samePattern } from "@ultrapaint/contracts/patterns";
import { parse } from "@ultrapaint/design-md/parse";
import { WHOLE_LIMIT } from "../threads/task-text.ts";

/** The design system without what is the tool's (the sync's baselines), never changes, or is said apart. */
type PartKeys = Omit<
  DesignSystem,
  "codeSync" | "designMd" | "sync" | "themes" | "version"
>;

/** One part, or one group of a part: the keys of `design-system.json` it is. */
interface Part {
  /** How many tokens, styles or levels it holds, for a list. */
  readonly count?: number;
  /** What the summary says of it besides: a setting's value, or its items' names. */
  readonly detail?: string;
  readonly groups: readonly Part[];
  readonly name: string;
  readonly value: Readonly<Record<string, unknown>>;
}

/** The parts whose items the summary names: the text styles and the elevation levels. */
const ITEMS_NAMED = new Set(["elevation", "textStyles"]);

/** What a part says of its value: how many items, and their names where the summary gives them. */
const countOf = (
  name: string,
  value: unknown
): Pick<Part, "count" | "detail"> => {
  if (Array.isArray(value)) {
    return {
      count: value.length,
      ...(ITEMS_NAMED.has(name) && {
        detail: value.map((i) => (i as { name?: string }).name).join(", "),
      }),
    };
  }
  if (typeof value === "object" && value !== null) {
    // An object's settings, its lists being its groups: `spacing: base 0.25rem`.
    const settings = Object.entries(value).filter(
      ([, inner]) => typeof inner !== "object" || inner === null
    );
    return settings.length === 0
      ? {}
      : { detail: settings.map(([k, v]) => `${k} ${String(v)}`).join(", ") };
  }
  return { detail: String(value) };
};

/** A key's part: an object's lists are its groups, `colors`'s its colour groups. */
const partOf = (key: string, value: unknown): Part => {
  const wrap = (inner: unknown) => ({ [key]: inner });
  if (key === "colors") {
    const groups = value as DesignSystem["colors"];
    return {
      count: groups.reduce((n, g) => n + g.tokens.length, 0),
      groups: groups.map((g) => ({
        count: g.tokens.length,
        groups: [],
        name: `colors:${g.name}`,
        value: wrap([g]),
      })),
      name: key,
      value: wrap(value),
    };
  }
  const fields =
    typeof value === "object" && value !== null && !Array.isArray(value)
      ? Object.entries(value).filter(
          // The text styles are a part of their own (`textStyles`).
          ([field]) => !(key === "typography" && field === "styles")
        )
      : [];
  return {
    ...countOf(key, value),
    groups: fields
      .filter(([, inner]) => Array.isArray(inner))
      .map(([field, inner]) => ({
        ...countOf(`${key}:${field}`, inner),
        groups: [],
        name: `${key}:${field}`,
        value: wrap({ [field]: inner }),
      })),
    name: key,
    value: wrap(value),
  };
};

const partsOf = (ds: DesignSystem | null): readonly Part[] => {
  if (!ds) {
    return [];
  }
  // The themes are said beside the parts, every value being given in each.
  const {
    codeSync: _c,
    designMd: _d,
    sync: _s,
    themes: _t,
    version: _v,
    ...own
  }: DesignSystem = ds;
  return Object.entries(own satisfies PartKeys).flatMap(([key, value]) =>
    key === "typography"
      ? [
          partOf(key, value),
          {
            ...countOf("textStyles", ds.typography.styles),
            groups: [],
            name: "textStyles",
            value: { typography: { styles: ds.typography.styles } },
          },
        ]
      : [partOf(key, value)]
  );
};

/** A part as it is asked for, with what it holds: `textStyles (2: Heading xl, Body)`. */
const headOf = ({ count, detail, name }: Part): string => {
  if (count !== undefined) {
    return `${name} (${count}${detail ? `: ${detail}` : ""})`;
  }
  return detail === undefined ? name : `${name}: ${detail}`;
};

/** A part's line in the summary: `colors (351): colors:Semantic (1); colors:Brand (50)`. */
const lineOf = (part: Part): string =>
  part.groups.length === 0
    ? headOf(part)
    : `${headOf(part)}: ${part.groups.map(headOf).join("; ")}`;

/** What `read_design_system` reads from: the state the service gives. */
export interface DesignSystemRead {
  readonly designMd: string | null;
  readonly designSystem: DesignSystem | null;
  readonly findings: readonly string[];
  /** The patterns that read (ADR 0194). */
  readonly patterns?: readonly Pattern[];
}

/** How many findings the summary gives; `findings` gives every one. */
const SUMMARY_FINDINGS = 20;

/** Past this many characters, the summary names each part without its groups. */
const SUMMARY_LIMIT = 10_000;

/** The summary: each part on a line, as it is asked for, and the first findings. */
export const summaryOf = ({
  designMd,
  designSystem,
  findings,
  patterns = [],
}: DesignSystemRead) => {
  const sections = designMd === null ? [] : parse(designMd).sections;
  const linesWith = (line: (part: Part) => string, short = false) => [
    "Each part as part takes it, with how many it holds:",
    ...(designSystem ? [] : ["no design-system.json yet"]),
    ...partsOf(designSystem).map(line),
    ...(designMd === null
      ? ["no DESIGN.md yet"]
      : [
          `designMd${sections.length > 0 ? `: ${sections.map((s) => `designMd:${s.heading}`).join("; ")}` : ""}`,
        ]),
    ...(patterns.length === 0
      ? ["no patterns yet"]
      : [
          `patterns (${patterns.length}), each read before designing its situation: ${patterns.map((p) => (short ? `patterns:${p.name}` : `patterns:${p.name} (${p.when})`)).join("; ")}`,
        ]),
    ...(findings.length > SUMMARY_FINDINGS
      ? [
          `findings (${findings.length}): the first ${SUMMARY_FINDINGS} are here`,
        ]
      : []),
  ];
  const summary = (parts: readonly string[]) => ({
    findings: findings.slice(0, SUMMARY_FINDINGS),
    parts,
    ...(designSystem?.themes && { themes: designSystem.themes }),
  });
  const full = summary(linesWith(lineOf));
  // A design system of very many groups or patterns: each part by itself, asked for its groups,
  // and each pattern by its name, its situation in its part.
  return JSON.stringify(full).length <= SUMMARY_LIMIT
    ? full
    : summary(
        linesWith(
          (part) =>
            part.groups.length === 0
              ? headOf(part)
              : `${headOf(part)}: ${part.groups.length} groups, which ${part.name} names`,
          true
        )
      );
};

const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** Every pattern (`patterns`), or the one named (`patterns:<name>`), or why there is none. */
const patternsNamed = (
  patterns: readonly Pattern[],
  name: string
): { readonly patterns: readonly Pattern[] } | { readonly refused: string } => {
  if (name === "") {
    return { patterns };
  }
  const pattern = patterns.find((p) => samePattern(p.name, name));
  return pattern
    ? { patterns: [pattern] }
    : {
        refused: `no pattern ${name}; the patterns are ${patterns.map((p) => p.name).join(", ") || "none yet"}`,
      };
};

/** The parts that are no tokens' nor DESIGN.md's: the linter's findings, the patterns. */
const besideTokens = (read: DesignSystemRead, key: string, inner: string) => {
  if (sameName(key, "findings")) {
    return { findings: read.findings };
  }
  return sameName(key, "patterns")
    ? patternsNamed(read.patterns ?? [], inner)
    : null;
};

/**
 * The part named `name` (in any case), or why there is none: the parts there are. A part past
 * `WHOLE_LIMIT` with groups is answered with them.
 */
export const partNamed = (
  read: DesignSystemRead,
  name: string
):
  | {
      readonly designMd?: string;
      readonly designSystem?: Readonly<Record<string, unknown>>;
      readonly findings?: readonly string[];
      readonly parts?: readonly string[];
      readonly patterns?: readonly Pattern[];
      readonly problem?: string;
    }
  | { readonly refused: string } => {
  const [given = "", ...rest] = name.split(":");
  const inner = rest.join(":");
  // A token kind as the story first named it: `color`, `color:Brand`.
  const key = sameName(given, "color") ? "colors" : given;
  const asked = inner === "" ? key : `${key}:${inner}`;
  const beside = besideTokens(read, key, inner);
  if (beside) {
    return beside;
  }
  if (sameName(key, "designMd") && read.designMd !== null) {
    if (inner === "") {
      if (read.designMd.length <= WHOLE_LIMIT) {
        return { designMd: read.designMd };
      }
      // Its front matter mirrors the tokens, read a part at a time, and a save fills it in again.
      const doc = parse(read.designMd);
      const body = read.designMd.slice(doc.body).trimStart();
      return body.length <= WHOLE_LIMIT
        ? {
            designMd: body,
            problem: `DESIGN.md is ${read.designMd.length} characters, more than one answer takes: here it is without its front matter, which mirrors the tokens and which a save keeps`,
          }
        : {
            parts: doc.sections.map((s) => `designMd:${s.heading}`),
            problem: `DESIGN.md is ${read.designMd.length} characters, more than one answer takes: read it a section at a time`,
          };
    }
    const section = parse(read.designMd).sections.find(
      (s) =>
        sameName(s.heading, inner) ||
        (s.section !== null && sameName(s.section, inner))
    );
    if (section) {
      return { designMd: read.designMd.slice(section.start, section.end) };
    }
  }
  const parts = partsOf(read.designSystem);
  const found = parts
    .flatMap((p) => [p, ...p.groups])
    .find((p) => sameName(p.name, asked));
  if (!found) {
    const there = [
      ...parts.map((p) =>
        p.groups.length > 0 ? `${p.name} (or ${p.name}:<group>)` : p.name
      ),
      ...(read.designMd === null ? [] : ["designMd (or designMd:<heading>)"]),
      "patterns (or patterns:<name>)",
      "findings",
    ];
    return {
      refused: `no part ${name}; the parts are ${there.join(", ")}, as the summary without a part lists them`,
    };
  }
  const size = JSON.stringify(found.value).length;
  if (size > WHOLE_LIMIT && found.groups.length > 0) {
    return {
      parts: found.groups.map((g) => g.name),
      problem: `${found.name} is ${size} characters, more than one answer takes: read it a group at a time`,
    };
  }
  return { designSystem: found.value };
};
