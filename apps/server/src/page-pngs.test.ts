import { assert, describe } from "@effect/vitest";
import { APP_FROM } from "@ultrapaint/contracts/component-names";
import { emptyDesignSystem } from "@ultrapaint/contracts/design-system";
import { Context, Effect, FileSystem, Layer, Path, Ref, Stream } from "effect";
import { inspectPng } from "./inspect-command.ts";
import { readPngText, withPngText } from "./png-text.ts";
import { OpenProject, type ProjectServices } from "./project.ts";
import { ComponentService } from "./services/components.ts";
import { DesignSystemService } from "./services/design-system.ts";
import { DocumentService } from "./services/documents.ts";
import { EditorTools } from "./services/mcp/route.ts";
import { PagePngs } from "./services/page-pngs.ts";
import { PagesService } from "./services/pages.ts";
import { Screenshots } from "./services/screenshots.ts";
import { eachTest } from "./testing/each-test.ts";
import { nextEvent, TestEnv } from "./testing/harness.ts";
import {
  aPicturePage,
  aPicturePageWith,
  aServersBrowser,
} from "./testing/pictures.ts";
import {
  callTool,
  ProjectFixture,
  ProjectRpc,
  ProjectTest,
} from "./testing/project.ts";
import { slowIt as it } from "./testing/slow-it.ts";
import { waitFor } from "./testing/wait-for.ts";

/** A 1×1 PNG, as an editor would deliver it. */
const PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

/**
 * An editor open on the project, which draws every picture it is asked for: open once the
 * screenshots count it. Answers with the scale of each request it was asked so far.
 */
const anEditor = Effect.gen(function* () {
  const screenshots = yield* Screenshots;
  const asked = yield* Ref.make<(number | undefined)[]>([]);
  yield* screenshots.requests.pipe(
    Stream.runForEach((request) =>
      Effect.andThen(
        Ref.update(asked, (scales) => [...scales, request.scale]),
        screenshots.deliver({
          dataUrl: `data:image/png;base64,${PNG}`,
          requestId: request.requestId,
        })
      )
    ),
    Effect.forkScoped
  );
  yield* Stream.runHead(Stream.filter(screenshots.editors, (n) => n > 0));
  return asked;
});

/** `anEditor` open on the test's project from its start, and what it was asked. */
class PngsAsked extends Context.Service<
  PngsAsked,
  Effect.Success<typeof anEditor>
>()("ultrapaint/server/PngsAsked") {
  static readonly layer = Layer.effect(PngsAsked, anEditor);
}

/** A component of the application's, with a title. */
const PLAN_CARD = {
  name: "PlanCard",
  origin: "app",
  properties: [],
  slots: [],
  tree: {
    children: [{ id: "title", role: "heading", text: "Monthly", type: "text" }],
    id: "card",
    type: "column",
  },
  version: 1,
};

/** A page that places it. */
const PLANS = {
  root: {
    children: [
      {
        component: "PlanCard",
        from: APP_FROM,
        id: "monthly",
        type: "instance",
      },
    ],
    id: "plans",
    type: "page",
  },
  version: 1,
};

const project = <A, E>(effect: Effect.Effect<A, E, ProjectServices>) =>
  Effect.flatMap(OpenProject, (manager) => manager.use(effect));

const refresh = project(Effect.flatMap(PagePngs, (p) => p.refresh));

describe("page PNGs", () => {
  it.effect("are not drawn while the setting is off, whoever can draw", () =>
    Effect.gen(function* () {
      yield* anEditor;
      const pass = yield* project(Effect.flatMap(PagePngs, (p) => p.refresh));
      assert.deepStrictEqual(pass, { drawn: [], removed: [], stale: [] });
    }).pipe(Effect.provide(ProjectTest()), Effect.scoped)
  );

  it.effect(
    "draw every page beside its file, again only when it changes, and go with the page",
    () =>
      Effect.gen(function* () {
        const { repo } = yield* ProjectFixture;
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const designs = path.join(repo, "designs");
        const keyOf = (file: string) =>
          Effect.map(fs.readFile(path.join(designs, file)), (bytes) =>
            readPngText(bytes, "ultrapaint")
          );
        // A PNG someone else put here: it carries no key of ours, so it is never removed.
        yield* fs.writeFile(
          path.join(designs, "logo.page.png"),
          new Uint8Array(Buffer.from(PNG, "base64"))
        );
        const asked = yield* anEditor;

        const first = yield* refresh;
        assert.deepStrictEqual(first.drawn, ["designs/home.page.png"]);
        const key = yield* keyOf("home.page.png");
        assert.isNotNull(key);

        // A page added is drawn; the one that did not change is not drawn again.
        const other = yield* project(
          Effect.flatMap(PagesService, (p) =>
            p.create("", { name: "Other" }, "blank")
          )
        );
        const second = yield* refresh;
        assert.deepStrictEqual(second.drawn, ["designs/other.page.png"]);
        assert.strictEqual(yield* keyOf("home.page.png"), key);
        // At the page's own pixels, as before exporting was at 2× (ADR 0008).
        assert.deepStrictEqual(yield* Ref.get(asked), [undefined, undefined]);

        // The page changes: it is drawn again, with another key.
        yield* project(
          Effect.flatMap(DocumentService, (d) =>
            d.apply({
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
        const third = yield* refresh;
        assert.deepStrictEqual(third.drawn, ["designs/home.page.png"]);
        assert.notStrictEqual(yield* keyOf("home.page.png"), key);

        // The page goes: its PNG goes with it, and the one we did not write stays.
        yield* project(
          Effect.flatMap(PagesService, (p) => p.delete([other.id]))
        );
        const fourth = yield* refresh;
        assert.deepStrictEqual(fourth.removed, ["designs/other.page.png"]);
        assert.isTrue(yield* fs.exists(path.join(designs, "logo.page.png")));
      }).pipe(
        Effect.provide(ProjectTest({ settings: { pagePngs: true } })),
        Effect.scoped
      )
  );

  it.effect("leave a file someone else put where a page's PNG goes", () =>
    Effect.gen(function* () {
      const { repo } = yield* ProjectFixture;
      const fs = yield* FileSystem.FileSystem;
      const theirs = new Uint8Array(Buffer.from(PNG, "base64"));
      yield* fs.writeFile(`${repo}/designs/home.page.png`, theirs);
      yield* anEditor;
      assert.deepStrictEqual(
        yield* project(Effect.flatMap(PagePngs, (p) => p.refresh)),
        { drawn: [], removed: [], stale: [] }
      );
      assert.deepStrictEqual(
        Buffer.from(yield* fs.readFile(`${repo}/designs/home.page.png`)),
        Buffer.from(theirs)
      );
    }).pipe(
      Effect.provide(ProjectTest({ settings: { pagePngs: true } })),
      Effect.scoped
    )
  );

  /** An editor that draws every picture asked, and keeps the theme each was asked in. */
  const anEditorKeepingThemes = Effect.gen(function* () {
    const screenshots = yield* Screenshots;
    const themes = yield* Ref.make<(string | undefined)[]>([]);
    yield* screenshots.requests.pipe(
      Stream.runForEach((request) =>
        Effect.andThen(
          Ref.update(themes, (all) => [...all, request.theme]),
          screenshots.deliver({
            dataUrl: `data:image/png;base64,${PNG}`,
            requestId: request.requestId,
          })
        )
      ),
      Effect.forkScoped
    );
    yield* Stream.runHead(Stream.filter(screenshots.editors, (n) => n > 0));
    return themes;
  });
  const refreshed = project(Effect.flatMap(PagePngs, (p) => p.refresh));
  const homeIn = (theme: string) =>
    project(
      Effect.flatMap(PagesService, (p) =>
        p.arrangeFrames("", [{ path: "home.page.json", size: { theme } }])
      )
    );

  it.effect("draw a page in its own theme (ADR 0011)", () =>
    Effect.gen(function* () {
      const themes = yield* anEditorKeepingThemes;
      yield* homeIn("dark");
      yield* refreshed;
      assert.deepStrictEqual(yield* Ref.get(themes), ["dark"]);
    }).pipe(
      Effect.provide(ProjectTest({ settings: { pagePngs: true } })),
      Effect.scoped
    )
  );

  it.effect("draw a page again when its theme changes", () =>
    Effect.gen(function* () {
      yield* anEditorKeepingThemes;
      yield* refreshed;
      yield* homeIn("dark");
      assert.deepStrictEqual((yield* refreshed).drawn, [
        "designs/home.page.png",
      ]);
    }).pipe(
      Effect.provide(ProjectTest({ settings: { pagePngs: true } })),
      Effect.scoped
    )
  );

  /** Home with one title, the page's fill and the title's colour where they are given. */
  const titled = ({
    color,
    fill,
  }: {
    readonly color?: string;
    readonly fill?: string;
  }) => ({
    root: {
      children: [
        {
          ...(color !== undefined && { color }),
          id: "title",
          role: "heading",
          text: "Moorings",
          type: "text",
        },
      ],
      ...(fill !== undefined && { fill }),
      id: "home",
      type: "page",
    },
    version: 1,
  });

  /**
   * Home in a design system of these themes, and a PNG of it beside it that carries `key`, the
   * one version 1.0.0 gave it, when a page naming no theme was drawn in light: what the next pass
   * draws. A new `DRAWING` draws every PNG again, and these keys with them.
   */
  const drawnOver = Effect.fnUntraced(function* (
    key: string,
    themes: readonly string[],
    named: { readonly canvas?: string; readonly page?: string } = {},
    page?: { readonly color?: string; readonly fill?: string }
  ) {
    const { repo } = yield* ProjectFixture;
    const fs = yield* FileSystem.FileSystem;
    if (page) {
      yield* fs.writeFileString(
        `${repo}/designs/home.page.json`,
        JSON.stringify(titled(page))
      );
    }
    yield* project(
      Effect.flatMap(DesignSystemService, (d) =>
        d.write({ ...emptyDesignSystem(), themes: [...themes] })
      )
    );
    if (named.page !== undefined) {
      yield* homeIn(named.page);
    }
    if (named.canvas !== undefined) {
      yield* fs.writeFileString(
        `${repo}/designs/canvas.json`,
        JSON.stringify({
          defaults: { theme: named.canvas },
          frames: {},
          version: 1,
        })
      );
    }
    yield* fs.writeFile(
      `${repo}/designs/home.page.png`,
      withPngText(Buffer.from(PNG, "base64"), "ultrapaint", key)
    );
    yield* anEditorKeepingThemes;
    return (yield* refreshed).drawn;
  });

  for (const { drawn, key, named, page, themes, what } of [
    {
      drawn: true,
      key: "16a5cba21c38b8c1",
      themes: ["dark", "light"],
      what: "again when it was drawn in light, and its default is dark",
    },
    {
      drawn: true,
      key: "54071896b7e17fd0",
      themes: ["dark"],
      what: "again when it was drawn in the default look's light colours, and its one theme is dark",
    },
    {
      drawn: true,
      key: "e6833ca022c83baa",
      themes: ["night", "light"],
      what: "again when it was drawn in light, and its default has another name",
    },
    {
      drawn: false,
      key: "b030a16c2f72c098",
      themes: ["light", "dark"],
      what: "no more when its default is light",
    },
    {
      drawn: false,
      key: "fcee29f090052f70",
      themes: [],
      what: "no more when its design system names no theme",
    },
    {
      drawn: false,
      key: "3a90434e7f886b1e",
      themes: ["day", "night"],
      what: "no more when no theme is light, so it was drawn in the default",
    },
    {
      drawn: true,
      key: "dc8daf224efbd534",
      named: { page: "dark" },
      themes: ["dark", "light"],
      what: "again when it is set to a dark theme and has no fill: it lies on dark paper",
    },
    {
      drawn: true,
      key: "d2b4c9c3980b8273",
      named: { canvas: "dark" },
      themes: ["dark", "light"],
      what: "again when its canvas is set to a dark theme and it has no fill",
    },
    {
      drawn: true,
      key: "cd38ba414100b864",
      named: { page: "dark" },
      page: { color: "#fafafa" },
      themes: ["light", "dark"],
      what: "again for its paper alone, its text naming its colour",
    },
    {
      drawn: true,
      key: "401fd39e7de30c72",
      named: { page: "dark" },
      page: { fill: "#101820" },
      themes: ["light", "dark"],
      what: "again when a text on its dark fill names no colour, which was drawn in light's",
    },
    {
      drawn: false,
      key: "8cbc92b19c9051a4",
      named: { page: "dark" },
      page: { color: "#fafafa", fill: "#101820" },
      themes: ["light", "dark"],
      what: "no more when it has a fill and its text a colour, in a dark theme",
    },
    {
      drawn: false,
      key: "46b086a37973a990",
      named: { page: "light" },
      page: {},
      themes: ["light", "dark"],
      what: "no more when it is set to `light`, with no fill and no colour of its text's",
    },
  ]) {
    it.effect(`draw a page of the version before ${what} (ADR 0011)`, () =>
      Effect.gen(function* () {
        assert.deepStrictEqual(
          yield* drawnOver(key, themes, named, page),
          drawn ? ["designs/home.page.png"] : []
        );
        // Once: the next pass finds it as it is.
        assert.deepStrictEqual((yield* refreshed).drawn, []);
      }).pipe(
        Effect.provide(ProjectTest({ settings: { pagePngs: true } })),
        Effect.scoped
      )
    );
  }

  it.effect(
    "read neither a page nor its PNG again while neither was written",
    () => {
      const read: string[] = [];
      const noting = (fs: FileSystem.FileSystem): FileSystem.FileSystem => ({
        ...fs,
        readFile: (file) =>
          Effect.suspend(() => {
            read.push(file);
            return fs.readFile(file);
          }),
        readFileString: (file, encoding) =>
          Effect.suspend(() => {
            read.push(file);
            return fs.readFileString(file, encoding);
          }),
      });
      return Effect.gen(function* () {
        const path = yield* Path.Path;
        /** The page's file and its PNG, where they were read since this was last asked. */
        const readSince = () =>
          read
            .splice(0)
            .map((file) => path.basename(file))
            .filter((name) => name.startsWith("home.page."));
        yield* anEditor;
        const first = yield* refresh;
        assert.deepStrictEqual(first.drawn, ["designs/home.page.png"]);
        // The PNG just written is read once, for the key it carries.
        yield* refresh;
        readSince();
        const third = yield* refresh;
        assert.deepStrictEqual(third, { drawn: [], removed: [], stale: [] });
        assert.deepStrictEqual(readSince(), []);
      }).pipe(
        Effect.provide(
          ProjectTest({ fileSystem: noting, settings: { pagePngs: true } })
        ),
        Effect.scoped
      );
    }
  );

  it.effect(
    "are drawn by the server's browser with no editor open, and again when a page changes",
    () =>
      Effect.gen(function* () {
        const served = yield* aPicturePage;
        const first = yield* refreshed;
        assert.deepStrictEqual(first.drawn, ["designs/home.page.png"]);
        // An outside agent changes the page.
        yield* project(
          Effect.flatMap(DocumentService, (d) =>
            d.apply({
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
        const second = yield* refreshed;
        assert.deepStrictEqual(second.drawn, ["designs/home.page.png"]);
        assert.deepStrictEqual(second.stale, []);
        assert.lengthOf(served, 2);
      }).pipe(
        Effect.provide(
          ProjectTest({
            pictureBrowser: aServersBrowser,
            settings: { pagePngs: true },
          })
        ),
        Effect.scoped
      )
  );

  /** The picture page saying where the page and its heading are. */
  const sayingLayers = aPicturePageWith(({ height, width }) => ({
    height,
    layers: [
      {
        box: { height, width, x: 0, y: 0 },
        id: "root",
        size: { height, width },
      },
      {
        box: { height: 40, width: 200, x: 16, y: 16 },
        id: "heading",
        size: { height: 40, width: 200 },
      },
    ],
    width,
  }));
  const withPngs = ProjectTest({
    files: {
      "designs/components/PlanCard.component.json": JSON.stringify(PLAN_CARD),
      "designs/plans.page.json": JSON.stringify(PLANS),
    },
    pictureBrowser: aServersBrowser,
    settings: { pagePngs: true },
  });

  it.effect(
    "carry where their layers are, which `ultrapaint inspect` answers from the file alone (ADR 0009)",
    () =>
      Effect.gen(function* () {
        yield* sayingLayers;
        yield* refresh;
        const { repo } = yield* ProjectFixture;
        const said = yield* inspectPng(
          `${repo}/designs/home.page.png`,
          "20,20"
        );
        assert.include(said, "- heading Hello, heading 1, 200×40");
      }).pipe(Effect.provide(withPngs), Effect.scoped)
  );

  it.effect("stay the pictures they were, with nothing else written", () =>
    Effect.gen(function* () {
      yield* sayingLayers;
      yield* refresh;
      const fs = yield* FileSystem.FileSystem;
      const { repo } = yield* ProjectFixture;
      const bytes = yield* fs.readFile(`${repo}/designs/home.page.png`);
      const plain = Buffer.from(PNG, "base64");
      // The header first and the picture's data after, untouched: what a viewer reads.
      assert.deepStrictEqual(
        Buffer.from(bytes.subarray(0, 33)),
        plain.subarray(0, 33)
      );
      assert.isTrue(Buffer.from(bytes).includes(plain.subarray(33)));
      assert.deepStrictEqual(
        (yield* fs.readDirectory(`${repo}/designs`))
          .filter((file) => file.startsWith("home."))
          .sort(),
        ["home.page.json", "home.page.png"]
      );
    }).pipe(Effect.provide(withPngs), Effect.scoped)
  );

  it.effect(
    "are drawn again when a component the page draws changes, and only those pages'",
    () =>
      Effect.gen(function* () {
        yield* sayingLayers;
        yield* refresh;
        yield* callTool(EditorTools, "apply_operations", {
          ops: [{ id: "title", op: "update", set: { text: "Yearly" } }],
          route: "component:PlanCard",
        });
        assert.deepStrictEqual((yield* refresh).drawn, [
          "designs/plans.page.png",
        ]);
      }).pipe(Effect.provide(withPngs), Effect.scoped)
  );

  it.effect("are not drawn again for a component's behaviour note", () =>
    Effect.gen(function* () {
      yield* sayingLayers;
      yield* refresh;
      yield* project(
        Effect.flatMap(ComponentService, (components) =>
          components.change("PlanCard", {
            op: "addNote",
            text: "Opens the plan",
          })
        )
      );
      assert.deepStrictEqual((yield* refresh).drawn, []);
    }).pipe(Effect.provide(withPngs), Effect.scoped)
  );
});

/** A design system whose one font is the face Brand, from the repository's `fonts.css`. */
const IN_BRAND = JSON.stringify({
  ...emptyDesignSystem(),
  typography: {
    ...emptyDesignSystem().typography,
    fonts: [
      { name: "font-brand", source: "fonts.css", value: "Brand, sans-serif" },
    ],
  },
});

/** One rule of a stylesheet's for the face Brand, from a file beside it. */
const weightOf = (weight: number, file: string) =>
  `@font-face { font-family: Brand; font-weight: ${weight}; src: url("${file}"); }\n`;

const REGULAR = weightOf(400, "Brand.woff2");
const BOLD = weightOf(700, "Brand-Bold.woff2");

describe("page PNGs of a design whose face comes and goes (ADR 0013)", () => {
  eachTest(
    ProjectRpc({
      files: {
        "designs/design-system.json": JSON.stringify({
          ...emptyDesignSystem(),
          typography: {
            ...emptyDesignSystem().typography,
            fonts: [
              {
                name: "font-brand",
                source: "Brand.woff2",
                value: "Brand, sans-serif",
              },
              { name: "font-serif", value: "Lora, serif" },
            ],
          },
        }),
      },
      settings: { pagePngs: true },
    }),
    { realClock: "the folder the face comes from is watched for real" }
  )("the face's file", (test) => {
    test.effect(
      "drawn in a fallback are drawn again once it is had, and kept once it is gone",
      () =>
        Effect.gen(function* () {
          const asked = yield* anEditor;
          const drawings = (n: number) =>
            waitFor(Ref.get(asked), (scales) => scales.length === n);
          const { client } = yield* TestEnv;
          const fs = yield* FileSystem.FileSystem;
          const { repo } = yield* ProjectFixture;
          const file = `${repo}/Brand.woff2`;
          yield* drawings(1);
          yield* fs.writeFileString(file, "wOF2-face");
          yield* drawings(2);
          yield* nextEvent(client["events.designSystem"](), fs.remove(file));
          assert.deepStrictEqual((yield* refresh).drawn, []);
          assert.lengthOf(yield* Ref.get(asked), 2);
        })
    );
  });

  eachTest(
    ProjectRpc({
      files: {
        "Brand.woff2": "wOF2-face",
        "designs/design-system.json": IN_BRAND,
        "fonts.css": REGULAR + BOLD,
      },
      settings: { pagePngs: true },
    }),
    { realClock: "the folder the weight comes from is watched for real" }
  )("one weight's file", (test) => {
    test.effect(
      "drawn without it are drawn again once it is had, and kept once it is gone",
      () =>
        Effect.gen(function* () {
          const asked = yield* anEditor;
          const drawings = (n: number) =>
            waitFor(Ref.get(asked), (scales) => scales.length === n);
          const { client } = yield* TestEnv;
          const fs = yield* FileSystem.FileSystem;
          const { repo } = yield* ProjectFixture;
          const file = `${repo}/Brand-Bold.woff2`;
          yield* drawings(1);
          yield* fs.writeFileString(file, "wOF2-face");
          yield* drawings(2);
          yield* nextEvent(client["events.designSystem"](), fs.remove(file));
          assert.deepStrictEqual((yield* refresh).drawn, []);
          assert.lengthOf(yield* Ref.get(asked), 2);
        })
    );
  });
});

describe("page PNGs of a design whose stylesheet gains a weight (ADR 0013)", () => {
  /** Whether the pages' PNGs are drawn again once `change` reaches the design system. */
  const drawnAfter = <E, R>(change: Effect.Effect<void, E, R>) =>
    Effect.gen(function* () {
      const { client } = yield* TestEnv;
      const asked = yield* PngsAsked;
      const before = (yield* Ref.get(asked)).length;
      yield* nextEvent(client["events.designSystem"](), change);
      // Whichever pass draws it, this one or the one that follows the change, the editor is asked.
      yield* refresh;
      return (yield* Ref.get(asked)).length > before;
    });

  const inTheRepository = Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const { repo } = yield* ProjectFixture;
    const page = `${repo}/designs/home.page.png`;
    return {
      add: (file: string) => fs.writeFileString(`${repo}/${file}`, "wOF2-face"),
      css: (text: string) => fs.writeFileString(`${repo}/fonts.css`, text),
      page: fs.readFile(page),
      putPage: (bytes: Uint8Array) => fs.writeFile(page, bytes),
      remove: (file: string) => fs.remove(`${repo}/${file}`),
    };
  });

  eachTest(
    PngsAsked.layer.pipe(
      Layer.provideMerge(
        ProjectRpc({
          files: {
            "Brand.woff2": "wOF2-face",
            "designs/design-system.json": IN_BRAND,
            "fonts.css": REGULAR,
          },
          settings: { pagePngs: true },
        })
      )
    ),
    { realClock: "the folder the weights come from is watched for real" }
  )((test) => {
    test.effect("are drawn again after a rule whose file is there", () =>
      Effect.gen(function* () {
        const { add, css } = yield* inTheRepository;
        yield* refresh;
        yield* add("Brand-Bold.woff2");
        assert.isTrue(yield* drawnAfter(css(REGULAR + BOLD)));
        assert.deepStrictEqual((yield* refresh).drawn, []);
      })
    );

    test.effect("are drawn again after a rule is taken away", () =>
      Effect.gen(function* () {
        const { add, css } = yield* inTheRepository;
        yield* add("Brand-Bold.woff2");
        yield* drawnAfter(css(REGULAR + BOLD));
        assert.isTrue(yield* drawnAfter(css(REGULAR)));
      })
    );

    test.effect(
      "are kept after a rule whose file is not there yet, and drawn again once it is",
      () =>
        Effect.gen(function* () {
          const { add, css } = yield* inTheRepository;
          yield* refresh;
          assert.isFalse(yield* drawnAfter(css(REGULAR + BOLD)));
          assert.isTrue(yield* drawnAfter(add("Brand-Bold.woff2")));
          assert.deepStrictEqual((yield* refresh).drawn, []);
        })
    );

    test.effect(
      "are drawn again for a weight had while another's file is still missing",
      () =>
        Effect.gen(function* () {
          const { add, css } = yield* inTheRepository;
          yield* refresh;
          const light = weightOf(300, "Brand-Light.woff2");
          assert.isFalse(yield* drawnAfter(css(REGULAR + BOLD + light)));
          assert.isTrue(yield* drawnAfter(add("Brand-Bold.woff2")));
          assert.isTrue(yield* drawnAfter(add("Brand-Light.woff2")));
        })
    );

    test.effect("are kept when a formatter lays the stylesheet out anew", () =>
      Effect.gen(function* () {
        const { css } = yield* inTheRepository;
        yield* refresh;
        const laidOut = REGULAR.replaceAll("; ", ";\n  ").replace(
          "{ ",
          "{\n  "
        );
        assert.notStrictEqual(laidOut, REGULAR);
        // A rule with no file yet, which keeps them too, says when the stylesheet was read.
        assert.isFalse(yield* drawnAfter(css(laidOut + BOLD)));
      })
    );

    test.effect(
      "are kept in a clone without the font files, whatever its stylesheet has",
      () =>
        Effect.gen(function* () {
          const { css, page, remove } = yield* inTheRepository;
          yield* refresh;
          const drawn = yield* page;
          assert.isFalse(yield* drawnAfter(remove("Brand.woff2")));
          assert.isFalse(yield* drawnAfter(css(BOLD + REGULAR)));
          assert.isFalse(yield* drawnAfter(remove("fonts.css")));
          assert.deepStrictEqual(yield* page, drawn);
        })
    );

    test.effect(
      "are kept in a clone without one weight's file, whose rule was edited",
      () =>
        Effect.gen(function* () {
          const { add, css, remove } = yield* inTheRepository;
          yield* add("Brand-Bold.woff2");
          yield* drawnAfter(css(REGULAR + BOLD));
          assert.isFalse(yield* drawnAfter(remove("Brand-Bold.woff2")));
          const edited = BOLD.replace(" }", " font-display: swap; }");
          assert.isFalse(yield* drawnAfter(css(REGULAR + edited)));
        })
    );

    test.effect(
      "say themselves which weights they were drawn in: one put back is drawn again",
      () =>
        Effect.gen(function* () {
          const { add, css, page, putPage } = yield* inTheRepository;
          yield* refresh;
          const inOneWeight = yield* page;
          yield* add("Brand-Bold.woff2");
          assert.isTrue(yield* drawnAfter(css(REGULAR + BOLD)));
          const asked = yield* PngsAsked;
          const before = (yield* Ref.get(asked)).length;
          yield* putPage(inOneWeight);
          yield* refresh;
          assert.isAbove((yield* Ref.get(asked)).length, before);
        })
    );

    test.effect(
      "of a version that did not say the weights are kept, and drawn again after a rule",
      () =>
        Effect.gen(function* () {
          const { add, css, page, putPage } = yield* inTheRepository;
          yield* refresh;
          const key = readPngText(yield* page, "ultrapaint");
          assert.isNotNull(key);
          const before = withPngText(
            Buffer.from(PNG, "base64"),
            "ultrapaint",
            key ?? ""
          );
          yield* putPage(before);
          assert.deepStrictEqual((yield* refresh).drawn, []);
          assert.deepStrictEqual(yield* page, new Uint8Array(before));
          yield* add("Brand-Bold.woff2");
          assert.isTrue(yield* drawnAfter(css(REGULAR + BOLD)));
        })
    );
  });
});
