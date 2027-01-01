/**
 * `ultrapaint pngs` (ADR 0009): what it does to a project's files, what it says of it, and the
 * exit code an agent or a CI job reads. What the server does is run on a project in-process, and
 * said as the command says it; the command itself is run as a process of its own, its project's
 * server played.
 */
import { writeFileSync } from "node:fs";
import { NodeServices } from "@effect/platform-node";
import { assert, describe } from "@effect/vitest";
import { Effect, Fiber, FileSystem, Path, type Scope, Stream } from "effect";
import { inspectPng } from "./inspect-command.ts";
import { withPngText } from "./png-text.ts";
import { pngsExit, pngsSaid } from "./pngs-command.ts";
import { runCommand } from "./process.ts";
import {
  makePngsRun,
  type PngsAnswer,
  type PngsAsked,
  type PngsProgress,
} from "./services/pngs-run.ts";
import { aProjectFolder, ranCommand } from "./testing/command.ts";
import { subscribed, TestEnv } from "./testing/harness.ts";
import { drawer, OF_1_0_0, PAGE_FILES, PLAIN } from "./testing/page-pngs.ts";
import { aPicturePageWith, aServersBrowser } from "./testing/pictures.ts";
import {
  inAProject,
  ProjectFixture,
  type ProjectTestOptions,
} from "./testing/project.ts";
import { relay } from "./testing/relay.ts";
import { slowIt as it } from "./testing/slow-it.ts";

const HOME = "designs/home.page.png";
const ORDERS = "designs/orders.page.png";
const PLANS = "designs/shop/plans.page.png";
const LOCAL = ".ultrapaint/page-pngs";
const SETTINGS = "ultrapaint.config.json";

/** A saved project, as a server started for the command opens it. */
const inA = (options: ProjectTestOptions) =>
  inAProject({
    files: PAGE_FILES,
    pictureBrowser: aServersBrowser,
    quiet: true,
    storage: "file",
    ...options,
  });
const off = inA({});
const inRepository = inA({ settings: { pagePngs: true } });
const onThisComputer = inA({ settings: { localPagePngs: true } });

/** What the command does, says and exits with, run from `cwd`, the project's folder without. */
const ran = Effect.fnUntraced(function* (
  asked: Partial<PngsAsked> = {},
  tell: (progress: PngsProgress) => Effect.Effect<void> = () => Effect.void
) {
  const { repo } = yield* ProjectFixture;
  const path = yield* Path.Path;
  const run = yield* makePngsRun;
  const whole = { cwd: repo, redraw: false, replace: [], ...asked };
  return yield* run(whole, tell).pipe(
    Effect.match({
      onFailure: ({ message }) => ({ exit: 2, said: message }),
      onSuccess: (answer) => ({
        exit: pngsExit(answer),
        said: pngsSaid(path, answer, whole),
      }),
    })
  );
});

/** The project's files, by their path in it. */
const files = Effect.gen(function* () {
  const { repo } = yield* ProjectFixture;
  const fs = yield* FileSystem.FileSystem;
  return {
    /** Every PNG in the project, in either place. */
    pngs: Effect.map(fs.readDirectory(repo, { recursive: true }), (all) =>
      all.filter((file) => file.endsWith(".png")).sort()
    ),
    put: (file: string, bytes: Uint8Array) =>
      fs.writeFile(`${repo}/${file}`, bytes),
    read: (file: string) =>
      Effect.map(fs.readFile(`${repo}/${file}`), (bytes) => Buffer.from(bytes)),
    remove: (file: string) => fs.remove(`${repo}/${file}`),
    write: (file: string, text: string) =>
      fs.writeFileString(`${repo}/${file}`, text),
  };
});

/** Puts Home's and Orders' PNGs of version 1.0.0 beside them, and a picture by hand for Plans. */
const upgraded = Effect.gen(function* () {
  const { put } = yield* files;
  yield* put(HOME, OF_1_0_0);
  yield* put(ORDERS, OF_1_0_0);
  yield* put(PLANS, PLAIN);
});

const git = Effect.fnUntraced(function* (...args: readonly string[]) {
  const { repo } = yield* ProjectFixture;
  return (yield* runCommand("git", args, { cwd: repo })).stdout;
});

/** What git says changed, and what the command named as to be committed: by path, in order. */
const inGit = Effect.map(
  git("status", "--porcelain", "--untracked-files=all"),
  (status) =>
    status
      .split("\n")
      .filter((line) => line !== "")
      .map((line) => line.slice(3))
      .sort()
);
/** What a line says was done to its file. */
const DID_RE = / \([^)]*\)$/;
const NOT_DRAWN_RE = /Not drawn.*\(2\): .*browser/;
const TO_COMMIT_RE = /for you to commit \(\d+\):\n((?:- .*\n?)*)/;
const namedToCommit = (said: string) =>
  (said.match(TO_COMMIT_RE)?.[1] ?? "")
    .split("\n")
    .filter((line) => line !== "")
    .map((line) => line.slice(2).replace(DID_RE, ""))
    .sort();

describe("ultrapaint pngs, asked how they stand", () => {
  it.effect("says where they are kept and how many are up to date", () =>
    Effect.gen(function* () {
      yield* (yield* files).put(HOME, OF_1_0_0);
      const { exit, said } = yield* ran();
      assert.include(said, "in the repository, beside each page's file");
      assert.include(
        said,
        "0 up to date, 1 from an earlier version, 2 waiting to be drawn."
      );
      assert.include(said, "`ultrapaint pngs --redraw`");
      assert.strictEqual(exit, 1);
    }).pipe(inRepository)
  );

  it.effect("names each it did not save, and the option that replaces it", () =>
    Effect.gen(function* () {
      yield* drawer;
      yield* upgraded;
      const { said } = yield* ran();
      assert.include(said, `\n- ${PLANS}\n`);
      assert.include(said, `\`ultrapaint pngs --redraw --replace ${PLANS}\``);
    }).pipe(inRepository)
  );

  it.effect("changes nothing", () =>
    Effect.gen(function* () {
      yield* drawer;
      yield* (yield* files).put(HOME, OF_1_0_0);
      yield* git("add", "--all");
      yield* ran();
      assert.strictEqual(yield* git("diff"), "");
    }).pipe(inA({ git: true, settings: { pagePngs: true } }))
  );

  it.effect("says they are off, and how to have them", () =>
    Effect.gen(function* () {
      const { exit, said } = yield* ran();
      assert.include(said, "PNGs are off.");
      assert.include(said, "--keep repository --redraw");
      assert.strictEqual(exit, 0);
    }).pipe(off)
  );
});

describe("ultrapaint pngs --redraw", () => {
  it.effect("gives those of an earlier version their layers", () =>
    Effect.gen(function* () {
      yield* drawer;
      yield* upgraded;
      const { exit } = yield* ran({ redraw: true });
      const { repo } = yield* ProjectFixture;
      assert.include(yield* inspectPng(`${repo}/${ORDERS}`, "1,1"), "- orders");
      assert.strictEqual(exit, 0);
    }).pipe(inRepository)
  );

  it.effect("leaves the files Ultrapaint did not save as they were", () =>
    Effect.gen(function* () {
      yield* drawer;
      yield* upgraded;
      yield* ran({ redraw: true });
      assert.deepStrictEqual(
        yield* (yield* files).read(PLANS),
        Buffer.from(PLAIN)
      );
    }).pipe(inRepository)
  );

  it.effect("replaces one of those when it is named, and no other", () =>
    Effect.gen(function* () {
      yield* drawer;
      const { put, read } = yield* files;
      yield* put(HOME, PLAIN);
      yield* put(PLANS, PLAIN);
      const { said } = yield* ran({ redraw: true, replace: [PLANS] });
      assert.include(said, `${PLANS} (changed)`);
      assert.notDeepEqual(yield* read(PLANS), Buffer.from(PLAIN));
      assert.deepStrictEqual(yield* read(HOME), Buffer.from(PLAIN));
    }).pipe(inRepository)
  );

  it.effect("takes a name as written from the folder it is run in", () =>
    Effect.gen(function* () {
      yield* drawer;
      const { repo } = yield* ProjectFixture;
      const { put, read } = yield* files;
      yield* put(PLANS, PLAIN);
      const { said } = yield* ran({
        cwd: `${repo}/designs/shop`,
        redraw: true,
        replace: ["plans.page.png"],
      });
      assert.include(said, `each page's file in ${repo}/designs.`);
      assert.include(said, "- plans.page.png (changed)");
      assert.include(said, "- ../home.page.png (new)");
      assert.notDeepEqual(yield* read(PLANS), Buffer.from(PLAIN));
    }).pipe(inRepository)
  );

  it.effect("replaces the one named of two links to one picture", () =>
    Effect.gen(function* () {
      yield* drawer;
      const fs = yield* FileSystem.FileSystem;
      const { repo } = yield* ProjectFixture;
      const { put, read } = yield* files;
      yield* put("picture.png", PLAIN);
      yield* fs.symlink(`${repo}/picture.png`, `${repo}/${HOME}`);
      yield* fs.symlink(`${repo}/picture.png`, `${repo}/${ORDERS}`);
      yield* ran({ redraw: true, replace: [HOME] });
      assert.notDeepEqual(yield* read(HOME), Buffer.from(PLAIN));
      assert.deepStrictEqual(yield* read(ORDERS), Buffer.from(PLAIN));
    }).pipe(inRepository)
  );

  it.effect("leaves one that is another picture by the time it is drawn", () =>
    Effect.gen(function* () {
      const { put, read } = yield* files;
      const { repo } = yield* ProjectFixture;
      const another = withPngText(PLAIN, "Title", "Another picture");
      yield* put(PLANS, PLAIN);
      // Someone saves theirs while the page is drawn.
      yield* aPicturePageWith(({ height, root, width }) => {
        if (root.id === "plans") {
          writeFileSync(`${repo}/${PLANS}`, another);
        }
        return { height, layers: [], width };
      });
      const { exit, said } = yield* ran({ redraw: true, replace: [PLANS] });
      assert.deepStrictEqual(yield* read(PLANS), Buffer.from(another));
      assert.include(said, "left as it is");
      assert.strictEqual(exit, 1);
    }).pipe(inRepository)
  );

  it.effect("refuses a name that is none of those before it draws any", () =>
    Effect.gen(function* () {
      const served = yield* drawer;
      yield* upgraded;
      const { exit, said } = yield* ran({
        redraw: true,
        replace: [PLANS, HOME],
      });
      assert.include(said, `did not save: ${HOME}.`);
      assert.include(said, `- ${PLANS}`);
      assert.strictEqual(exit, 2);
      assert.lengthOf(served, 0);
    }).pipe(inRepository)
  );

  it.effect("says which pages were not drawn and why, and leaves theirs", () =>
    Effect.gen(function* () {
      yield* upgraded;
      const { exit, said } = yield* ran({ redraw: true });
      assert.match(said, NOT_DRAWN_RE);
      assert.include(said, "- designs/orders.page.json");
      assert.deepStrictEqual(
        yield* (yield* files).read(ORDERS),
        Buffer.from(OF_1_0_0)
      );
      assert.strictEqual(exit, 1);
    }).pipe(inA({ pictureBrowser: undefined, settings: { pagePngs: true } }))
  );

  it.effect("says a page does not read, and is not done with it", () =>
    Effect.gen(function* () {
      yield* drawer;
      yield* (yield* files).write("designs/orders.page.json", "{");
      const { exit, said } = yield* ran({ redraw: true });
      assert.include(said, "- designs/orders.page.json");
      assert.strictEqual(exit, 1);
    }).pipe(inRepository)
  );

  it.effect("changes no file the second time, and says so", () =>
    Effect.gen(function* () {
      yield* drawer;
      yield* ran({ redraw: true });
      const { exit, said } = yield* ran({ redraw: true });
      assert.include(said, "All 3 PNGs are up to date.");
      assert.include(said, "No file was changed.");
      assert.strictEqual(exit, 0);
    }).pipe(inRepository)
  );

  it.effect("refuses while PNGs are off, naming the place to give", () =>
    Effect.gen(function* () {
      const { exit, said } = yield* ran({ redraw: true });
      assert.include(said, "--keep repository");
      assert.strictEqual(exit, 2);
    }).pipe(off)
  );

  it.effect("tells how far it is, and that no editor draws", () =>
    Effect.gen(function* () {
      yield* drawer;
      const told: PngsProgress[] = [];
      yield* ran({ redraw: true }, (progress) =>
        Effect.sync(() => told.push(progress))
      );
      assert.deepStrictEqual(told[0], { done: 0, editor: false, total: 3 });
    }).pipe(inRepository)
  );
});

describe("ultrapaint pngs --keep", () => {
  it.effect(
    "repository --redraw takes a project from none to one beside each page",
    () =>
      Effect.gen(function* () {
        yield* drawer;
        const { exit } = yield* ran({ keep: "repository", redraw: true });
        assert.deepStrictEqual(yield* (yield* files).pngs, [
          HOME,
          ORDERS,
          PLANS,
        ]);
        assert.strictEqual(exit, 0);
      }).pipe(off)
  );

  it.effect("names exactly the files git has changed, to be committed", () =>
    Effect.gen(function* () {
      yield* drawer;
      const { put } = yield* files;
      yield* put(HOME, OF_1_0_0);
      yield* put("designs/gone.page.png", OF_1_0_0);
      yield* git("add", "--all");
      yield* git("commit", "--quiet", "--message", "as it was");
      const { said } = yield* ran({ keep: "repository", redraw: true });
      const changed = yield* inGit;
      assert.deepStrictEqual(namedToCommit(said), changed);
      assert.includeMembers(changed, [HOME, ORDERS, SETTINGS]);
      assert.include(said, "designs/gone.page.png (removed)");
    }).pipe(inA({ git: true }))
  );

  it.effect("changes the place and no other setting", () =>
    Effect.gen(function* () {
      yield* drawer;
      const { read } = yield* files;
      const before = JSON.parse((yield* read(SETTINGS)).toString());
      yield* ran({ keep: "repository" });
      assert.deepStrictEqual(JSON.parse((yield* read(SETTINGS)).toString()), {
        ...before,
        pagePngs: true,
      });
    }).pipe(inA({ settings: { pageBriefs: true } }))
  );

  it.effect("keeps a name given since the project was opened", () =>
    Effect.gen(function* () {
      yield* drawer;
      const { client } = yield* TestEnv;
      const { read } = yield* files;
      const { settings } = yield* client["project.info"]();
      assert.isDefined(settings);
      yield* client["settings.set"]({ ...settings, name: "Corner shop" });
      const named = JSON.parse((yield* read(SETTINGS)).toString());
      yield* ran({ keep: "repository" });
      assert.strictEqual(named.name, "Corner shop");
      assert.deepStrictEqual(JSON.parse((yield* read(SETTINGS)).toString()), {
        ...named,
        pagePngs: true,
      });
    }).pipe(off)
  );

  it.effect(
    "computer moves them out, with none left, and the removals to commit",
    () =>
      Effect.gen(function* () {
        const served = yield* drawer;
        yield* ran({ redraw: true });
        const { exit, said } = yield* ran({ keep: "computer" });
        assert.deepStrictEqual(yield* (yield* files).pngs, [
          `${LOCAL}/home.page.png`,
          `${LOCAL}/orders.page.png`,
          `${LOCAL}/shop/plans.page.png`,
        ]);
        assert.notInclude(said, "none to commit");
        assert.include(said, `${ORDERS} (moved to this computer)`);
        assert.strictEqual(exit, 0);
        assert.lengthOf(served, 3);
      }).pipe(inRepository)
  );

  it.effect("repository moves them back, with none left here", () =>
    Effect.gen(function* () {
      const served = yield* drawer;
      yield* ran({ redraw: true });
      const { said } = yield* ran({ keep: "repository" });
      assert.deepStrictEqual(yield* (yield* files).pngs, [HOME, ORDERS, PLANS]);
      assert.include(said, `${ORDERS} (moved from this computer)`);
      assert.lengthOf(served, 3);
    }).pipe(onThisComputer)
  );

  it.effect("says on this computer which were drawn, and where", () =>
    Effect.gen(function* () {
      yield* drawer;
      const { repo } = yield* ProjectFixture;
      const { said } = yield* ran({ redraw: true });
      assert.include(said, "there are none to commit");
      assert.include(said, "Changed on this computer only (3):");
      assert.include(said, `${repo}/${LOCAL}/orders.page.png (new)`);
      assert.notInclude(said, "commit (");
    }).pipe(onThisComputer)
  );

  it.effect("says there are none to commit though the settings are", () =>
    Effect.gen(function* () {
      yield* drawer;
      const { said } = yield* ran({ keep: "computer", redraw: true });
      assert.include(said, "there are none to commit");
      assert.include(said, `${SETTINGS} (changed)`);
    }).pipe(off)
  );

  it.effect(
    "off says how many stay, and that they are not kept up to date",
    () =>
      Effect.gen(function* () {
        yield* drawer;
        yield* ran({ redraw: true });
        const { exit, said } = yield* ran({ keep: "off" });
        assert.include(said, "3 PNGs Ultrapaint saved before stay");
        assert.include(said, "not kept up to date");
        assert.lengthOf(yield* (yield* files).pngs, 3);
        assert.strictEqual(exit, 0);
      }).pipe(inRepository)
  );

  it.effect("leaves those of an earlier version, and says there are some", () =>
    Effect.gen(function* () {
      yield* drawer;
      const { put, read } = yield* files;
      yield* put(HOME, OF_1_0_0);
      const { exit, said } = yield* ran({ keep: "repository" });
      assert.include(said, "2 up to date, 1 from an earlier version");
      assert.deepStrictEqual(yield* read(HOME), Buffer.from(OF_1_0_0));
      assert.strictEqual(exit, 1);
    }).pipe(off)
  );

  it.effect("refuses a wrong --replace with the place as it was", () =>
    Effect.gen(function* () {
      yield* drawer;
      const before = yield* (yield* files).read(SETTINGS);
      const { exit } = yield* ran({
        keep: "repository",
        redraw: true,
        replace: ["designs/nothing.page.png"],
      });
      assert.deepStrictEqual(yield* (yield* files).read(SETTINGS), before);
      assert.strictEqual(exit, 2);
    }).pipe(off)
  );

  it.effect("draws and moves nothing when the settings are not writable", () =>
    Effect.gen(function* () {
      const served = yield* drawer;
      const { repo } = yield* ProjectFixture;
      const fs = yield* FileSystem.FileSystem;
      yield* fs.chmod(`${repo}/${SETTINGS}`, 0o444);
      const { exit, said } = yield* ran({ keep: "repository", redraw: true });
      assert.include(said, `${repo}/${SETTINGS} could not be saved`);
      assert.deepStrictEqual(yield* (yield* files).pngs, []);
      assert.lengthOf(served, 0);
      assert.strictEqual(exit, 2);
    }).pipe(off)
  );

  it.effect("shows an open editor the new place, and how far it is", () =>
    Effect.gen(function* () {
      yield* drawer;
      const { client } = yield* TestEnv;
      const heard = yield* subscribed(
        client["events.pagePngs"]().pipe(
          Stream.filter(({ redrawing }) => redrawing !== null),
          Stream.take(3),
          Stream.runCollect
        )
      );
      yield* ran({ keep: "repository", redraw: true });
      assert.deepStrictEqual(
        (yield* Fiber.join(heard)).map(({ redrawing }) => redrawing?.done),
        [0, 1, 2]
      );
      assert.isTrue((yield* client["project.info"]()).settings?.pagePngs);
    }).pipe(off)
  );

  it.effect("refuses in a session that is not saved, and saves nothing", () =>
    Effect.gen(function* () {
      const { repo } = yield* ProjectFixture;
      const fs = yield* FileSystem.FileSystem;
      const { exit, said } = yield* ran({ keep: "repository" });
      assert.include(said, "not saved yet");
      assert.isFalse(yield* fs.exists(`${repo}/${SETTINGS}`));
      assert.strictEqual(exit, 2);
    }).pipe(inA({ storage: "ephemeral" }))
  );
});

/** What a server answers of a project with these counts. */
const answerOf = (root: string, counts: PngsAnswer["counts"]): PngsAnswer => ({
  changed: [],
  counts,
  elsewhere: 0,
  folder: `${root}/designs`,
  git: true,
  others: [],
  place: "repository",
  root,
  stateDir: `${root}/.ultrapaint`,
  undrawn: [],
  unread: [],
  written: 3,
});

const inNode = <A, E>(
  effect: Effect.Effect<A, E, NodeServices.NodeServices | Scope.Scope>
) => effect.pipe(Effect.provide(NodeServices.layer));

describe("ultrapaint pngs, before it asks a server", () => {
  // real clock: the command is a process of its own.
  it.live(
    "says a folder is no project, and creates nothing in it",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const cwd = yield* fs.makeTempDirectoryScoped();
        const { exit, said, told } = yield* ranCommand(
          ["pngs", "--keep", "repository", "--redraw"],
          { cwd }
        );
        assert.include(told, "[ultrapaint] No saved Ultrapaint project here");
        assert.strictEqual(said, "");
        assert.deepStrictEqual(yield* fs.readDirectory(cwd), []);
        assert.strictEqual(exit, 2);
      }).pipe(inNode),
    60_000
  );

  // real clock: the command is a process of its own.
  it.live(
    "says why a settings file does not read, and changes nothing",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const cwd = yield* aProjectFolder('{ "designsDir": 3 }');
        const { exit, told } = yield* ranCommand(
          ["pngs", "--keep", "repository", "--redraw"],
          { cwd }
        );
        assert.include(told, `${cwd}/${SETTINGS} does not read`);
        assert.strictEqual(
          yield* fs.readFileString(`${cwd}/${SETTINGS}`),
          '{ "designsDir": 3 }'
        );
        assert.strictEqual(exit, 2);
      }).pipe(inNode),
    60_000
  );

  // real clock: the command is a process of its own.
  it.live(
    "exits with 2 on a place there is not: 1 would say some PNGs are old",
    () =>
      Effect.gen(function* () {
        const cwd = yield* aProjectFolder();
        const { exit } = yield* ranCommand(["pngs", "--keep", "nowhere"], {
          cwd,
        });
        assert.strictEqual(exit, 2);
      }).pipe(inNode),
    60_000
  );

  // real clock: the command is a process of its own.
  it.live(
    "exits with 2 on that place after a flag of every command too",
    () =>
      Effect.gen(function* () {
        const cwd = yield* aProjectFolder();
        const { exit } = yield* ranCommand(
          ["--log-level", "warn", "pngs", "--keep", "nowhere"],
          { cwd }
        );
        assert.strictEqual(exit, 2);
      }).pipe(inNode),
    60_000
  );

  // real clock: the command is a process of its own.
  it.live(
    "refuses --replace without --redraw",
    () =>
      Effect.gen(function* () {
        const cwd = yield* aProjectFolder();
        const { exit, told } = yield* ranCommand(
          ["pngs", "--replace", ORDERS],
          { cwd }
        );
        assert.include(told, "--replace goes with --redraw");
        assert.strictEqual(exit, 2);
      }).pipe(inNode),
    60_000
  );
});

describe.skipIf(relay === undefined)(
  "ultrapaint pngs that starts the project's server",
  () => {
    const answeredWith = Effect.fnUntraced(function* (
      counts: PngsAnswer["counts"]
    ) {
      const cwd = yield* aProjectFolder();
      const lines = [
        { progress: { done: 0, editor: false, total: 3 } },
        { answer: answerOf(cwd, counts) },
      ];
      return yield* ranCommand(["pngs", "--redraw"], {
        cwd,
        played: {
          body: `${lines.map((line) => JSON.stringify(line)).join("\n\n")}\n`,
          type: "application/x-ndjson",
        },
      });
    });

    // real clock: the command is a process of its own.
    it.live(
      "prints the answer alone on stdout, and who draws on stderr",
      () =>
        Effect.gen(function* () {
          const { exit, said, told } = yield* answeredWith({
            earlier: 0,
            upToDate: 3,
            waiting: 0,
          });
          assert.isTrue(said.startsWith("PNGs are kept in the repository"));
          assert.notInclude(said, "[ultrapaint]");
          assert.include(told, "as no editor is open");
          assert.strictEqual(exit, 0);
        }).pipe(inNode),
      60_000
    );

    // real clock: the command is a process of its own.
    it.live(
      "exits with 1 when some are not up to date",
      () =>
        Effect.gen(function* () {
          const { exit } = yield* answeredWith({
            earlier: 1,
            upToDate: 2,
            waiting: 0,
          });
          assert.strictEqual(exit, 1);
        }).pipe(inNode),
      60_000
    );

    // real clock: the command is a process of its own.
    it.live(
      "says the editor that runs is from an earlier version",
      () =>
        Effect.gen(function* () {
          const cwd = yield* aProjectFolder();
          const { exit, told } = yield* ranCommand(["pngs"], {
            cwd,
            played: { body: "<html></html>", type: "text/html" },
          });
          assert.include(told, "Close it, then run this again.");
          assert.strictEqual(exit, 2);
        }).pipe(inNode),
      60_000
    );
  }
);
