/**
 * The design system as the tool knows it: `design-system.json` at the root of the designs
 * directory, written by the `/init` agent (or by the fixed-rule scan) and read by the inspector,
 * the Design system panel, the preview and every agent briefing. Every token's value is in
 * `design.tokens.json` beside it and laid over it when it is read (ADR 0013); the code, Figma and
 * DESIGN.md are compared with it. A token's name is the one pages
 * write without the `$` (`color-primary`); the style system maps it to its own
 * (`--color-primary` in Tailwind v4).
 */
import { Schema } from "effect";
import { ColorSystem } from "./color-system.ts";
import { SyncBaseline } from "./sync.ts";
import { TokenPreset } from "./token-presets.ts";
import { DEFAULT_SPACING_BASE } from "./token-table.ts";

export const DESIGN_SYSTEM_FILE = "design-system.json";
/**
 * The design system's document in the open DESIGN.md format, at the root of the repository
 * (ADR 0014): what every agent and person reads, in the editor or not.
 */
export const DESIGN_MD_FILE = "DESIGN.md";
/** Where `DESIGN.md` was before ADR 0014: in the designs directory. Still read; Sync moves it. */
export const DESIGN_NOTES_FILE = "DESIGN.md";

export const Token = Schema.Struct({
  description: Schema.optional(Schema.String),
  /** The `@theme` variable without its dashes: `color-primary`, `radius-lg`, `text-sm`. */
  name: Schema.String,
  /**
   * The value in the default theme, resolved to CSS the browser understands. The design holds it
   * (ADR 0013); a file written before that leaves it out for a token the code declares, and the
   * code's is read until the file is written again.
   */
  value: Schema.String,
  /** Values in other themes, by theme name. */
  values: Schema.optional(Schema.Record(Schema.String, Schema.String)),
});
export type Token = typeof Token.Type;

/** Tokens that belong together: a palette (`blue`), the semantic colours, the radii. */
export const TokenGroup = Schema.Struct({
  name: Schema.String,
  tokens: Schema.Array(Token),
});
export type TokenGroup = typeof TokenGroup.Type;

/** A font size token, with the line height Tailwind pairs with it. */
export const FontSizeToken = Schema.Struct({
  ...Token.fields,
  lineHeight: Schema.optional(Schema.String),
});
export type FontSizeToken = typeof FontSizeToken.Type;

/**
 * Where a text style sits in the type scale: the headings, the body copy, or the rest (captions,
 * labels, code). The inspector and the Design system panel list the styles by group.
 */
const TextStyleGroup = Schema.Literals(["heading", "body", "other"]);
type TextStyleGroup = typeof TextStyleGroup.Type;

/** The groups in the order they are listed, with their titles. */
export const TEXT_STYLE_GROUPS: readonly {
  readonly group: TextStyleGroup;
  readonly label: string;
}[] = [
  { group: "heading", label: "Headings" },
  { group: "body", label: "Body" },
  { group: "other", label: "Others" },
];

/** A text style's size and line height from a breakpoint up (ADR 0013). */
const TextStyleStep = Schema.Struct({
  lineHeight: Schema.optional(Schema.Union([Schema.Number, Schema.String])),
  size: Schema.optional(Schema.Union([Schema.Number, Schema.String])),
});
export type TextStyleStep = typeof TextStyleStep.Type;

/**
 * A named combination of type settings: a font size, a weight and a line height (and a family
 * and tracking when the style sets them) that a text is set in as one thing. A text that points
 * at a style gets all of its settings, and its classes, at once; one that has been detached
 * from the style carries them as its own fields.
 */
export const TextStyle = Schema.Struct({
  /**
   * Its size and line height from a breakpoint of the design system up, by the breakpoint's
   * name, mobile-first as a node's `at` (ADRs 0011 and 0013): the style's own are the smallest
   * screen's.
   */
  at: Schema.optional(Schema.Record(Schema.String, TextStyleStep)),
  description: Schema.optional(Schema.String),
  font: Schema.optional(Schema.String),
  /** Left out, a heading style is a heading and a paragraph style is body copy. */
  group: Schema.optional(TextStyleGroup),
  level: Schema.optional(Schema.Int),
  lineHeight: Schema.optional(Schema.Union([Schema.Number, Schema.String])),
  name: Schema.String,
  role: Schema.Literals(["heading", "paragraph"]),
  /** Token references (`"$text-4xl"`) or CSS. */
  size: Schema.optional(Schema.Union([Schema.Number, Schema.String])),
  tracking: Schema.optional(Schema.Union([Schema.Number, Schema.String])),
  weight: Schema.optional(Schema.Union([Schema.Number, Schema.String])),
});
export type TextStyle = typeof TextStyle.Type;

/** The group a style is listed under, from its role when it does not say. */
export const textStyleGroup = (style: TextStyle): TextStyleGroup =>
  style.group ?? (style.role === "heading" ? "heading" : "body");

/** A style's settings that a text takes from it: what detaching copies and attaching clears. */
export const TEXT_STYLE_SETTINGS = [
  "size",
  "weight",
  "lineHeight",
  "font",
  "tracking",
] as const;
export type TextStyleSetting = (typeof TEXT_STYLE_SETTINGS)[number];

/** The settings a style can say again at a breakpoint (`TextStyle.at`, ADR 0013). */
export const TEXT_STYLE_STEP_SETTINGS = ["size", "lineHeight"] as const;

export const FontFamily = Schema.Struct({
  ...Token.fields,
  /** Where the font is loaded from: a package, a stylesheet, a system font. */
  source: Schema.optional(Schema.String),
});
export type FontFamily = typeof FontFamily.Type;

/**
 * A level of elevation: the surface colour a layer is drawn in, the shadow that goes with it, and
 * where it sits in the stacking order. Most design systems have four: sunken, default, raised
 * (a card that moves) and overlay (a menu, a dialog, a tooltip).
 */
const ElevationLevel = Schema.Struct({
  description: Schema.optional(Schema.String),
  /** The z-index the level is implemented with; left out for levels that never overlap. */
  layer: Schema.optional(Schema.Int),
  name: Schema.String,
  /** A shadow token (`"$shadow-lg"`) or a CSS box-shadow. */
  shadow: Schema.optional(Schema.String),
  /** A colour token (`"$color-popover"`) or CSS. */
  surface: Schema.optional(Schema.String),
});
type ElevationLevel = typeof ElevationLevel.Type;

/** Breakpoints and container widths: `--breakpoint-*` and `--container-*`. */
const LayoutTokens = Schema.Struct({
  breakpoints: Schema.optional(Schema.Array(Token)),
  /** `$container-md` is max-w-md. */
  containers: Schema.optional(Schema.Array(Token)),
});

/**
 * How things move: `--ease-*` and `--animate-*`, and the durations a project names as
 * `--duration-*` (Tailwind has no namespace for them; agents write them into code).
 */
const MotionTokens = Schema.Struct({
  animations: Schema.optional(Schema.Array(Token)),
  durations: Schema.optional(Schema.Array(Token)),
  easings: Schema.optional(Schema.Array(Token)),
});

/** The icon set the product draws with, and the sizes it uses. */
export const IconSet = Schema.Struct({
  description: Schema.optional(Schema.String),
  /** The package the icons are imported from: `lucide-react`. */
  from: Schema.optional(Schema.String),
  /** Sizes in pixels, smallest first. */
  sizes: Schema.optional(Schema.Array(Schema.Number)),
  /**
   * The stroke the icons are drawn at, in Lucide's units on its 24px grid (ADR 0007): the look's
   * own, 2 when absent. The system components' glyphs follow it.
   */
  stroke: Schema.optional(Schema.Number),
});
export type IconSet = typeof IconSet.Type;

/** Who matched a token of `DESIGN.md` to the design system's: the rules, an agent, or the user. */
const DocumentMatchSource = Schema.Literals(["rule", "agent", "user"]);

/** What a token of `DESIGN.md` is in the design system: `to` its token, null when left out. */
export const DocumentMatch = Schema.Struct({
  by: DocumentMatchSource,
  to: Schema.NullOr(Schema.String),
});
export type DocumentMatch = typeof DocumentMatch.Type;

/**
 * What a side and the design system last agreed on: for `DESIGN.md`'s front matter (ADR 0014)
 * each mirrored value by its path in the document (`colors.primary`,
 * `typography.body.fontSize`) and what each of the document's tokens is in the design system,
 * by path; for the code (ADR 0013) each value by `name` and `name@theme`.
 */
export const DocumentBaseline = Schema.Struct({
  agreed: Schema.Record(Schema.String, Schema.String),
  at: Schema.Number,
  matches: Schema.optional(Schema.Record(Schema.String, DocumentMatch)),
  /**
   * What a new application's code started with, by the same keys, for the values the design
   * system gave of its own and the two have not shared since (ADR 0013): the code's alone, so it
   * counts only against a value the design system has.
   */
  started: Schema.optional(Schema.Record(Schema.String, Schema.String)),
});
export type DocumentBaseline = typeof DocumentBaseline.Type;

export const DesignSystem = Schema.Struct({
  /**
   * `--blur-*`: how much what is behind a box is blurred (`backdropBlur`). A design system made
   * before blurs were listed has none, and is offered Tailwind's (`blursOf`).
   */
  blurs: Schema.optional(Schema.Array(Token)),
  /** `--border-width-*`: Tailwind has no namespace for them, so `$border-width-thin` is a variable. */
  borderWidths: Schema.optional(Schema.Array(Token)),
  /**
   * What the design system and the code last agreed on (ADR 0013): each token's value by
   * `name` and `name@theme`.
   */
  codeSync: Schema.optional(DocumentBaseline),
  /**
   * The few choices its colours were made from (ADR 0013), when a colour system made them: the
   * colour groups it makes are its own, made again whenever a choice changes.
   */
  colorSystem: Schema.optional(ColorSystem),
  colors: Schema.Array(TokenGroup),
  /** What `DESIGN.md` and the design system last agreed on (ADR 0014). */
  designMd: Schema.optional(DocumentBaseline),
  /** Elevation levels, lowest first. */
  elevation: Schema.optional(Schema.Array(ElevationLevel)),
  icons: Schema.optional(IconSet),
  layout: Schema.optional(LayoutTokens),
  motion: Schema.optional(MotionTokens),
  /**
   * Tokens of the code the design system leaves out on purpose, by name: the sync does not ask
   * for them to be described.
   */
  omitted: Schema.optional(Schema.Array(Schema.String)),
  radius: Schema.Array(Token),
  shadows: Schema.Array(Token),
  spacing: Schema.Struct({
    /** `--spacing`, the step every spacing utility multiplies. */
    base: Schema.String,
    /** Named spacing tokens beyond the multiples of the base. */
    tokens: Schema.optional(Schema.Array(Token)),
  }),
  /** What the last sync with Figma agreed on (ADR 0013). */
  sync: Schema.optional(SyncBaseline),
  /** Names of the themes the values are given in, the default first. */
  themes: Schema.optional(Schema.Array(Schema.String)),
  /** How its colours are named (ADR 0007): `simple` roles when absent, or `detailed` tokens. */
  tokenPreset: Schema.optional(TokenPreset),
  typography: Schema.Struct({
    fonts: Schema.Array(FontFamily),
    leading: Schema.optional(Schema.Array(Token)),
    sizes: Schema.Array(FontSizeToken),
    styles: Schema.Array(TextStyle),
    tracking: Schema.optional(Schema.Array(Token)),
    weights: Schema.Array(Token),
  }),
  version: Schema.Literal(1),
});
export type DesignSystem = typeof DesignSystem.Type;

/**
 * The type scale a design system starts with when nothing has named its styles: six heading
 * sizes, three body sizes, and a caption, a label and code. Each is built from the theme's own
 * tokens, so a size or weight the theme does not have leaves that style out.
 */
export const starterTextStyles = (
  typography: Pick<
    DesignSystem["typography"],
    "fonts" | "leading" | "sizes" | "weights"
  >
): TextStyle[] => {
  const has = (tokens: readonly Token[] | undefined, name: string) =>
    tokens?.some((t) => t.name === name) ?? false;
  const weight = (name: string) =>
    has(typography.weights, `font-weight-${name}`)
      ? `$font-weight-${name}`
      : undefined;
  const leading = (name: string) =>
    has(typography.leading, `leading-${name}`) ? `$leading-${name}` : undefined;
  const style = (
    name: string,
    group: TextStyleGroup,
    size: string,
    weightName: string,
    leadingName: string,
    extra: Partial<TextStyle> = {}
  ): TextStyle | undefined => {
    if (!has(typography.sizes, `text-${size}`)) {
      return undefined;
    }
    const w = weight(weightName);
    const l = leading(leadingName);
    return {
      group,
      name,
      role: group === "heading" ? "heading" : "paragraph",
      size: `$text-${size}`,
      ...(w && { weight: w }),
      ...(l && { lineHeight: l }),
      ...extra,
    };
  };
  const mono = has(typography.fonts, "font-mono") ? "$font-mono" : undefined;
  return [
    style("Heading xxl", "heading", "4xl", "bold", "tight", { level: 1 }),
    style("Heading xl", "heading", "3xl", "bold", "tight", { level: 2 }),
    style("Heading lg", "heading", "2xl", "semibold", "snug", { level: 3 }),
    style("Heading md", "heading", "xl", "semibold", "snug", { level: 4 }),
    style("Heading sm", "heading", "lg", "semibold", "normal", { level: 5 }),
    style("Heading xs", "heading", "base", "semibold", "normal", { level: 6 }),
    style("Body lg", "body", "lg", "normal", "relaxed"),
    style("Body", "body", "base", "normal", "normal"),
    style("Body sm", "body", "sm", "normal", "normal"),
    style("Caption", "other", "xs", "normal", "normal"),
    style("Label", "other", "sm", "medium", "tight"),
    style(
      "Code",
      "other",
      "sm",
      "normal",
      "normal",
      mono ? { font: mono } : {}
    ),
  ].filter((s): s is TextStyle => s !== undefined);
};

/**
 * The elevation a design system starts with when nothing has named its levels: sunken, default,
 * raised and overlay, from the semantic surfaces shadcn-style themes have (`color-muted`,
 * `color-background`, `color-card`, `color-popover`) and the theme's own shadows. A level whose
 * surface the theme does not have is left out.
 */
export const starterElevation = (
  ds: Pick<DesignSystem, "colors" | "shadows">
): ElevationLevel[] => {
  const colors = new Set(ds.colors.flatMap((g) => g.tokens.map((t) => t.name)));
  const shadows = new Set(ds.shadows.map((t) => t.name));
  const surface = (...names: string[]) => {
    const found = names.find((n) => colors.has(`color-${n}`));
    return found === undefined ? undefined : `$color-${found}`;
  };
  const shadow = (...names: string[]) => {
    const found = names.find((n) => shadows.has(`shadow-${n}`));
    return found === undefined ? undefined : `$shadow-${found}`;
  };
  const level = (
    name: string,
    description: string,
    surfaceOf: string | undefined,
    extra: Partial<ElevationLevel> = {}
  ): ElevationLevel | undefined =>
    surfaceOf === undefined
      ? undefined
      : { description, name, surface: surfaceOf, ...extra };
  const raised = shadow("sm", "xs");
  const overlay = shadow("lg", "md");
  return [
    level(
      "Sunken",
      "Below the page: a well that groups content, a code block, a track.",
      surface("muted")
    ),
    level(
      "Default",
      "The page itself; flat cards on it take a border, not a shadow.",
      surface("background")
    ),
    level(
      "Raised",
      "A card that stands off the page or can be moved.",
      surface("card", "background"),
      raised ? { shadow: raised } : {}
    ),
    level(
      "Overlay",
      "Above everything else: menus, popovers, dialogs, tooltips.",
      surface("popover", "card", "background"),
      { layer: 50, ...(overlay && { shadow: overlay }) }
    ),
  ].filter((l): l is ElevationLevel => l !== undefined);
};

/**
 * Tailwind's blurs, `--blur-xs` to `--blur-3xl`: what every theme of Tailwind 4 defines unless it
 * removes them, and so what a design system that lists no blurs is offered and drawn with.
 */
export const DEFAULT_BLURS: readonly Token[] = [
  { name: "blur-xs", value: "4px" },
  { name: "blur-sm", value: "8px" },
  { name: "blur-md", value: "12px" },
  { name: "blur-lg", value: "16px" },
  { name: "blur-xl", value: "24px" },
  { name: "blur-2xl", value: "40px" },
  { name: "blur-3xl", value: "64px" },
];

/** The blurs a design system offers: its own, or Tailwind's when it lists none (`DEFAULT_BLURS`). */
export const blursOf = (
  ds: Pick<DesignSystem, "blurs"> | null | undefined
): readonly Token[] =>
  ds?.blurs && ds.blurs.length > 0 ? ds.blurs : DEFAULT_BLURS;

export const emptyDesignSystem = (): DesignSystem => ({
  colors: [],
  radius: [],
  shadows: [],
  spacing: { base: DEFAULT_SPACING_BASE },
  typography: { fonts: [], sizes: [], styles: [], weights: [] },
  version: 1,
});

/** What the format's linter, or the reading of the file, says about `DESIGN.md`. */
export const DesignFinding = Schema.Struct({
  message: Schema.String,
  /** Where in the file: `colors.primary`, `components.button`. */
  path: Schema.optional(Schema.String),
  severity: Schema.Literals(["error", "warning", "info"]),
});
export type DesignFinding = typeof DesignFinding.Type;

/** A `##` section of `DESIGN.md`. */
const DesignSection = Schema.Struct({
  heading: Schema.String,
  /** The format's section the heading names (`Overview` for "Brand & Style"); null for others. */
  section: Schema.NullOr(Schema.String),
  text: Schema.String,
});

/** A value of `DESIGN.md`'s front matter that differs from the design system's and is waiting for Sync. */
const DocumentHeld = Schema.Struct({
  code: Schema.optional(Schema.String),
  doc: Schema.optional(Schema.String),
  /** `doc`: changed in the document only. `both`: changed on both sides. */
  kind: Schema.Literals(["doc", "both"]),
  /** `colors.primary`, `typography.body.fontSize`. */
  path: Schema.String,
});

/** `DESIGN.md` as the editor reads it (ADR 0014). */
export const DesignDocument = Schema.Struct({
  /** The text after the front matter: what agents are told. */
  body: Schema.String,
  findings: Schema.Array(DesignFinding),
  /** Values of the front matter the code does not have yet, or differs on. */
  held: Schema.Array(DocumentHeld),
  /** In the designs directory, where it was before ADR 0014: Sync moves it to the root. */
  legacy: Schema.Boolean,
  /** Repository-relative. */
  path: Schema.String,
  sections: Schema.Array(DesignSection),
  text: Schema.String,
});
export type DesignDocument = typeof DesignDocument.Type;

/**
 * A face the design system names that the editor cannot load (ADR 0013): its font has no source,
 * a source of no kind it loads, a package not installed in the project, a file not in the
 * repository, or a source that declares no such face. Frames draw in a fallback face until it is
 * had.
 */
export const FaceProblem = Schema.Struct({
  /** The face, as the font's value names it first (`Figtree Variable`). */
  face: Schema.String,
  /**
   * The file missing, when the source is there and a rule of its stylesheet for the face names a
   * file that is not: from the repository's root, or from the package's folder.
   */
  file: Schema.optional(Schema.String),
  /** The font token: `font-sans`. */
  font: Schema.String,
  reason: Schema.Literals([
    "no-source",
    "unknown-source",
    "not-installed",
    "missing-file",
    "not-in-source",
  ]),
  source: Schema.optional(Schema.String),
});
export type FaceProblem = typeof FaceProblem.Type;

/**
 * The reasons that are the source's: what is there of it, which changes with no change of the
 * design. (A Google Fonts source's `not-in-source` is read from its address, and does not.)
 */
const NOT_HAD: ReadonlySet<FaceProblem["reason"]> = new Set([
  "missing-file",
  "not-in-source",
  "not-installed",
]);

/**
 * The faces drawn in a fallback because what their source has now does not have them, and may
 * yet. A face with another problem draws the same until the design system changes.
 */
export const facesNotHad = (
  faces: readonly FaceProblem[] | undefined
): readonly FaceProblem[] =>
  (faces ?? []).filter(({ reason }) => NOT_HAD.has(reason));

/**
 * An `@font-face` rule a stylesheet of the repository has for a face the design system names, and
 * whether a file it names is there (ADR 0013): one weight or style of the face, or a part of its
 * characters. The face is had while one of its rules is; the text of a rule that is not is drawn
 * in the others. A rule that names no file of the repository is not told: it is always had.
 */
export const FaceRule = Schema.Struct({
  /** The face, as the font's value names it first. */
  face: Schema.String,
  had: Schema.Boolean,
  /** The rule by what it says: one edited is another. The rule served carries it (`ruleIdOf`). */
  id: Schema.String,
  /** The stylesheet. */
  source: Schema.String,
});
export type FaceRule = typeof FaceRule.Type;

/**
 * What a picture drawn now lacks and may have later: the faces not had, and the rules not had of
 * those that are. Whatever keeps a picture by what it was drawn in counts these in, since the
 * design system does not say.
 */
export const drawnWithout = ({
  faceRules,
  faces,
}: Pick<DesignSystemState, "faceRules" | "faces">): readonly (
  | FaceProblem
  | FaceRule
)[] => [...facesNotHad(faces), ...(faceRules ?? []).filter(({ had }) => !had)];

/**
 * The ids of rules, each once and in one order: what a picture's key or the picture itself says
 * of the rules it was drawn in, since one written or taken away changes no other thing it counts.
 */
export const ruleIdsOf = (
  rules: readonly FaceRule[] | undefined
): readonly string[] => [...new Set((rules ?? []).map(({ id }) => id))].sort();

/** What the editor reads: the design system, its document, and whether init has run. */
export const DesignSystemState = Schema.Struct({
  designSystem: Schema.NullOr(DesignSystem),
  /** `DESIGN.md`, when there is one. */
  document: Schema.NullOr(DesignDocument),
  /**
   * The rules that stylesheets of the repository have for the faces had from them, when there are
   * any.
   */
  faceRules: Schema.optional(Schema.Array(FaceRule)),
  /** The faces the design system names that cannot be loaded, when there are any. */
  faces: Schema.optional(Schema.Array(FaceProblem)),
  /**
   * What `design.tokens.json` holds that the design system could not take: a token of no kind it
   * lists, a value that does not read as CSS, an alias to nothing.
   */
  notes: Schema.optional(Schema.Array(Schema.String)),
  /**
   * Why `design-system.json` cannot be read, when it cannot; or why `design.tokens.json`
   * cannot, beside the design system read without its values (ADR 0013).
   */
  problem: Schema.optional(Schema.String),
});
export type DesignSystemState = typeof DesignSystemState.Type;
