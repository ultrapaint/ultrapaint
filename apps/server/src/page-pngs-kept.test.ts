/** Where the pages' PNGs are kept (ADR 0009): each place, the move between them, and Redraw all. */
import { assert, describe } from "@effect/vitest";
import type { OtherPng } from "@ultrapaint/contracts/pages";
import {
  Deferred,
  Effect,
  Fiber,
  FileSystem,
  Path,
  PlatformError,
  Stream,
} from "effect";
import { TestClock } from "effect/testing";
import { inspectPng } from "./inspect-command.ts";
import { readPngText, withPngText } from "./png-text.ts";
import { runCommand } from "./process.ts";
import { OpenProject, type ProjectServices } from "./project.ts";
import { DocumentService } from "./services/documents.ts";
import { PagePngs } from "./services/page-pngs.ts";
import { PagesService } from "./services/pages.ts";
import { Screenshots } from "./services/screenshots.ts";
import { Storage } from "./services/storage.ts";
import { subscribed, TestEnv } from "./testing/harness.ts";
import { drawer, OF_1_0_0, PAGE_FILES, PLAIN } from "./testing/page-pngs.ts";
import {
  aPicturePage,
  aPicturePageWith,
  aServersBrowser,
  TINY_PNG,
} from "./testing/pictures.ts";
import {
  inAProject,
  ProjectFixture,
  type ProjectTestOptions,
} from "./testing/project.ts";
import { slowIt as it } from "./testing/slow-it.ts";

/** The pages' PNGs, by their path in the folder they are kept in. */
const HOME = "home.page.png";
const ORDERS = "orders.page.png";
const PLANS = "shop/plans.page.png";

const inA = (options: ProjectTestOptions) =>
  inAProject({
    files: PAGE_FILES,
    pictureBrowser: aServersBrowser,
    ...options,
  });
const inRepository = inA({ settings: { pagePngs: true } });
const onThisComputer = inA({ settings: { localPagePngs: true } });
const off = inA({});

const TO_COMPUTER = { localPagePngs: true, pagePngs: undefined } as const;
const TO_REPOSITORY = { localPagePngs: undefined, pagePngs: true } as const;
const TO_OFF = { localPagePngs: undefined, pagePngs: undefined } as const;

const project = <A, E>(effect: Effect.Effect<A, E, ProjectServices>) =>
  Effect.flatMap(OpenProject, (manager) => manager.use(effect));

const refresh = project(Effect.flatMap(PagePngs, (pngs) => pngs.refresh));

/** The two folders of the test's project, and their files. */
const folders = Effect.gen(function* () {
  const { home, repo } = yield* ProjectFixture;
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const folder = (dir: string) => ({
    /** Every PNG in it, by its path in it. */
    all: Effect.gen(function* () {
      if (!(yield* fs.exists(dir))) {
        return [];
      }
      const files = yield* fs.readDirectory(dir, { recursive: true });
      return files.filter((file) => file.endsWith(".png")).sort();
    }),
    dir,
    put: (file: string, bytes: Uint8Array) =>
      Effect.andThen(
        fs.makeDirectory(path.dirname(path.join(dir, file)), {
          recursive: true,
        }),
        fs.writeFile(path.join(dir, file), bytes)
      ),
    read: (file: string) =>
      Effect.map(fs.readFile(path.join(dir, file)), (bytes) =>
        Buffer.from(bytes)
      ),
  });
  return {
    computer: folder(`${home}/page-pngs`),
    designs: folder(`${repo}/designs`),
  };
});

/** Puts PNGs beside the pages with the setting off, then opens the project with it on. */
const openedOver = Effect.fnUntraced(function* (
  files: Readonly<Record<string, Uint8Array>>,
  settings: typeof TO_COMPUTER | typeof TO_REPOSITORY
) {
  const { designs } = yield* folders;
  yield* Effect.forEach(Object.entries(files), ([file, bytes]) =>
    designs.put(file, bytes)
  );
  yield* (yield* ProjectFixture).reopen(settings);
});

const companions = Effect.gen(function* () {
  const { client } = yield* TestEnv;
  return (yield* client["pages.companions"]()).png;
});

const redraw = Effect.fnUntraced(function* (
  replace: readonly { readonly file: string; readonly seen: string }[] = []
) {
  const { client } = yield* TestEnv;
  return yield* client["pages.redrawPngs"]({ replace });
});

/** Home's heading says something else. */
const editHome = project(
  Effect.flatMap(DocumentService, (documents) =>
    documents.apply({
      edits: [
        {
          doc: "home.page.json",
          ops: [{ id: "heading", op: "update", set: { text: "Welcome" } }],
        },
      ],
    })
  )
);

describe("page PNGs kept on this computer", () => {
  it.effect("are in the state directory, at their pages' paths", () =>
    Effect.gen(function* () {
      yield* drawer;
      yield* refresh;
      const { computer, designs } = yield* folders;
      assert.deepStrictEqual(yield* computer.all, [HOME, ORDERS, PLANS]);
      assert.deepStrictEqual(yield* designs.all, []);
    }).pipe(onThisComputer)
  );

  it.effect("never show in git, whatever the repository ignores", () =>
    Effect.gen(function* () {
      yield* drawer;
      const { repo } = yield* ProjectFixture;
      const fs = yield* FileSystem.FileSystem;
      yield* fs.writeFileString(`${repo}/.gitignore`, "!*.png\n!.ultrapaint\n");
      yield* refresh;
      assert.isTrue(yield* fs.exists(`${repo}/.ultrapaint/page-pngs/${HOME}`));
      const status = yield* runCommand(
        "git",
        ["status", "--porcelain", "--untracked-files=all"],
        { cwd: repo }
      );
      assert.notInclude(status.stdout, ".png");
    }).pipe(
      inA({
        files: {},
        git: true,
        settings: { localPagePngs: true },
        storage: "file",
      })
    )
  );

  it.effect("say where their layers are, to `ultrapaint inspect`", () =>
    Effect.gen(function* () {
      yield* drawer;
      yield* refresh;
      const { computer } = yield* folders;
      assert.include(
        yield* inspectPng(`${computer.dir}/${ORDERS}`, "1,1"),
        "- orders"
      );
    }).pipe(onThisComputer)
  );

  it.effect("go from there with a page deleted", () =>
    Effect.gen(function* () {
      yield* drawer;
      yield* refresh;
      yield* project(
        Effect.flatMap(PagesService, (p) => p.delete(["orders.page.json"]))
      );
      yield* refresh;
      const { computer } = yield* folders;
      assert.deepStrictEqual(yield* computer.all, [HOME, PLANS]);
    }).pipe(onThisComputer)
  );

  it.effect("follow a page that is renamed", () =>
    Effect.gen(function* () {
      yield* drawer;
      yield* refresh;
      yield* project(
        Effect.flatMap(PagesService, (p) =>
          p.rename("orders.page.json", "Invoices")
        )
      );
      yield* refresh;
      const { computer } = yield* folders;
      assert.deepStrictEqual(yield* computer.all, [
        HOME,
        "invoices.page.png",
        PLANS,
      ]);
    }).pipe(onThisComputer)
  );

  it.effect(
    "keep the one of a page that is renamed until its new one is drawn",
    () =>
      Effect.gen(function* () {
        yield* openedOver(
          { [HOME]: OF_1_0_0, [ORDERS]: OF_1_0_0, [PLANS]: OF_1_0_0 },
          TO_COMPUTER
        );
        yield* project(
          Effect.flatMap(PagesService, (p) =>
            p.rename("orders.page.json", "Invoices")
          )
        );
        // Nothing draws.
        yield* refresh;
        const { computer } = yield* folders;
        assert.deepStrictEqual(yield* computer.all, [HOME, ORDERS, PLANS]);
      }).pipe(inA({ pictureBrowser: undefined }))
  );

  it.effect("follow a page that is moved to another canvas", () =>
    Effect.gen(function* () {
      yield* drawer;
      yield* refresh;
      yield* project(
        Effect.flatMap(PagesService, (p) =>
          p.copyTo(["orders.page.json"], { canvas: "shop" }, true)
        )
      );
      yield* refresh;
      const { computer } = yield* folders;
      assert.deepStrictEqual(yield* computer.all, [
        HOME,
        "shop/orders.page.png",
        PLANS,
      ]);
    }).pipe(onThisComputer)
  );

  it.effect(
    "are drawn again by themselves when an earlier version drew them",
    () =>
      Effect.gen(function* () {
        yield* drawer;
        yield* openedOver({ [HOME]: OF_1_0_0 }, TO_COMPUTER);
        yield* refresh;
        assert.include(yield* companions, { earlier: 0, upToDate: 3 });
      }).pipe(off)
  );
});

describe("page PNGs on this computer whose drawer says no layers", () => {
  it.effect("are drawn once, not by every pass", () =>
    Effect.gen(function* () {
      yield* aPicturePage;
      assert.lengthOf((yield* refresh).drawn, 3);
      assert.lengthOf((yield* refresh).drawn, 0);
    }).pipe(onThisComputer)
  );

  it.effect("are drawn again once the project is opened again", () =>
    Effect.gen(function* () {
      yield* aPicturePage;
      yield* refresh;
      const { reopen } = yield* ProjectFixture;
      yield* reopen(TO_OFF);
      yield* reopen(TO_COMPUTER);
      assert.lengthOf((yield* refresh).drawn, 3);
    }).pipe(onThisComputer)
  );
});

describe("page PNGs, once the other place is chosen", () => {
  it.effect(
    "move out of the repository as they are, with nothing drawing",
    () =>
      Effect.gen(function* () {
        const { computer, designs } = yield* folders;
        const { reopen } = yield* ProjectFixture;
        const served = yield* drawer;
        yield* refresh;
        const before = yield* Effect.forEach([HOME, PLANS], designs.read);
        yield* reopen(TO_COMPUTER);
        yield* refresh;
        assert.deepStrictEqual(yield* designs.all, []);
        assert.deepStrictEqual(
          yield* Effect.forEach([HOME, PLANS], computer.read),
          before
        );
        assert.lengthOf(served, 3);
      }).pipe(inRepository)
  );

  it.effect("move beside their pages as they are, with nothing drawing", () =>
    Effect.gen(function* () {
      const { computer, designs } = yield* folders;
      const { reopen } = yield* ProjectFixture;
      const served = yield* drawer;
      yield* refresh;
      const before = yield* Effect.forEach([HOME, PLANS], computer.read);
      yield* reopen(TO_REPOSITORY);
      yield* refresh;
      assert.deepStrictEqual(yield* computer.all, []);
      assert.deepStrictEqual(
        yield* Effect.forEach([HOME, PLANS], designs.read),
        before
      );
      assert.lengthOf(served, 3);
    }).pipe(onThisComputer)
  );

  it.effect("leave a PNG Ultrapaint did not save beside its page", () =>
    Effect.gen(function* () {
      yield* openedOver({ [HOME]: PLAIN, [ORDERS]: OF_1_0_0 }, TO_COMPUTER);
      const { computer, designs } = yield* folders;
      assert.deepStrictEqual(yield* designs.all, [HOME]);
      assert.deepStrictEqual(yield* designs.read(HOME), Buffer.from(PLAIN));
      assert.deepStrictEqual(yield* computer.all, [ORDERS]);
    }).pipe(off)
  );

  it.effect("leave the ones whose place someone else's file has", () =>
    Effect.gen(function* () {
      yield* drawer;
      yield* refresh;
      yield* openedOver({ [HOME]: PLAIN }, TO_REPOSITORY);
      const { computer, designs } = yield* folders;
      assert.deepStrictEqual(yield* designs.read(HOME), Buffer.from(PLAIN));
      assert.deepStrictEqual(yield* computer.all, [HOME]);
    }).pipe(onThisComputer)
  );

  it.effect("take that place once Redraw all may replace the file", () =>
    Effect.gen(function* () {
      yield* drawer;
      yield* refresh;
      yield* openedOver({ [HOME]: PLAIN }, TO_REPOSITORY);
      yield* redraw((yield* companions).others);
      const { computer, designs } = yield* folders;
      assert.deepStrictEqual(yield* designs.all, [HOME, ORDERS, PLANS]);
      assert.deepStrictEqual(yield* computer.all, []);
    }).pipe(onThisComputer)
  );

  it.effect("take the later of two that are both out of date", () =>
    Effect.gen(function* () {
      yield* drawer;
      yield* refresh;
      const { computer, designs } = yield* folders;
      const later = yield* computer.read(HOME);
      yield* (yield* ProjectFixture).reopen(TO_OFF);
      yield* editHome;
      yield* openedOver({ [HOME]: OF_1_0_0 }, TO_REPOSITORY);
      assert.deepStrictEqual(yield* designs.read(HOME), later);
    }).pipe(onThisComputer)
  );

  it.effect("take the one of a move that stopped halfway, and lose none", () =>
    Effect.gen(function* () {
      const { computer, designs } = yield* folders;
      yield* computer.put(HOME, OF_1_0_0);
      yield* openedOver({ [HOME]: OF_1_0_0, [ORDERS]: OF_1_0_0 }, TO_COMPUTER);
      assert.deepStrictEqual(yield* designs.all, []);
      assert.deepStrictEqual(yield* computer.all, [HOME, ORDERS]);
    }).pipe(off)
  );

  it.effect("leave someone else's beside the pages of an unsaved session", () =>
    Effect.gen(function* () {
      yield* drawer;
      yield* openedOver({ [HOME]: PLAIN }, TO_COMPUTER);
      const { others } = yield* companions;
      yield* redraw([{ file: `designs/${HOME}`, seen: "any" }, ...others]);
      const { designs } = yield* folders;
      assert.deepStrictEqual(others, []);
      assert.deepStrictEqual(yield* designs.read(HOME), Buffer.from(PLAIN));
    }).pipe(inA({ storage: "ephemeral" }))
  );

  it.effect(
    "stay in the repository while an unsaved session is not saved",
    () =>
      Effect.gen(function* () {
        const { repo } = yield* ProjectFixture;
        const fs = yield* FileSystem.FileSystem;
        const { designs } = yield* folders;
        const storage = yield* Storage;
        yield* drawer;
        yield* openedOver({ [HOME]: OF_1_0_0 }, TO_COMPUTER);
        yield* refresh;
        assert.deepStrictEqual(yield* designs.all, [HOME]);
        // Saved, its state is beside the settings: a pass moves them there.
        yield* storage.promote(`${repo}/ultrapaint.config.json`);
        yield* refresh;
        assert.deepStrictEqual(yield* designs.all, []);
        assert.isTrue(
          yield* fs.exists(`${repo}/.ultrapaint/page-pngs/${HOME}`)
        );
      }).pipe(inA({ storage: "ephemeral" }))
  );

  it.effect(
    "stay where they are when the disk is full, and move once it is not",
    () => {
      let full = false;
      const filling = (fs: FileSystem.FileSystem): FileSystem.FileSystem => ({
        ...fs,
        writeFile: (file, bytes, options) =>
          Effect.suspend(() =>
            full && file.includes("page-pngs")
              ? Effect.fail(
                  PlatformError.systemError({
                    _tag: "WriteZero",
                    description: "no space left on device",
                    method: "writeFile",
                    module: "FileSystem",
                    pathOrDescriptor: file,
                  })
                )
              : fs.writeFile(file, bytes, options)
          ),
      });
      return Effect.gen(function* () {
        const { computer, designs } = yield* folders;
        yield* drawer;
        full = true;
        yield* openedOver({ [HOME]: OF_1_0_0 }, TO_COMPUTER);
        assert.deepStrictEqual(
          yield* designs.read(HOME),
          Buffer.from(OF_1_0_0)
        );
        full = false;
        yield* refresh;
        assert.deepStrictEqual(yield* designs.all, []);
        assert.include(yield* computer.all, HOME);
      }).pipe(inA({ fileSystem: filling }));
    }
  );

  it.effect("move out of a designs folder that is a link", () =>
    Effect.gen(function* () {
      const { repo, reopen } = yield* ProjectFixture;
      const fs = yield* FileSystem.FileSystem;
      yield* fs.rename(`${repo}/designs`, `${repo}/real`);
      yield* fs.symlink(`${repo}/real`, `${repo}/designs`);
      yield* fs.writeFile(`${repo}/real/${HOME}`, OF_1_0_0);
      yield* reopen(TO_COMPUTER);
      const { computer } = yield* folders;
      assert.isFalse(yield* fs.exists(`${repo}/real/${HOME}`));
      assert.isTrue(yield* fs.exists(`${repo}/real/home.page.json`));
      assert.deepStrictEqual(yield* computer.all, [HOME]);
    }).pipe(off)
  );

  it.effect(
    "stay where they are when PNGs are turned off, and are all removed in one call",
    () =>
      Effect.gen(function* () {
        const { computer, designs } = yield* folders;
        const { reopen } = yield* ProjectFixture;
        const { client } = yield* TestEnv;
        yield* drawer;
        yield* refresh;
        yield* reopen(TO_OFF);
        yield* designs.put(ORDERS, OF_1_0_0);
        yield* designs.put(HOME, PLAIN);
        assert.strictEqual((yield* companions).written, 4);
        assert.deepStrictEqual(
          yield* client["pages.removeCompanions"]({ kind: "png" }),
          { left: 0, removed: 4 }
        );
        assert.deepStrictEqual(yield* computer.all, []);
        assert.deepStrictEqual(yield* designs.all, [HOME]);
      }).pipe(onThisComputer)
  );
});

describe("page PNGs an earlier version left in the repository", () => {
  const upgraded = openedOver(
    { [HOME]: OF_1_0_0, [ORDERS]: OF_1_0_0, [PLANS]: PLAIN },
    TO_REPOSITORY
  );

  it.effect(
    "are told apart from those not saved by Ultrapaint, and up to date once drawn",
    () =>
      Effect.gen(function* () {
        yield* drawer;
        yield* upgraded;
        const before = yield* companions;
        assert.include(before, { earlier: 2, upToDate: 0, waiting: 0 });
        assert.deepStrictEqual(
          before.others.map(({ file }) => file),
          [`designs/${PLANS}`]
        );
        yield* redraw();
        assert.include(yield* companions, { earlier: 0, upToDate: 2 });
      }).pipe(off)
  );

  it.effect(
    "are not written over until their page changes, and then that one is",
    () =>
      Effect.gen(function* () {
        yield* drawer;
        yield* upgraded;
        assert.deepStrictEqual((yield* refresh).drawn, []);
        yield* editHome;
        assert.deepStrictEqual((yield* refresh).drawn, [`designs/${HOME}`]);
        const { designs } = yield* folders;
        assert.deepStrictEqual(
          yield* designs.read(ORDERS),
          Buffer.from(OF_1_0_0)
        );
      }).pipe(off)
  );

  it.effect("are all drawn by Redraw all, which says how far it is", () =>
    Effect.gen(function* () {
      yield* drawer;
      yield* upgraded;
      const { client } = yield* TestEnv;
      const heard = yield* subscribed(
        client["events.pagePngs"]().pipe(Stream.take(3), Stream.runCollect)
      );
      assert.deepStrictEqual(yield* redraw(), { drawn: 2, left: 0 });
      assert.deepStrictEqual(
        (yield* Fiber.join(heard)).map(({ redrawing }) => redrawing),
        [{ done: 0, total: 2 }, { done: 1, total: 2 }, null]
      );
      const { designs } = yield* folders;
      assert.isNotNull(
        readPngText(yield* designs.read(ORDERS), "ultrapaint-layers")
      );
    }).pipe(off)
  );

  it.effect("tell a window opened meanwhile how far Redraw all is", () =>
    Effect.gen(function* () {
      yield* upgraded;
      const { client } = yield* TestEnv;
      const started = yield* subscribed(
        client["events.pagePngs"]().pipe(Stream.take(1), Stream.runCollect)
      );
      assert.isNull((yield* companions).redrawing);
      // Nothing draws yet, so it waits at the first.
      const redrawn = yield* Effect.forkChild(redraw());
      yield* Fiber.join(started);
      assert.deepStrictEqual((yield* companions).redrawing, {
        done: 0,
        total: 2,
      });
      yield* drawer;
      assert.deepStrictEqual(yield* Fiber.join(redrawn), { drawn: 2, left: 0 });
      assert.isNull((yield* companions).redrawing);
    }).pipe(off)
  );

  it.effect(
    "leave those not saved by Ultrapaint as they are without a yes",
    () =>
      Effect.gen(function* () {
        yield* drawer;
        yield* upgraded;
        yield* redraw();
        const { designs } = yield* folders;
        assert.deepStrictEqual(yield* designs.read(PLANS), Buffer.from(PLAIN));
      }).pipe(off)
  );

  it.effect("are not all written over by an editor that says no layers", () =>
    Effect.gen(function* () {
      yield* aPicturePage;
      yield* upgraded;
      const { reason, ...counts } = yield* redraw();
      assert.deepStrictEqual(counts, { drawn: 0, left: 2 });
      assert.include(reason, "Reload it");
      const { designs } = yield* folders;
      assert.deepStrictEqual(
        yield* designs.read(ORDERS),
        Buffer.from(OF_1_0_0)
      );
    }).pipe(off)
  );

  it.effect("replace those too after a yes", () =>
    Effect.gen(function* () {
      yield* drawer;
      yield* upgraded;
      const { others } = yield* companions;
      assert.deepStrictEqual(yield* redraw(others), { drawn: 3, left: 0 });
      assert.include(yield* companions, { upToDate: 3 });
    }).pipe(off)
  );

  it.effect("leave one that changed between the count and the yes", () =>
    Effect.gen(function* () {
      yield* drawer;
      yield* upgraded;
      const { others } = yield* companions;
      const { designs } = yield* folders;
      const another = withPngText(PLAIN, "Title", "Another picture");
      yield* designs.put(PLANS, another);
      const { reason, ...counts } = yield* redraw(others);
      assert.deepStrictEqual(yield* designs.read(PLANS), Buffer.from(another));
      assert.deepStrictEqual(counts, { drawn: 2, left: 1 });
      assert.include(reason, "left as it is");
    }).pipe(off)
  );

  it.effect(
    "give their place on this computer after a yes, one not Ultrapaint's gone from beside its page",
    () =>
      Effect.gen(function* () {
        yield* drawer;
        yield* openedOver({ [PLANS]: PLAIN }, TO_COMPUTER);
        yield* redraw((yield* companions).others);
        const { computer, designs } = yield* folders;
        assert.deepStrictEqual(yield* designs.all, []);
        assert.deepStrictEqual(yield* computer.all, [HOME, ORDERS, PLANS]);
      }).pipe(off)
  );

  it.effect(
    "stay as they are when nothing can draw, which Redraw all says",
    () =>
      Effect.gen(function* () {
        yield* upgraded;
        const { others } = yield* companions;
        const { reason, ...counts } = yield* redraw(others);
        assert.deepStrictEqual(counts, { drawn: 0, left: 3 });
        assert.include(reason, "browser");
        const { designs } = yield* folders;
        assert.deepStrictEqual(
          yield* designs.read(HOME),
          Buffer.from(OF_1_0_0)
        );
        assert.deepStrictEqual(yield* designs.read(PLANS), Buffer.from(PLAIN));
      }).pipe(inA({ pictureBrowser: undefined }))
  );

  it.effect(
    "are left by a Redraw all the settings end, which says how many",
    () =>
      Effect.gen(function* () {
        const asked = yield* Deferred.make<void>();
        const { reopen } = yield* ProjectFixture;
        // It is asked for a picture, and does not answer.
        yield* aPicturePageWith(() => {
          Deferred.doneUnsafe(asked, Effect.void);
          throw new Error("never drawn");
        });
        yield* upgraded;
        const answer = yield* Effect.forkScoped(redraw());
        yield* Deferred.await(asked);
        yield* reopen(TO_OFF);
        const { drawn, left, reason } = yield* Fiber.join(answer);
        assert.deepStrictEqual({ drawn, left }, { drawn: 0, left: 2 });
        assert.include(reason, "settings changed");
      }).pipe(off)
  );
});

/** An open editor, drawing every page asked. */
const anEditor = Effect.gen(function* () {
  const screenshots = yield* Screenshots;
  yield* screenshots.requests.pipe(
    Stream.runForEach(({ requestId }) =>
      screenshots.deliver({
        dataUrl: `data:image/png;base64,${TINY_PNG}`,
        requestId,
      })
    ),
    Effect.forkScoped({ startImmediately: true })
  );
});

/** A page's file that does not read, at its path in the designs. */
const broken = Effect.fnUntraced(function* (file: string) {
  const { repo } = yield* ProjectFixture;
  const fs = yield* FileSystem.FileSystem;
  yield* fs.writeFileString(`${repo}/designs/${file}`, "{");
});

const catchUp = (earlier: boolean, replace: readonly OtherPng[] = []) =>
  project(
    Effect.flatMap(PagePngs, (pngs) => pngs.catchUp({ earlier, replace }))
  );

describe("page PNGs brought up to date in one call", () => {
  it.effect("have those missing drawn, and an earlier version's left", () =>
    Effect.gen(function* () {
      yield* drawer;
      yield* openedOver({ [HOME]: OF_1_0_0 }, TO_REPOSITORY);
      assert.deepStrictEqual(yield* catchUp(false), []);
      const { designs } = yield* folders;
      assert.deepStrictEqual(yield* designs.all, [HOME, ORDERS, PLANS]);
      assert.deepStrictEqual(yield* designs.read(HOME), Buffer.from(OF_1_0_0));
    }).pipe(off)
  );

  it.effect("say of each page not drawn why, its old PNG still there", () =>
    Effect.gen(function* () {
      yield* openedOver({ [HOME]: OF_1_0_0 }, TO_REPOSITORY);
      const undrawn = yield* catchUp(true);
      assert.deepStrictEqual(
        undrawn.map(({ page }) => page),
        [
          "designs/home.page.json",
          "designs/orders.page.json",
          "designs/shop/plans.page.json",
        ]
      );
      for (const { reason } of undrawn) {
        assert.include(reason, "browser");
      }
      const { designs } = yield* folders;
      assert.deepStrictEqual(yield* designs.read(HOME), Buffer.from(OF_1_0_0));
    }).pipe(inA({ pictureBrowser: undefined }))
  );

  it.effect("lose those of pages gone, once every page has its own", () =>
    Effect.gen(function* () {
      yield* drawer;
      yield* openedOver({ "old.page.png": OF_1_0_0 }, TO_REPOSITORY);
      yield* catchUp(true);
      const { designs } = yield* folders;
      assert.deepStrictEqual(yield* designs.all, [HOME, ORDERS, PLANS]);
    }).pipe(off)
  );

  it.effect("say which pages do not read and have none", () =>
    Effect.gen(function* () {
      yield* drawer;
      yield* broken("orders.page.json");
      yield* (yield* ProjectFixture).reopen(TO_REPOSITORY);
      yield* catchUp(true);
      const { elsewhere, state, unread } = yield* project(
        Effect.flatMap(PagePngs, (pngs) => pngs.report)
      );
      assert.deepStrictEqual(unread, ["designs/orders.page.json"]);
      assert.include(state, { earlier: 0, upToDate: 2, waiting: 0 });
      assert.strictEqual(elsewhere, 0);
    }).pipe(off)
  );

  it.effect("say how many could not leave the other place", () =>
    Effect.gen(function* () {
      const { computer } = yield* folders;
      yield* computer.put(HOME, OF_1_0_0);
      yield* broken("orders.page.json");
      yield* computer.put("gone.page.png", OF_1_0_0);
      yield* (yield* ProjectFixture).reopen(TO_REPOSITORY);
      const { elsewhere } = yield* project(
        Effect.flatMap(PagePngs, (pngs) => pngs.report)
      );
      assert.strictEqual(elsewhere, 1);
    }).pipe(off)
  );

  it.effect("tell the others of a place before it is the one in force", () =>
    Effect.gen(function* () {
      const { designs } = yield* folders;
      yield* designs.put(PLANS, PLAIN);
      const others = yield* project(
        Effect.flatMap(PagePngs, (pngs) => pngs.othersIn("repository"))
      );
      assert.deepStrictEqual(
        others.map(({ abs, file }) => ({ abs, file })),
        [{ abs: `${designs.dir}/${PLANS}`, file: `designs/${PLANS}` }]
      );
    }).pipe(off)
  );
});

describe("page PNGs of a server started for a command", () => {
  const quietly = inA({ quiet: true });

  it.effect("stay where they are when the project opens", () =>
    Effect.gen(function* () {
      yield* openedOver({ [HOME]: OF_1_0_0 }, TO_COMPUTER);
      const { computer, designs } = yield* folders;
      assert.deepStrictEqual(yield* designs.all, [HOME]);
      assert.deepStrictEqual(yield* computer.all, []);
    }).pipe(quietly)
  );

  it.effect("move and are drawn once an editor is open", () =>
    Effect.gen(function* () {
      yield* openedOver({ [HOME]: OF_1_0_0 }, TO_COMPUTER);
      const { computer, designs } = yield* folders;
      const { client } = yield* TestEnv;
      const told = yield* subscribed(
        client["events.pagePngs"]().pipe(Stream.take(1), Stream.runCollect)
      );
      yield* editHome;
      yield* TestClock.adjust("5 seconds");
      assert.deepStrictEqual(yield* designs.all, [HOME]);
      yield* anEditor;
      // The moment the designs are given to settle starts once the editor was seen.
      yield* TestClock.adjust("2 seconds").pipe(
        Effect.repeat({ until: () => told.pollUnsafe() !== undefined })
      );
      assert.deepStrictEqual(yield* designs.all, []);
      assert.deepStrictEqual(yield* computer.all, [HOME, ORDERS, PLANS]);
    }).pipe(quietly)
  );
});
