/**
 * A colour system's tokens (ADR 0013): the palettes its method makes, and the roles a design reads
 * named by the design system's token preset, simple (`color-primary`) or detailed
 * (`background-color-brand-bold`). One table says which step of which family each role is, so
 * both methods name the same roles. With the `steps` layout the palettes are written as tokens
 * (`color-blue-700`) and each role points at its step (`var(--color-blue-700)`); with `roles`,
 * each role holds its step's colour in light and dark.
 *
 * Every role that is read reads, whichever method made the palettes: a text role takes the first
 * step from its own towards the strongest that reaches its contrast on every surface it sits on,
 * and a fill the step nearest 700 that its ink reads on at 4.5:1, its hover the next one. An ink
 * is whichever of white and the light theme's darkest text reads better on its fill. Every role
 * has a description: what it is, then its family's usage. The templates are where a colour system
 * starts from.
 * Pure.
 */
import type {
  ColorFamily,
  ColorSystem,
  ColorTemplate,
} from "@ultrapaint/contracts/color-system";
import type {
  DesignSystem,
  Token,
  TokenGroup,
} from "@ultrapaint/contracts/design-system";
import { isDarkTheme, themesOf } from "@ultrapaint/contracts/themes";
import {
  DETAILED_GROUPS,
  type TokenPreset,
} from "@ultrapaint/contracts/token-presets";
import { contrastRatio } from "@ultrapaint/contracts/token-value";
import {
  backgroundPalettes,
  DEFAULT_CONTRAST,
  holdsText,
} from "./color-background.ts";
import {
  cssOf,
  PALETTE_STEPS,
  type Palette,
  type PaletteStep,
  seedPalettes,
  type Theme,
} from "./color-palettes.ts";

/**
 * Each family's palette, light and dark, by its name, as the system's method makes them; none
 * when the background is not a colour this reads.
 */
export const palettesOf = (
  system: ColorSystem
): ReadonlyMap<string, Palette> =>
  system.method === "background"
    ? (backgroundPalettes(
        system.families,
        system.background ?? "#ffffff",
        system.contrast ?? DEFAULT_CONTRAST
      ) ?? new Map())
    : seedPalettes(system.families, {
        ...(system.chroma ? { chroma: system.chroma } : {}),
        ...(system.scale ? { scale: system.scale } : {}),
      });

/** A palette's step as a token's name: `color-blue-700`. */
export const stepName = (family: string, step: PaletteStep): string =>
  `color-${family}-${step}`;

/** One family's step. */
interface Spot {
  readonly family: string;
  readonly step: PaletteStep;
}

/** What a text role reads at, at least, on each step it sits on. */
interface Reads {
  readonly on: readonly Spot[];
  readonly target: number;
}

/**
 * Where a role's colour comes from: a family's step, a text step that must read, a family's
 * fill or its hover, or the ink that reads on a family's fill.
 */
type Source =
  | (Spot & { readonly reads?: Reads })
  | { readonly fill: string; readonly hover: boolean }
  | { readonly ink: string };

interface Role {
  readonly description?: string;
  readonly name: string;
  readonly source: Source;
}

/** The contrast each kind of text reads at, at least (WCAG 2). */
const TEXT = { body: 7, faint: 3, quiet: 4.5 } as const;
/** What an ink reads at on its fill, at least. */
const INK_CONTRAST = 4.5;
/** The steps a fill may take, nearest the seed's first. */
const FILL_STEPS = [700, 800, 600, 900, 500, 1000] as const;
/** The neutral steps text sits on: the page, raised surfaces, quiet fills and hovered rows. */
const SURFACE_STEPS = [0, 50, 100, 200, 300] as const;

const at = (family: string, step: PaletteStep): Source => ({ family, step });
const text = (
  family: string,
  step: PaletteStep,
  on: readonly Spot[],
  target: number
): Source => ({ family, reads: { on, target }, step });
const fill = (family: string): Source => ({ fill: family, hover: false });
const hover = (family: string): Source => ({ fill: family, hover: true });
const ink = (family: string): Source => ({ ink: family });

const role = (name: string, source: Source, description?: string): Role => ({
  name,
  source,
  ...(description === undefined ? {} : { description }),
});

/** The name a status takes in each preset, where it is not the family's own. */
const STATUS_NAMES: Readonly<
  Record<string, { readonly detailed?: string; readonly simple?: string }>
> = {
  danger: { simple: "destructive" },
  info: { detailed: "information" },
};

const statusName = (family: string, preset: TokenPreset) =>
  STATUS_NAMES[family]?.[preset] ?? family;

/** When to use each family the templates give, and when not to. */
const USAGE: Readonly<Record<string, string>> = {
  accent:
    "Tells things apart in tags, avatars and chart series; means nothing. Not for statuses or actions.",
  danger:
    "Errors, failures and actions that destroy data. Not for warnings, or to draw the eye.",
  discovery:
    "Something new to try: onboarding and new features. Not for a status that needs action.",
  highlight:
    "What is featured or picked for the person: a badge, a callout. Not for a status, or on every item.",
  info: "Notices and tips. Not for links or the main action.",
  neutral: "Pages, surfaces, edges and text.",
  primary:
    "The main action, the selection and the focus ring: one main action a view. Not for decoration.",
  progress:
    "Work under way: syncing, in review, running. Not for done, which is success.",
  success: "Done and healthy states. Not for the main action, or to mean go.",
  warning:
    "What needs a look soon but has not failed. Not for errors, or for decoration.",
};

/** A family's usage: its own, or the template's for its name. */
const usageOf = (family: ColorFamily) =>
  family.usage ?? (family.kind === "accent" ? undefined : USAGE[family.name]);

/** A family's main role's description: its usage. */
const describe = (family: ColorFamily) => usageOf(family);

/** A family's other role: what it is, then the family's usage. */
const describeAs = (family: ColorFamily, what: string) => {
  const usage = usageOf(family);
  return usage === undefined ? what : `${what}. ${usage}`;
};

const spots = (family: string, steps: readonly PaletteStep[]): Spot[] =>
  steps.map((step) => ({ family, step }));

/** The simple roles of the neutral and primary families: shadcn's, and a few more. */
const simpleRoles = (
  neutral: string | undefined,
  primary: ColorFamily | undefined
): Role[] => {
  const surfaces = neutral === undefined ? [] : spots(neutral, SURFACE_STEPS);
  const page = neutral === undefined ? [] : spots(neutral, [0, 50]);
  return [
    ...(neutral === undefined
      ? []
      : [
          role("color-background", at(neutral, 0), "The page"),
          role(
            "color-foreground",
            text(neutral, 1000, surfaces, TEXT.body),
            "Text"
          ),
          role("color-card", at(neutral, 50), "Cards and panels"),
          role(
            "color-card-foreground",
            text(neutral, 1000, surfaces, TEXT.body),
            "Text on cards and panels"
          ),
          role("color-popover", at(neutral, 50), "Menus and popovers"),
          role(
            "color-popover-foreground",
            text(neutral, 1000, surfaces, TEXT.body),
            "Text in menus and popovers"
          ),
          role("color-secondary", at(neutral, 200), "Secondary actions"),
          role(
            "color-secondary-foreground",
            text(neutral, 1000, surfaces, TEXT.body),
            "Text on secondary actions"
          ),
          role(
            "color-secondary-hover",
            at(neutral, 300),
            "Secondary actions under the pointer"
          ),
          role("color-muted", at(neutral, 100), "Quiet fills"),
          role(
            "color-muted-foreground",
            text(neutral, 900, surfaces, TEXT.quiet),
            "Secondary text"
          ),
          role(
            "color-faint-foreground",
            text(neutral, 600, surfaces, TEXT.faint),
            "Placeholders and disabled text"
          ),
          role("color-accent", at(neutral, 300), "Hovered rows and items"),
          role(
            "color-accent-foreground",
            text(neutral, 1000, surfaces, TEXT.body),
            "Text on hovered rows and items"
          ),
          role(
            "color-border",
            at(neutral, 400),
            "Rules and the edges of cards"
          ),
          role(
            "color-input",
            at(neutral, 600),
            "The edges of fields and checkboxes"
          ),
        ]),
    ...(primary === undefined
      ? []
      : [
          role("color-primary", fill(primary.name), describe(primary)),
          role(
            "color-primary-foreground",
            ink(primary.name),
            describeAs(primary, "Text and icons on the primary fill")
          ),
          role(
            "color-primary-hover",
            hover(primary.name),
            describeAs(primary, "The primary fill under the pointer")
          ),
          role(
            "color-primary-subtle",
            at(primary.name, 200),
            "Selected rows and items"
          ),
          role(
            "color-link",
            text(primary.name, 900, page, TEXT.quiet),
            "Links"
          ),
          role("color-ring", fill(primary.name), "The focus ring"),
        ]),
  ];
};

/** The text of a family: on the page and on its own quiet fill. */
const familyText = (family: string, neutral: string | undefined): Source =>
  text(
    family,
    900,
    [
      ...(neutral === undefined ? [] : spots(neutral, [0])),
      { family, step: 200 },
    ],
    TEXT.quiet
  );

/** A status's or an accent's simple roles: `color-success`, its ink, hover, quiet fill, text. */
const simpleFamilyRoles =
  (neutral: string | undefined) =>
  (family: ColorFamily): Role[] => {
    const name = `color-${family.kind === "status" ? statusName(family.name, "simple") : family.name}`;
    return [
      role(name, fill(family.name), describe(family)),
      role(
        `${name}-foreground`,
        ink(family.name),
        describeAs(family, `Text and icons on the ${family.name} fill`)
      ),
      role(
        `${name}-hover`,
        hover(family.name),
        describeAs(family, `The ${family.name} fill under the pointer`)
      ),
      role(
        `${name}-subtle`,
        at(family.name, 200),
        describeAs(family, `A quiet ${family.name} fill`)
      ),
      role(
        `${name}-text`,
        familyText(family.name, neutral),
        describeAs(family, `${titleOf(family.name)} text`)
      ),
    ];
  };

/** The detailed roles of the neutral and primary families, by property and meaning. */
const detailedRoles = (
  neutral: string | undefined,
  primary: ColorFamily | undefined
): Role[] => {
  const surfaces = neutral === undefined ? [] : spots(neutral, SURFACE_STEPS);
  const page = neutral === undefined ? [] : spots(neutral, [0, 50]);
  return [
    ...(neutral === undefined
      ? []
      : [
          role(
            "text-color-default",
            text(neutral, 1000, surfaces, TEXT.body),
            "Text"
          ),
          role(
            "text-color-subtle",
            text(neutral, 900, surfaces, TEXT.quiet),
            "Secondary text"
          ),
          role(
            "text-color-subtlest",
            text(neutral, 600, surfaces, TEXT.faint),
            "Placeholders and disabled text"
          ),
          role("background-color-default", at(neutral, 0), "The page"),
          role("background-color-raised", at(neutral, 50), "Cards and panels"),
          role(
            "background-color-overlay",
            at(neutral, 50),
            "Menus and popovers"
          ),
          role("background-color-neutral", at(neutral, 100), "Quiet fills"),
          role(
            "background-color-neutral-hovered",
            at(neutral, 300),
            "Hovered rows and items"
          ),
          role(
            "background-color-neutral-bold",
            at(neutral, 700),
            "Bold neutral fills"
          ),
          role(
            "border-color-default",
            at(neutral, 400),
            "Rules and the edges of cards"
          ),
          role("border-color-bold", at(neutral, 600), "Firm edges"),
          role(
            "border-color-input",
            at(neutral, 600),
            "The edges of fields and checkboxes"
          ),
        ]),
    ...(primary === undefined
      ? []
      : [
          role(
            "text-color-brand",
            text(primary.name, 900, page, TEXT.quiet),
            describeAs(primary, "Text in the primary colour")
          ),
          role(
            "text-color-link",
            text(primary.name, 900, page, TEXT.quiet),
            "Links"
          ),
          role(
            "text-color-on-brand",
            ink(primary.name),
            describeAs(primary, "Text and icons on the primary fill")
          ),
          role(
            "background-color-brand-bold",
            fill(primary.name),
            describe(primary)
          ),
          role(
            "background-color-brand-bold-hovered",
            hover(primary.name),
            describeAs(primary, "The primary fill under the pointer")
          ),
          role(
            "background-color-brand-subtle",
            at(primary.name, 200),
            describeAs(primary, "A quiet primary fill")
          ),
          role(
            "background-color-selected",
            at(primary.name, 100),
            "Selected rows and items"
          ),
          role(
            "border-color-brand",
            fill(primary.name),
            describeAs(primary, "Edges in the primary colour")
          ),
          role("border-color-focus", fill(primary.name), "The focus ring"),
        ]),
  ];
};

/** A status's or an accent's detailed roles: `background-color-danger-bold` and the rest. */
const detailedFamilyRoles =
  (neutral: string | undefined) =>
  (family: ColorFamily): Role[] => {
    const name =
      family.kind === "accent"
        ? `accent-${family.name}`
        : statusName(family.name, "detailed");
    return [
      role(
        `text-color-${name}`,
        familyText(family.name, neutral),
        describeAs(family, `${titleOf(family.name)} text`)
      ),
      role(
        `text-color-${name}-inverse`,
        ink(family.name),
        describeAs(family, `Text and icons on the ${family.name} fill`)
      ),
      role(
        `background-color-${name}-bold`,
        fill(family.name),
        describe(family)
      ),
      role(
        `background-color-${name}-bold-hovered`,
        hover(family.name),
        describeAs(family, `The ${family.name} fill under the pointer`)
      ),
      role(
        `background-color-${name}-subtle`,
        at(family.name, 200),
        describeAs(family, `A quiet ${family.name} fill`)
      ),
      role(
        `border-color-${name}`,
        fill(family.name),
        describeAs(family, `Edges in ${family.name}`)
      ),
    ];
  };

/** The text on bold fills, a detailed system's `text-color-inverse`: the ink of danger's. */
const inverseRole = (families: readonly ColorFamily[]): Role[] => {
  const on =
    families.find((f) => f.name === "danger") ??
    families.find((f) => f.kind === "primary");
  return on
    ? [role("text-color-inverse", ink(on.name), "Text on bold fills")]
    : [];
};

const titleOf = (name: string) =>
  name
    .split("-")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");

const WHITE = "oklch(100% 0 0)";
/** The dark ink when there is no neutral family to take the darkest text from. */
const DARK_INK = "oklch(18% 0 0)";

const token = (
  name: string,
  light: string,
  dark: string,
  description?: string
): Token => ({
  ...(description === undefined ? {} : { description }),
  name,
  value: light,
  ...(dark === light ? {} : { values: { dark } }),
});

const ratio = (a: string, b: string) => contrastRatio(a, b) ?? 0;

/** The step after a fill's, its hover; the one before when the fill is the last. */
const hoverStep = (step: PaletteStep): PaletteStep => {
  const i = PALETTE_STEPS.indexOf(step);
  return PALETTE_STEPS[i + 1] ?? PALETTE_STEPS[i - 1] ?? step;
};

/**
 * The colour system's colour tokens, in groups: with the `steps` layout a group for each
 * family's palette first; then the roles, in `Semantic`, `Status` and `Accents` for the simple
 * preset, and in the detailed preset's `Text`, `Background` and `Border`. The light theme's
 * colour is each token's value and the dark's its `dark` value.
 */
export const colorTokensOf = (
  system: ColorSystem,
  preset: TokenPreset
): TokenGroup[] => {
  const palettes = palettesOf(system);
  const families = system.families.filter((f) => palettes.has(f.name));
  const neutral = families.find((f) => f.kind === "neutral");
  const primary = families.find((f) => f.kind === "primary");
  const colorOf = (family: string, step: PaletteStep, theme: Theme) => {
    const palette = palettes.get(family);
    return palette ? cssOf(palette[theme][step]) : "";
  };
  // The darkest text there is, the ink on a light fill in either theme.
  const darkInk = neutral ? colorOf(neutral.name, 1000, "light") : DARK_INK;
  const inkFor = (color: string) =>
    ratio(WHITE, color) >= ratio(darkInk, color) ? WHITE : darkInk;
  const inkReads = (color: string) => ratio(inkFor(color), color);

  const fillStep = (family: string, theme: Theme): PaletteStep => {
    const reads = (step: PaletteStep) => inkReads(colorOf(family, step, theme));
    return (
      FILL_STEPS.find((step) => reads(step) >= INK_CONTRAST) ??
      FILL_STEPS.reduce((best, step) =>
        reads(step) > reads(best) ? step : best
      )
    );
  };
  const textStep = (
    { family, reads, step }: Spot & { readonly reads?: Reads },
    theme: Theme
  ): PaletteStep => {
    if (!reads) {
      return step;
    }
    const on = reads.on.map((s) => colorOf(s.family, s.step, theme));
    const readable = (candidate: PaletteStep) => {
      const color = colorOf(family, candidate, theme);
      return on.every((under) => ratio(color, under) >= reads.target);
    };
    return PALETTE_STEPS.find((s) => s >= step && readable(s)) ?? 1000;
  };
  const spotOf = (
    source: Exclude<Source, { ink: string }>,
    theme: Theme
  ): Spot => {
    if ("fill" in source) {
      const step = fillStep(source.fill, theme);
      return {
        family: source.fill,
        step: source.hover ? hoverStep(step) : step,
      };
    }
    return { family: source.family, step: textStep(source, theme) };
  };

  const steps = system.layout === "steps";
  const valueAt = (source: Source, theme: Theme) => {
    if ("ink" in source) {
      return inkFor(colorOf(source.ink, fillStep(source.ink, theme), theme));
    }
    const { family, step } = spotOf(source, theme);
    return steps
      ? `var(--${stepName(family, step)})`
      : colorOf(family, step, theme);
  };
  const tokenOf = (r: Role) =>
    token(
      r.name,
      valueAt(r.source, "light"),
      valueAt(r.source, "dark"),
      r.description
    );

  const statuses = families.filter((f) => f.kind === "status");
  const accents = families.filter((f) => f.kind === "accent");
  const roleGroups: TokenGroup[] =
    preset === "detailed"
      ? (() => {
          const roles = [
            ...detailedRoles(neutral?.name, primary),
            ...inverseRole(families),
            ...[...statuses, ...accents].flatMap(
              detailedFamilyRoles(neutral?.name)
            ),
          ];
          return DETAILED_GROUPS.map((g) => ({
            name: g.name,
            tokens: roles
              .filter((r) => r.name.startsWith(g.prefix))
              .map(tokenOf),
          }));
        })()
      : [
          {
            name: "Semantic",
            tokens: simpleRoles(neutral?.name, primary).map(tokenOf),
          },
          {
            name: "Status",
            tokens: statuses
              .flatMap(simpleFamilyRoles(neutral?.name))
              .map(tokenOf),
          },
          {
            name: "Accents",
            tokens: accents
              .flatMap(simpleFamilyRoles(neutral?.name))
              .map(tokenOf),
          },
        ];

  const paletteGroups: TokenGroup[] = steps
    ? families.map((f) => ({
        name: titleOf(f.name),
        tokens: PALETTE_STEPS
          // The page's backgrounds are the neutral palette's alone.
          .filter((step) => f.kind === "neutral" || step >= 100)
          .map((step) =>
            token(
              stepName(f.name, step),
              colorOf(f.name, step, "light"),
              colorOf(f.name, step, "dark")
            )
          ),
      }))
    : [];
  return [...paletteGroups, ...roleGroups].filter((g) => g.tokens.length > 0);
};

const seeded = (
  kind: ColorFamily["kind"],
  name: string,
  color: string,
  chroma?: number
): ColorFamily => {
  const usage = USAGE[kind === "accent" ? "accent" : name];
  return {
    ...(chroma === undefined ? {} : { chroma }),
    color,
    kind,
    name,
    ...(usage === undefined ? {} : { usage }),
  };
};

/** Five statuses from seeds, each as colourful as suits it. */
const SEED_STATUSES = [
  seeded("status", "danger", "oklch(60% 0.274 25)", 80),
  seeded("status", "warning", "oklch(80% 0.189 65)", 100),
  seeded("status", "success", "oklch(60% 0.256 145)", 75),
  seeded("status", "info", "oklch(65% 0.209 250)", 100),
  seeded("status", "discovery", "oklch(60% 0.297 305)", 85),
];

/** Two more statuses, for work under way and what is featured. */
const MORE_STATUSES = [
  seeded("status", "progress", "oklch(65% 0.14 190)", 80),
  seeded("status", "highlight", "oklch(65% 0.25 350)", 85),
];

/** Ten accents, light and quiet: nine around the wheel and a grey. */
const SEED_ACCENTS = [
  ...[
    ["blue", 250],
    ["teal", 180],
    ["green", 145],
    ["lime", 120],
    ["yellow", 95],
    ["orange", 55],
    ["red", 25],
    ["magenta", 345],
    ["purple", 305],
  ].map(([name, hue]) =>
    seeded("accent", String(name), `oklch(80% 0.1 ${hue})`, 45)
  ),
  seeded("accent", "gray", "oklch(80% 0 0)", 0),
];

const SEED_NEUTRAL = seeded("neutral", "neutral", "oklch(50% 0 0)", 0);

export interface ColorTemplateChoice {
  readonly system: ColorSystem;
  /** How the template names its roles: the design system's token preset. */
  readonly tokenPreset: TokenPreset;
}

/**
 * Where a colour system starts from. **EpicParty**: palettes from seeds on the mixed scale,
 * simple roles that point at them, seven statuses and ten accents. **Atlassian**: five statuses
 * and the accents in even steps of lightness, the roles named by property and meaning. **Linear**: roles
 * alone, from the background, the primary and the contrast. **Custom**: a
 * neutral and a primary to start from. Every choice can be changed after.
 */
export const colorTemplate = (template: ColorTemplate): ColorTemplateChoice => {
  switch (template) {
    case "epicparty":
      return {
        system: {
          chroma: "max",
          families: [
            SEED_NEUTRAL,
            seeded("primary", "primary", "oklch(65% 0.209 250)", 100),
            ...SEED_STATUSES,
            ...MORE_STATUSES,
            ...SEED_ACCENTS,
          ],
          layout: "steps",
          method: "seeds",
          scale: "mixed",
          template,
        },
        tokenPreset: "simple",
      };
    case "atlassian":
      return {
        system: {
          chroma: "max",
          families: [
            SEED_NEUTRAL,
            seeded("primary", "primary", "oklch(55% 0.2 262)", 100),
            ...SEED_STATUSES,
            ...SEED_ACCENTS,
          ],
          layout: "steps",
          method: "seeds",
          scale: "even",
          template,
        },
        tokenPreset: "detailed",
      };
    case "linear":
      return {
        system: {
          background: "oklch(99% 0.002 270)",
          contrast: DEFAULT_CONTRAST,
          families: [
            seeded("neutral", "neutral", "oklch(99% 0.002 270)"),
            seeded("primary", "primary", "oklch(55% 0.2 270)"),
            seeded("status", "danger", "oklch(58% 0.21 27)"),
            seeded("status", "warning", "oklch(80% 0.16 80)"),
            seeded("status", "success", "oklch(60% 0.16 150)"),
            seeded("status", "info", "oklch(60% 0.17 255)"),
          ],
          layout: "roles",
          method: "background",
          template,
        },
        tokenPreset: "simple",
      };
    default: {
      // Custom: a template added to the list and not here fails to type, as it is no "custom".
      const custom: "custom" = template;
      return {
        system: {
          chroma: "max",
          families: [
            seeded("neutral", "neutral", "oklch(50% 0.01 260)", 10),
            seeded("primary", "primary", "oklch(55% 0.2 262)", 100),
          ],
          layout: "steps",
          method: "seeds",
          scale: "mixed",
          template: custom,
        },
        tokenPreset: "simple",
      };
    }
  }
};

/** A family's name as its tokens take it: kebab case. */
const FAMILY_NAME = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;

/**
 * What keeps a colour system from making its colours, or undefined when nothing does: a family
 * named twice or not in kebab case, a second neutral or primary, a colour that does not read, a
 * background text cannot read on, a family named as a role.
 */
export const colorSystemProblem = (system: ColorSystem): string | undefined =>
  namingProblem(system) ?? colourProblem(system) ?? clashProblem(system);

const namingProblem = (system: ColorSystem): string | undefined => {
  const names = new Set<string>();
  for (const family of system.families) {
    if (!FAMILY_NAME.test(family.name)) {
      return `the family ${family.name} is named in kebab case, as blue or sky-blue`;
    }
    if (names.has(family.name)) {
      return `there are two families named ${family.name}`;
    }
    names.add(family.name);
  }
  for (const kind of ["neutral", "primary"] as const) {
    if (system.families.filter((f) => f.kind === kind).length > 1) {
      return `a colour system has one ${kind} family`;
    }
  }
  return undefined;
};

const colourProblem = (system: ColorSystem): string | undefined => {
  const palettes = palettesOf(system);
  if (system.method === "background" && palettes.size === 0) {
    return `the background ${system.background ?? ""} is no colour`;
  }
  if (system.method === "background" && !holdsText(system.background ?? "")) {
    return `text cannot read on the background ${system.background ?? ""}: pick a lighter or darker one`;
  }
  const unread = system.families.find((f) => !palettes.has(f.name));
  return unread
    ? `the colour ${unread.color} of ${unread.name} is no colour`
    : undefined;
};

/** A family named as a role (accent, muted, ring…) would overwrite that role's token. */
const clashProblem = (system: ColorSystem): string | undefined => {
  for (const preset of ["simple", "detailed"] as const) {
    const seen = new Set<string>();
    for (const t of colorTokensOf(system, preset).flatMap((g) => g.tokens)) {
      if (seen.has(t.name)) {
        return `a family's name makes ${t.name}, which another role makes: rename the family`;
      }
      seen.add(t.name);
    }
  }
  return undefined;
};

const DARK = "dark";

/**
 * A token the colour system made, its light and dark colours put in the design system's themes:
 * a theme named dark takes the dark one, any other the light one.
 */
const inThemes = (one: Token, themes: readonly string[]): Token => {
  const [first = "light", ...others] = themes;
  const dark = one.values?.[DARK] ?? one.value;
  const colorIn = (theme: string) => (isDarkTheme(theme) ? dark : one.value);
  const value = colorIn(first);
  const values = Object.fromEntries(
    others.flatMap((theme) => {
      const color = colorIn(theme);
      return color === value ? [] : [[theme, color] as const];
    })
  );
  return {
    ...(one.description === undefined ? {} : { description: one.description }),
    name: one.name,
    value,
    ...(Object.keys(values).length > 0 ? { values } : {}),
  };
};

/** The token preset a design system names its tokens in: the simple one when it names none. */
export const tokenPresetOf = (ds: DesignSystem): TokenPreset =>
  ds.tokenPreset ?? "simple";

/** The names of the colour tokens the design system's colour system makes; none without one. */
export const madeColorTokens = (ds: DesignSystem): ReadonlySet<string> =>
  new Set(
    ds.colorSystem
      ? colorTokensOf(ds.colorSystem, tokenPresetOf(ds)).flatMap((g) =>
          g.tokens.map((t) => t.name)
        )
      : []
  );

/**
 * The colour tokens the colour system made whose value was set by hand since: what making the
 * colours again takes back. None without a colour system.
 */
export const handEditedColorTokens = (ds: DesignSystem): readonly string[] => {
  if (!ds.colorSystem) {
    return [];
  }
  const remade = withColorSystem(ds, ds.colorSystem);
  if ("problem" in remade) {
    return [];
  }
  const shown = (t: Token) =>
    JSON.stringify([t.value, Object.entries(t.values ?? {}).sort()]);
  const made = new Map(
    remade.colors.flatMap((g) => g.tokens.map((t) => [t.name, shown(t)]))
  );
  const names = madeColorTokens(ds);
  return ds.colors.flatMap((g) =>
    g.tokens
      .filter((t) => names.has(t.name) && made.get(t.name) !== shown(t))
      .map((t) => t.name)
  );
};

/**
 * The design system with its colours made from a colour system (ADR 0013), the system kept in
 * it. The groups the system before made are taken out, then every token of a name the new one
 * makes; the new groups come first, a hand-made group of the same name keeping its other tokens
 * after them, and the hand-made groups after. The light theme's colours go to the design
 * system's themes and the dark's to a theme named dark, which is added when there is none.
 * Null keeps the colours and forgets the system.
 */
export const withColorSystem = (
  ds: DesignSystem,
  system: ColorSystem | null,
  preset: TokenPreset = tokenPresetOf(ds)
): DesignSystem | { readonly problem: string } => {
  if (system === null) {
    const { colorSystem: _forgotten, ...rest } = ds;
    return rest;
  }
  const problem = colorSystemProblem(system);
  if (problem !== undefined) {
    return { problem };
  }
  const hasDark = themesOf(ds).some(isDarkTheme);
  const themes = hasDark ? themesOf(ds) : [...themesOf(ds), DARK];
  const made = colorTokensOf(system, preset).map((g) => ({
    name: g.name,
    tokens: g.tokens.map((t) => inThemes(t, themes)),
  }));
  const before = ds.colorSystem
    ? colorTokensOf(ds.colorSystem, tokenPresetOf(ds))
    : [];
  const beforeGroups = new Set(before.map((g) => g.name));
  const ours = new Set(
    [...before, ...made].flatMap((g) => g.tokens.map((t) => t.name))
  );
  const handMade = ds.colors
    .map((g) => ({ ...g, tokens: g.tokens.filter((t) => !ours.has(t.name)) }))
    .filter((g) => g.tokens.length > 0 || !beforeGroups.has(g.name));
  const madeNames = new Set(made.map((g) => g.name));
  const colors = [
    ...made.map((g) => ({
      name: g.name,
      tokens: [
        ...g.tokens,
        ...(handMade.find((h) => h.name === g.name)?.tokens ?? []),
      ],
    })),
    ...handMade.filter((g) => !madeNames.has(g.name)),
  ];
  // The simple preset is the design system's when it names none.
  const { tokenPreset: _preset, ...rest } = ds;
  return {
    ...rest,
    colorSystem: system,
    colors,
    ...(preset === "detailed" ? { tokenPreset: preset } : {}),
    ...(hasDark ? {} : { themes }),
  };
};
