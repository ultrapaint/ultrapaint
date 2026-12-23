import { spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  applicationFileOf,
  applicationNameOf,
} from "@ultrapaint/contracts/catalogue";
import { SYSTEM_COMPONENTS } from "@ultrapaint/system-components/catalogue";
import { DEFAULT_LOOK } from "@ultrapaint/system-components/default-look";
import { afterAll, describe, expect, it } from "vitest";
import { detect } from "./detect.ts";
import { scaffold } from "./scaffold.ts";

/** A real `tsc` can outlast vitest's 5 s on a busy machine. */
const TSC_TIMEOUT = 30_000;

const roots: string[] = [];
afterAll(() => {
  for (const root of roots) {
    rmSync(root, { force: true, recursive: true });
  }
});

const written = (files: Readonly<Record<string, string>>) => {
  const root = mkdtempSync(path.join(tmpdir(), "ed-scaffold-"));
  roots.push(root);
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    writeFileSync(path.join(root, rel), text);
  }
  return root;
};

const { files: app } = scaffold({ dir: ".", name: "x", tokens: {} });
const ui = (name: string) => String(app[`src/components/ui/${name}.tsx`]);

/** What a source exports, in its one `export { … };`. */
const EXPORTS_RE = /export \{ ([^}]+) \};/;

/** What a block of a stylesheet declares, by name: `@theme`'s, `.dark`'s. */
const declaredIn = (css: string, block: string) => {
  const body = css.slice(css.indexOf(`${block} {`)).split("\n}")[0] ?? "";
  return Object.fromEntries(
    [...body.matchAll(/^ {2}--([\w-]+): (.+);$/gm)].map(([, name, value]) => [
      name,
      value,
    ])
  );
};

const EXACT_RE = /^\d/;
const LAYER_FIRST_RE =
  /^@import "@ui-sdk\/core\/layer\.css";\n@import "tailwindcss";\n/;

/** The props the workspace's patches add to ui-sdk's parts (`patches/@ui-sdk__*`). */
const PATCHED_RE =
  /(?<![\w-])(inline|boundary|hears)(?=\s*[=:,}>/]|\s+[\w{/>])/;
/** The patched props a source uses, its strings (class names) and comments set aside. */
const patchedIn = (source: string) =>
  source
    .replaceAll(/"[^"\n]*"/g, '""')
    .replaceAll(/\/\*[\s\S]*?\*\/|\/\/.*/g, "")
    .match(PATCHED_RE)?.[1];

/** The version the workspace's catalog pins a package at. */
const catalogVersionOf = (name: string) =>
  readFileSync(
    path.resolve(import.meta.dirname, "../../../pnpm-workspace.yaml"),
    "utf8"
  )
    .split("\n")
    .map((line) => line.trim())
    .find((line) => line.startsWith(`'${name}': `))
    ?.slice(name.length + 4);

/** Every `data-slot` a source marks, in order. */
const slotsOf = (source: string) =>
  [...source.matchAll(/data-slot="([a-z-]+)"/g)].map(([, slot]) => slot);

describe("a new application", () => {
  it("is one the setup recognises: the app, its own components, its stylesheet", () => {
    const result = scaffold({ dir: "app", name: "Acme Web", tokens: {} });
    expect(result.settings).toEqual({
      libraryDir: "app/src/components",
      resolveFrom: "app",
      stylesheet: "app/src/index.css",
    });
    const root = written(result.files);
    const found = detect(root);
    expect(found?.anchors[0]?.dir).toBe("app");
    expect(found?.libraries[0]?.sourceDir).toBe("app/src/components");
    expect(JSON.parse(String(result.files["app/package.json"])).name).toBe(
      "acme-web"
    );
  });

  it("starts its theme from the tokens it is given, or the default look with its dark theme", () => {
    const given = scaffold({
      dir: ".",
      name: "x",
      tokens: { "color-primary": "#ff0000", "radius-card": "12px" },
    }).files["src/index.css"];
    expect(given).toContain(
      "  --color-primary: #ff0000;\n  --radius-card: 12px;"
    );
    expect(given).not.toContain(".dark {");
    const starter = scaffold({ dir: ".", name: "x", tokens: {} }).files[
      "src/index.css"
    ];
    expect(starter).toContain("--color-primary: #18181b;");
    expect(starter).toContain(".dark {");
  });

  it("is drawn as a new design is: its theme is the default look's colours, fonts, radii and shadows, light and dark", () => {
    const look = [
      ...DEFAULT_LOOK.colors.flatMap((group) => group.tokens),
      ...DEFAULT_LOOK.typography.fonts,
      ...DEFAULT_LOOK.radius,
      ...DEFAULT_LOOK.shadows,
    ];
    const css = String(app["src/index.css"]);
    expect(declaredIn(css, "@theme")).toEqual(
      Object.fromEntries(look.map((token) => [token.name, token.value]))
    );
    expect(declaredIn(css, ".dark")).toEqual(
      Object.fromEntries(
        DEFAULT_LOOK.colors
          .flatMap((group) => group.tokens)
          .map((token) => [token.name, token.values?.dark])
      )
    );
  });

  it("depends on what its components import", () => {
    const pkg = JSON.parse(String(app["package.json"]));
    expect(pkg.dependencies).toMatchObject({
      "class-variance-authority": "^0.7.1",
      clsx: "^2.1.1",
      react: expect.any(String),
      "react-dom": expect.any(String),
      "tailwind-merge": "^3.7.0",
    });
    expect(app["src/lib/cn.ts"]).toContain("twMerge(clsx(inputs))");
  });

  it("depends on the very release of ui-sdk the editor runs on, both its packages", () => {
    const { dependencies } = JSON.parse(String(app["package.json"]));
    for (const name of ["@ui-sdk/core", "@ui-sdk/react"]) {
      expect(dependencies[name]).toMatch(EXACT_RE);
      expect(dependencies[name]).toBe(catalogVersionOf(name));
    }
  });

  it("starts its stylesheet with ui-sdk's layer, before Tailwind's, whatever tokens it is given", () => {
    const themes: Record<string, string>[] = [
      {},
      { "color-primary": "#ff0000" },
    ];
    for (const tokens of themes) {
      const css = scaffold({ dir: ".", name: "x", tokens }).files[
        "src/index.css"
      ];
      expect(css).toMatch(LAYER_FIRST_RE);
    }
  });
});

describe("a blank application", () => {
  const blank = scaffold({
    dir: "app",
    name: "Blank",
    template: "blank",
    tokens: {},
  });

  it("has no components, an empty component directory and a theme that declares nothing", () => {
    expect(
      Object.keys(blank.files).filter((f) =>
        f.startsWith("app/src/components/")
      )
    ).toEqual(["app/src/components/.gitkeep"]);
    expect(blank.files["app/src/index.css"]).toContain("@theme {\n}\n");
    expect(blank.files["app/src/index.css"]).not.toContain("--color-");
    expect(blank.settings).toEqual({
      libraryDir: "app/src/components",
      resolveFrom: "app",
      stylesheet: "app/src/index.css",
    });
  });

  it("depends on React and what a shadcn component needs, and on no component library", () => {
    const pkg = JSON.parse(String(blank.files["app/package.json"]));
    expect(Object.keys(pkg.dependencies).sort()).toEqual([
      "class-variance-authority",
      "clsx",
      "react",
      "react-dom",
      "tailwind-merge",
    ]);
    expect(Object.values(blank.files).join("\n")).not.toContain("ui-sdk");
    expect(blank.files["app/src/lib/cn.ts"]).toContain("twMerge");
  });

  it("starts its theme from the tokens it is given", () => {
    const given = scaffold({
      dir: ".",
      name: "x",
      template: "blank",
      tokens: { "color-primary": "#ff0000" },
    }).files["src/index.css"];
    expect(given).toContain("@theme {\n  --color-primary: #ff0000;\n}\n");
  });

  it("is an application detection recognises", () => {
    const found = detect(written(blank.files));
    expect(found?.anchors[0]?.dir).toBe("app");
  });
});

describe("its components", () => {
  /**
   * The system components on ui-sdk, by the modules of ui-sdk's each is written with. A system
   * component that joins them gets its starter component, on the same modules, and its line here.
   */
  const ON_UI_SDK: Readonly<Record<string, readonly string[]>> = {
    Accordion: ["accordion"],
    AlertDialog: ["alert-dialog"],
    Autocomplete: ["autocomplete"],
    Avatar: ["avatar"],
    Calendar: ["calendar", "date"],
    Carousel: ["carousel"],
    Checkbox: ["checkbox"],
    Collapsible: ["collapsible"],
    ColorPicker: ["color-picker", "popover"],
    Combobox: ["combobox"],
    Command: ["command", "dialog"],
    DateInput: ["date-input"],
    DatePicker: ["date", "date-picker"],
    Dialog: ["dialog"],
    Drawer: ["drawer"],
    Field: ["field"],
    FileInput: ["file-input"],
    HoverCard: ["hover-card"],
    ImageCropper: ["image-cropper"],
    Label: ["label"],
    Listbox: ["listbox"],
    Menu: ["menu"],
    Menubar: ["menu", "menubar"],
    Meter: ["meter"],
    NavigationMenu: ["navigation-menu"],
    NumberInput: ["number-input"],
    OTPInput: ["otp-input"],
    Pagination: ["pagination"],
    PasswordInput: ["password-input"],
    Popover: ["popover"],
    Progress: ["progress"],
    RadioGroup: ["radio"],
    Rating: ["rating"],
    Resizable: ["resizable"],
    ScrollArea: ["scroll-area"],
    SegmentedControl: ["segmented-control"],
    Select: ["select"],
    Separator: ["separator"],
    Slider: ["slider"],
    Stepper: ["stepper"],
    Switch: ["switch"],
    Tabs: ["tabs"],
    TimeInput: ["time-input"],
    Timeline: ["timeline"],
    Toggle: ["field", "toggle"],
    ToggleGroup: ["toggle"],
    TokenInput: ["token-input"],
    Toolbar: ["toolbar"],
    Tooltip: ["tooltip"],
    Tree: ["tree"],
    TriggerMenu: ["trigger-menu"],
    Waterfall: ["waterfall"],
  };
  const kebab = applicationFileOf;
  /** The modules of ui-sdk's parts a source imports, once each. */
  const modulesOf = (source: string) =>
    [
      ...new Set(
        [...source.matchAll(/from "@ui-sdk\/react\/([a-z-]+)"/g)].map(
          ([, module]) => module
        )
      ),
    ].sort();
  /** The packages a source imports: not its application's own files. */
  const packagesOf = (source: string) =>
    [...source.matchAll(/from "((?:@[^/"]+\/)?[^/"]+)[^"]*"/g)]
      .map(([, name]) => name ?? "")
      .filter((name) => name !== "@");

  it("are the system components one to one, a file each by the same name", () => {
    expect(
      Object.keys(app)
        .filter((f) => f.startsWith("src/components/ui/"))
        .sort()
    ).toEqual(
      SYSTEM_COMPONENTS.map(
        (p) => `src/components/ui/${kebab(p.name)}.tsx`
      ).sort()
    );
    for (const meta of SYSTEM_COMPONENTS) {
      expect(ui(kebab(meta.name))).toContain(`function ${meta.name}(`);
    }
  });

  it("mark each part with the system component's data-slot, the root as root", () => {
    for (const meta of SYSTEM_COMPONENTS) {
      const marked = new Set(slotsOf(ui(kebab(meta.name))));
      expect(
        meta.slots.map((s) => s.name).filter((slot) => !marked.has(slot))
      ).toEqual([]);
    }
  });

  it("write their variants in a cva by the system component's axes and members, the first the default", () => {
    for (const meta of SYSTEM_COMPONENTS) {
      const source = ui(kebab(meta.name));
      for (const [axis, members] of Object.entries(meta.variants)) {
        expect(source).toContain(`${axis}: "${members[0]}",`);
        for (const member of members) {
          expect(source).toMatch(new RegExp(`\\b${member}: "`));
        }
      }
    }
  });

  it("are on ui-sdk where the system component is, by the same modules, and on no other library", () => {
    const views = path.dirname(
      createRequire(import.meta.url).resolve(
        "@ultrapaint/system-components/components"
      )
    );
    const system = readdirSync(views, { encoding: "utf8", recursive: true })
      .filter((file) => path.basename(file) === "views.tsx")
      .map((file) => readFileSync(path.join(views, file), "utf8"))
      .join("\n");
    // In a frame an AlertDialog is a Dialog that does not block the page, which is the editor.
    expect(
      [...new Set(Object.values(ON_UI_SDK).flat())]
        .filter((module) => module !== "alert-dialog")
        .sort()
    ).toEqual(modulesOf(system));
    for (const meta of SYSTEM_COMPONENTS) {
      const source = ui(kebab(meta.name));
      expect(modulesOf(source)).toEqual(ON_UI_SDK[meta.name] ?? []);
      expect(
        packagesOf(source).filter(
          (name) =>
            !["@ui-sdk/react", "class-variance-authority", "react"].includes(
              name
            )
        )
      ).toEqual([]);
    }
  });

  it(
    "typecheck, with the application, as its build does",
    () => {
      const root = written({
        ...app,
        "tsconfig.check.json": JSON.stringify({
          // Vite's own types and its configuration are the application's to install.
          compilerOptions: { types: [] },
          extends: "./tsconfig.json",
          include: ["src/components", "src/lib", "src/App.tsx"],
        }),
      });
      // React's and ui-sdk's types are this package's.
      const installed = path.resolve(import.meta.dirname, "../node_modules");
      symlinkSync(installed, path.join(root, "node_modules"));
      const checked = spawnSync(
        path.join(installed, ".bin/tsc"),
        [
          "--project",
          path.join(root, "tsconfig.check.json"),
          "--pretty",
          "false",
        ],
        { encoding: "utf8" }
      );
      expect(checked.stdout).toBe("");
      expect(checked.status).toBe(0);
    },
    TSC_TIMEOUT
  );

  it("use nothing of ui-sdk that only this workspace's patches add", () => {
    // An application installs ui-sdk as published, where these props do nothing.
    expect(patchedIn("<MenuContent inline side={side}>")).toBe("inline");
    expect(patchedIn("<Menu {...{ hears: root }}>")).toBe("hears");
    expect(patchedIn('<b className="inline-flex" />')).toBeUndefined();
    expect(
      Object.entries(app).filter(
        ([file, source]) => file.endsWith(".tsx") && patchedIn(source)
      )
    ).toEqual([]);
  });

  it("show a Toast only when it is open, as the canvas does", () => {
    expect(ui("toast")).toContain("  open = false,\n");
  });

  it("read a list's items as the system components do: labels, labels with a picture, or one string", async () => {
    const root = written({ "items.ts": String(app["src/lib/items.ts"]) });
    const { everyItemOf, itemsOf, sectionsOf } = (await import(
      path.join(root, "items.ts")
    )) as Record<
      "everyItemOf" | "itemsOf" | "sectionsOf",
      (items: unknown) => unknown
    >;
    expect(
      itemsOf(["Profile", { image: "ada.png", label: "Ada" }, "", "-"])
    ).toEqual([
      { label: "Profile" },
      { image: "ada.png", label: "Ada" },
      { label: "-" },
    ]);
    expect(itemsOf("Active, Paused")).toEqual([
      { label: "Active" },
      { label: "Paused" },
    ]);
    // To pick from, a label counts once; a menu draws each, its separators too.
    expect(itemsOf("Edit, Copy, Edit")).toEqual([
      { label: "Edit" },
      { label: "Copy" },
    ]);
    expect(everyItemOf("Edit, -, Copy, -, Edit")).toEqual([
      { label: "Edit" },
      { label: "-" },
      { label: "Copy" },
      { label: "-" },
      { label: "Edit" },
    ]);
    expect(
      sectionsOf(["Home", "File:", { label: "New", shortcut: "⌘N" }, "Edit:"])
    ).toEqual([
      { items: [{ label: "Home" }], label: "" },
      { items: [{ label: "New", shortcut: "⌘N" }], label: "File" },
      { items: [], label: "Edit" },
    ]);
    expect(ui("menu")).toContain("everyItemOf(items)");
    for (const name of ["radio-group", "select", "tabs"]) {
      expect(ui(name)).toContain("itemsOf(items)");
      expect(ui(name)).toContain("items?: readonly Item[] | string;");
    }
  });

  it("draw a card and what opens over the page with the shadow of their level, the latter edged with one line", () => {
    expect(ui("card")).toContain(" shadow-sm");
    for (const name of ["dialog", "menu", "popover", "select", "toast"]) {
      expect(ui(name)).toContain(" shadow-lg");
      expect(ui(name)).not.toContain("ring-black");
    }
    for (const name of ["menu", "popover", "select"]) {
      expect(ui(name)).toContain(" rounded-md border bg-popover ");
    }
    expect(ui("dialog")).toContain(" rounded-lg border bg-background ");
    expect(ui("toast")).toContain(" rounded-lg border ");
  });

  it("take a system component's slots as parts among their children", () => {
    expect(ui("dialog")).toContain(
      "export { Dialog, DialogFooter, DialogHeader, DialogTrigger, dialogVariants };"
    );
    expect(ui("card")).toContain("export { Card, CardFooter, CardHeader };");
    expect(ui("input")).toContain(
      "export { Input, InputIcon, inputVariants };"
    );
    expect(app["src/lib/parts.ts"]).toContain("export function split(");
  });

  it("export a part for every slot that holds nodes, by the name the Code tab writes", () => {
    for (const meta of SYSTEM_COMPONENTS) {
      const exported = ui(kebab(meta.name)).match(EXPORTS_RE)?.[1];
      const names = new Set(exported?.split(", "));
      expect(
        meta.slots
          .filter((s) => s.holds === "nodes")
          .map((s) => applicationNameOf(meta.name, s.name))
          .filter((name) => !names.has(name))
      ).toEqual([]);
    }
  });
});
