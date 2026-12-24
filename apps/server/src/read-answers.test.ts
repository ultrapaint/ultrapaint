import { assert, describe } from "@effect/vitest";
import { emptyDesignSystem } from "@ultrapaint/contracts/design-system";
import type { DesignNode } from "@ultrapaint/contracts/document";
import { Effect, type Layer, type Scope } from "effect";
import { EditorTools } from "./services/mcp/route.ts";
import { TOOL_TEXT } from "./services/mcp/tool-text.ts";
import {
  callTool,
  ProjectTest,
  type ProjectTestOptions,
} from "./testing/project.ts";
import { slowIt as it } from "./testing/slow-it.ts";

/**
 * What the read tools answer (ADR 0003): the words an agent gets, small unless it asks for more,
 * and how long an ordinary answer may be.
 */
const onProject =
  (options: ProjectTestOptions = {}) =>
  <A, E>(
    name: string,
    body: () => Effect.Effect<
      A,
      E,
      Layer.Success<ReturnType<typeof ProjectTest>> | Scope.Scope
    >
  ) =>
    it.effect(name, () =>
      body().pipe(Effect.provide(ProjectTest(options)), Effect.scoped)
    );

type Tools = typeof EditorTools.tools;
type Asked<Name extends keyof Tools & string> = Parameters<
  typeof callTool<Tools, Name>
>[2];

const refusal = <Name extends keyof Tools & string>(
  name: Name,
  parameters: Asked<Name>
) =>
  Effect.map(
    Effect.flip(callTool(EditorTools, name, parameters)),
    ({ message }) => message
  );

const wordsOf = (content: readonly { readonly text: string }[]) =>
  content.map(({ text }) => text).join("");

/** What each read tool sends an agent, as text. */
const readPage = (parameters: Asked<"read_page">) =>
  Effect.map(callTool(EditorTools, "read_page", parameters), (read) =>
    wordsOf(TOOL_TEXT.read_page(read))
  );
const listPages = (parameters: Asked<"list_pages">) =>
  Effect.map(callTool(EditorTools, "list_pages", parameters), (pages) =>
    wordsOf(TOOL_TEXT.list_pages(pages))
  );
const readFormat = (parameters: Asked<"get_document_format">) =>
  Effect.map(
    callTool(EditorTools, "get_document_format", parameters),
    (format) => wordsOf(TOOL_TEXT.get_document_format(format))
  );

const pageFile = (children: readonly DesignNode[]) =>
  `${JSON.stringify({ root: { children, id: "root", type: "page" }, version: 1 })}\n`;

/** A card as a page of a product draws one: its fields are what an outline leaves out. */
const card = (n: number): DesignNode => ({
  border: { color: "$color-border", width: 1 },
  children: [
    {
      color: "$color-foreground",
      id: `title-${n}`,
      level: 2,
      role: "heading",
      text: `Plan number ${n}`,
      textStyle: "Heading sm",
      type: "text",
    },
    {
      color: "$color-muted-foreground",
      id: `about-${n}`,
      role: "paragraph",
      size: "$text-sm",
      text: "Everything a small team needs to plan its week together, with no limit on projects.",
      type: "text",
    },
    {
      component: "Button",
      from: "@ultrapaint/system",
      id: `buy-${n}`,
      props: { size: "lg", variant: "outline" },
      text: "Choose this plan",
      type: "instance",
      width: "fill",
    },
  ],
  fill: "$color-card",
  gap: "$spacing-3",
  id: `card-${n}`,
  name: `Plan ${n}`,
  padding: "$spacing-6",
  radius: "$radius-lg",
  type: "column",
  width: "fill",
});

const PLANS = pageFile([
  {
    children: Array.from({ length: 12 }, (_, i) => card(i + 1)),
    gap: "$spacing-4",
    id: "plans",
    type: "row",
  },
]);

const HASH_RE = /^designs\/plans\.page\.json hash \w+$/;

describe("read_page's answer", () => {
  const withPlans = onProject({ files: { "designs/plans.page.json": PLANS } });
  const route = "plans.page.json";

  withPlans(
    "is the page's outline, a line a node, under the hash to change it by",
    () =>
      Effect.gen(function* () {
        const lines = (yield* readPage({ route })).split("\n");
        assert.match(lines[0] ?? "", HASH_RE);
        assert.includeMembers(lines, [
          "root page",
          " plans row",
          "  card-1 column [Plan 1]",
          '   title-1 text "Plan number 1"',
          '   about-1 text "Everything a small team needs to plan its week together, wi…"',
          '   buy-1 Button "Choose this plan"',
        ]);
      })
  );

  withPlans(
    "is a node and all inside it with every field, asked by its id",
    () =>
      Effect.gen(function* () {
        const read = JSON.parse(yield* readPage({ node: "card-3", route }));
        assert.deepStrictEqual(read.document, card(3));
        assert.isString(read.hash);
      })
  );

  withPlans("is the page with every field, asked for it in full", () =>
    Effect.gen(function* () {
      const read = JSON.parse(yield* readPage({ full: true, route }));
      assert.deepStrictEqual(read.document, JSON.parse(PLANS));
    })
  );

  withPlans("names the theme and the views the page is drawn in", () =>
    Effect.gen(function* () {
      yield* callTool(EditorTools, "write_design_system", {
        designSystem: { ...emptyDesignSystem(), themes: ["light", "dark"] },
      });
      yield* callTool(EditorTools, "set_frame", {
        frames: [{ route, theme: "dark", views: [390] }],
      });
      assert.include(
        yield* readPage({ route }),
        "\ntheme: dark\nviews: w390 390 dark\n"
      );
    })
  );

  onProject({
    files: {
      "designs/deep.page.json": pageFile(
        Array.from({ length: 40 }, (_, i) => ({
          children: Array.from({ length: 60 }, (_n, j) => ({
            id: `t-${i}-${j}`,
            role: "paragraph",
            text: "Words that go on for longer than a line of the outline gives them.",
            type: "text",
          })),
          id: `list-${i}`,
          type: "column",
        }))
      ),
    },
  })(
    "gives the upper levels of an outline too long to give whole, counting what is below",
    () =>
      Effect.gen(function* () {
        const read = yield* readPage({ route: "deep.page.json" });
        assert.include(read, "1 level down");
        assert.include(read, "\n list-39 column (+60 inside)");
        assert.notInclude(read, "t-0-0");
      })
  );
});

describe("list_pages' answer", () => {
  const withVariation = onProject({
    files: { "designs/home@bold.page.json": pageFile([]) },
  });
  /** A second canvas, with a page that has no URL. */
  const archive = Effect.gen(function* () {
    yield* callTool(EditorTools, "create_canvas", { name: "Archive" });
    yield* callTool(EditorTools, "create_page", {
      canvas: "archive",
      name: "Old",
    });
  });

  withVariation(
    "is the pages by canvas, a line each: name, file, URL and variations",
    () =>
      Effect.gen(function* () {
        yield* archive;
        assert.strictEqual(
          yield* listPages({}),
          [
            'canvas "" (Designs), files in designs/',
            "  Home: home.page.json; /home; variations Original (in use), Bold",
            'canvas "archive" (Archive), files in designs/archive/',
            "  Old: old.page.json",
          ].join("\n")
        );
      })
  );

  withVariation("is one canvas's pages, asked for it", () =>
    Effect.gen(function* () {
      yield* archive;
      const read = yield* listPages({ canvas: "archive" });
      assert.include(read, "Old: old.page.json");
      assert.notInclude(read, "Home");
    })
  );

  withVariation("names the canvases there are when one is not there", () =>
    Effect.gen(function* () {
      yield* archive;
      assert.strictEqual(
        yield* refusal("list_pages", { canvas: "nowhere" }),
        'no canvas "nowhere"; the canvases are "", "archive"'
      );
    })
  );

  withVariation(
    "gives each page's frame and bounds when they are asked for",
    () =>
      Effect.gen(function* () {
        yield* callTool(EditorTools, "set_frame", {
          frames: [{ route: "/home", views: [390] }],
        });
        const read = yield* listPages({ frames: true });
        assert.include(
          read,
          "; frame 1440x900 at 0,0; with its views 1910x900 at 0,0"
        );
        assert.notInclude(yield* listPages({}), "1440");
      })
  );
});

describe("get_document_format's answer", () => {
  const inAProject = onProject();

  inAProject("is the rules and an index of the parts, their fields named", () =>
    Effect.gen(function* () {
      const read = yield* readFormat({});
      assert.include(read, "\n- text: ");
      assert.include(read, "backdropBlur");
      assert.notInclude(read, '"properties"');
    })
  );

  inAProject("is the schema of the parts named, and of nothing else", () =>
    Effect.gen(function* () {
      const read = JSON.parse(yield* readFormat({ part: "text, animation" }));
      assert.hasAllKeys(read, ["text", "animation"]);
      assert.property(read.text.properties, "textWrap");
      assert.notProperty(read.text.properties, "padding");
      const system = JSON.parse(
        yield* readFormat({ kind: "design-system", part: "shadows" })
      );
      assert.hasAllKeys(system, ["shadows"]);
    })
  );

  inAProject("names the parts there are when one is not there", () =>
    Effect.gen(function* () {
      const said = yield* refusal("get_document_format", { part: "txt" });
      assert.include(said, "no part txt; the parts are column, group");
      assert.include(
        yield* refusal("get_document_format", {
          kind: "design-system",
          part: "text",
        }),
        "typography"
      );
    })
  );
});

/**
 * An ordinary answer's limit, in characters: an agent carries what it read for the rest of its
 * chat. Raise one only for what an agent needs in every such answer.
 */
describe("the length of an ordinary answer", () => {
  onProject({ files: { "designs/plans.page.json": PLANS } })(
    "a page's outline is at most 30% of its whole tree",
    () =>
      Effect.gen(function* () {
        const outline = yield* readPage({ route: "plans.page.json" });
        const whole = yield* readPage({ full: true, route: "plans.page.json" });
        assert.isAtMost(outline.length, whole.length * 0.3);
      })
  );

  onProject({
    files: Object.fromEntries(
      Array.from({ length: 79 }, (_, i) => [
        `designs/team-plans-${i + 1}.page.json`,
        pageFile([]),
      ])
    ),
  })("the list of 80 pages is at most 5,000 characters", () =>
    Effect.gen(function* () {
      const read = yield* listPages({});
      assert.lengthOf(read.split("\n"), 81);
      assert.isAtMost(read.length, 5000);
    })
  );

  onProject({ files: { "designs/plans.page.json": PLANS } })(
    "a filter's answer is at most 20,000, whatever it asks of the pages",
    () =>
      Effect.gen(function* () {
        const read = yield* readPage({ filter: ".root, (.root | ..)" });
        assert.isAtMost(read.length, 20_000);
        assert.include(read, "more results past 20000 characters");
      })
  );

  onProject()("the document format without a part is at most 8,000", () =>
    Effect.gen(function* () {
      for (const kind of ["page", "design-system"] as const) {
        assert.isAtMost((yield* readFormat({ kind })).length, 8000);
      }
    })
  );
});
