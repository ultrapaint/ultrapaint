import path from "node:path";
import { assert, describe } from "@effect/vitest";
import { REPOSITORY_CODE } from "@ultrapaint/contracts/sources";
import { Effect, Fiber, FileSystem, Option, Stream } from "effect";
import { TestClock } from "effect/testing";
import { EventBus } from "./events.ts";
import {
  OpenProject,
  ProjectManager,
  type ProjectServices,
} from "./project.ts";
import { DesignSystemService } from "./services/design-system.ts";
import { ImplementationService } from "./services/implementation.ts";
import { heardOf, ProjectFixture, withProject } from "./testing/project.ts";
import { slowIt as it } from "./testing/slow-it.ts";

const HOME = "home.page.json";
const ABOUT = "about.page.json";

/** A page with one heading saying `text`. */
const pageSaying = (text: string) =>
  `${JSON.stringify({
    root: {
      children: [
        { id: "heading", level: 1, role: "heading", text, type: "text" },
      ],
      id: "root",
      padding: 16,
      type: "page",
    },
    version: 1,
  })}\n`;

/** A canvas whose text is set in the font token `font` where it names none. */
const canvasIn = (font: string) =>
  `${JSON.stringify({ defaults: { font: `$${font}` }, frames: {}, version: 1 })}\n`;

const inProject = <A, E>(effect: Effect.Effect<A, E, ProjectServices>) =>
  Effect.flatMap(OpenProject, (project) => project.use(effect));

const implementation = <A, E>(
  use: (service: ImplementationService["Service"]) => Effect.Effect<A, E>
) => inProject(Effect.flatMap(ImplementationService, use));

/** A file system that notes each file read whole, for a test to look at. */
const noting = () => {
  const read: string[] = [];
  return {
    fileSystem: (fs: FileSystem.FileSystem): FileSystem.FileSystem => ({
      ...fs,
      readFileString: (file, encoding) =>
        Effect.suspend(() => {
          read.push(file);
          return fs.readFileString(file, encoding);
        }),
    }),
    /** Those of `names` in the designs directory read since this was last asked, a name per read. */
    since: (...names: string[]) =>
      read
        .splice(0)
        .flatMap((file) =>
          names.filter((name) =>
            file.endsWith(`${path.sep}designs${path.sep}${name}`)
          )
        ),
  };
};

describe("the implementation list", () => {
  it.effect(
    "reads a canvas's comments once, however many pages the canvas has",
    () => {
      const files = noting();
      return withProject({
        fileSystem: files.fileSystem,
        files: {
          [`designs/${ABOUT}`]: pageSaying("About"),
          "designs/comments.json": '{ "comments": [], "version": 1 }\n',
        },
      })(
        Effect.gen(function* () {
          files.since();
          const { items } = yield* implementation((s) => s.list);
          assert.sameMembers(
            items.map((item) => item.target),
            [ABOUT, HOME]
          );
          assert.deepStrictEqual(files.since("comments.json"), [
            "comments.json",
          ]);
        })
      );
    }
  );

  it.effect("reads a page again only when its file was written since", () => {
    const files = noting();
    const pagesRead = () => files.since(HOME, ABOUT);
    return withProject({
      fileSystem: files.fileSystem,
      files: { [`designs/${ABOUT}`]: pageSaying("About") },
    })(
      Effect.gen(function* () {
        const { repo } = yield* ProjectFixture;
        const fs = yield* FileSystem.FileSystem;
        yield* implementation((s) => s.mark(ABOUT, ["ui/button.tsx"]));
        const statusOf = Effect.map(
          implementation((s) => s.list),
          ({ items }) => items.find((item) => item.target === ABOUT)?.status
        );
        assert.strictEqual(yield* statusOf, "implemented");
        files.since();
        assert.strictEqual(yield* statusOf, "implemented");
        assert.deepStrictEqual(pagesRead(), []);

        // Written as an agent writes it: on disk, past the editor.
        yield* fs.writeFileString(
          path.join(repo, "designs", ABOUT),
          pageSaying("About us")
        );
        files.since();
        assert.strictEqual(yield* statusOf, "changed");
        const read = pagesRead();
        assert.include(read, ABOUT);
        assert.notInclude(read, HOME);
      })
    );
  });

  it.effect(
    "names the font a design's text inherits among the tokens it waits on: the canvas's, else the design system's own",
    () =>
      withProject({
        files: {
          "designs/canvas.json": canvasIn("font-display"),
          "designs/components/Button.component.json": `${JSON.stringify({
            base: {},
            name: "Button",
            origin: "system",
            states: {},
            variants: {},
            version: 1,
          })}\n`,
          "styles/app.css": "@theme {\n  --radius-md: 8px;\n}\n",
        },
        settings: {
          code: [{ ...REPOSITORY_CODE, stylesheets: ["styles/app.css"] }],
        },
      })(
        Effect.gen(function* () {
          const fonts = [
            { name: "font-display", value: "Fraunces, serif" },
            { name: "font-sans", value: "Inter, sans-serif" },
          ];
          yield* inProject(
            Effect.flatMap(DesignSystemService, (d) =>
              d.write({
                colors: [],
                radius: [],
                shadows: [],
                spacing: { base: "0.25rem" },
                typography: { fonts, sizes: [], styles: [], weights: [] },
                version: 1,
              })
            )
          );
          const waitsOn = (target: string) =>
            Effect.map(
              implementation((s) => s.item(target)),
              (item) => item.tokens
            );
          assert.deepStrictEqual(yield* waitsOn(HOME), ["font-display"]);
          assert.deepStrictEqual(yield* waitsOn("component:Button"), [
            "font-sans",
          ]);
        })
      )
  );

  it.effect(
    "is told to the editors when the font its pages inherit changed in the canvas",
    () =>
      withProject({
        files: { "styles/app.css": "@theme {\n  --radius-md: 8px;\n}\n" },
        settings: {
          code: [{ ...REPOSITORY_CODE, stylesheets: ["styles/app.css"] }],
        },
      })(
        Effect.gen(function* () {
          const fonts = [
            { name: "font-display", value: "Fraunces, serif" },
            { name: "font-sans", value: "Inter, sans-serif" },
          ];
          yield* inProject(
            Effect.flatMap(DesignSystemService, (d) =>
              d.write({
                colors: [],
                radius: [],
                shadows: [],
                spacing: { base: "0.25rem" },
                typography: { fonts, sizes: [], styles: [], weights: [] },
                version: 1,
              })
            )
          );
          const events = yield* EventBus;
          const fs = yield* FileSystem.FileSystem;
          const { repo } = yield* ProjectFixture;
          const toldOnce = Effect.fnUntraced(function* (font: string) {
            const heard = yield* Effect.forkScoped(
              events.subscribe("implementation").pipe(
                Stream.map(
                  ({ items }) =>
                    items.find((item) => item.target === HOME)?.tokens
                ),
                Stream.filter((tokens) => tokens?.[0] === font),
                Stream.runHead
              ),
              { startImmediately: true }
            );
            yield* fs.writeFileString(
              path.join(repo, "designs", "canvas.json"),
              canvasIn(font)
            );
            const seen = yield* Effect.forkScoped(
              Stream.runHead(events.subscribe("document")),
              { startImmediately: true }
            );
            yield* heardOf("designs/canvas.json");
            yield* Fiber.join(seen);
            // The editors are told once the changes have settled.
            yield* TestClock.adjust("1 second");
            assert.isTrue(Option.isSome(yield* Fiber.join(heard)));
          });
          yield* toldOnce("font-display");
          yield* toldOnce("font-sans");
          // What the design system's own write still had to tell went with the first two: only
          // the canvas's font can bring this list.
          yield* toldOnce("font-display");
        })
      )
  );

  it.effect("is told to the editors only when it changed", () =>
    withProject()(
      Effect.gen(function* () {
        const events = yield* EventBus;
        // Started at once, the fiber has subscribed by the time the fork returns.
        const heard = yield* Effect.forkScoped(
          events.subscribe("implementation").pipe(
            Stream.map(
              ({ items }) => items.find((item) => item.target === HOME)?.status
            ),
            Stream.take(2),
            Stream.runCollect
          ),
          { startImmediately: true }
        );
        yield* implementation((s) => s.setReady(HOME, true));
        // Ready already: the list is the one the editors have.
        yield* implementation((s) => s.setReady(HOME, true));
        yield* implementation((s) => s.setReady(HOME, false));
        assert.deepStrictEqual(
          [...(yield* Fiber.join(heard))],
          ["ready", "draft"]
        );
      })
    )
  );

  it.effect(
    "links a design to files of another code source by its name, and sees them change",
    () =>
      withProject({ files: { [`designs/${ABOUT}`]: pageSaying("About") } })(
        Effect.gen(function* () {
          const fs = yield* FileSystem.FileSystem;
          const { settings } = yield* ProjectFixture;
          const api = yield* fs.realPath(yield* fs.makeTempDirectoryScoped());
          yield* fs.writeFileString(path.join(api, "orders.ts"), "one\n");
          const saved = yield* (yield* ProjectManager).set({
            ...settings,
            code: [
              ...settings.code,
              { ...REPOSITORY_CODE, folder: api, name: "api" },
            ],
          });
          assert.deepStrictEqual(saved.problems, []);

          const marked = yield* implementation((s) =>
            s.mark(ABOUT, [path.join(api, "orders.ts"), "ui/button.tsx"])
          );
          assert.deepStrictEqual(marked.files, [
            "api:orders.ts",
            "ui/button.tsx",
          ]);

          yield* fs.writeFileString(path.join(api, "orders.ts"), "two\n");
          const { items } = yield* implementation((s) => s.list);
          assert.deepStrictEqual(
            items.find((item) => item.target === ABOUT)?.changedFiles,
            ["api:orders.ts"]
          );
        })
      )
  );

  it.effect("refuses a file that leaves the code source it names", () =>
    withProject({ files: { [`designs/${ABOUT}`]: pageSaying("About") } })(
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const { settings } = yield* ProjectFixture;
        const api = yield* fs.realPath(yield* fs.makeTempDirectoryScoped());
        yield* (yield* ProjectManager).set({
          ...settings,
          code: [
            ...settings.code,
            { ...REPOSITORY_CODE, folder: api, name: "api" },
          ],
        });
        const across = yield* Effect.flip(
          implementation((s) => s.mark(ABOUT, ["api:../elsewhere.ts"]))
        );
        assert.strictEqual(
          across.message,
          "path escapes api: api:../elsewhere.ts"
        );
      })
    )
  );
});
