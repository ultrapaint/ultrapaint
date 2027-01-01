import path from "node:path";
import { assert, describe } from "@effect/vitest";
import { onGrid, overlapsOf } from "@ultrapaint/contracts/canvas-layout";
import type { CanvasLayout } from "@ultrapaint/contracts/pages";
import { REPOSITORY_CODE } from "@ultrapaint/contracts/sources";
import { allTokens } from "@ultrapaint/contracts/token-table";
import { renderTemplate } from "@ultrapaint/design-document/factories";
import { Effect, Fiber, FileSystem, Option, Stream } from "effect";
import { EventBus } from "./events.ts";
import { OpenProject, ProjectManager } from "./project.ts";
import { DesignSystemService } from "./services/design-system.ts";
import { EditService } from "./services/edit.ts";
import { EditorTools } from "./services/mcp/route.ts";
import { PagesService } from "./services/pages.ts";
import { callTool, ProjectFixture, withProject } from "./testing/project.ts";
import { slowIt as it } from "./testing/slow-it.ts";

const THEME = `@theme {
  --color-ink: #111827;
}
`;

/** A canvas whose Home page has a frame at the origin and a phone's view beside it. */
const HOME_WITH_A_VIEW: CanvasLayout = {
  frames: {
    "home.page.json": {
      height: 900,
      preset: "desktop",
      views: [{ height: 844, id: "w390", width: 390, x: 1520, y: 0 }],
      width: 1440,
      x: 0,
      y: 0,
    },
  },
  version: 1,
};

const pages = <A, E>(
  f: (service: PagesService["Service"]) => Effect.Effect<A, E>
) =>
  Effect.flatMap(OpenProject, (project) =>
    project.use(Effect.flatMap(PagesService, f))
  );

const designSystem = <A, E>(
  f: (service: DesignSystemService["Service"]) => Effect.Effect<A, E>
) =>
  Effect.flatMap(OpenProject, (project) =>
    project.use(Effect.flatMap(DesignSystemService, f))
  );

/** Each test on a project of its own (docs/TESTING.md rule 3). */
describe("a project in-process", () => {
  it.effect("makes, renames and lists pages, and writes their files", () =>
    withProject()(
      Effect.gen(function* () {
        const { repo } = yield* ProjectFixture;
        const fs = yield* FileSystem.FileSystem;
        const made = yield* pages((p) =>
          p.create("", { name: "Plans", route: "/plans" }, "blank")
        );
        assert.strictEqual(made.route, "/plans");
        assert.isTrue(
          yield* fs.exists(path.join(repo, "designs/plans.page.json"))
        );
        const renamed = yield* pages((p) => p.rename(made.id, "Pricing"));
        assert.strictEqual(renamed.route, "/plans");
        const listed = yield* pages((p) => p.list);
        assert.deepStrictEqual(
          listed.pages.map((p) => [p.name, p.route]).sort(),
          [
            ["Home", "/home"],
            ["Pricing", "/plans"],
          ]
        );
        assert.isFalse(
          yield* fs.exists(path.join(repo, "designs/plans.page.json"))
        );
      })
    )
  );

  it.effect(
    "calls an MCP tool's handler without a socket, as the thread that calls it",
    () =>
      withProject()(
        Effect.gen(function* () {
          const events = yield* EventBus;
          const listed = yield* callTool(EditorTools, "list_pages", {});
          assert.include(
            listed.pages.map((p) => p.file),
            "designs/home.page.json"
          );
          const refused = yield* Effect.flip(
            callTool(EditorTools, "create_page", {
              name: "Fancy",
              template: "fancy",
            })
          );
          assert.include(refused.message, "blank, centered, page");
          // The editor is told which thread focuses where: the calling thread is the tool's.
          // Started at once, the fiber has subscribed by the time the fork returns.
          const focused = yield* Effect.forkScoped(
            Stream.runHead(events.subscribe("agent.focus")),
            { startImmediately: true }
          );
          yield* callTool(EditorTools, "focus", { route: "/home" }, "t-1");
          assert.deepStrictEqual(Option.getOrNull(yield* Fiber.join(focused)), {
            pageId: "home.page.json",
            route: "/home",
            threadId: "t-1",
          });
        })
      )
  );

  it.effect(
    "reads the code's tokens into the design system, and sets one",
    () =>
      withProject({
        files: { "styles/app.css": THEME },
        settings: {
          code: [{ ...REPOSITORY_CODE, stylesheets: ["styles/app.css"] }],
        },
      })(
        Effect.gen(function* () {
          const { repo } = yield* ProjectFixture;
          const fs = yield* FileSystem.FileSystem;
          yield* designSystem((d) => d.detect);
          const tokenOf = Effect.map(
            designSystem((d) => d.get),
            ({ designSystem: ds }) =>
              ds
                ? allTokens(ds).find((t) => t.name === "color-ink")?.value
                : null
          );
          assert.strictEqual(yield* tokenOf, "#111827");
          yield* designSystem((d) =>
            d.edit([{ name: "color-ink", op: "setValue", value: "#333333" }])
          );
          assert.strictEqual(yield* tokenOf, "#333333");
          assert.include(
            yield* fs.readFileString(
              path.join(repo, "designs/design.tokens.json")
            ),
            "#333333"
          );
        })
      )
  );

  const withHomeView = withProject({
    files: { "designs/canvas.json": JSON.stringify(HOME_WITH_A_VIEW) },
  });
  const framesNow = pages((p) => p.readCanvas("")).pipe(
    Effect.map((layout) => layout.frames)
  );

  it.effect("changes one setting on what a save under way leaves", () =>
    withProject({ storage: "file" })(
      Effect.gen(function* () {
        const manager = yield* ProjectManager;
        const { settings } = yield* manager.info;
        assert.isDefined(settings);
        // Started at once, the save is under way by the time the fork returns.
        const saving = yield* Effect.forkChild(
          manager.set({ ...settings, name: "Corner shop" }),
          { startImmediately: true }
        );
        yield* manager.update({ pagePngs: true });
        yield* Fiber.join(saving);
        const now = (yield* manager.info).settings;
        assert.strictEqual(now?.name, "Corner shop");
        assert.isTrue(now?.pagePngs);
      })
    )
  );

  it.effect("places a new page's frame past the other pages' views", () =>
    withHomeView(
      Effect.gen(function* () {
        yield* pages((p) =>
          p.createWith(
            "",
            { name: "Login" },
            renderTemplate("blank", "Login"),
            { height: 600, width: 400 }
          )
        );
        // Home's view ends at 1520 + 390: the new frame starts a gap past it.
        assert.deepStrictEqual((yield* framesNow)["login.page.json"], {
          height: 600,
          preset: "custom",
          width: 400,
          x: 1520 + 390 + 80,
          y: 0,
        });
      })
    )
  );

  it.effect(
    "sizes a page with no frame where the editor draws it, its views beside it",
    () =>
      withHomeView(
        Effect.gen(function* () {
          yield* pages((p) => p.create("", { name: "Plans" }, "blank"));
          const sized = yield* callTool(EditorTools, "set_frame", {
            frames: [{ route: "plans.page.json", views: [390] }],
          });
          assert.deepStrictEqual(sized.frames, [
            {
              file: "designs/plans.page.json",
              height: 900,
              width: 1440,
              x: 1520 + 390 + 80,
              y: 0,
            },
          ]);
          const frames = yield* framesNow;
          assert.deepStrictEqual(frames["plans.page.json"], {
            height: 900,
            preset: "desktop",
            views: [{ height: 900, id: "w390", width: 390, x: 1520, y: 0 }],
            width: 1440,
            x: 1520 + 390 + 80,
            y: 0,
          });
          // Home's frame and its view are left as they were.
          assert.deepStrictEqual(
            frames["home.page.json"],
            HOME_WITH_A_VIEW.frames["home.page.json"]
          );
        })
      )
  );

  const PRICING = JSON.stringify(renderTemplate("blank", "Pricing"));
  // Home, its view, and Pricing a gap past it: where a copy of Home beside it would go.
  const HOME_THEN_PRICING: CanvasLayout = {
    ...HOME_WITH_A_VIEW,
    frames: {
      ...HOME_WITH_A_VIEW.frames,
      "pricing.page.json": {
        height: 900,
        preset: "desktop",
        width: 1440,
        x: 1520 + 390 + 80,
        y: 0,
      },
    },
  };
  it.effect(
    "puts a copy right after its page and its views, the frames on its row past it sliding right to make room (UP-171)",
    () =>
      withProject({
        files: {
          "designs/canvas.json": JSON.stringify(HOME_THEN_PRICING),
          "designs/pricing.page.json": PRICING,
        },
      })(
        Effect.gen(function* () {
          const copy = yield* pages((p) => p.duplicate("pricing.page.json"));
          // Nothing past Pricing: its copy goes a gap past it.
          assert.deepStrictEqual((yield* framesNow)[copy.path], {
            ...HOME_THEN_PRICING.frames["pricing.page.json"],
            x: onGrid(1990 + 1440 + 80),
          });
          const homeCopy = yield* pages((p) => p.duplicate("home.page.json"));
          const frames = yield* framesNow;
          // A gap past Home's view, on the grid's nearest line; Pricing and its copy slide past it
          // by one distance, keeping their gap.
          const x = onGrid(1910 + 80);
          assert.deepStrictEqual(frames[homeCopy.path], {
            ...HOME_WITH_A_VIEW.frames["home.page.json"],
            x,
          });
          const by = x + 1910 + 80 - 1990;
          assert.strictEqual(frames["pricing.page.json"]?.x, 1990 + by);
          assert.strictEqual(frames[copy.path]?.x, onGrid(3510) + by);
          assert.deepStrictEqual(overlapsOf(frames, Object.keys(frames)), {});
          // One undo takes back the copy and the slide.
          yield* Effect.flatMap(OpenProject, (project) =>
            project.use(Effect.flatMap(EditService, (e) => e.undo))
          );
          assert.strictEqual((yield* framesNow)["pricing.page.json"]?.x, 1990);
        })
      )
  );

  it.effect(
    "keeps a page with no frame saved where it is drawn when a state or a new frame is placed, and places them past it (UP-171)",
    () =>
      withHomeView(
        Effect.gen(function* () {
          // Plans has no frame saved: drawn a gap past Home's view.
          yield* pages((p) => p.create("", { name: "Plans" }, "blank"));
          const plans = {
            height: 900,
            preset: "desktop",
            width: 1440,
            x: 1990,
            y: 0,
          };
          const state = yield* pages((p) =>
            p.createState("home.page.json", "open")
          );
          assert.deepStrictEqual((yield* framesNow)["plans.page.json"], plans);
          yield* pages((p) =>
            p.createWith(
              "",
              { name: "Login" },
              renderTemplate("blank", "Login"),
              { height: 600, width: 400 }
            )
          );
          const frames = yield* framesNow;
          assert.deepStrictEqual(frames["plans.page.json"], plans);
          // At the end of Home's row, past Plans.
          assert.strictEqual(frames[state.path]?.x, 1990 + 1440 + 80);
          assert.isDefined(frames["login.page.json"]);
          assert.deepStrictEqual(overlapsOf(frames, Object.keys(frames)), {});
        })
      )
  );

  it.effect("puts a state past every page when its row's end is taken", () =>
    withProject({
      files: {
        // Pricing a little lower than Home: on no row of Home's, but beside it.
        "designs/canvas.json": JSON.stringify({
          ...HOME_THEN_PRICING,
          frames: {
            ...HOME_THEN_PRICING.frames,
            "pricing.page.json": {
              ...HOME_THEN_PRICING.frames["pricing.page.json"],
              y: 40,
            },
          },
        }),
        "designs/pricing.page.json": PRICING,
      },
    })(
      Effect.gen(function* () {
        const state = yield* pages((p) =>
          p.createState("home.page.json", "open")
        );
        assert.deepStrictEqual((yield* framesNow)[state.path], {
          ...HOME_WITH_A_VIEW.frames["home.page.json"],
          x: 1990 + 1440 + 80,
        });
      })
    )
  );

  const DEFAULTS = { fill: "$color-background", theme: "dark" };
  it.effect(
    "keeps what the canvas's pages are drawn in when its frames are written",
    () =>
      withProject({
        files: {
          "designs/canvas.json": JSON.stringify({
            ...HOME_WITH_A_VIEW,
            defaults: DEFAULTS,
          }),
        },
      })(
        Effect.gen(function* () {
          yield* callTool(EditorTools, "set_frame", {
            frames: [{ route: "home.page.json", width: 1280 }],
          });
          const layout = yield* pages((p) => p.readCanvas(""));
          assert.strictEqual(layout.frames["home.page.json"]?.width, 1280);
          assert.deepStrictEqual(layout.defaults, DEFAULTS);
        })
      )
  );
});
