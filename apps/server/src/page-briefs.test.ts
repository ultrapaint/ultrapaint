import { assert, describe } from "@effect/vitest";
import { APP_FROM, SYSTEM_FROM } from "@ultrapaint/contracts/component-names";
import { emptyDesignSystem } from "@ultrapaint/contracts/design-system";
import { emptySystemComponent } from "@ultrapaint/contracts/testing/components";
import { Effect, FileSystem } from "effect";
import { OpenProject, type ProjectServices } from "./project.ts";
import { CommentsService } from "./services/comments.ts";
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
        const said = [
          yield* textOf("home.page.md"),
          yield* textOf("plans.page.md"),
        ];
        assert.include(said[0], "Greets by first name");
        assert.include(said[1], "777 px");
        yield* fs.writeFileString(`${repo}/designs/${file}`, "<<<<<<< HEAD\n");
        assert.deepStrictEqual(yield* refreshed, { removed: [], written: [] });
        assert.deepStrictEqual(
          [yield* textOf("home.page.md"), yield* textOf("plans.page.md")],
          said
        );
      }).pipe(
        withProject({
          files: {
            ...FILES,
            "designs/design-system.json": JSON.stringify(emptyDesignSystem()),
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

  it.effect("show the page's picture while PNGs are kept", () =>
    Effect.gen(function* () {
      yield* refreshed;
      const text = yield* textOf("home.page.md");
      assert.include(text, "](<home.page.png>)");
      assert.include(text, "npx ultrapaint inspect designs/home.page.png");
    }).pipe(withProject({ settings: { pageBriefs: true, pagePngs: true } }))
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
        assert.deepStrictEqual(yield* client["pages.companions"](), {
          brief: 2,
          png: 0,
        });
        assert.deepStrictEqual(
          yield* client["pages.removeCompanions"]({ kind: "brief" }),
          { left: 0, removed: 2 }
        );
        assert.deepStrictEqual(yield* client["pages.companions"](), {
          brief: 0,
          png: 0,
        });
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
