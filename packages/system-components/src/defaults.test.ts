import { applicationFileOf } from "@ultrapaint/contracts/catalogue";
import { COLOR_TEMPLATES } from "@ultrapaint/contracts/color-system";
import { SystemComponentFile } from "@ultrapaint/contracts/components";
import {
  DEFAULT_BLURS,
  type DesignSystem,
} from "@ultrapaint/contracts/design-system";
import { emptySystemComponent } from "@ultrapaint/contracts/testing/components";
import {
  DETAILED_ROLES,
  ROLE_FALLBACKS,
} from "@ultrapaint/contracts/token-presets";
import { contrastRatio } from "@ultrapaint/contracts/token-value";
import {
  colorTemplate,
  colorTokensOf,
} from "@ultrapaint/design-document/color-system";
import {
  NEUTRAL_COLORS,
  STATUS_COLORS,
} from "@ultrapaint/design-document/neutral-colors";
import { Schema } from "effect";
import { describe, expect, it } from "vitest";
import { SYSTEM_COMPONENTS, systemComponentOf } from "./catalogue.ts";
import { DEFAULT_LOOK, SYSTEM_ROLES } from "./default-look.ts";
import { defaultLookOf, SYSTEM_DEFAULTS } from "./defaults.ts";
import { designCss, SYSTEM_COMPONENTS_CSS } from "./look.ts";

const STATUS_ROLE = /^color-(destructive|warning|success|info)(-|$)/;
const DIALOG_FILL = /^[^}]*--dialog-fill: var\(--color-background\)/;

/** The role a part's colour reads: `$button-fill` → `$color-primary`, through the look's variables. */
const roleOf = (component: string, value: string | undefined) =>
  value === undefined
    ? undefined
    : `$${defaultLookOf(component)?.colors?.[value.slice(1)] ?? value.slice(1)}`;

describe("the default look", () => {
  it("is a valid system component's file for each, styling only its parts and axes", () => {
    expect(SYSTEM_DEFAULTS.map((s) => s.name)).toEqual(
      SYSTEM_COMPONENTS.map((p) => p.name)
    );
    for (const meta of SYSTEM_COMPONENTS) {
      const spec = defaultLookOf(meta.name);
      expect(Schema.decodeUnknownSync(SystemComponentFile)(spec)).toEqual(spec);
      // A component without a look of its own (`families/`) is drawn as bare parts.
      expect(spec?.base).not.toEqual({});
      const parts = new Set(meta.slots.map((s) => s.name));
      const styled = [
        ...Object.keys(spec?.base ?? {}),
        ...Object.values(spec?.variants ?? {}).flatMap((members) =>
          Object.values(members).flatMap((styles) => Object.keys(styles))
        ),
      ];
      expect(styled.filter((slot) => !parts.has(slot))).toEqual([]);
      // A state is one the catalogue says the component has.
      expect(
        Object.keys(spec?.states ?? {}).filter(
          (st) => !meta.states.includes(st)
        )
      ).toEqual([]);
      for (const [axis, members] of Object.entries(spec?.variants ?? {})) {
        expect(meta.variants[axis]).toEqual(
          expect.arrayContaining(Object.keys(members))
        );
      }
      // A state in a member: of an axis and member it has, a state it has, a part it has.
      for (const [axis, members] of Object.entries(spec?.variantStates ?? {})) {
        expect(meta.variants[axis]).toEqual(
          expect.arrayContaining(Object.keys(members))
        );
        for (const states of Object.values(members)) {
          expect(meta.states).toEqual(
            expect.arrayContaining(Object.keys(states))
          );
          const slots = Object.values(states).flatMap((s) => Object.keys(s));
          expect(slots.filter((slot) => !parts.has(slot))).toEqual([]);
        }
      }
    }
  });

  it("reads back as it is written, and a file from before states in a member still reads", () => {
    const button = defaultLookOf("Button") ?? emptySystemComponent("Button");
    const hover = button.variantStates?.variant?.outline?.hover?.root;
    expect(roleOf("Button", hover?.color)).toBe("$color-accent-foreground");
    expect(roleOf("Button", hover?.fill)).toBe("$color-accent");
    const json = JSON.parse(
      JSON.stringify(Schema.encodeSync(SystemComponentFile)(button))
    );
    expect(Schema.decodeUnknownSync(SystemComponentFile)(json)).toEqual(button);
    const { variantStates: _, ...older } = json;
    expect(
      Schema.decodeUnknownSync(SystemComponentFile)(older).variantStates
    ).toBeUndefined();
    expect(() =>
      Schema.decodeUnknownSync(SystemComponentFile)({
        ...older,
        variantStates: {
          variant: { outline: { hover: { root: { fill: 1 } } } },
        },
      })
    ).toThrow();
  });

  it.each([
    ["Tabs", "tab"],
    ["ToggleGroup", "toggle-group-item"],
  ])("lights the %s item under the pointer, no other", (name, part) => {
    const lit = SYSTEM_COMPONENTS_CSS.split("\n").filter(
      (line) =>
        line.startsWith(`[data-ed-c="${name}"]`) &&
        line.includes(":hover") &&
        line.includes(`[data-slot="${part}"]`)
    );
    expect(lit).not.toEqual([]);
    expect(
      lit.filter((line) => !line.includes(`[data-slot="${part}"]:hover`))
    ).toEqual([]);
  });

  it("draws each button variant's hover of its own, after the general states, disabled after it", () => {
    const outlineHover = SYSTEM_COMPONENTS_CSS.indexOf(
      '[data-ed-c="Button"]:where([data-ed-v~="variant:outline"])'
    );
    const disabled = SYSTEM_COMPONENTS_CSS.indexOf(
      '[data-ed-c="Button"]:disabled'
    );
    expect(outlineHover).toBeGreaterThan(-1);
    expect(disabled).toBeGreaterThan(outlineHover);
    expect(SYSTEM_COMPONENTS_CSS).toContain(
      "--button-fill-hover: var(--color-primary-hover, color-mix(in oklab, var(--color-primary) 88%, var(--color-background)))"
    );
    expect(SYSTEM_COMPONENTS_CSS).not.toContain('[data-variant="outline"]');
  });

  it("is drawn in the system components' layer, a portalled part found through its portal", () => {
    expect(SYSTEM_COMPONENTS_CSS).toContain(
      '[data-ed-p="Dialog"] [data-slot="dialog"]'
    );
    expect(SYSTEM_COMPONENTS_CSS).toContain(
      "--button-fill: var(--color-primary)"
    );
    expect(SYSTEM_COMPONENTS_CSS).toContain(
      "background-color: var(--button-fill)"
    );
  });

  it("colours every part through a variable of its component's, declared on it and on its portal", () => {
    for (const file of SYSTEM_DEFAULTS) {
      const read = JSON.stringify([
        file.base,
        file.states,
        file.variants,
        file.variantStates ?? {},
      ]);
      // A part reads no role itself: its colour is the component's to point (a ColorPicker's own
      // variables start as a role does).
      expect(
        (read.match(/\$color-[a-z0-9-]+/g) ?? []).filter(
          (role) => file.colors?.[role.slice(1)] === undefined
        )
      ).toEqual([]);
      for (const variable of Object.keys(file.colors ?? {})) {
        expect(variable.startsWith(`${applicationFileOf(file.name)}-`)).toBe(
          true
        );
        expect(read).toContain(variable);
      }
    }
    const dialog = SYSTEM_COMPONENTS_CSS.indexOf(
      '[data-ed-c="Dialog"],\n[data-ed-p="Dialog"] {'
    );
    expect(dialog).toBeGreaterThan(-1);
    expect(SYSTEM_COMPONENTS_CSS.slice(dialog)).toMatch(DIALOG_FILL);
  });

  it("points every colour variable at a role each template's system makes, in its preset's names", () => {
    const pointed = new Set(
      SYSTEM_DEFAULTS.flatMap((f) => Object.values(f.colors ?? {}))
    );
    for (const template of COLOR_TEMPLATES) {
      const { system, tokenPreset } = colorTemplate(template);
      const made = new Set(
        colorTokensOf(system, tokenPreset).flatMap((g) =>
          g.tokens.map((t) => t.name)
        )
      );
      // A system with no status family yet, the custom one's, reads the default look's statuses.
      const statuses = system.families.some((f) => f.kind === "status");
      const missing = [...pointed].filter(
        (role) =>
          !(
            made.has(
              tokenPreset === "detailed" ? (DETAILED_ROLES[role] ?? role) : role
            ) ||
            (!statuses && STATUS_ROLE.test(role))
          )
      );
      expect({ missing, template }).toEqual({ missing: [], template });
    }
    expect(colorTemplate("custom").system.families.map((f) => f.kind)).toEqual([
      "neutral",
      "primary",
    ]);
    for (const role of pointed) {
      if (STATUS_ROLE.test(role) && !(role in ROLE_FALLBACKS)) {
        expect(SYSTEM_COMPONENTS_CSS).toContain(`--${role}: `);
      }
    }
  });

  it("names as roles every colour and radius the default looks read, with what each is for", () => {
    const read = new Set([
      ...(JSON.stringify(SYSTEM_DEFAULTS).match(/\$radius-[a-z0-9-]+/g) ?? []),
      ...SYSTEM_DEFAULTS.flatMap((f) =>
        Object.values(f.colors ?? {}).map((role) => `$${role}`)
      ),
    ]);
    const roles = SYSTEM_ROLES.map((r) => r.name);
    // A hover role the default look leaves out is mixed meanwhile from the roles it has.
    expect(
      [...read].filter(
        (token) =>
          !(roles.includes(token.slice(1)) || token.slice(1) in ROLE_FALLBACKS)
      )
    ).toEqual([]);
    expect(roles).toEqual(
      expect.arrayContaining(["color-primary", "radius-md"])
    );
    expect(SYSTEM_ROLES.find((r) => r.name === "color-ring")?.description).toBe(
      "The focus ring"
    );
  });

  it("lists Tailwind's blurs, which the code's theme defines without declaring them", () => {
    expect(DEFAULT_LOOK.blurs).toEqual(DEFAULT_BLURS);
  });

  it("is drawn with the values the default look lists, a card's and a popup's shadow their level's", () => {
    const listed = [
      ...DEFAULT_LOOK.colors.flatMap((group) => group.tokens),
      ...DEFAULT_LOOK.typography.fonts,
      ...DEFAULT_LOOK.radius,
      ...DEFAULT_LOOK.shadows,
    ];
    for (const token of listed) {
      for (const value of [token.value, ...Object.values(token.values ?? {})]) {
        expect(SYSTEM_COMPONENTS_CSS).toContain(`--${token.name}: ${value};`);
      }
    }
    const shadowOf = (level: string) =>
      DEFAULT_LOOK.elevation?.find((l) => l.name === level)?.shadow;
    expect(defaultLookOf("Card")?.base.root?.shadow).toBe(shadowOf("Raised"));
    expect(
      [
        defaultLookOf("Menu")?.base["menu-popup"],
        defaultLookOf("Select")?.base["select-popup"],
        defaultLookOf("Popover")?.base.popover,
        defaultLookOf("HoverCard")?.base["hover-card"],
        defaultLookOf("Dialog")?.base.dialog,
        defaultLookOf("AlertDialog")?.base["alert-dialog"],
        defaultLookOf("Drawer")?.base.drawer,
        defaultLookOf("Toast")?.base.root,
      ].map((part) => part?.shadow)
    ).toEqual(new Array(8).fill(shadowOf("Overlay")));
    expect(SYSTEM_COMPONENTS_CSS).toContain("box-shadow: var(--shadow-lg)");
    expect(defaultLookOf("Switch")?.base["switch-thumb"]?.shadow).toBe(
      "$shadow-sm"
    );
  });

  it("edges what opens over the page with one line, a popup as a dialog and a toast", () => {
    expect(
      (
        [
          ["Menu", defaultLookOf("Menu")?.base["menu-popup"]],
          ["Select", defaultLookOf("Select")?.base["select-popup"]],
          ["Popover", defaultLookOf("Popover")?.base.popover],
          ["HoverCard", defaultLookOf("HoverCard")?.base["hover-card"]],
          ["Dialog", defaultLookOf("Dialog")?.base.dialog],
          ["AlertDialog", defaultLookOf("AlertDialog")?.base["alert-dialog"]],
          ["Drawer", defaultLookOf("Drawer")?.base.drawer],
          ["Toast", defaultLookOf("Toast")?.base.root],
        ] as const
      ).map(([name, part]) => [
        roleOf(name, part?.border?.color),
        part?.border?.width,
      ])
    ).toEqual(new Array(8).fill(["$color-border", "1px"]));
  });

  it("styles a part's own state where ui-sdk puts it, on the part", () => {
    expect(SYSTEM_COMPONENTS_CSS).toContain(
      '[data-ed-c="Checkbox"] [data-slot="checkbox"][data-checked]'
    );
    expect(SYSTEM_COMPONENTS_CSS).toContain(
      '[data-ed-p="Menu"] [data-slot="menu-item"][data-highlighted]'
    );
  });
});

describe("the design's stylesheet", () => {
  it("is the tokens' values, then the looks the project owns, and nothing for a design with neither", () => {
    expect(designCss([], null)).toBe("");
    const ds = {
      colors: [
        {
          name: "Brand",
          tokens: [{ name: "color-primary", value: "#123456" }],
        },
      ],
      radius: [],
      shadows: [],
      spacing: { base: "0.25rem" },
      typography: { fonts: [], sizes: [], styles: [], weights: [] },
      version: 1,
    } as unknown as DesignSystem;
    const css = designCss(
      [
        {
          ...emptySystemComponent("Card"),
          base: { root: { fill: "#ff0000" } },
        },
      ],
      ds
    );
    expect(css).toContain("--color-primary: #123456");
    expect(css).toContain('[data-ed-c="Card"]');
    expect(css.indexOf("--color-primary")).toBeLessThan(
      css.indexOf('[data-ed-c="Card"]')
    );
  });

  it("gives a text the line height of the size a project's look gives it, under every rule of its own", () => {
    const badge = {
      ...emptySystemComponent("Badge"),
      base: { root: { fontSize: "0.875rem", height: "26px" } },
      variants: { size: { lg: { root: { fontSize: "13px" } } } },
    };
    const css = designCss([badge], null);
    const [lineHeights = "", look] = css.split("\n}\n}\n\n");
    // The one size on the scale: the other takes the share of it that the default look's size has.
    expect(lineHeights.split("\n")).toEqual([
      "@layer system-components {",
      ':where([data-ed-c="Badge"]) {',
      "  line-height: calc(1.25 / 0.875);",
    ]);
    expect(look).toContain("font-size: 0.875rem;");
    expect(look).toContain("height: 26px;");
    expect(look).not.toContain("line-height");
  });

  it("gives a text set in a token the token's line height, as a share of its size", () => {
    const badge = {
      ...emptySystemComponent("Badge"),
      base: { root: { fontSize: "$text-sm" } },
      variants: {
        size: {
          lg: { root: { fontSize: "$text-lead" } },
          md: { root: { fontSize: "$text-scanned" } },
          sm: { root: { fontSize: "$text-bare" } },
          xl: { root: { fontSize: "$text-themed" } },
        },
      },
    };
    const sizes = [
      // As the scan of a Tailwind theme writes one.
      {
        lineHeight: "calc(1.25 / 0.875)",
        name: "text-scanned",
        value: "0.875rem",
      },
      // A share of one theme's size is not the other's: the length holds in both.
      {
        lineHeight: "20px",
        name: "text-themed",
        value: "14px",
        values: { dark: "20px" },
      },
      { lineHeight: "20px", name: "text-sm", value: "0.875rem" },
      { lineHeight: "1.6", name: "text-lead", value: "20px" },
      { name: "text-bare", value: "11px" },
    ];
    const css = designCss([badge], {
      colors: [],
      radius: [],
      shadows: [],
      spacing: { base: "0.25rem" },
      typography: { fonts: [], sizes, styles: [], weights: [] },
      version: 1,
    } as unknown as DesignSystem);
    expect(css.match(/(?<=^ {2}line-height: ).*(?=;)/gm)).toEqual([
      "calc(20 / 14)",
      "1.6",
      "calc(1.25 / 0.875)",
      "var(--text-themed--line-height)",
    ]);
  });
});

describe("Badge's status members (UP-252)", () => {
  const STATUSES = ["warning", "success", "info"];
  /** The rule a look draws a Badge member with, from its selector to its closing brace. */
  const ruleOf = (css: string, member: string) => {
    const at = css.indexOf(
      `[data-ed-c="Badge"][data-ed-v~="variant:${member}"]`
    );
    return at === -1 ? "" : css.slice(at, css.indexOf("}", at));
  };

  it("draws each status filled with its role and set in its foreground, borderless", () => {
    for (const status of STATUSES) {
      const rule = ruleOf(SYSTEM_COMPONENTS_CSS, status);
      expect(rule).toContain(`background-color: var(--badge-${status}-fill)`);
      expect(rule).toContain(`color: var(--badge-${status}-text)`);
      expect(rule).not.toContain("border");
      expect(SYSTEM_COMPONENTS_CSS).toContain(
        `--badge-${status}-fill: var(--color-${status});`
      );
      expect(SYSTEM_COMPONENTS_CSS).toContain(
        `--badge-${status}-text: var(--color-${status}-foreground);`
      );
    }
  });

  it("gives each status role a default that reads in both themes, listed and described as the others", () => {
    expect(STATUS_COLORS.map((c) => c.name)).toEqual(
      STATUSES.flatMap((s) => [`color-${s}`, `color-${s}-foreground`])
    );
    for (const status of STATUSES) {
      const of = (name: string) => STATUS_COLORS.find((c) => c.name === name);
      for (const theme of ["light", "dark"] as const) {
        const fill = of(`color-${status}`)?.[theme] ?? "";
        const ink = of(`color-${status}-foreground`)?.[theme] ?? "";
        expect(contrastRatio(ink, fill)).toBeGreaterThanOrEqual(4.5);
      }
      expect(NEUTRAL_COLORS).toEqual(
        expect.arrayContaining([of(`color-${status}`)])
      );
      expect(
        SYSTEM_ROLES.find((r) => r.name === `color-${status}`)?.description
      ).toBeTruthy();
    }
  });

  it("draws a status a look written before it leaves unstyled in its role, and one it styles as the look says", () => {
    const taken = {
      ...(defaultLookOf("Badge") ?? emptySystemComponent("Badge")),
      base: { root: { fill: "$color-primary" } },
      variants: {
        variant: {
          info: { root: { fill: "#0000ff" } },
          secondary: { root: { fill: "$color-secondary" } },
        },
      },
    };
    const css = designCss([taken], null);
    expect(ruleOf(css, "warning")).toContain(
      "background-color: var(--badge-warning-fill)"
    );
    expect(ruleOf(css, "success")).toContain(
      "background-color: var(--badge-success-fill)"
    );
    expect(ruleOf(css, "info")).toContain("background-color: #0000ff");
    // A member it had before keeps its own say: one it leaves unstyled draws as its base.
    expect(ruleOf(css, "outline")).toBe("");
    expect(ruleOf(css, "destructive")).toBe("");
  });
});

describe("the Radio group's default look (UP-250)", () => {
  const look = defaultLookOf("RadioGroup");

  it("styles every part a look cannot leave out", () => {
    const required = (systemComponentOf("RadioGroup")?.slots ?? [])
      .filter((s) => !s.optional)
      .map((s) => s.name);
    expect(required.filter((part) => !look?.base[part])).toEqual([]);
  });

  it("draws the checked circle and its dot in the primary role, its edge in the input's, its focus in the ring's", () => {
    const role = (value: string | undefined) => roleOf("RadioGroup", value);
    expect(role(look?.base.radio?.border?.color)).toBe("$color-input");
    expect(role(look?.base["radio-indicator"]?.fill)).toBe("$color-primary");
    expect(role(look?.states.checked?.radio?.border?.color)).toBe(
      "$color-primary"
    );
    expect(role(look?.states.focus?.radio?.border?.color)).toBe("$color-ring");
    expect(SYSTEM_COMPONENTS_CSS).toContain(
      '[data-ed-c="RadioGroup"] [data-slot="radio"][data-checked]'
    );
  });

  it("lays the options in a column, and in a row in the horizontal member", () => {
    expect(look?.base["radio-group"]?.direction).toBe("column");
    expect(
      look?.variants.orientation?.horizontal?.["radio-group"]?.direction
    ).toBe("row");
  });
});

describe("the default look of a choice that is wrong", () => {
  it.each([
    ["Checkbox", '[data-slot="checkbox"]'],
    ["RadioGroup", '[data-slot="radio"]'],
    ["Select", '[data-slot="select-trigger"]'],
    ["Switch", '[data-slot="switch"]'],
  ])("draws %s in the destructive role", (name, part) => {
    const variable = Object.entries(defaultLookOf(name)?.colors ?? {}).find(
      ([, role]) => role === "color-destructive"
    )?.[0];
    expect(variable?.endsWith("-border-invalid")).toBe(true);
    const rules = SYSTEM_COMPONENTS_CSS.split("}").filter(
      (rule) =>
        rule.includes(`[data-ed-c="${name}"]`) &&
        rule.includes(part) &&
        rule.includes("[data-invalid]")
    );
    expect(rules.join()).toContain(`var(--${variable}`);
  });
});
