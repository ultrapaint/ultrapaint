import { assert, describe } from "@effect/vitest";
import { APP_FROM, SYSTEM_FROM } from "@ultrapaint/contracts/component-names";
import {
  type DesignSystem,
  emptyDesignSystem,
} from "@ultrapaint/contracts/design-system";
import type { Settings } from "@ultrapaint/contracts/settings";
import { REPOSITORY_CODE } from "@ultrapaint/contracts/sources";
import { emptySystemComponent } from "@ultrapaint/contracts/testing/components";
import { tokenOf } from "@ultrapaint/contracts/token-table";
import { Effect, FileSystem } from "effect";
import { OpenProject, type ProjectServices } from "./project.ts";
import { CommentsService } from "./services/comments.ts";
import { DesignFiles } from "./services/design-files.ts";
import { DesignSystemService } from "./services/design-system.ts";
import { writeDesignSystem } from "./services/design-system-files.ts";
import { DocumentService } from "./services/documents.ts";
import { History } from "./services/history.ts";
import { PageBriefs } from "./services/page-briefs.ts";
import { PagesService } from "./services/pages.ts";
import { TestEnv } from "./testing/harness.ts";
import { inAProject, ProjectFixture, withProject } from "./testing/project.ts";
import { slowIt as it } from "./testing/slow-it.ts";
import { waitFor } from "./testing/wait-for.ts";

/** A page with a link, both kinds of component, and more levels than an outline shows. */
const PLANS = {
  root: {
    children: [
      {
        component: "PlanCard",
        from: APP_FROM,
        id: "monthly",
        type: "instance",
      },
      {
        component: "Button",
        from: SYSTEM_FROM,
        id: "cta",
        link: "/signup",
        name: "Choose",
        type: "instance",
      },
      {
        children: [
          {
            children: [
              {
                children: [
                  {
                    id: "deep",
                    role: "paragraph",
                    text: "Fine print",
                    type: "text",
                  },
                ],
                id: "third",
                type: "column",
              },
            ],
            id: "second",
            type: "column",
          },
        ],
        id: "first",
        type: "column",
      },
    ],
    id: "plans",
    type: "page",
  },
  version: 1,
};
const PLAN_CARD = {
  name: "PlanCard",
  origin: "app",
  properties: [],
  slots: [],
  tree: {
    children: [{ id: "title", role: "heading", text: "Monthly", type: "text" }],
    fill: "$color-surface",
    id: "card",
    type: "column",
  },
  version: 1,
};

const FILES = {
  "designs/components/Button.component.json": JSON.stringify(
    emptySystemComponent("Button")
  ),
  "designs/components/PlanCard.component.json": JSON.stringify(PLAN_CARD),
  "designs/plans.page.json": JSON.stringify(PLANS),
};

/** Two themes, a colour that is another token, and one nothing drawn here uses. */
const SYSTEM: DesignSystem = {
  ...emptyDesignSystem(),
  colors: [
    {
      name: "Palette",
      tokens: [
        { name: "color-moss-600", value: "#4d7c0f" },
        { name: "color-moss-300", value: "#bef264" },
      ],
    },
    {
      name: "Roles",
      tokens: [
        {
          name: "color-primary",
          value: "var(--color-moss-600)",
          values: { dark: "var(--color-moss-300)" },
        },
        {
          name: "color-surface",
          value: "#ffffff",
          values: { dark: "#1c1917" },
        },
        { name: "color-line", value: "#e7e5e4", values: { dark: "#e7e5e4" } },
        { name: "color-unused", value: "#ff00ff" },
      ],
    },
  ],
  themes: ["light", "dark"],
  typography: {
    fonts: [{ name: "font-sans", value: "Karla, sans-serif" }],
    sizes: [{ lineHeight: "1.25rem", name: "text-sm", value: "0.875rem" }],
    styles: [],
    weights: [],
  },
};

const systemFiles = (ds: DesignSystem) => {
  const { system, tokens } = writeDesignSystem(ds);
  return {
    "designs/design-system.json": system,
    "designs/design.tokens.json": tokens,
  };
};

/** A page whose text and surfaces name the design system's tokens, and a step of its spacing. */
const TINTED = {
  root: {
    border: { color: "$color-line", width: 1 },
    children: [
      {
        color: "$color-primary",
        id: "title",
        role: "heading",
        size: "$text-sm",
        text: "Seeds",
        type: "text",
      },
    ],
    fill: "$color-surface",
    id: "seeds",
    padding: "$spacing-4",
    type: "page",
  },
  version: 1,
};

/** A page of an app component whose tree places the one that names a colour. */
const TOUR = {
  root: {
    children: [
      { component: "Tour", from: APP_FROM, id: "tour-1", type: "instance" },
    ],
    id: "tour",
    type: "page",
  },
  version: 1,
};
const TOUR_CARD = {
  ...PLAN_CARD,
  name: "Tour",
  tree: {
    children: [
      { component: "PlanCard", from: APP_FROM, id: "inner", type: "instance" },
    ],
    id: "steps",
    type: "column",
  },
};

const project = <A, E>(effect: Effect.Effect<A, E, ProjectServices>) =>
  Effect.flatMap(OpenProject, (manager) => manager.use(effect));

const refreshed = project(Effect.flatMap(PageBriefs, (b) => b.refresh));

const textOf = (file: string) =>
  Effect.gen(function* () {
    const { repo } = yield* ProjectFixture;
    const fs = yield* FileSystem.FileSystem;
    return yield* fs.readFileString(`${repo}/designs/${file}`);
  });

/** A canvas of its own, whose directory a test takes the writing from. */
const LOCKED = {
  ...FILES,
  "designs/locked/far.page.json": JSON.stringify(PLANS),
};

/** The effect run while nothing can be written in the directory or removed from it. */
const whileReadOnly = <A, E, R>(
  directory: string,
  effect: Effect.Effect<A, E, R>
) =>
  Effect.gen(function* () {
    const { repo } = yield* ProjectFixture;
    const fs = yield* FileSystem.FileSystem;
    const abs = `${repo}/${directory}`;
    return yield* Effect.acquireUseRelease(
      fs.chmod(abs, 0o555),
      () => effect,
      () => Effect.orDie(fs.chmod(abs, 0o755))
    );
  });

const comment = (kind: "behaviour" | "comment", text: string) =>
  project(
    Effect.flatMap(CommentsService, (comments) =>
      comments.create({
        canvas: "",
        element: "Hello",
        kind,
        nodeId: "heading",
        page: "home.page.json",
        text,
        x: 0,
        y: 0,
      })
    )
  );

const withBriefs = withProject({ settings: { pageBriefs: true } });

/** The briefs of a page that names tokens, and of Home, in a project with this design system. */
const withSystem = (ds: DesignSystem, more: Partial<Settings> = {}) =>
  withProject({
    files: {
      ...systemFiles(ds),
      "designs/canvas.json": JSON.stringify({
        frames: {
          "seeds.page.json": {
            height: 900,
            preset: "desktop",
            theme: "dark",
            views: [
              {
                height: 844,
                id: "phone",
                theme: "light",
                width: 390,
                x: 0,
                y: 0,
              },
            ],
            width: 1440,
            x: 0,
            y: 0,
          },
        },
        version: 1,
      }),
      "designs/seeds.page.json": JSON.stringify(TINTED),
    },
    settings: { pageBriefs: true, ...more },
  });

/** A design system whose one colour is `color-surface`, with this value. */
const surfaceOf = (value: string): DesignSystem => ({
  ...SYSTEM,
  colors: [{ name: "Roles", tokens: [{ name: "color-surface", value }] }],
});

/** A project whose stylesheet has the value of a token its design system gives none. */
const withValueInCode = withProject({
  files: {
    ...systemFiles(surfaceOf("")),
    "designs/seeds.page.json": JSON.stringify(TINTED),
    "styles/app.css": "@theme {\n  --color-surface: #fafaf9;\n}\n",
  },
  settings: {
    code: [{ ...REPOSITORY_CODE, stylesheets: ["styles/app.css"] }],
    pageBriefs: true,
  },
});

describe("page briefs", () => {
  it.effect("are not written while the setting is off", () =>
    Effect.gen(function* () {
      const { repo } = yield* ProjectFixture;
      const fs = yield* FileSystem.FileSystem;
      assert.deepStrictEqual(yield* refreshed, { removed: [], written: [] });
      assert.isFalse(yield* fs.exists(`${repo}/designs/home.page.md`));
    }).pipe(withProject())
  );

  it.effect(
    "are written beside every page, and not again while none changes",
    () =>
      Effect.gen(function* () {
        assert.deepStrictEqual((yield* refreshed).written, [
          "designs/home.page.md",
        ]);
        assert.deepStrictEqual((yield* refreshed).written, []);
      }).pipe(withBriefs)
  );

  it.effect("are written again when their page changes", () =>
    Effect.gen(function* () {
      yield* refreshed;
      yield* project(
        Effect.flatMap(DocumentService, (documents) =>
          documents.apply({
            edits: [
              {
                doc: "home.page.json",
                ops: [
                  { id: "heading", op: "update", set: { text: "Welcome" } },
                ],
              },
            ],
          })
        )
      );
      assert.deepStrictEqual((yield* refreshed).written, [
        "designs/home.page.md",
      ]);
      assert.include(yield* textOf("home.page.md"), "Welcome");
    }).pipe(withBriefs)
  );

  for (const file of [
    "canvas.json",
    "comments.json",
    "design-system.json",
    "design.tokens.json",
    "components/PlanCard.component.json",
    "components/Button.component.json",
    "home.page.json",
  ]) {
    it.effect(`keep what they said while ${file} does not read`, () =>
      Effect.gen(function* () {
        const { repo } = yield* ProjectFixture;
        const fs = yield* FileSystem.FileSystem;
        yield* comment("behaviour", "Greets by first name");
        yield* project(
          Effect.flatMap(PagesService, (pages) =>
            pages.arrangeFrames("", [
              { path: "plans.page.json", size: { width: 777 } },
            ])
          )
        );
        yield* refreshed;
        const briefs = Effect.all([
          textOf("home.page.md"),
          textOf("plans.page.md"),
          textOf("tour.page.md"),
        ]);
        const said = yield* briefs;
        assert.include(said[0], "Greets by first name");
        assert.include(said[0], "Karla, sans-serif");
        assert.include(said[1], "777 px");
        assert.include(said[2], "`color-surface`: light `#ffffff`");
        yield* fs.writeFileString(`${repo}/designs/${file}`, "<<<<<<< HEAD\n");
        assert.deepStrictEqual(yield* refreshed, { removed: [], written: [] });
        assert.deepStrictEqual(yield* briefs, said);
      }).pipe(
        withProject({
          files: {
            ...FILES,
            ...systemFiles(SYSTEM),
            "designs/components/Tour.component.json": JSON.stringify(TOUR_CARD),
            "designs/tour.page.json": JSON.stringify(TOUR),
          },
          settings: { pageBriefs: true },
        })
      )
    );
  }

  it.effect("are written for the other pages when one cannot be", () =>
    Effect.gen(function* () {
      const { written } = yield* whileReadOnly("designs/locked", refreshed);
      assert.deepStrictEqual(written, [
        "designs/home.page.md",
        "designs/plans.page.md",
      ]);
    }).pipe(withProject({ files: LOCKED, settings: { pageBriefs: true } }))
  );

  it.effect(
    "say a page's behaviour notes and open comments, each on its node",
    () =>
      Effect.gen(function* () {
        yield* refreshed;
        yield* comment("behaviour", "Greets by first name");
        assert.deepStrictEqual((yield* refreshed).written, [
          "designs/home.page.md",
        ]);
        const asked = yield* comment(
          "comment",
          "Too big?\nTry the smaller one."
        );
        yield* refreshed;
        const text = yield* textOf("home.page.md");
        assert.include(
          text,
          "What the code must do that the design cannot show:\n\n- on Hello (heading): Greets by first name\n"
        );
        assert.include(
          text,
          "- on Hello (heading): Too big?\n  Try the smaller one.\n"
        );
        // One resolved is open no more.
        yield* project(
          Effect.flatMap(CommentsService, (comments) =>
            comments.update({ canvas: "", id: asked.id, resolved: true })
          )
        );
        yield* refreshed;
        assert.notInclude(yield* textOf("home.page.md"), "Too big?");
      }).pipe(withBriefs)
  );

  it.effect(
    "say what the page places, where it leads, its first levels and how to check the build",
    () =>
      Effect.gen(function* () {
        yield* refreshed;
        const text = yield* textOf("plans.page.md");
        assert.include(text, "`designs/components/PlanCard.component.json`");
        assert.include(text, "`designs/components/Button.component.json`");
        assert.include(text, "- Choose (cta) → /signup");
        assert.include(text, '"childCount": 1');
        assert.notInclude(text, "Fine print");
        assert.include(
          text,
          "npx ultrapaint check designs/plans.page.json --url <address>"
        );
        // No picture is kept, so none is shown.
        assert.notInclude(text, ".page.png");
      }).pipe(withProject({ files: FILES, settings: { pageBriefs: true } }))
  );

  it.effect(
    "say the tokens the page relies on, by name, with their values in each theme",
    () =>
      Effect.gen(function* () {
        yield* refreshed;
        const text = yield* textOf("seeds.page.md");
        assert.include(
          text,
          [
            "- `color-line`: `#e7e5e4`",
            "- `color-moss-300`: `#bef264`",
            "- `color-moss-600`: `#4d7c0f`",
            "- `color-primary`: light `{color.moss-600}`, dark `{color.moss-300}`",
            "- `color-surface`: light `#ffffff`, dark `#1c1917`",
            "- `font-sans`: `Karla, sans-serif`",
            "- `spacing`: `0.25rem`, the unit of the scale: `$spacing-4` is 4 times it",
            "- `text-sm`: `0.875rem`, line height `1.25rem`",
            "",
          ].join("\n")
        );
        assert.include(text, "`{color.moss-600}` is `color-moss-600`");
        assert.notInclude(text, "color-unused");
      }).pipe(withSystem(SYSTEM))
  );

  it.effect(
    "are written again when a token they say changes its value, and no other page's is",
    () =>
      Effect.gen(function* () {
        yield* refreshed;
        const valued = (name: string, value: string) =>
          project(
            Effect.flatMap(DesignSystemService, (service) =>
              service.edit([{ name, op: "setValue", value }])
            )
          );
        yield* valued("color-moss-600", "#3f6212");
        assert.deepStrictEqual((yield* refreshed).written, [
          "designs/seeds.page.md",
        ]);
        assert.include(
          yield* textOf("seeds.page.md"),
          "- `color-moss-600`: `#3f6212`"
        );
        yield* valued("color-unused", "#00ffff");
        assert.deepStrictEqual((yield* refreshed).written, []);
      }).pipe(withSystem(SYSTEM))
  );

  it.effect("stay as they are after a save that changes nothing drawn", () =>
    Effect.gen(function* () {
      const { repo } = yield* ProjectFixture;
      const fs = yield* FileSystem.FileSystem;
      yield* refreshed;
      yield* fs.writeFileString(
        `${repo}/designs/seeds.page.json`,
        JSON.stringify(TINTED, null, 4)
      );
      yield* project(
        Effect.flatMap(DesignSystemService, (service) =>
          service.edit([
            {
              description: "What a person can act on.",
              name: "color-primary",
              op: "setDescription",
            },
          ])
        )
      );
      assert.deepStrictEqual((yield* refreshed).written, []);
    }).pipe(withSystem(SYSTEM))
  );

  it.effect(
    "say of a token the design system gives no value that it has none, never the code's",
    () =>
      Effect.gen(function* () {
        const { designSystem } = yield* project(
          Effect.flatMap(DesignSystemService, (service) => service.get)
        );
        assert.strictEqual(
          tokenOf(designSystem, "color-surface")?.value,
          "#fafaf9"
        );
        yield* refreshed;
        const text = yield* textOf("seeds.page.md");
        assert.include(
          text,
          "- `color-surface`: no value in the design system: the application's own, where it has one\n"
        );
        assert.notInclude(text, "#fafaf9");
      }).pipe(withValueInCode)
  );

  it.effect("say which token a role of a detailed system is", () =>
    Effect.gen(function* () {
      yield* refreshed;
      const text = yield* textOf("seeds.page.md");
      assert.include(
        text,
        "- `background-color-brand-bold`, which the design names `$color-primary`: `#4d7c0f`\n"
      );
    }).pipe(
      withSystem({
        ...SYSTEM,
        colors: [
          {
            name: "Backgrounds",
            tokens: [{ name: "background-color-brand-bold", value: "#4d7c0f" }],
          },
        ],
        tokenPreset: "detailed",
      })
    )
  );

  it.effect("list the token a role inside another token's value is", () =>
    Effect.gen(function* () {
      yield* refreshed;
      assert.include(
        yield* textOf("seeds.page.md"),
        "- `border-color-focus`, which the design names `$color-ring`: `#4d7c0f`\n"
      );
    }).pipe(
      withSystem({
        ...SYSTEM,
        colors: [
          {
            name: "Roles",
            tokens: [
              {
                name: "color-surface",
                value: "color-mix(in oklab, var(--color-ring) 8%, white)",
              },
              { name: "border-color-focus", value: "#4d7c0f" },
            ],
          },
        ],
        tokenPreset: "detailed",
      })
    )
  );

  it.effect(
    "list a token another's value names, that has no value itself",
    () =>
      Effect.gen(function* () {
        yield* refreshed;
        assert.include(
          yield* textOf("seeds.page.md"),
          "- `color-missing`: no value in the design system"
        );
      }).pipe(
        withSystem({
          ...SYSTEM,
          colors: [
            {
              name: "Roles",
              tokens: [
                { name: "color-surface", value: "var(--color-missing)" },
              ],
            },
          ],
        })
      )
  );

  it.effect("list a size whose line height alone a text takes", () =>
    Effect.gen(function* () {
      yield* refreshed;
      assert.include(
        yield* textOf("seeds.page.md"),
        "- `text-sm`: `0.875rem`, line height `1.25rem`\n"
      );
    }).pipe(
      withProject({
        files: {
          ...systemFiles(SYSTEM),
          "designs/seeds.page.json": JSON.stringify({
            root: {
              children: [
                {
                  id: "title",
                  lineHeight: "$text-sm--line-height",
                  role: "paragraph",
                  text: "Seeds",
                  type: "text",
                },
              ],
              id: "seeds",
              type: "page",
            },
            version: 1,
          }),
        },
        settings: { pageBriefs: true },
      })
    )
  );

  it.effect("take no price for a token", () =>
    Effect.gen(function* () {
      yield* refreshed;
      const text = yield* textOf("seeds.page.md");
      assert.include(text, "$24 a box");
      assert.notInclude(text, "- `24");
      assert.notInclude(text, "- `12.4k");
    }).pipe(
      withProject({
        files: {
          ...systemFiles(SYSTEM),
          "designs/seeds.page.json": JSON.stringify({
            root: {
              children: [
                {
                  id: "price",
                  role: "paragraph",
                  text: "$24 a box",
                  type: "text",
                },
                { id: "sold", role: "paragraph", text: "$12.4k", type: "text" },
              ],
              id: "seeds",
              type: "page",
            },
            version: 1,
          }),
        },
        settings: { pageBriefs: true },
      })
    )
  );

  it.effect("say in which theme a token has no value", () =>
    Effect.gen(function* () {
      yield* refreshed;
      assert.include(
        yield* textOf("seeds.page.md"),
        "- `color-surface`: light none, dark `#1c1917`\n"
      );
    }).pipe(
      withSystem({
        ...SYSTEM,
        colors: [
          {
            name: "Roles",
            tokens: [
              { name: "color-surface", value: "", values: { dark: "#1c1917" } },
            ],
          },
        ],
      })
    )
  );

  it.effect("say nothing of tokens without a design system", () =>
    Effect.gen(function* () {
      yield* refreshed;
      assert.notInclude(yield* textOf("home.page.md"), "## Tokens");
    }).pipe(withBriefs)
  );

  it.effect(
    "say of a page without a URL that its name or a note may say whose state it is",
    () =>
      Effect.gen(function* () {
        yield* refreshed;
        assert.include(
          yield* textOf("plans.page.md"),
          "It has no URL in the design. When its name or a note below says it is a state of another page, build it as that state; otherwise ask where it belongs before building it."
        );
      }).pipe(
        withProject({
          files: {
            ...FILES,
            "designs/canvas.json": JSON.stringify({
              frames: {},
              routes: {},
              version: 1,
            }),
          },
          settings: { pageBriefs: true },
        })
      )
  );

  it.effect("point to DESIGN.md while the project has one", () =>
    Effect.gen(function* () {
      const { repo } = yield* ProjectFixture;
      const fs = yield* FileSystem.FileSystem;
      yield* refreshed;
      const without = yield* textOf("home.page.md");
      assert.notInclude(without, "DESIGN.md");
      yield* fs.writeFileString(
        `${repo}/DESIGN.md`,
        "# Seeds\n\n## Overview\n\nQuiet, for gardeners.\n"
      );
      assert.deepStrictEqual((yield* refreshed).written, [
        "designs/home.page.md",
      ]);
      assert.include(
        yield* textOf("home.page.md"),
        "`DESIGN.md` says what the product chose that this page does not show"
      );
      yield* fs.remove(`${repo}/DESIGN.md`);
      yield* refreshed;
      assert.strictEqual(yield* textOf("home.page.md"), without);
    }).pipe(withBriefs)
  );

  it.effect("show the page's picture while PNGs are kept", () =>
    Effect.gen(function* () {
      yield* refreshed;
      const text = yield* textOf("home.page.md");
      assert.include(text, "](<home.page.png>)");
      assert.include(text, "npx ultrapaint inspect designs/home.page.png");
    }).pipe(withProject({ settings: { pageBriefs: true, pagePngs: true } }))
  );

  it.effect(
    "show no picture while PNGs are kept on this computer, where a clone has none (ADR 0017)",
    () =>
      Effect.gen(function* () {
        yield* refreshed;
        assert.notInclude(yield* textOf("home.page.md"), ".page.png");
      }).pipe(
        withProject({ settings: { localPagePngs: true, pageBriefs: true } })
      )
  );

  it.effect("say the picture's width alone where the page has no other", () =>
    Effect.gen(function* () {
      yield* refreshed;
      assert.include(
        yield* textOf("home.page.md"),
        "The picture above shows it 1440 px wide.\n"
      );
    }).pipe(withProject({ settings: { pageBriefs: true, pagePngs: true } }))
  );

  it.effect(
    "say the width and theme the picture shows, and where pictures of the others are",
    () =>
      Effect.gen(function* () {
        yield* refreshed;
        assert.include(
          yield* textOf("seeds.page.md"),
          "The picture above shows it 1440 px wide in the dark theme; `ultrapaint check`, below, writes pictures of the others beside the build's."
        );
      }).pipe(withSystem(SYSTEM, { pagePngs: true }))
  );

  it.effect(
    "say the dark ground in the picture of a page with no fill is the editor's (ADR 0011)",
    () =>
      Effect.gen(function* () {
        const { repo } = yield* ProjectFixture;
        const fs = yield* FileSystem.FileSystem;
        const PAPER = "the dark ground behind it is the editor's";
        yield* refreshed;
        assert.notInclude(yield* textOf("seeds.page.md"), PAPER);
        const { fill: _, ...unfilled } = TINTED.root;
        yield* fs.writeFileString(
          `${repo}/designs/seeds.page.json`,
          JSON.stringify({ ...TINTED, root: unfilled })
        );
        yield* refreshed;
        assert.include(yield* textOf("seeds.page.md"), PAPER);
        assert.notInclude(yield* textOf("home.page.md"), PAPER);
        // Filled at the width of its picture alone.
        yield* fs.writeFileString(
          `${repo}/designs/seeds.page.json`,
          JSON.stringify({
            ...TINTED,
            root: { ...unfilled, at: { lg: { fill: "#222222" } } },
          })
        );
        yield* refreshed;
        assert.notInclude(yield* textOf("seeds.page.md"), PAPER);
      }).pipe(withSystem(SYSTEM, { pagePngs: true }))
  );

  it.effect("say a page's states, and of a state whose it is", () =>
    Effect.gen(function* () {
      yield* project(
        Effect.flatMap(PagesService, (pages) =>
          pages.createState("home.page.json", "empty")
        )
      );
      yield* refreshed;
      assert.include(
        yield* textOf("home.page.md"),
        "- empty: `designs/home@empty.page.json`, its brief `designs/home@empty.page.md`"
      );
      assert.include(
        yield* textOf("home@empty.page.md"),
        "It is the empty state of `designs/home.page.json`"
      );
      assert.include(
        yield* textOf("home@empty.page.md"),
        "at an address that shows the screen in its empty state"
      );
    }).pipe(withBriefs)
  );

  it.effect("go with their page, and leave a file someone else wrote", () =>
    Effect.gen(function* () {
      const { repo } = yield* ProjectFixture;
      const fs = yield* FileSystem.FileSystem;
      const theirs = "# How the home page came to be\n";
      yield* fs.writeFileString(`${repo}/designs/home.page.md`, theirs);
      yield* fs.writeFileString(`${repo}/designs/gone.page.md`, theirs);
      assert.deepStrictEqual((yield* refreshed).written, [
        "designs/plans.page.md",
      ]);
      yield* project(
        Effect.flatMap(PagesService, (pages) =>
          pages.delete(["plans.page.json"])
        )
      );
      assert.deepStrictEqual((yield* refreshed).removed, [
        "designs/plans.page.md",
      ]);
      assert.strictEqual(yield* textOf("home.page.md"), theirs);
      assert.strictEqual(yield* textOf("gone.page.md"), theirs);
    }).pipe(withProject({ files: FILES, settings: { pageBriefs: true } }))
  );

  it.effect(
    "stay when the setting is turned off, until they are removed in one call, which takes no other file",
    () =>
      Effect.gen(function* () {
        const { repo, reopen } = yield* ProjectFixture;
        const fs = yield* FileSystem.FileSystem;
        const { client } = yield* TestEnv;
        yield* fs.writeFileString(`${repo}/designs/notes.page.md`, "# Mine\n");
        yield* refreshed;
        yield* reopen({ pageBriefs: undefined });
        assert.strictEqual((yield* client["pages.companions"]()).brief, 2);
        assert.deepStrictEqual(
          yield* client["pages.removeCompanions"]({ kind: "brief" }),
          { left: 0, removed: 2 }
        );
        assert.strictEqual((yield* client["pages.companions"]()).brief, 0);
        assert.isTrue(yield* fs.exists(`${repo}/designs/notes.page.md`));
        assert.isTrue(yield* fs.exists(`${repo}/designs/home.page.json`));
      }).pipe(inAProject({ files: FILES, settings: { pageBriefs: true } }))
  );

  it.effect("that could not be removed are counted in the answer", () =>
    Effect.gen(function* () {
      const { client } = yield* TestEnv;
      yield* refreshed;
      assert.deepStrictEqual(
        yield* whileReadOnly(
          "designs/locked",
          client["pages.removeCompanions"]({ kind: "brief" })
        ),
        { left: 1, removed: 2 }
      );
    }).pipe(inAProject({ files: LOCKED, settings: { pageBriefs: true } }))
  );

  it.effect(
    "are no part of the designs' history, as a file someone else wrote is",
    () =>
      Effect.gen(function* () {
        const { repo } = yield* ProjectFixture;
        const fs = yield* FileSystem.FileSystem;
        yield* refreshed;
        const saved = yield* project(
          Effect.flatMap(History, (history) => history.save("With briefs"))
        );
        yield* fs.remove(`${repo}/designs/home.page.md`);
        yield* fs.remove(`${repo}/designs/notes.page.md`);
        yield* project(
          Effect.flatMap(History, (history) => history.restore(saved.id))
        );
        assert.isFalse(yield* fs.exists(`${repo}/designs/home.page.md`));
        assert.strictEqual(yield* textOf("notes.page.md"), "# Mine\n");
      }).pipe(
        withProject({
          files: { "designs/notes.page.md": "# Mine\n" },
          settings: { pageBriefs: true },
        })
      )
  );

  it.effect("go with their page while design.tokens.json does not read", () =>
    Effect.gen(function* () {
      const { repo } = yield* ProjectFixture;
      const fs = yield* FileSystem.FileSystem;
      yield* refreshed;
      yield* fs.writeFileString(`${repo}/designs/design.tokens.json`, "{ <<<");
      yield* fs.remove(`${repo}/designs/seeds.page.json`);
      assert.deepStrictEqual(yield* refreshed, {
        removed: ["designs/seeds.page.md"],
        written: [],
      });
    }).pipe(withSystem(SYSTEM))
  );

  // real clock: the changes settle for a moment before the briefs are written.
  it.live("follow a value the design system is given that the code has", () =>
    Effect.gen(function* () {
      const { repo } = yield* ProjectFixture;
      const fs = yield* FileSystem.FileSystem;
      const saying = (words: string) =>
        waitFor(
          Effect.orElseSucceed(textOf("seeds.page.md"), () => ""),
          (text) => text.includes(words)
        );
      const file = `${repo}/designs/design.tokens.json`;
      const given = Effect.fnUntraced(function* (value: string) {
        const text = systemFiles(surfaceOf(value))[
          "designs/design.tokens.json"
        ];
        yield* fs.writeFileString(file, text);
        yield* project(
          Effect.flatMap(DesignFiles, (designs) => designs.report(file, text))
        );
      });
      yield* saying("- `color-surface`: no value");
      yield* given("#4d7c0f");
      yield* saying("- `color-surface`: `#4d7c0f`");
      // Drawn as the code has it from here on, whether the design system says so or not.
      yield* given("");
      yield* saying("- `color-surface`: no value");
      yield* given("#fafaf9");
      yield* saying("- `color-surface`: `#fafaf9`");
    }).pipe(withValueInCode)
  );

  // real clock: the changes settle for a moment before the briefs are written.
  it.live("follow the project: on opening it, and on a comment", () =>
    Effect.gen(function* () {
      const saying = (words: string) =>
        waitFor(
          Effect.orElseSucceed(textOf("home.page.md"), () => ""),
          (text) => text.includes(words)
        );
      yield* saying("## Outline");
      yield* comment("comment", "Too big?");
      yield* saying("Too big?");
    }).pipe(withBriefs)
  );
});
