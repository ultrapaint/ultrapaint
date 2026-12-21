import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { defaultSettings } from "@ultrapaint/contracts/settings";
import { REPOSITORY_CODE } from "@ultrapaint/contracts/sources";
import { listedTokens } from "@ultrapaint/contracts/token-table";
import { afterAll, describe, expect, it } from "vitest";
import { scanDesignSystem } from "./design-system-scan.ts";
import { readTokens, themeOf } from "./tokens.ts";

const roots: string[] = [];
afterAll(() => {
  for (const root of roots) {
    rmSync(root, { force: true, recursive: true });
  }
});

const repository = (files: Record<string, string>) => {
  const root = mkdtempSync(path.join(tmpdir(), "ed-scan-"));
  roots.push(root);
  for (const [rel, content] of Object.entries(files)) {
    const file = path.join(root, rel);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, content);
  }
  return root;
};

describe("scanning a Tailwind v4 design system", () => {
  it("reads the theme, follows imports and variables, and splits themes", () => {
    const root = repository({
      "node_modules/tailwindcss/package.json": '{"name":"tailwindcss"}',
      "node_modules/tailwindcss/theme.css": `@theme default {
  --color-red-500: oklch(63.7% 0.237 25.331);
  --text-sm: 0.875rem;
  --text-sm--line-height: calc(1.25 / 0.875);
  --font-weight-bold: 700;
  --radius-lg: 0.5rem;
  --spacing: 0.25rem;
}`,
      "packages/ui/theme.css": `/* tokens */
:root { --primary: #112233; --background: #ffffff; }
.dark { --primary: #445566; --background: #000000; }
@theme inline {
  --color-primary: var(--primary);
  --color-background: var(--background);
  --color-brand-500: #ff0000;
  --font-sans: "Inter", sans-serif;
  --shadow-card: 0 1px 2px rgb(0 0 0 / 0.1);
}`,
      "packages/web/src/app.css": `@import "tailwindcss";\n@import "../../ui/theme.css";\n`,
    });
    const settings = {
      ...defaultSettings(root),
      code: [{ ...REPOSITORY_CODE, stylesheets: ["packages/web/src/app.css"] }],
      designsDir: "designs",
    };
    const { designSystem, files, notes } = scanDesignSystem({
      anchorDir: root,
      root,
      settings,
    });
    expect(files).toEqual([
      "packages/web/src/app.css",
      "packages/ui/theme.css",
    ]);
    const semantic = designSystem.colors.find((g) => g.name === "Semantic");
    expect(semantic?.tokens).toEqual([
      {
        name: "color-background",
        value: "#ffffff",
        values: { dark: "#000000" },
      },
      { name: "color-primary", value: "#112233", values: { dark: "#445566" } },
    ]);
    // The repository's own colours replace Tailwind's palette.
    expect(designSystem.colors.map((g) => g.name)).toEqual([
      "Semantic",
      "Brand",
    ]);
    expect(designSystem.themes).toEqual(["light", "dark"]);
    expect(designSystem.typography.sizes).toEqual([
      { lineHeight: "calc(1.25 / 0.875)", name: "text-sm", value: "0.875rem" },
    ]);
    expect(designSystem.typography.fonts[0]?.name).toBe("font-sans");
    // Only text-sm is in this theme, so only the styles set in it are started.
    expect(designSystem.typography.styles.map((s) => s.name)).toEqual([
      "Body sm",
      "Label",
      "Code",
    ]);
    expect(designSystem.typography.styles[0]).toEqual({
      group: "body",
      name: "Body sm",
      role: "paragraph",
      size: "$text-sm",
    });
    expect(designSystem.typography.weights[0]).toEqual({
      name: "font-weight-bold",
      value: "700",
    });
    expect(designSystem.radius).toEqual([
      { name: "radius-lg", value: "0.5rem" },
    ]);
    expect(designSystem.shadows[0]?.name).toBe("shadow-card");
    expect(designSystem.spacing.base).toBe("0.25rem");
    expect(notes.some((n) => n.includes("Tailwind v4"))).toBe(false);
  });

  it("reads a theme's values set on the theme variables themselves", () => {
    const root = repository({
      "node_modules/tailwindcss/package.json": '{"name":"tailwindcss"}',
      "node_modules/tailwindcss/theme.css":
        "@theme default { --spacing: 0.25rem; }",
      "src/index.css": `@import "tailwindcss";
@theme {
  --color-accent: #f4f4f5;
  --color-ring: #2563eb;
}
.dark {
  --color-accent: #27272a;
}
`,
    });
    const { designSystem } = scanDesignSystem({
      anchorDir: root,
      root,
      settings: {
        ...defaultSettings(root),
        code: [{ ...REPOSITORY_CODE, stylesheets: ["src/index.css"] }],
        designsDir: "designs",
      },
    });
    expect(designSystem.themes).toEqual(["light", "dark"]);
    expect(designSystem.colors.flatMap((g) => g.tokens)).toEqual([
      { name: "color-accent", value: "#f4f4f5", values: { dark: "#27272a" } },
      { name: "color-ring", value: "#2563eb" },
    ]);
  });

  it("gives every token the values the code's tokens are read with, so Sync finds nothing to settle after /init", () => {
    const root = repository({
      "node_modules/tailwindcss/package.json": '{"name":"tailwindcss"}',
      "node_modules/tailwindcss/theme.css":
        "@theme default { --spacing: 0.25rem; }",
      // An alias, whose value is the variable's; a theme that sets the token's own variable,
      // which the alias's utilities never read.
      "src/index.css": `@import "tailwindcss";
@theme inline {
  --color-primary: var(--primary);
}
:root { --primary: #112233; }
.dark {
  --primary: #445566;
  --color-primary: #ff0000;
}
`,
    });
    const ctx = {
      anchorDir: root,
      root,
      settings: {
        ...defaultSettings(root),
        code: [{ ...REPOSITORY_CODE, stylesheets: ["src/index.css"] }],
        designsDir: "designs",
      },
    };
    const scanned = new Map(
      listedTokens(scanDesignSystem(ctx).designSystem).map((t) => [
        t.name,
        { value: t.value, values: t.values ?? {} },
      ])
    );
    const read = readTokens(ctx).tokens.filter((t) => scanned.has(t.name));
    expect(read.map((t) => t.name)).toEqual(["color-primary"]);
    for (const t of read) {
      expect(scanned.get(t.name)).toEqual({
        value: t.value,
        values: t.values ?? {},
      });
    }
  });

  it("reads border widths, blurs, layout, motion and icons, and starts the elevation", () => {
    const root = repository({
      "app.css": `@import "tailwindcss";
@theme {
  --color-background: #fff;
  --color-card: #fff;
  --color-popover: #fff;
  --border-width-thick: 2px;
  --border-width-thin: 1px;
  --duration-slow: 0.3s;
}`,
      "node_modules/tailwindcss/package.json": '{"name":"tailwindcss"}',
      "node_modules/tailwindcss/theme.css": `@theme default {
  --breakpoint-lg: 64rem;
  --breakpoint-sm: 40rem;
  --container-md: 28rem;
  --container-3xl: 48rem;
  --ease-out: cubic-bezier(0, 0, 0.2, 1);
  --animate-spin: spin 1s linear infinite;
  --default-transition-duration: 150ms;
  --shadow-sm: 0 1px 3px rgb(0 0 0 / 0.1);
  --shadow-lg: 0 10px 15px rgb(0 0 0 / 0.1);
  --blur-md: 12px;
  --blur-xs: 4px;
}`,
      "package.json": '{"dependencies":{"lucide-react":"^1.0.0"}}',
    });
    const { designSystem } = scanDesignSystem({
      anchorDir: root,
      root,
      settings: {
        ...defaultSettings(root),
        code: [{ ...REPOSITORY_CODE, stylesheets: ["app.css"] }],
        designsDir: ".",
      },
    });
    expect(designSystem.borderWidths?.map((t) => t.name)).toEqual([
      "border-width-thin",
      "border-width-thick",
    ]);
    // Smallest first, not by name.
    expect(designSystem.blurs?.map((t) => t.name)).toEqual([
      "blur-xs",
      "blur-md",
    ]);
    expect(designSystem.layout?.breakpoints?.map((t) => t.name)).toEqual([
      "breakpoint-sm",
      "breakpoint-lg",
    ]);
    expect(designSystem.layout?.containers?.map((t) => t.name)).toEqual([
      "container-md",
      "container-3xl",
    ]);
    expect(designSystem.motion).toEqual({
      animations: [{ name: "animate-spin", value: "spin 1s linear infinite" }],
      durations: [
        { name: "default-transition-duration", value: "150ms" },
        { name: "duration-slow", value: "0.3s" },
      ],
      easings: [{ name: "ease-out", value: "cubic-bezier(0, 0, 0.2, 1)" }],
    });
    expect(designSystem.icons).toEqual({
      from: "lucide-react",
      sizes: [16, 20, 24],
    });
    // No muted surface: no sunken level.
    expect(designSystem.elevation).toEqual([
      {
        description: expect.any(String),
        name: "Default",
        surface: "$color-background",
      },
      {
        description: expect.any(String),
        name: "Raised",
        shadow: "$shadow-sm",
        surface: "$color-card",
      },
      {
        description: expect.any(String),
        layer: 50,
        name: "Overlay",
        shadow: "$shadow-lg",
        surface: "$color-popover",
      },
    ]);
  });

  it("keeps a quoted `;` in a value, and follows every var() of it on its own", () => {
    const root = repository({
      "app.css": `@import "tailwindcss";
:root { --icon: url("data:image/svg+xml;utf8,<svg/>"); --shadow-color: rgb(0 0 0 / 0.1); }
@theme {
  --font-display: "Foo;Bar", sans-serif;
  --shadow-card: 0 1px var(--blur) var(--shadow-color);
}`,
      "node_modules/tailwindcss/package.json": '{"name":"tailwindcss"}',
    });
    const { designSystem } = scanDesignSystem({
      anchorDir: root,
      root,
      settings: {
        ...defaultSettings(root),
        code: [{ ...REPOSITORY_CODE, stylesheets: ["app.css"] }],
        designsDir: ".",
      },
    });
    expect(designSystem.typography.fonts).toEqual([
      { name: "font-display", value: '"Foo;Bar", sans-serif' },
    ]);
    expect(designSystem.shadows).toEqual([
      { name: "shadow-card", value: "0 1px var(--blur) rgb(0 0 0 / 0.1)" },
      // A token's name in :root is a token, declared outside @theme (ADR 0013).
      { name: "shadow-color", value: "rgb(0 0 0 / 0.1)" },
    ]);
  });

  it("takes the default values from the root, not from a class only part of the page has", () => {
    const root = repository({
      "app.css": `@import "tailwindcss";
:root { --background: #ffffff; }
.dark-blue { --background: #000011; }
@theme inline { --color-background: var(--background); }`,
      "node_modules/tailwindcss/package.json": '{"name":"tailwindcss"}',
    });
    const { designSystem } = scanDesignSystem({
      anchorDir: root,
      root,
      settings: {
        ...defaultSettings(root),
        code: [{ ...REPOSITORY_CODE, stylesheets: ["app.css"] }],
        designsDir: ".",
      },
    });
    expect(designSystem.colors.flatMap((g) => g.tokens)).toEqual([
      { name: "color-background", value: "#ffffff" },
    ]);
  });

  it("drops the defaults a theme resets, by namespace, multi-word ones included", () => {
    const scan = (theme: string) => {
      const root = repository({
        "app.css": `@import "tailwindcss";\n@theme {\n${theme}\n}`,
        "node_modules/tailwindcss/package.json": '{"name":"tailwindcss"}',
        "node_modules/tailwindcss/theme.css": `@theme default {
  --color-red-500: red;
  --font-sans: Inter;
  --font-weight-bold: 700;
  --inset-shadow-sm: inset 0 1px 1px rgb(0 0 0 / 0.05);
  --shadow-sm: 0 1px 3px rgb(0 0 0 / 0.1);
  --radius-lg: 0.5rem;
}`,
      });
      return scanDesignSystem({
        anchorDir: root,
        root,
        settings: {
          ...defaultSettings(root),
          code: [{ ...REPOSITORY_CODE, stylesheets: ["app.css"] }],
          designsDir: ".",
        },
      });
    };
    const reset = scan(`  --color-*: initial;
  --font-*: initial;
  --font-weight-*: initial;
  --shadow-*: initial;
  --font-display: Lato;`);
    expect(reset.designSystem.colors).toEqual([]);
    expect(reset.designSystem.typography.fonts).toEqual([
      { name: "font-display", value: "Lato" },
    ]);
    expect(reset.designSystem.typography.weights).toEqual([]);
    // `--shadow-*` is its own namespace: `--inset-shadow-*` is not in it.
    expect(reset.designSystem.shadows).toEqual([]);
    expect(reset.designSystem.radius.map((t) => t.name)).toEqual(["radius-lg"]);
    expect(reset.ownTokens).toEqual(["font-display"]);
    // `--font-*` alone keeps the weights, as Tailwind does.
    expect(
      scan("  --font-*: initial;").designSystem.typography.weights
    ).toEqual([{ name: "font-weight-bold", value: "700" }]);
    const everything = scan("  --*: initial;\n  --radius-card: 12px;");
    expect(everything.designSystem.radius).toEqual([
      { name: "radius-card", value: "12px" },
    ]);
    expect(everything.designSystem.typography.fonts).toEqual([]);
  });

  it("places every token by the token table: the repository's own inset, drop and text shadows are shadows", () => {
    const root = repository({
      "app.css": `@import "tailwindcss";
@theme {
  --color-brand: #f00;
  --drop-shadow-glow: 0 0 8px rgb(255 0 0 / 0.5);
  --inset-shadow-well: inset 0 1px 2px rgb(0 0 0 / 0.1);
  --text-shadow-soft: 0 1px 1px rgb(0 0 0 / 0.2);
  --shadow-card: 0 1px 3px rgb(0 0 0 / 0.1);
  --default-transition-duration: 200ms;
}`,
      "node_modules/tailwindcss/package.json": '{"name":"tailwindcss"}',
      "node_modules/tailwindcss/theme.css": `@theme default {
  --drop-shadow-sm: 0 1px 2px rgb(0 0 0 / 0.15);
  --inset-shadow-xs: inset 0 1px 1px rgb(0 0 0 / 0.05);
  --text-shadow-sm: 0px 1px 0px rgb(0 0 0 / 0.075);
  --shadow-sm: 0 1px 3px rgb(0 0 0 / 0.1);
}`,
    });
    const scan = scanDesignSystem({
      anchorDir: root,
      root,
      settings: {
        ...defaultSettings(root),
        code: [{ ...REPOSITORY_CODE, stylesheets: ["app.css"] }],
        designsDir: ".",
      },
    });
    // Tailwind's own inset, drop and text shadows stay out, as its palette does.
    expect(scan.designSystem.shadows.map((t) => t.name)).toEqual([
      "drop-shadow-glow",
      "inset-shadow-well",
      "shadow-card",
      "shadow-sm",
      "text-shadow-soft",
    ]);
    expect(scan.designSystem.motion?.durations).toEqual([
      { name: "default-transition-duration", value: "200ms" },
    ]);
    // Nothing the repository declares is left undescribed.
    const listed = new Set(listedTokens(scan.designSystem).map((t) => t.name));
    expect(scan.ownTokens.filter((name) => !listed.has(name))).toEqual([]);
  });

  it("sorts type sizes by length, rem and px alike", () => {
    const root = repository({
      "app.css": `@import "tailwindcss";
@theme { --text-body: 1rem; --text-caption: 12px; --text-title: 1.5rem; --text-display: 30px; }`,
      "node_modules/tailwindcss/package.json": '{"name":"tailwindcss"}',
    });
    const { designSystem } = scanDesignSystem({
      anchorDir: root,
      root,
      settings: {
        ...defaultSettings(root),
        code: [{ ...REPOSITORY_CODE, stylesheets: ["app.css"] }],
        designsDir: ".",
      },
    });
    expect(designSystem.typography.sizes.map((s) => s.name)).toEqual([
      "text-caption",
      "text-body",
      "text-title",
      "text-display",
    ]);
  });

  it("says so when there is no Tailwind", () => {
    const root = repository({ "app.css": ":root { --x: 1px; }" });
    const { designSystem, notes } = scanDesignSystem({
      anchorDir: root,
      root,
      settings: {
        ...defaultSettings(root),
        code: [{ ...REPOSITORY_CODE, stylesheets: ["app.css"] }],
        designsDir: ".",
      },
    });
    expect(designSystem.colors).toEqual([]);
    expect(notes.some((n) => n.includes("Tailwind v4"))).toBe(true);
  });
});

describe("where a scanned design system's faces come from (ADR 0013)", () => {
  it("records each face's source: its @font-face, a Google Fonts import, a fontsource dependency", () => {
    const root = repository({
      "node_modules/@fontsource-variable/figtree/index.css":
        "@font-face { font-family: 'Figtree Variable'; src: url(./files/f.woff2) format('woff2-variations'); }",
      "node_modules/@fontsource-variable/figtree/package.json": JSON.stringify({
        exports: { ".": { default: "./index.css" } },
        main: "index.css",
        name: "@fontsource-variable/figtree",
      }),
      "node_modules/tailwindcss/package.json": '{"name":"tailwindcss"}',
      "node_modules/tailwindcss/theme.css":
        "@theme default { --spacing: 0.25rem; }",
      "package.json": JSON.stringify({
        dependencies: { "@fontsource/inter": "^5.0.0" },
        name: "app",
      }),
      "src/app.css": `@import url("https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,400;9..144,700&family=DM+Sans&display=swap");
@import "tailwindcss";
@import "@fontsource-variable/figtree";
@import "./fonts.css";
@theme {
  --font-sans: "Figtree Variable", system-ui, sans-serif;
  --font-display: Fraunces, serif;
  --font-ui: "DM Sans", sans-serif;
  --font-brand: Brand, sans-serif;
  --font-body: Inter, sans-serif;
  --font-serif: Lora, Georgia, serif;
  --font-mono: ui-monospace, monospace;
}`,
      "src/fonts.css":
        '/* @font-face { font-family: "Lora"; } */\n@font-face { font-family: "Brand"; src: url("./Brand.woff2"); }',
    });
    const { designSystem } = scanDesignSystem({
      anchorDir: root,
      root,
      settings: {
        ...defaultSettings(root),
        code: [{ ...REPOSITORY_CODE, stylesheets: ["src/app.css"] }],
        designsDir: "designs",
      },
    });
    const sources = Object.fromEntries(
      designSystem.typography.fonts.map((f) => [f.name, f.source])
    );
    expect(sources).toEqual({
      "font-body": "@fontsource/inter",
      "font-brand": "src/fonts.css",
      "font-display":
        "https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,400;9..144,700&family=DM+Sans&display=swap",
      "font-mono": undefined,
      "font-sans": "@fontsource-variable/figtree",
      "font-serif": undefined,
      "font-ui":
        "https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,400;9..144,700&family=DM+Sans&display=swap",
    });
    // A font with no source found has none: the Design system page says so.
    expect(
      designSystem.typography.fonts.find((f) => f.name === "font-serif")
    ).not.toHaveProperty("source");
  });
  it("names a package by the last node_modules on its stylesheet's path, as pnpm's store keeps it", () => {
    const store =
      "node_modules/.pnpm/@fontsource-variable+figtree@5.3.1/node_modules/@fontsource-variable/figtree";
    const root = repository({
      [`${store}/index.css`]:
        "@font-face { font-family: 'Figtree Variable'; src: url(./files/f.woff2); }",
      "src/app.css": `@import "../${store}/index.css";
@theme {
  --font-sans: "Figtree Variable", sans-serif;
}`,
    });
    const { designSystem } = scanDesignSystem({
      anchorDir: root,
      root,
      settings: {
        ...defaultSettings(root),
        code: [{ ...REPOSITORY_CODE, stylesheets: ["src/app.css"] }],
        designsDir: "designs",
      },
    });
    expect(
      designSystem.typography.fonts.find((f) => f.name === "font-sans")?.source
    ).toBe("@fontsource-variable/figtree");
  });
});

describe("the theme a block belongs to", () => {
  it("is dark only where the block applies in the dark", () => {
    expect(themeOf(".dark")).toBe("dark");
    expect(themeOf(":root.dark")).toBe("dark");
    expect(themeOf("@media (prefers-color-scheme: dark) :root")).toBe("dark");
    expect(themeOf('[data-theme="dark"]')).toBe("dark");
    expect(themeOf(":root:not(.dark)")).toBeNull();
    expect(themeOf(':root:not(:where(.dark, [data-theme="dark"]))')).toBeNull();
    expect(themeOf(".dark-blue")).toBeNull();
    expect(themeOf(".darker")).toBeNull();
    expect(themeOf('[data-theme="ocean"]:not(.dark)')).toBe("ocean");
    expect(themeOf('[data-theme="light"]')).toBeNull();
  });
});
