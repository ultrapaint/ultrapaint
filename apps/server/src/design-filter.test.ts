/**
 * An agent's filter over designs (ADR 0003): `read_page`'s `filter`, a jq program run on each page,
 * what it answers with, and what a program an agent wrote can reach and take of the machine.
 */
import { assert, describe } from "@effect/vitest";
import type { DesignNode } from "@ultrapaint/contracts/document";
import { Effect } from "effect";
import { componentText } from "./services/component-files.ts";
import { EditorTools } from "./services/mcp/route.ts";
import { TOOL_TEXT } from "./services/mcp/tool-text.ts";
import { perTest } from "./testing/each-test.ts";
import { callTool, ProjectFixture, ProjectTest } from "./testing/project.ts";

const pageFile = (children: readonly DesignNode[]) =>
  `${JSON.stringify({ root: { children, id: "root", type: "page" }, version: 1 })}\n`;

const button = (id: string, variant: string): DesignNode => ({
  component: "Button",
  from: "@ultrapaint/system",
  id,
  props: { variant },
  text: `Press ${id}`,
  type: "instance",
});

const FILES = {
  "designs/broken.page.json": "{ not json",
  "designs/components/Promo.component.json": componentText({
    name: "Promo",
    origin: "app",
    properties: [],
    slots: [],
    tree: { children: [button("promo", "ghost")], id: "r", type: "column" },
    version: 1,
  }),
  "designs/home.page.json": pageFile([
    {
      children: [button("save", "default"), button("skip", "outline")],
      id: "actions",
      type: "row",
    },
    button("help", "link"),
  ]),
  "designs/home@bold.page.json": pageFile([button("bold", "default")]),
  "designs/plans.page.json": pageFile([button("buy", "outline")]),
  "designs/terms.page.json": pageFile([]),
  // jq adds the ending to a module's name, so a file it could import has one of its own.
  "words.jq": "def words: 1;",
};

const withFiles = perTest(ProjectTest({ files: FILES })).effect;

type Asked = Parameters<
  typeof callTool<typeof EditorTools.tools, "read_page">
>[2];
const read = (parameters: Asked) =>
  callTool(EditorTools, "read_page", parameters);
/** The answer as the agent gets it. */
const told = (parameters: Asked) =>
  Effect.map(read(parameters), (answer) =>
    TOOL_TEXT.read_page(answer)
      .map(({ text }) => text)
      .join("")
  );
const refused = (parameters: Asked) =>
  Effect.map(Effect.flip(read(parameters)), ({ message }) => message);
/** What a filter gives of the page at /home, a result each. */
const onHome = (filter: string) =>
  Effect.map(
    read({ filter, route: "/home" }),
    ({ filtered }) => filtered?.[0]?.outputs ?? []
  );

const BUTTONS =
  '.root | .. | objects | select(.component == "Button") | [.id, .props.variant]';

describe("a filter", () => {
  withFiles(
    "answers for a page with what it gives, under its file and hash",
    () =>
      Effect.gen(function* () {
        const { hash } = yield* read({ route: "/home" });
        assert.strictEqual(
          yield* told({ filter: BUTTONS, route: "/home" }),
          [
            `designs/home.page.json hash ${hash}`,
            '["save","default"]',
            '["skip","outline"]',
            '["help","link"]',
            "",
            `Searched designs/home.page.json hash ${hash}.`,
          ].join("\n")
        );
      })
  );

  withFiles(
    "without a page is run on each page of the canvas and the nodes beside them, and names the file it could not read",
    () =>
      Effect.gen(function* () {
        yield* callTool(EditorTools, "apply_operations", {
          loose: true,
          ops: [
            {
              node: { children: [], id: "note", type: "group", x: 0, y: 0 },
              op: "insert",
              parent: null,
            },
          ],
        });
        const answer = yield* read({
          filter: "[.route, .name, .canvas, (.root.children | map(.id))]",
        });
        assert.deepStrictEqual(
          answer.filtered?.map(({ file, outputs }) => [file, ...outputs]),
          [
            [
              "designs/home.page.json",
              '["/home","Home","",["actions","help"]]',
            ],
            ["designs/plans.page.json", '["/plans","Plans","",["buy"]]'],
            ["designs/terms.page.json", '["/terms","Terms","",[]]'],
            ["designs/canvas.json", '[null,"beside the pages","",["note"]]'],
          ]
        );
        assert.deepStrictEqual(answer.skipped, ["designs/broken.page.json"]);
      })
  );

  withFiles("only counts the pages it gives nothing for", () =>
    Effect.gen(function* () {
      const filter = '.root | .. | objects | select(.id == "buy") | .text';
      const { hash } = yield* read({ route: "plans.page.json" });
      assert.strictEqual(
        yield* told({ filter }),
        [
          `designs/plans.page.json hash ${hash}`,
          '"Press buy"',
          "",
          "Searched 3 pages and the nodes beside them.",
          "Not searched: designs/broken.page.json.",
        ].join("\n")
      );
      assert.strictEqual(
        yield* told({ filter: "empty" }),
        "Nothing in 3 pages and the nodes beside them.\nNot searched: designs/broken.page.json."
      );
    })
  );

  withFiles(
    "reads a component, a variation not in use or a node, named as a read names it",
    () =>
      Effect.gen(function* () {
        const ids = "[.name, (.root | .. | objects | .id // empty)]";
        const given = (parameters: Omit<Asked, "filter">) =>
          Effect.map(read({ ...parameters, filter: ids }), ({ filtered }) =>
            filtered?.map(({ outputs, variation }) => [variation, ...outputs])
          );
        assert.deepStrictEqual(yield* given({ route: "component:Promo" }), [
          [undefined, '["Promo","r","promo"]'],
        ]);
        assert.deepStrictEqual(
          yield* given({ route: "/home", variation: "Bold" }),
          [["Bold", '["Home","root","bold"]']]
        );
        assert.deepStrictEqual(
          yield* given({ node: "actions", route: "/home" }),
          [[undefined, '["Home","actions","save","skip"]']]
        );
      })
  );

  withFiles(
    "that is wrong is refused in jq's words, with what a filter is run on",
    () =>
      Effect.gen(function* () {
        const shape = "{file, route, name, canvas, hash, root}";
        const syntax = yield* refused({ filter: ".root[", route: "/home" });
        assert.include(syntax, "syntax error");
        assert.include(syntax, shape);
        const type = yield* refused({ filter: ".root.id.x" });
        assert.include(type, 'Cannot index string with string ("x")');
        assert.include(type, "designs/home.page.json");
        assert.include(type, shape);
        // `debug` writes where jq's error goes, before it.
        assert.include(
          yield* refused({
            filter: "(range(500) | debug | empty), .root.id.x",
            route: "/home",
          }),
          "Cannot index string"
        );
        const nul = yield* refused({ filter: ".file\0 | nothing(" });
        assert.include(nul, "NUL");
        assert.include(nul, shape);
      })
  );

  withFiles("is not given with a match, a tree or a node of no page", () =>
    Effect.gen(function* () {
      for (const other of [{ match: "Save" }, { depth: 1 }, { full: true }]) {
        assert.include(
          yield* refused({ ...other, filter: ".", route: "/home" }),
          "leave out match, depth and full"
        );
      }
      assert.include(
        yield* refused({ filter: ".", node: "save" }),
        "with `route`"
      );
    })
  );

  withFiles("for a page that is not there is told the pages that are", () =>
    Effect.gen(function* () {
      const asked = { route: "/nowhere" };
      const said = yield* refused({ ...asked, filter: "." });
      assert.include(said, "/home");
      assert.strictEqual(said, yield* refused(asked));
    })
  );

  withFiles("gives the results that fit whole, and says how many more", () =>
    Effect.gen(function* () {
      const answer = yield* told({
        filter: '.file as $f | range(1000) | "\\($f) \\(.) " + "x" * 60',
      });
      assert.isAtMost(answer.length, 20_000);
      assert.isAbove(answer.length, 19_800);
      const lines = answer.split("\n");
      const results = lines.filter((line) => line.startsWith('"'));
      assert.isTrue(results.every((line) => line.endsWith('x"')));
      assert.include(
        answer,
        `${4000 - results.length} more results past 20000 characters`
      );
    })
  );

  withFiles(
    "gives nothing after a result too long to give, and counts it",
    () =>
      Effect.gen(function* () {
        const answer = yield* read({
          filter: '1, "x" * 1000000, 2',
          route: "/home",
        });
        assert.deepStrictEqual(answer.filtered?.[0]?.outputs, ["1"]);
        assert.strictEqual(answer.more, 2);
      })
  );
});

/** The threads the server has started, `process.getActiveResourcesInfo` not counting them. */
const workers = () => {
  const report = process.report.getReport() as { workers?: unknown[] };
  return report.workers?.length ?? 0;
};

describe("a filter reads designs and nothing else", () => {
  withFiles("sees no environment but one made up", () =>
    Effect.gen(function* () {
      const [names] = yield* onHome("$ENV | keys");
      assert.deepStrictEqual(JSON.parse(names ?? ""), [
        "HOME",
        "LANG",
        "LOGNAME",
        "PATH",
        "PWD",
        "USER",
        "_",
      ]);
      const [values] = yield* onHome("[env[]]");
      for (const name of ["HOME", "PATH", "USER"]) {
        assert.notInclude(JSON.parse(values ?? ""), process.env[name] ?? null);
      }
    })
  );

  withFiles("finds no file to import, include or read, by a flag neither", () =>
    Effect.gen(function* () {
      const { repo } = yield* ProjectFixture;
      for (const filter of [
        `import "designs/home.page" as $x {search: "${repo}"}; $x`,
        `include "words" {search: "${repo}"}; words`,
      ]) {
        assert.include(
          yield* refused({ filter, route: "/home" }),
          "module not found",
          filter
        );
      }
      assert.deepStrictEqual(yield* onHome("[inputs]"), ["[]"]);
      assert.deepStrictEqual(yield* onHome("-1"), ["-1"]);
      assert.include(
        yield* refused({
          filter: `--rawfile x ${repo}/words.jq $x`,
          route: "/home",
        }),
        "syntax error"
      );
    })
  );

  withFiles("is refused when it takes too much memory, and the next runs", () =>
    Effect.gen(function* () {
      for (const filter of [
        "[range(1e12)]",
        'def grow: . + . | grow; "words" | grow',
        "def deep: 1 + deep; deep",
      ]) {
        assert.include(
          yield* refused({ filter, route: "/home" }),
          "cannot allocate memory",
          filter
        );
      }
      assert.deepStrictEqual(yield* onHome(".route"), ['"/home"']);
    })
  );

  perTest(ProjectTest({ files: FILES }), {
    realClock:
      "a program that never ends gives no signal; the five seconds are what ends it",
  }).effect(
    "is ended when it runs too long, whether it writes without end or nothing, and leaves no worker",
    () =>
      Effect.gen(function* () {
        const before = workers();
        const said = yield* Effect.forEach(
          ["last(range(1e15))", "range(1e15) | debug"],
          (filter) => refused({ filter, route: "/home" }),
          { concurrency: "unbounded" }
        );
        for (const message of said) {
          assert.include(message, "the filter ran longer than 5 seconds");
        }
        assert.strictEqual(workers(), before);
        assert.deepStrictEqual(yield* onHome(".route"), ['"/home"']);
      })
  );
});
