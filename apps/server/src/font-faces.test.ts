import { NodeHttpServer } from "@effect/platform-node";
import { assert, describe } from "@effect/vitest";
import {
  type DesignSystem,
  type DesignSystemState,
  emptyDesignSystem,
  type FontFamily,
} from "@ultrapaint/contracts/design-system";
import {
  fontAddress,
  ruleAddress,
  ruleIdOf,
  rulesDeclaring,
} from "@ultrapaint/contracts/font-source";
import { REPOSITORY_CODE } from "@ultrapaint/contracts/sources";
import { Effect, FileSystem, Layer, Option, Path, type Scope } from "effect";
import { HttpRouter } from "effect/http";
import { FontRoute } from "./asset-route.ts";
import type { OpenProject } from "./project.ts";
import { eachTest } from "./testing/each-test.ts";
import { nextEvent, TestEnv } from "./testing/harness.ts";
import {
  inAProject,
  ProjectFixture,
  ProjectRpc,
  type ProjectTestOptions,
} from "./testing/project.ts";
import { slowIt as it } from "./testing/slow-it.ts";

/** A package of faces as fontsource publishes one: a stylesheet and the files it names. */
const FIGTREE = "node_modules/@fontsource-variable/figtree";
const FIGTREE_CSS = `/* figtree-latin-wght-normal */
@font-face {
  font-family: 'Figtree Variable';
  font-style: normal;
  font-display: swap;
  font-weight: 300 900;
  src: url(./files/figtree-latin-wght-normal.woff2) format('woff2-variations');
  unicode-range: U+0000-00FF;
}
body { color: red; }
`;

const WOFF2 = "wOF2-face";
const CSS_TYPE_RE = /^text\/css/;

const packageFiles = {
  [`${FIGTREE}/package.json`]: JSON.stringify({
    exports: { ".": { default: "./index.css" } },
    main: "index.css",
    name: "@fontsource-variable/figtree",
  }),
  [`${FIGTREE}/index.css`]: FIGTREE_CSS,
  [`${FIGTREE}/files/figtree-latin-wght-normal.woff2`]: WOFF2,
  [`${FIGTREE}/files/notes.txt`]: "not a face",
};

const withFonts = (fonts: FontFamily[]): string => {
  const empty = emptyDesignSystem();
  const system: DesignSystem = {
    ...empty,
    typography: { ...empty.typography, fonts },
  };
  return JSON.stringify(system, null, 2);
};

/** A test on a project of its own, asked as the editor asks (docs/TESTING.md rules 1 and 3). */
const inProject = <A, E>(
  name: string,
  body: () => Effect.Effect<
    A,
    E,
    Layer.Success<ReturnType<typeof ProjectRpc>> | Scope.Scope
  >,
  options: ProjectTestOptions = {}
) => it.effect(name, () => inAProject(options)(body()));

/** What the font route answers the editor's address with: its status, type and body. */
const served = Effect.gen(function* () {
  const context = yield* Effect.context<OpenProject>();
  const { dispose, handler } = HttpRouter.toWebHandler(
    FontRoute.pipe(
      Layer.provide(Layer.succeedContext(context)),
      Layer.provideMerge(NodeHttpServer.layerHttpServices)
    ),
    { disableLogger: true }
  );
  yield* Effect.addFinalizer(() => Effect.promise(dispose));
  return (address: string) =>
    Effect.promise(async () => {
      const response = await handler(new Request(`http://127.0.0.1${address}`));
      return {
        body: await response.text(),
        policy: response.headers.get("content-security-policy"),
        status: response.status,
        type: response.headers.get("content-type"),
      };
    });
});

describe("a design system's faces, served to the editor (ADR 0013)", () => {
  inProject(
    "a package's stylesheet: its @font-face rules, their files asked of the route",
    () =>
      Effect.gen(function* () {
        const ask = yield* served;
        const sheet = yield* ask(fontAddress("@fontsource-variable/figtree"));
        assert.strictEqual(sheet.status, 200);
        assert.match(sheet.type ?? "", CSS_TYPE_RE);
        assert.include(sheet.body, "font-family: 'Figtree Variable'");
        assert.include(
          sheet.body,
          `url("${fontAddress(
            "@fontsource-variable/figtree",
            "files/figtree-latin-wght-normal.woff2"
          )}") format('woff2-variations')`
        );
        // Only the faces: none of the stylesheet's other rules reaches the editor's page.
        assert.notInclude(sheet.body, "color: red");
        assert.include(sheet.policy ?? "", "sandbox");

        const face = yield* ask(
          fontAddress(
            "@fontsource-variable/figtree",
            "files/figtree-latin-wght-normal.woff2"
          )
        );
        assert.strictEqual(face.status, 200);
        assert.strictEqual(face.type, "font/woff2");
        assert.strictEqual(face.body, WOFF2);
      }),
    { files: packageFiles }
  );

  inProject(
    "a file of the repository: the face, or a stylesheet's faces with their files",
    () =>
      Effect.gen(function* () {
        const ask = yield* served;
        const face = yield* ask(fontAddress("fonts/Brand.woff2"));
        assert.strictEqual(face.status, 200);
        assert.strictEqual(face.type, "font/woff2");
        assert.strictEqual(face.body, WOFF2);

        const sheet = yield* ask(fontAddress("styles/fonts.css"));
        assert.strictEqual(sheet.status, 200);
        assert.include(
          sheet.body,
          `url("${ruleAddress("fonts/Brand.woff2", ruleIdOf(sheet.body) ?? "")}") format("woff2")`
        );
        assert.notInclude(sheet.body, "margin");
      }),
    {
      files: {
        "fonts/Brand.woff2": WOFF2,
        "styles/fonts.css":
          '@font-face { font-family: "Brand"; src: url("../fonts/Brand.woff2") format("woff2"); }\nbody { margin: 0 }\n',
      },
    }
  );

  inProject(
    "nothing outside the project, the package, or a face's own kind",
    () =>
      Effect.gen(function* () {
        const { repo } = yield* TestEnv;
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const outside = path.join(path.dirname(repo), "outside.woff2");
        yield* fs.writeFileString(outside, WOFF2);
        yield* Effect.addFinalizer(() => Effect.ignore(fs.remove(outside)));
        yield* fs.symlink(outside, path.join(repo, "fonts/Linked.woff2"));

        const ask = yield* served;
        const refused = [
          fontAddress("../outside.woff2"),
          fontAddress("fonts/Linked.woff2"),
          // Out of the package to a face beside the project, and to one inside the project.
          fontAddress(
            "@fontsource-variable/figtree",
            "../../../../outside.woff2"
          ),
          fontAddress(
            "@fontsource-variable/figtree",
            "../../../fonts/Inside.woff2"
          ),
          fontAddress("@fontsource-variable/figtree", "files/notes.txt"),
          fontAddress("@fontsource-variable/figtree", "package.json"),
          fontAddress("designs/package.json"),
          fontAddress("@fontsource/absent"),
          fontAddress("https://fonts.googleapis.com/css2?family=Inter"),
        ];
        for (const address of refused) {
          assert.strictEqual(
            (yield* ask(address)).status,
            404,
            `${address} is not served`
          );
        }
      }),
    { files: { ...packageFiles, "fonts/Inside.woff2": WOFF2 } }
  );
});

describe("a face that cannot be loaded is a problem of the design system (ADR 0013)", () => {
  inProject(
    "naming the face, its source and why; a system face or a loaded one is none",
    () =>
      Effect.gen(function* () {
        const { client } = yield* TestEnv;
        const state = yield* client["designSystem.get"]();
        assert.deepStrictEqual(state.faces, [
          {
            face: "Inter",
            font: "font-body",
            reason: "not-installed",
            source: "@fontsource/inter",
          },
          {
            face: "Brand",
            font: "font-brand",
            reason: "missing-file",
            source: "fonts/Brand.woff2",
          },
          { face: "Lora", font: "font-serif", reason: "no-source" },
          {
            face: "Mystery",
            font: "font-mystery",
            reason: "unknown-source",
            source: "Adobe Fonts",
          },
          {
            face: "Inter Variable",
            font: "font-ui",
            reason: "not-in-source",
            source: "@fontsource-variable/figtree",
          },
          {
            face: "Lora Display",
            font: "font-title",
            reason: "not-in-source",
            source: "https://fonts.googleapis.com/css2?family=Fraunces",
          },
          {
            face: "Other",
            font: "font-other",
            reason: "not-in-source",
            source: "styles/fonts.css",
          },
        ]);
      }),
    {
      files: {
        ...packageFiles,
        "designs/design-system.json": withFonts([
          {
            name: "font-sans",
            source: "@fontsource-variable/figtree",
            value: "'Figtree Variable', system-ui, sans-serif",
          },
          {
            name: "font-display",
            source: "https://fonts.googleapis.com/css2?family=Fraunces",
            value: "Fraunces, serif",
          },
          {
            name: "font-body",
            source: "@fontsource/inter",
            value: "Inter, sans-serif",
          },
          {
            name: "font-brand",
            source: "fonts/Brand.woff2",
            value: '"Brand", sans-serif',
          },
          { name: "font-serif", value: "Lora, Georgia, serif" },
          {
            name: "font-mystery",
            source: "Adobe Fonts",
            value: "Mystery",
          },
          { name: "font-mono", value: "ui-monospace, monospace" },
          // Had, but declaring other faces than the one the font names.
          {
            name: "font-ui",
            source: "@fontsource-variable/figtree",
            value: "'Inter Variable', sans-serif",
          },
          {
            name: "font-title",
            source: "https://fonts.googleapis.com/css2?family=Fraunces",
            value: "'Lora Display', serif",
          },
          {
            name: "font-other",
            source: "styles/fonts.css",
            value: "Other, sans-serif",
          },
          {
            name: "font-house",
            source: "styles/fonts.css",
            value: "House, sans-serif",
          },
        ]),
        "fonts/House.woff2": WOFF2,
        "styles/fonts.css":
          '@font-face { font-family: House; src: url("../fonts/House.woff2"); }\n',
      },
    }
  );

  inProject(
    "none when every face loads",
    () =>
      Effect.gen(function* () {
        const { client } = yield* TestEnv;
        const state = yield* client["designSystem.get"]();
        assert.isUndefined(state.faces);
      }),
    {
      files: {
        ...packageFiles,
        "designs/design-system.json": withFonts([
          {
            name: "font-sans",
            source: "@fontsource-variable/figtree",
            value: "'Figtree Variable', system-ui, sans-serif",
          },
        ]),
      },
    }
  );
});

/** The design system whose one font has its face from the Figtree package. */
const FIGTREE_FONT: FontFamily = {
  name: "font-sans",
  source: "@fontsource-variable/figtree",
  value: "'Figtree Variable', system-ui, sans-serif",
};
const NOT_INSTALLED = {
  face: "Figtree Variable",
  font: "font-sans",
  reason: "not-installed",
  source: "@fontsource-variable/figtree",
} as const;

/** The design system's font whose face is a stylesheet's of the repository. */
const HOUSE_FONT: FontFamily = {
  name: "font-house",
  source: "styles/fonts.css",
  value: "House, sans-serif",
};
const WEIGHT_RE = /font-weight: (\d+)/;
/** That stylesheet with a rule for each weight; the regular one's file has no weight in its name. */
const houseCss = (...weights: number[]) =>
  weights
    .map(
      (weight) =>
        `@font-face { font-family: House; font-weight: ${weight}; src: url("../fonts/House${weight === 400 ? "" : `-${weight}`}.woff2"); }\n`
    )
    .join("");

/** A WOFF2 file of `size` bytes whose header says it has 256. */
const woff2 = (size: number) =>
  `wOF2${"\0".repeat(6)}\u0001\0`.padEnd(size, "\0");

/** Writes files into the project, their folders made. */
const write = Effect.fnUntraced(function* (
  files: Readonly<Record<string, string>>
) {
  const { repo } = yield* TestEnv;
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  for (const [file, content] of Object.entries(files)) {
    const abs = path.join(repo, file);
    yield* fs.makeDirectory(path.dirname(abs), { recursive: true });
    yield* fs.writeFileString(abs, content);
  }
});

/** Removes a file or a folder of the project. */
const remove = Effect.fnUntraced(function* (rel: string) {
  const { repo } = yield* TestEnv;
  const fs = yield* FileSystem.FileSystem;
  yield* fs.remove(`${repo}/${rel}`, { recursive: true });
});

const facesNow = Effect.flatMap(TestEnv, ({ client }) =>
  Effect.map(client["designSystem.get"](), ({ faces }) => faces)
);

/** The design system as it is next sent after `change`. */
const stateAfter = Effect.fnUntraced(function* <E, R>(
  change: Effect.Effect<void, E, R>
) {
  const { client } = yield* TestEnv;
  const { event } = yield* nextEvent(client["events.designSystem"](), change);
  return Option.getOrThrow(event);
});

/** The problems the design system is next sent with after `change`: none, or the faces'. */
const facesAfter = <E, R>(change: Effect.Effect<void, E, R>) =>
  Effect.map(stateAfter(change), ({ faces }) => faces);

/** The problems of a project opened with these files and one font. */
const facesOf = (font: FontFamily, files: Readonly<Record<string, string>>) =>
  inAProject({
    files: { ...files, "designs/design-system.json": withFonts([font]) },
  })(facesNow);

describe("a source is had once it is whole (ADR 0013)", () => {
  it.effect("a package has every file its stylesheet names for the face", () =>
    Effect.gen(function* () {
      const file = "files/figtree-latin-wght-normal.woff2";
      const { [`${FIGTREE}/${file}`]: _, ...withoutIt } = packageFiles;
      const withFile = (content: string) =>
        facesOf(FIGTREE_FONT, {
          ...withoutIt,
          [`${FIGTREE}/${file}`]: content,
        });
      assert.deepStrictEqual(yield* facesOf(FIGTREE_FONT, withoutIt), [
        { ...NOT_INSTALLED, file },
      ]);
      // Part of the file: its header says it is longer.
      assert.deepStrictEqual(yield* withFile(woff2(100)), [
        { ...NOT_INSTALLED, file },
      ]);
      assert.isUndefined(yield* withFile(woff2(256)));
    })
  );

  it.effect(
    "a stylesheet of the repository needs one of the face's files",
    () =>
      Effect.gen(function* () {
        const house: FontFamily = {
          name: "font-house",
          source: "styles/fonts.css",
          value: "House, sans-serif",
        };
        const files = {
          "styles/fonts.css": `@font-face { font-family: House; src: url("../fonts/House.woff2"); }
@font-face { font-family: House; font-weight: 700; src: url("../fonts/House-Bold.woff2"); }
`,
        };
        assert.deepStrictEqual(yield* facesOf(house, files), [
          {
            face: "House",
            file: "fonts/House.woff2",
            font: "font-house",
            reason: "missing-file",
            source: "styles/fonts.css",
          },
        ]);
        assert.isUndefined(
          yield* facesOf(house, { ...files, "fonts/House-Bold.woff2": WOFF2 })
        );
      })
  );
});

/** The package as an installer keeps it in its store, and the link it makes to it. */
const STORE = "node_modules/.store/figtree";
const inStore = Object.fromEntries(
  Object.entries(packageFiles).map(([file, content]) => [
    file.replace(FIGTREE, STORE),
    content,
  ])
);
const linkToStore = Effect.gen(function* () {
  const { repo } = yield* TestEnv;
  const fs = yield* FileSystem.FileSystem;
  yield* fs.makeDirectory(`${repo}/node_modules/@fontsource-variable`, {
    recursive: true,
  });
  yield* fs.symlink("../.store/figtree", `${repo}/${FIGTREE}`);
});

describe("a face's problem follows its source (ADR 0013)", () => {
  const realClock =
    "the folders a face comes from are watched for real, and quiet before they are read";

  eachTest(
    ProjectRpc({
      files: { "designs/design-system.json": withFonts([FIGTREE_FONT]) },
    }),
    { realClock }
  )("of a package", (test) => {
    test.effect(
      "goes when the package is installed, comes back with its folder replaced or gone",
      () =>
        Effect.gen(function* () {
          assert.deepStrictEqual(yield* facesNow, [NOT_INSTALLED]);
          assert.isUndefined(yield* facesAfter(write(packageFiles)));
          assert.deepStrictEqual(yield* facesAfter(remove("node_modules")), [
            NOT_INSTALLED,
          ]);
          // The folder made again is another one than the one watched before.
          assert.isUndefined(yield* facesAfter(write(packageFiles)));
          assert.deepStrictEqual(yield* facesAfter(remove(FIGTREE)), [
            NOT_INSTALLED,
          ]);
        })
    );

    test.effect("is heard through a link into the installer's store", () =>
      Effect.gen(function* () {
        assert.isUndefined(
          yield* facesAfter(Effect.andThen(write(inStore), linkToStore))
        );
        // The link is still there: what it leads to lost the face's file.
        assert.deepStrictEqual(yield* facesAfter(remove(`${STORE}/files`)), [
          {
            ...NOT_INSTALLED,
            file: "files/figtree-latin-wght-normal.woff2",
          },
        ]);
      })
    );

    test.effect(
      "is heard when the store is made under a link already there, and made again",
      () =>
        Effect.gen(function* () {
          yield* linkToStore;
          assert.isUndefined(yield* facesAfter(write(inStore)));
          assert.deepStrictEqual(
            yield* facesAfter(remove("node_modules/.store")),
            [NOT_INSTALLED]
          );
          assert.isUndefined(yield* facesAfter(write(inStore)));
        })
    );

    test.effect(
      "is told to an editor opened halfway through as to the ones open",
      () =>
        Effect.gen(function* () {
          const told = yield* facesAfter(
            Effect.gen(function* () {
              yield* write(packageFiles);
              // Written a moment ago, and not told yet.
              assert.deepStrictEqual(yield* facesNow, [NOT_INSTALLED]);
            })
          );
          assert.isUndefined(told);
          assert.isUndefined(yield* facesNow);
        })
    );
  });

  eachTest(
    ProjectRpc({
      files: {
        ...packageFiles,
        "app/designs/design-system.json": withFonts([FIGTREE_FONT]),
        "app/package.json": "{}",
      },
    }),
    { realClock }
  )("of a package installed above the repository", (test) => {
    test.effect("follows that folder removed and made again", () =>
      Effect.gen(function* () {
        const { reopen, repo } = yield* ProjectFixture;
        yield* reopen({ repoPath: `${repo}/app` });
        assert.isUndefined(yield* facesNow);
        assert.deepStrictEqual(yield* facesAfter(remove("node_modules")), [
          NOT_INSTALLED,
        ]);
        assert.isUndefined(yield* facesAfter(write(packageFiles)));
      })
    );
  });

  eachTest(
    ProjectRpc({
      files: {
        "designs/design-system.json": withFonts([
          {
            name: "font-brand",
            source: "assets/fonts/Brand.woff2",
            value: "Brand, sans-serif",
          },
        ]),
      },
    }),
    { realClock }
  )("of a file of the repository", (test) => {
    test.effect(
      "goes when the file is added, and comes back when it goes",
      () =>
        Effect.gen(function* () {
          const missing = {
            face: "Brand",
            font: "font-brand",
            reason: "missing-file",
            source: "assets/fonts/Brand.woff2",
          } as const;
          assert.deepStrictEqual(yield* facesNow, [missing]);
          // Neither of its folders is there yet.
          const added = write({ "assets/fonts/Brand.woff2": WOFF2 });
          assert.isUndefined(yield* facesAfter(added));
          assert.deepStrictEqual(
            yield* facesAfter(remove("assets/fonts/Brand.woff2")),
            [missing]
          );
        })
    );
  });

  eachTest(
    ProjectRpc({
      files: {
        "designs/design-system.json": withFonts([HOUSE_FONT]),
        "fonts/House.woff2": WOFF2,
        "styles/fonts.css": houseCss(400, 700),
      },
    }),
    { realClock }
  )("of one weight of a stylesheet of the repository", (test) => {
    /** The weights of a state by the ids the served stylesheet gives its rules, and no problem. */
    const weightsOf = Effect.fnUntraced(function* (state: DesignSystemState) {
      assert.isUndefined(state.faces);
      const { body } = yield* (yield* served)(fontAddress("styles/fonts.css"));
      const weights = new Map(
        rulesDeclaring(body, "House").map((rule) => {
          const weight: RegExpExecArray | null = WEIGHT_RE.exec(rule);
          return [ruleIdOf(rule), weight?.[1]];
        })
      );
      return (state.faceRules ?? []).map(({ face, had, id, source }) => {
        assert.deepStrictEqual([face, source], ["House", "styles/fonts.css"]);
        return [weights.get(id), had];
      });
    });

    test.effect(
      "is sent when its file is added, when a rule is written, and when a file goes",
      () =>
        Effect.gen(function* () {
          const { client } = yield* TestEnv;
          const first = yield* client["designSystem.get"]();
          assert.deepStrictEqual(yield* weightsOf(first), [
            ["400", true],
            ["700", false],
          ]);

          const bold = yield* stateAfter(
            write({ "fonts/House-700.woff2": WOFF2 })
          );
          assert.deepStrictEqual(yield* weightsOf(bold), [
            ["400", true],
            ["700", true],
          ]);

          // The file is there before the rule that names it: only the rule is new.
          yield* write({ "fonts/House-900.woff2": WOFF2 });
          const black = yield* stateAfter(
            write({ "styles/fonts.css": houseCss(400, 700, 900) })
          );
          assert.deepStrictEqual(yield* weightsOf(black), [
            ["400", true],
            ["700", true],
            ["900", true],
          ]);
          // The rules that were there are the same ones.
          assert.deepStrictEqual(black.faceRules?.slice(0, 2), bold.faceRules);

          // Laid out anew, as a formatter does, they still are: only the rule written is new.
          yield* write({ "fonts/House-300.woff2": WOFF2 });
          const laidOut = houseCss(400, 700, 900)
            .replaceAll("{ ", "{\n  ")
            .replaceAll("; ", ";\n  ")
            .replaceAll('"', "'")
            .replaceAll(";\n  }", "\n}");
          const formatted = yield* stateAfter(
            write({ "styles/fonts.css": `${laidOut}${houseCss(300)}` })
          );
          assert.deepStrictEqual(
            formatted.faceRules?.slice(0, 3),
            black.faceRules
          );
          yield* stateAfter(
            write({ "styles/fonts.css": houseCss(400, 700, 900) })
          );

          const without = yield* stateAfter(remove("fonts/House-700.woff2"));
          assert.deepStrictEqual(yield* weightsOf(without), [
            ["400", true],
            ["700", false],
            ["900", true],
          ]);
        })
    );
  });

  eachTest(
    ProjectRpc({
      files: {
        ...packageFiles,
        "designs/design-system.json": withFonts([
          FIGTREE_FONT,
          {
            name: "font-brand",
            source: "Brand.woff2",
            value: "Brand, sans-serif",
          },
        ]),
      },
      watch: true,
    }),
    { realClock }
  )("of the design system as it is now", (test) => {
    test.effect("follows the source a font is given", () =>
      Effect.gen(function* () {
        const brandFrom = (source: string) =>
          withFonts([
            FIGTREE_FONT,
            { name: "font-brand", source, value: "Brand, sans-serif" },
          ]);
        const named = yield* facesAfter(
          write({ "designs/design-system.json": brandFrom("House.woff2") })
        );
        assert.deepStrictEqual(
          named?.map(({ source }) => source),
          ["House.woff2"]
        );
        assert.isUndefined(yield* facesAfter(write({ "House.woff2": WOFF2 })));
      })
    );
  });
});

describe("setting a project up records where its faces come from (ADR 0013)", () => {
  inProject(
    "a face of a fontsource package the project depends on, and one its stylesheet declares",
    () =>
      Effect.gen(function* () {
        const { client } = yield* TestEnv;
        yield* client["designSystem.detect"]();
        const { designSystem } = yield* client["designSystem.get"]();
        const sources = Object.fromEntries(
          (designSystem?.typography.fonts ?? []).map((f) => [f.name, f.source])
        );
        assert.strictEqual(
          sources["font-sans"],
          "@fontsource-variable/figtree"
        );
        assert.strictEqual(sources["font-display"], "styles/app.css");
        assert.isUndefined(sources["font-mono"]);
      }),
    {
      files: {
        "package.json": JSON.stringify({
          dependencies: { "@fontsource-variable/figtree": "^5.0.0" },
          name: "fixture",
          private: true,
        }),
        "styles/app.css": `@font-face { font-family: Brand; src: url("../fonts/Brand.woff2"); }
@theme {
  --font-sans: "Figtree Variable", sans-serif;
  --font-display: Brand, serif;
  --font-mono: ui-monospace, monospace;
}
`,
      },
      settings: {
        code: [{ ...REPOSITORY_CODE, stylesheets: ["styles/app.css"] }],
      },
    }
  );
});
