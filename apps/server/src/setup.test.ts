import { assert, describe } from "@effect/vitest";
import { BadRequest } from "@ultrapaint/contracts/errors";
import { REPOSITORY_CODE } from "@ultrapaint/contracts/sources";
import { Effect, FileSystem, Path } from "effect";
import { SettingsService } from "./services/settings.ts";
import { SetupService } from "./services/setup.ts";
import { ProjectFixture, ProjectTest } from "./testing/project.ts";
import { slowIt as it } from "./testing/slow-it.ts";

/** What an instruction file names once the procedure is in it. */
const PROCEDURE = "ultrapaint check";

/** The procedure written into the fixture's repository, and how often each file names it. */
const procedure = Effect.gen(function* () {
  const { repo } = yield* ProjectFixture;
  const fs = yield* FileSystem.FileSystem;
  const { written } = yield* (yield* SetupService).writeProcedure({
    designsDir: "docs/designs",
    repoPath: repo,
  });
  const timesIn = (file: string) =>
    fs.readFileString(`${repo}/${file}`).pipe(
      Effect.map((text) => text.split(PROCEDURE).length - 1),
      Effect.orElseSucceed(() => 0)
    );
  return {
    agents: yield* timesIn("AGENTS.md"),
    claude: yield* timesIn("CLAUDE.md"),
    written,
  };
});

/** The fixture's instruction files, as a person wrote them. */
const instructions = (files: Readonly<Record<string, string>>) =>
  Effect.gen(function* () {
    const { repo } = yield* ProjectFixture;
    const fs = yield* FileSystem.FileSystem;
    for (const [file, text] of Object.entries(files)) {
      yield* fs.writeFileString(`${repo}/${file}`, text);
    }
  });

const NO_TAILWIND_RE = /^No Tailwind setup was found/;

/** Each test on a fixture of its own: one of them takes the fixture's manifest away. */
const inAFixture = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  effect.pipe(Effect.provide(ProjectTest()), Effect.scoped);

describe("first-run setup", () => {
  it.effect("looks at a repository before anything is configured", () =>
    inAFixture(
      Effect.gen(function* () {
        const { repo } = yield* ProjectFixture;
        const setup = yield* SetupService;
        const path = yield* Path.Path;
        const found = yield* setup.detect(repo);
        assert.strictEqual(found.repoName, path.basename(repo));
        // Nothing in the fixture depends on React, so nothing is proposed.
        assert.deepStrictEqual(found.anchors, []);
        // Nor any stylesheet the style system reads, which it says in its own words.
        assert.isUndefined(found.styleSystem);
        assert.match(found.stylesNote ?? "", NO_TAILWIND_RE);
        const missing = yield* Effect.flip(setup.detect(`${repo}/nowhere`));
        assert.strictEqual(missing._tag, "BadRequest");
      })
    )
  );

  it.effect("creates a designs directory, and nothing else", () =>
    inAFixture(
      Effect.gen(function* () {
        const { repo, settings } = yield* ProjectFixture;
        const setup = yield* SetupService;
        const fs = yield* FileSystem.FileSystem;
        const result = yield* setup.createDesigns({
          designsDir: "docs/screens",
          repoPath: repo,
        });
        assert.deepStrictEqual(result.created, ["docs/screens"]);
        assert.deepStrictEqual(
          yield* fs.readDirectory(`${repo}/docs/screens`),
          []
        );

        // The settings validate without a package in the designs directory.
        const validation = yield* (yield* SettingsService).validate({
          ...settings,
          code: [{ ...REPOSITORY_CODE, apps: ["designs"] }],
          designsDir: "docs/screens",
        });
        assert.deepStrictEqual(validation.problems, []);

        const again = yield* setup.createDesigns({
          designsDir: "docs/screens",
          repoPath: repo,
        });
        assert.deepStrictEqual(again.created, []);
      })
    )
  );

  it.effect("refuses settings whose application is not a package", () =>
    inAFixture(
      Effect.gen(function* () {
        const { settings } = yield* ProjectFixture;
        const validation = yield* (yield* SettingsService).validate({
          ...settings,
          code: [{ ...REPOSITORY_CODE, apps: ["ui"] }],
        });
        assert.isFalse(validation.ok);
      })
    )
  );

  it.effect(
    "sets up an app in front/ when the repository's root has no package.json",
    () =>
      inAFixture(
        Effect.gen(function* () {
          const { repo, settings } = yield* ProjectFixture;
          const setup = yield* SetupService;
          const { validate } = yield* SettingsService;
          const fs = yield* FileSystem.FileSystem;
          // The fixture's root manifest goes; the app is a package of its own in front/.
          yield* fs.remove(`${repo}/package.json`);
          yield* fs.makeDirectory(`${repo}/front/src/components`, {
            recursive: true,
          });
          yield* fs.writeFileString(
            `${repo}/front/package.json`,
            '{ "name": "front", "dependencies": { "react": "19" } }\n'
          );
          yield* fs.writeFileString(
            `${repo}/front/src/components/header.tsx`,
            "export const Header = () => null;\n"
          );
          yield* fs.makeDirectory(`${repo}/docs/designs`, { recursive: true });

          const found = yield* setup.detect(repo);
          assert.strictEqual(found.anchors[0]?.dir, "front");
          assert.strictEqual(
            found.libraries[0]?.sourceDir,
            "front/src/components"
          );

          const front = {
            ...settings,
            code: [
              {
                ...REPOSITORY_CODE,
                apps: ["front"],
                components: ["front/src/components"],
              },
            ],
            designsDir: "docs/designs",
          };
          const ok = yield* validate(front);
          assert.deepStrictEqual(ok.problems, []);

          // Without saying where the app is, the pages still draw (ADR 0007); one named must be
          // a package.
          const unanchored = {
            ...front,
            code: [
              { ...REPOSITORY_CODE, components: ["front/src/components"] },
            ],
          };
          assert.deepStrictEqual((yield* validate(unanchored)).problems, []);
          const notAPackage = yield* validate({
            ...front,
            code: [{ ...REPOSITORY_CODE, apps: ["docs"] }],
          });
          assert.deepStrictEqual(notAPackage.problems, [
            "Application has no package.json: docs",
          ]);
        })
      )
  );

  it.effect(
    "starts an application with the theme it is given, or the template's own when there is none to read",
    () =>
      inAFixture(
        Effect.gen(function* () {
          const { repo } = yield* ProjectFixture;
          const setup = yield* SetupService;
          const fs = yield* FileSystem.FileSystem;
          const start = (
            dir: string,
            theme: Effect.Effect<Readonly<Record<string, string>>, BadRequest>
          ) =>
            Effect.andThen(
              setup.scaffold(
                { dir, install: false, name: "Acme", repoPath: repo },
                theme
              ),
              fs.readFileString(`${repo}/${dir}/src/index.css`)
            );
          // A Figma file's tokens, as the open project's latest import gives them.
          const figma = yield* start(
            "figma",
            Effect.succeed({ "color-primary": "#ff0000" })
          );
          assert.include(figma, "--color-primary: #ff0000;");
          assert.notInclude(figma, ".dark {");
          // No project open, or an import that does not read: the template's theme.
          const own = yield* start(
            "own",
            Effect.fail(new BadRequest({ message: "no import" }))
          );
          assert.notInclude(own, "#ff0000");
          assert.include(own, ".dark {");
        })
      )
  );
});

describe("the procedure setup leaves in the project", () => {
  it.effect("goes in an AGENTS.md of its own when there is no such file", () =>
    inAFixture(
      Effect.gen(function* () {
        const { repo } = yield* ProjectFixture;
        const fs = yield* FileSystem.FileSystem;
        assert.deepStrictEqual(yield* procedure, {
          agents: 1,
          claude: 0,
          written: ["AGENTS.md"],
        });
        const text = yield* fs.readFileString(`${repo}/AGENTS.md`);
        assert.include(text, "`docs/designs`");
        assert.include(text, "/implement <page>");
        assert.include(text, "`handoff`");
        assert.include(text, "<page>.page.md");
      })
    )
  );

  it.effect("names the settings file only when the project has it", () =>
    inAFixture(
      Effect.gen(function* () {
        const { repo } = yield* ProjectFixture;
        const fs = yield* FileSystem.FileSystem;
        const setup = yield* SetupService;
        const written = (configPath: string) =>
          Effect.andThen(
            setup.writeProcedure({
              configPath,
              designsDir: "docs/designs",
              repoPath: repo,
            }),
            fs.readFileString(`${repo}/AGENTS.md`)
          );
        assert.include(
          yield* written(`${repo}/config/design.json`),
          "`config/design.json`"
        );
        yield* fs.remove(`${repo}/AGENTS.md`);
        const text = yield* written("/home/me/.ultrapaint/settings.json");
        assert.include(text, "`docs/designs`, made with Ultrapaint");
        assert.notInclude(text, "settings.json");
      })
    )
  );

  for (const [how, words] of [
    ["with a version", "npx ultrapaint@0.9.0 check"],
    ["over a line's end", "Run `npx ultrapaint\ncheck <page>`"],
  ] as const) {
    it.effect(`is not repeated where the check is named ${how}`, () =>
      inAFixture(
        Effect.gen(function* () {
          yield* instructions({ "AGENTS.md": `# Rules\n\n${words}\n` });
          assert.deepStrictEqual((yield* procedure).written, []);
        })
      )
    );
  }

  it.effect("is written once, however often setup runs", () =>
    inAFixture(
      Effect.gen(function* () {
        yield* procedure;
        assert.deepStrictEqual(yield* procedure, {
          agents: 1,
          claude: 0,
          written: [],
        });
      })
    )
  );

  it.effect(
    "goes after what the person wrote, which stays as it was, in the file's own line endings",
    () =>
      inAFixture(
        Effect.gen(function* () {
          const { repo } = yield* ProjectFixture;
          const fs = yield* FileSystem.FileSystem;
          const theirs = "# Rules\r\n\r\nUse tabs.";
          yield* instructions({ "CLAUDE.md": theirs });
          assert.deepStrictEqual(yield* procedure, {
            agents: 0,
            claude: 1,
            written: ["CLAUDE.md"],
          });
          const text = yield* fs.readFileString(`${repo}/CLAUDE.md`);
          assert.isTrue(text.startsWith(`${theirs}\r\n\r\n## Designs\r\n`));
          assert.notInclude(text.replaceAll("\r\n", ""), "\n");
        })
      )
  );

  it.effect("goes in both files when neither reads the other", () =>
    inAFixture(
      Effect.gen(function* () {
        yield* instructions({
          "AGENTS.md": "# For agents\n",
          "CLAUDE.md": "# For Claude\n\nWrite `@AGENTS.md` to import it.\n",
        });
        assert.deepStrictEqual(yield* procedure, {
          agents: 1,
          claude: 1,
          written: ["AGENTS.md", "CLAUDE.md"],
        });
      })
    )
  );

  it.effect("goes in the file the other imports, and only there", () =>
    inAFixture(
      Effect.gen(function* () {
        yield* instructions({
          "AGENTS.md": "# For agents\n",
          "CLAUDE.md": "@AGENTS.md\n\n# For Claude\n",
        });
        assert.deepStrictEqual(yield* procedure, {
          agents: 1,
          claude: 0,
          written: ["AGENTS.md"],
        });
      })
    )
  );

  it.effect("is not repeated in a file whose importer has it already", () =>
    inAFixture(
      Effect.gen(function* () {
        yield* instructions({
          "AGENTS.md": "# For agents\n",
          "CLAUDE.md": "@./AGENTS.md\n\nRun `ultrapaint check`.\n",
        });
        assert.deepStrictEqual((yield* procedure).written, []);
      })
    )
  );

  it.effect("is written once in two names of one file", () =>
    inAFixture(
      Effect.gen(function* () {
        const { repo } = yield* ProjectFixture;
        const fs = yield* FileSystem.FileSystem;
        yield* instructions({ "AGENTS.md": "# For agents\n" });
        yield* fs.symlink("AGENTS.md", `${repo}/CLAUDE.md`);
        assert.deepStrictEqual(yield* procedure, {
          agents: 1,
          claude: 1,
          written: ["AGENTS.md"],
        });
        // Still a link: the person's two names stay one file.
        assert.strictEqual(
          yield* fs.readLink(`${repo}/CLAUDE.md`),
          "AGENTS.md"
        );
      })
    )
  );

  it.effect("never goes through a link that leads out of the project", () =>
    inAFixture(
      Effect.gen(function* () {
        const { repo } = yield* ProjectFixture;
        const fs = yield* FileSystem.FileSystem;
        const elsewhere = yield* fs.makeTempDirectoryScoped();
        yield* fs.writeFileString(`${elsewhere}/shared.md`, "# Shared\n");
        yield* fs.symlink(`${elsewhere}/shared.md`, `${repo}/CLAUDE.md`);
        yield* fs.symlink(`${elsewhere}/nothing.md`, `${repo}/AGENTS.md`);
        assert.deepStrictEqual((yield* procedure).written, []);
        assert.strictEqual(
          yield* fs.readFileString(`${elsewhere}/shared.md`),
          "# Shared\n"
        );
        assert.isFalse(yield* fs.exists(`${elsewhere}/nothing.md`));
      })
    )
  );
});
