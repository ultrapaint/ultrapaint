import {
  COLOR_TEMPLATES,
  type ColorSystem,
} from "@ultrapaint/contracts/color-system";
import {
  type DesignSystem,
  emptyDesignSystem,
  type TokenGroup,
} from "@ultrapaint/contracts/design-system";
import { DETAILED_ROLES } from "@ultrapaint/contracts/token-presets";
import { contrastRatio, isColor } from "@ultrapaint/contracts/token-value";
import { describe, expect, it } from "vitest";
import { maxChroma, oklchOf } from "./color-palettes.ts";
import {
  colorSystemProblem,
  colorTemplate,
  colorTokensOf,
  handEditedColorTokens,
  madeColorTokens,
  withColorSystem,
} from "./color-system.ts";

const tokensOf = (groups: readonly TokenGroup[]) =>
  groups.flatMap((g) => g.tokens);
const named = (groups: readonly TokenGroup[], name: string) => {
  const found = tokensOf(groups).find((t) => t.name === name);
  if (!found) {
    throw new Error(`no ${name}`);
  }
  return found;
};

const VAR = /^var\(--(.+)\)$/;
const STEP = /-\d+$/;
const WHEN_NOT = /\. Not /;
const TEXT_SUFFIX = /-text$/;
/** How far a colour written to three places may sit past the gamut's edge. */
const ROUNDING = 0.002;

/** Every role the system components read, by its simple name. */
const SYSTEM_ROLES = Object.keys(DETAILED_ROLES);

const epicparty = colorTemplate("epicparty").system;
const threeInputs = colorTemplate("linear").system;

const THEMES = ["light", "dark"] as const;

/** Each template's system, and the background method at each contrast on a light and a dark page. */
const SYSTEMS: readonly (readonly [string, ColorSystem])[] = [
  ...COLOR_TEMPLATES.map(
    (t) => [t, { ...colorTemplate(t).system, layout: "roles" }] as const
  ),
  ...["#ffffff", "#1b1d24"].flatMap((background) =>
    [15, 30, 60, 100].map(
      (contrast) =>
        [
          `background ${background} at ${contrast}`,
          {
            background,
            contrast,
            families: epicparty.families,
            layout: "roles",
            method: "background",
            template: "custom",
          },
        ] as const
    )
  ),
  ...(
    [
      // A grey fill whose white ink a lighter hover would lose.
      ["a grey primary", "#ffffff", "oklch(50% 0 0)", "oklch(60% 0.2 25)"],
      // Seeds past the Display P3 gamut, on a page past it too.
      [
        "seeds past P3",
        "oklch(96% 0.3 145)",
        "oklch(80% 0.5 145)",
        "oklch(60% 0.5 25)",
      ],
      // A near-black danger and a white info, whose inks differ.
      ["inks that differ", "#ffffff", "oklch(55% 0.2 265)", "oklch(20% 0 0)"],
    ] as const
  ).map(
    ([label, background, primary, danger]) =>
      [
        label,
        {
          background,
          contrast: 100,
          families: [
            { color: background, kind: "neutral", name: "neutral" },
            { color: primary, kind: "primary", name: "primary" },
            { color: danger, kind: "status", name: "danger" },
            { color: "#ffffff", kind: "status", name: "info" },
            { color: "oklch(70% 0.17 150)", kind: "status", name: "success" },
          ],
          layout: "roles",
          method: "background",
          template: "custom",
        },
      ] as const
  ),
];

/** A role's colour in a theme. */
const colorIn =
  (groups: readonly TokenGroup[], theme: (typeof THEMES)[number]) =>
  (name: string) => {
    const t = named(groups, name);
    return theme === "light" ? t.value : (t.values?.dark ?? t.value);
  };

describe("colorTokensOf", () => {
  it("gives every role the system components read, in simple names", () => {
    for (const system of [epicparty, threeInputs]) {
      const names = new Set(
        tokensOf(colorTokensOf(system, "simple")).map((t) => t.name)
      );
      for (const role of SYSTEM_ROLES) {
        expect(names, role).toContain(role);
      }
    }
  });

  it("gives every token a detailed system's roles are, in its Text, Background and Border", () => {
    const groups = colorTokensOf(epicparty, "detailed");
    const names = new Set(tokensOf(groups).map((t) => t.name));
    for (const token of Object.values(DETAILED_ROLES)) {
      expect(names, token).toContain(token);
    }
    const roleGroups = groups.filter((g) =>
      ["Text", "Background", "Border"].includes(g.name)
    );
    expect(roleGroups.map((g) => g.name)).toEqual([
      "Text",
      "Background",
      "Border",
    ]);
    expect(
      roleGroups
        .find((g) => g.name === "Text")
        ?.tokens.every((t) => t.name.startsWith("text-color-"))
    ).toBe(true);
  });

  it("names a status as each preset does: danger is destructive, info is information", () => {
    const simple = colorTokensOf(epicparty, "simple");
    const detailed = colorTokensOf(epicparty, "detailed");
    expect(named(simple, "color-destructive")).toBeDefined();
    expect(named(simple, "color-info")).toBeDefined();
    expect(named(detailed, "background-color-danger-bold")).toBeDefined();
    expect(named(detailed, "background-color-information-bold")).toBeDefined();
  });

  it("with steps, writes each family's palette and points each role at its step", () => {
    const groups = colorTokensOf(epicparty, "simple");
    const neutral = groups.find((g) => g.name === "Neutral");
    expect(neutral?.tokens.map((t) => t.name)).toContain("color-neutral-0");
    expect(
      groups.find((g) => g.name === "Primary")?.tokens.map((t) => t.name)
    ).toEqual(
      [100, 200, 300, 400, 500, 600, 700, 800, 900, 1000].map(
        (s) => `color-primary-${s}`
      )
    );
    expect(named(groups, "color-background").value).toBe(
      "var(--color-neutral-0)"
    );
    expect(named(groups, "color-primary").value).toBe(
      "var(--color-primary-700)"
    );
    const declared = new Set(tokensOf(groups).map((t) => t.name));
    const aliases = tokensOf(groups).filter((t) => VAR.test(t.value));
    expect(aliases.length).toBeGreaterThan(20);
    for (const t of aliases) {
      expect(declared, t.name).toContain(t.value.replace(VAR, "$1"));
    }
  });

  it("with roles alone, writes no palette and gives each role its colour in light and dark", () => {
    const groups = colorTokensOf({ ...epicparty, layout: "roles" }, "simple");
    expect(tokensOf(groups).some((t) => STEP.test(t.name))).toBe(false);
    const background = named(groups, "color-background");
    expect(isColor(background.value)).toBe(true);
    expect(isColor(background.values?.dark ?? "")).toBe(true);
    expect(background.values?.dark).not.toBe(background.value);
  });

  it("names the same roles whichever method makes the colours", () => {
    const { families } = epicparty;
    const bySeeds = colorTokensOf({ ...epicparty, layout: "roles" }, "simple");
    const byBackground = colorTokensOf(
      {
        background: "#ffffff",
        families,
        layout: "roles",
        method: "background",
        template: "custom",
      },
      "simple"
    );
    expect(tokensOf(byBackground).map((t) => t.name)).toEqual(
      tokensOf(bySeeds).map((t) => t.name)
    );
  });

  it("puts the ink that reads better on each fill", () => {
    const groups = colorTokensOf({ ...epicparty, layout: "roles" }, "simple");
    for (const [fill, ink] of [
      ["color-primary", "color-primary-foreground"],
      ["color-warning", "color-warning-foreground"],
    ] as const) {
      for (const theme of ["light", "dark"] as const) {
        const value = (name: string) => {
          const t = named(groups, name);
          return theme === "light" ? t.value : (t.values?.dark ?? t.value);
        };
        const chosen = contrastRatio(value(ink), value(fill)) ?? 0;
        for (const other of ["oklch(100% 0 0)", value("color-foreground")]) {
          expect(chosen).toBeGreaterThanOrEqual(
            (contrastRatio(other, value(fill)) ?? 0) - 1e-9
          );
        }
      }
    }
  });

  it("reads every text role on every surface it sits on, in both themes", () => {
    for (const [label, system] of SYSTEMS) {
      const groups = colorTokensOf(system, "simple");
      for (const theme of THEMES) {
        const color = colorIn(groups, theme);
        const read = (fg: string, bg: string) =>
          contrastRatio(color(fg), color(bg)) ?? 0;
        for (const surface of [
          "color-background",
          "color-card",
          "color-muted",
          "color-secondary",
          "color-accent",
        ]) {
          const at = `${label}, ${theme}, on ${surface}`;
          expect(read("color-foreground", surface), at).toBeGreaterThanOrEqual(
            7
          );
          expect(
            read("color-muted-foreground", surface),
            at
          ).toBeGreaterThanOrEqual(4.5);
          expect(
            read("color-faint-foreground", surface),
            at
          ).toBeGreaterThanOrEqual(3);
        }
        for (const page of ["color-background", "color-card"]) {
          expect(
            read("color-link", page),
            `${label}, ${theme}, on ${page}`
          ).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
  });

  it("reads each family's ink on its fill, and its text on the page and its quiet fill", () => {
    for (const [label, system] of SYSTEMS) {
      const groups = colorTokensOf(system, "simple");
      const names = tokensOf(groups).map((t) => t.name);
      const fills = names.filter(
        (n) => names.includes(`${n}-foreground`) && names.includes(`${n}-hover`)
      );
      const texts = names.filter((n) => n.endsWith("-text"));
      expect(fills.length, label).toBeGreaterThan(0);
      for (const theme of THEMES) {
        const color = colorIn(groups, theme);
        const read = (fg: string, bg: string) =>
          contrastRatio(color(fg), color(bg)) ?? 0;
        for (const fill of fills) {
          const unders =
            system.method === "background" ? [fill, `${fill}-hover`] : [fill];
          for (const under of unders) {
            expect(
              read(`${fill}-foreground`, under),
              `${label}, ${theme}, ${fill}-foreground on ${under}`
            ).toBeGreaterThanOrEqual(4.5);
          }
        }
        for (const text of texts) {
          const family = text.replace(TEXT_SUFFIX, "");
          for (const under of ["color-background", `${family}-subtle`]) {
            expect(
              read(text, under),
              `${label}, ${theme}, ${text} on ${under}`
            ).toBeGreaterThanOrEqual(4.5);
          }
        }
      }
    }
  });

  it("keeps every colour inside the Display P3 gamut, but for its rounding", () => {
    for (const [label, system] of SYSTEMS) {
      for (const t of tokensOf(colorTokensOf(system, "simple"))) {
        for (const value of [t.value, t.values?.dark ?? t.value]) {
          const color = oklchOf(value);
          expect(color, value).not.toBeNull();
          if (color) {
            expect(color.c, `${label}: ${t.name} ${value}`).toBeLessThanOrEqual(
              maxChroma(color.l, color.h, "display-p3") + ROUNDING
            );
          }
        }
      }
    }
  });

  it("gives every status and accent a fill, its ink, hover, quiet fill and text", () => {
    const names = new Set(
      tokensOf(colorTokensOf(epicparty, "simple")).map((t) => t.name)
    );
    for (const name of ["color-destructive", "color-blue"]) {
      for (const suffix of ["", "-foreground", "-hover", "-subtle", "-text"]) {
        expect(names).toContain(`${name}${suffix}`);
      }
    }
  });

  it("reads each status's own ink on its fill in a detailed system", () => {
    for (const [label, system] of SYSTEMS) {
      const groups = colorTokensOf(system, "detailed");
      const names = new Set(tokensOf(groups).map((t) => t.name));
      for (const status of ["destructive", "info", "success", "warning"]) {
        const fill = DETAILED_ROLES[`color-${status}`] ?? "";
        const ink = DETAILED_ROLES[`color-${status}-foreground`] ?? "";
        if (!(names.has(fill) && names.has(ink))) {
          continue;
        }
        for (const theme of THEMES) {
          const color = colorIn(groups, theme);
          expect(
            contrastRatio(color(ink), color(fill)) ?? 0,
            `${label}, ${theme}, ${ink} on ${fill}`
          ).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
  });

  it("gives every status and accent an inverse text in a detailed system", () => {
    const names = new Set(
      tokensOf(colorTokensOf(epicparty, "detailed")).map((t) => t.name)
    );
    expect(names).toContain("text-color-danger-inverse");
    expect(names).toContain("text-color-accent-blue-inverse");
  });

  it("describes a family's main role with its usage", () => {
    const system: ColorSystem = {
      ...epicparty,
      families: epicparty.families.map((f) =>
        f.name === "danger" ? { ...f, usage: "Only for errors." } : f
      ),
    };
    expect(
      named(colorTokensOf(system, "simple"), "color-destructive").description
    ).toBe("Only for errors.");
    expect(
      named(colorTokensOf(system, "detailed"), "background-color-danger-bold")
        .description
    ).toBe("Only for errors.");
    expect(
      named(colorTokensOf(system, "simple"), "color-destructive-hover")
        .description
    ).toBe("The danger fill under the pointer. Only for errors.");
  });

  it("describes every role, in both presets", () => {
    for (const [label, system] of SYSTEMS) {
      for (const preset of ["simple", "detailed"] as const) {
        for (const t of tokensOf(colorTokensOf(system, preset))) {
          expect(t.description, `${label} ${preset} ${t.name}`).toBeTruthy();
        }
      }
    }
  });
});

describe("colorTemplate", () => {
  it("gives each template's groups, in both themes", () => {
    const groupsOf = (template: (typeof COLOR_TEMPLATES)[number]) => {
      const { system, tokenPreset } = colorTemplate(template);
      return colorTokensOf(system, tokenPreset);
    };
    const epic = groupsOf("epicparty");
    expect(epic.map((g) => g.name)).toEqual([
      "Neutral",
      "Primary",
      "Danger",
      "Warning",
      "Success",
      "Info",
      "Discovery",
      "Progress",
      "Highlight",
      ...["Blue", "Teal", "Green", "Lime", "Yellow"],
      ...["Orange", "Red", "Magenta", "Purple", "Gray"],
      "Semantic",
      "Status",
      "Accents",
    ]);
    expect(
      groupsOf("atlassian")
        .map((g) => g.name)
        .slice(-3)
    ).toEqual(["Text", "Background", "Border"]);
    expect(groupsOf("linear").map((g) => g.name)).toEqual([
      "Semantic",
      "Status",
    ]);
    for (const template of COLOR_TEMPLATES) {
      for (const t of tokensOf(groupsOf(template))) {
        expect(isColor(t.value) || VAR.test(t.value), t.name).toBe(true);
        expect(
          t.values === undefined ||
            isColor(t.values.dark ?? "") ||
            VAR.test(t.values.dark ?? ""),
          t.name
        ).toBe(true);
      }
    }
  });

  it("names the Atlassian template's roles in the detailed preset", () => {
    expect(colorTemplate("atlassian").tokenPreset).toBe("detailed");
    expect(colorTemplate("epicparty").tokenPreset).toBe("simple");
  });

  it("makes the three-input template's colours from the background", () => {
    expect(colorTemplate("linear").system.method).toBe("background");
    expect(colorTemplate("linear").system.layout).toBe("roles");
  });

  it("writes when to use each status and accent, and when not to", () => {
    const families = colorTemplate("epicparty").system.families.filter(
      (f) => f.kind === "status" || f.kind === "accent"
    );
    expect(families.length).toBeGreaterThan(10);
    for (const f of families) {
      expect(f.usage, f.name).toMatch(WHEN_NOT);
    }
  });
});

describe("colorSystemProblem", () => {
  const custom = (background: string, extra: ColorSystem["families"] = []) =>
    ({
      background,
      families: [
        { color: background, kind: "neutral", name: "neutral" },
        { color: "oklch(55% 0.2 265)", kind: "primary", name: "primary" },
        ...extra,
      ],
      layout: "roles",
      method: "background",
      template: "custom",
    }) satisfies ColorSystem;

  it("refuses a background in the middle, where text reads at under 7:1", () => {
    expect(colorSystemProblem(custom("oklch(57% 0 0)"))).toContain(
      "text cannot read on the background"
    );
    expect(colorSystemProblem(custom("#ffffff"))).toBeUndefined();
    expect(colorSystemProblem(custom("#1b1d24"))).toBeUndefined();
  });

  it("refuses a family named as a role it would overwrite", () => {
    expect(
      colorSystemProblem(
        custom("#ffffff", [
          { color: "oklch(70% 0.15 200)", kind: "accent", name: "accent" },
        ])
      )
    ).toContain("color-accent");
  });
});

describe("madeColorTokens", () => {
  it("names every token the system makes, in the design system's preset", () => {
    const ds = {
      ...emptyDesignSystem(),
      colorSystem: threeInputs,
      tokenPreset: "detailed" as const,
    };
    expect([...madeColorTokens(ds)]).toEqual(
      tokensOf(colorTokensOf(threeInputs, "detailed")).map((t) => t.name)
    );
  });

  it("names none without a colour system", () => {
    expect(madeColorTokens(emptyDesignSystem()).size).toBe(0);
  });
});

describe("handEditedColorTokens", () => {
  const made = withColorSystem(emptyDesignSystem(), epicparty);
  if ("problem" in made) {
    throw new Error(made.problem);
  }
  /** `made` with one token's value set by hand. */
  const edited = (
    name: string,
    patch: { value?: string; values?: Record<string, string> }
  ): DesignSystem => ({
    ...made,
    colors: made.colors.map((g) => ({
      ...g,
      tokens: g.tokens.map((t) => (t.name === name ? { ...t, ...patch } : t)),
    })),
  });

  it("names none while every token is as the system made it", () => {
    expect(handEditedColorTokens(made)).toEqual([]);
  });

  it("names a token whose light or dark value was set by hand", () => {
    expect(
      handEditedColorTokens(edited("color-primary", { value: "#ff0000" }))
    ).toEqual(["color-primary"]);
    expect(
      handEditedColorTokens(
        edited("color-destructive", { values: { dark: "#00ff00" } })
      )
    ).toEqual(["color-destructive"]);
  });

  it("names no hand-made token, nor any without a colour system", () => {
    const hand = {
      ...made,
      colors: [
        ...made.colors,
        { name: "Brand", tokens: [{ name: "color-brand", value: "#ff0" }] },
      ],
    };
    expect(handEditedColorTokens(hand)).toEqual([]);
    expect(handEditedColorTokens(emptyDesignSystem())).toEqual([]);
  });
});
