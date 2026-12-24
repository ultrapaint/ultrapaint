/**
 * A variation not in use, read and changed through the editor's tools by its name (UP-231, ADR
 * 0167): `variation` on `read_page` and `apply_operations`, and a link or a reference that names
 * one. Each call is an agent's from outside the editor (ADR 0003), which every agent's call is too.
 */
import { assert } from "@effect/vitest";
import type { ComponentFile } from "@ultrapaint/contracts/components";
import type { DesignNode } from "@ultrapaint/contracts/document";
import type {
  VariationSet,
  VariationSets,
} from "@ultrapaint/contracts/variations";
import { findNode } from "@ultrapaint/design-document/tree";
import { Effect, FileSystem, type Layer, type Scope } from "effect";
import { componentText } from "./services/component-files.ts";
import { EditorTools } from "./services/mcp/route.ts";
import { nextEvent, TestEnv } from "./testing/harness.ts";
import {
  callTool,
  heardOf,
  inAProject,
  type ProjectRpc,
} from "./testing/project.ts";
import { slowIt as it } from "./testing/slow-it.ts";

const HOME = "home.page.json";
const HOME_VARIATIONS = "designs/home.variations.json";

/** A heading of the home page, as the project's own and each variation of it draws it. */
const heading = (text: string): DesignNode => ({
  id: "heading",
  level: 1,
  role: "heading",
  text,
  type: "text",
});

/**
 * The home page's variations: Bold of the page, its heading shouting, and of the heading Bold
 * and Quiet. The original is in use of each, so the page draws "Hello".
 */
const SETS: VariationSets = {
  heading: {
    inUse: "original",
    variations: [
      { id: "original", name: "Original" },
      { id: "v2", name: "Bold", tree: heading("Hello!") },
      { id: "v3", name: "Quiet", tree: heading("hello") },
    ],
  },
  root: {
    inUse: "original",
    variations: [
      { id: "original", name: "Original" },
      {
        id: "bold",
        name: "Bold",
        tree: {
          children: [heading("HELLO")],
          id: "root",
          padding: 16,
          type: "page",
        },
      },
    ],
  },
};

/** Promo: a heading its title property sets, and a row its extra slot is. */
const PROMO: ComponentFile = {
  name: "Promo",
  origin: "app",
  properties: [
    { default: "Sale", kind: "text", name: "title", targets: [{ node: "t" }] },
  ],
  slots: [{ name: "extra", node: "x" }],
  tree: {
    children: [
      { id: "t", level: 2, role: "heading", text: "Sale", type: "text" },
      { children: [], id: "x", type: "row" },
    ],
    id: "r",
    type: "column",
  },
  version: 1,
};

/** Promo's heading, its original in use and Loud kept aside. */
const PROMO_SETS: VariationSets = {
  t: {
    inUse: "original",
    variations: [
      { id: "original", name: "Original" },
      {
        id: "v2",
        name: "Loud",
        tree: {
          id: "t",
          level: 2,
          role: "heading",
          text: "SALE",
          type: "text",
        },
      },
    ],
  },
};

const fileOfSets = (sets: VariationSets) =>
  `${JSON.stringify({ sets, version: 1 }, null, 2)}\n`;

/** A test on a project whose home page has variations not in use, and Promo with its own. */
const inProject = <A, E>(
  name: string,
  body: () => Effect.Effect<
    A,
    E,
    Layer.Success<ReturnType<typeof ProjectRpc>> | Scope.Scope
  >
) =>
  it.effect(name, () =>
    inAProject({
      files: {
        [HOME_VARIATIONS]: fileOfSets(SETS),
        "designs/components/Promo.component.json": componentText(PROMO),
        "designs/components/Promo.variations.json": fileOfSets(PROMO_SETS),
      },
    })(body())
  );

const tool = <Name extends keyof typeof EditorTools.tools & string>(
  name: Name,
  parameters: Parameters<typeof callTool<typeof EditorTools.tools, Name>>[2]
) => callTool(EditorTools, name, parameters);

/** Why a tool refused, in the words the agent reads. */
const refusal = <Name extends keyof typeof EditorTools.tools & string>(
  name: Name,
  parameters: Parameters<typeof callTool<typeof EditorTools.tools, Name>>[2]
) => Effect.map(Effect.flip(tool(name, parameters)), (f) => f.message);

/** The text of a text node in a tree read_page answered with. */
const textIn = (document: unknown, id: string) => {
  const node = findNode(document as DesignNode, id);
  return node?.type === "text" ? node.text : undefined;
};

/** The home page's sets as the editor reads them. */
const homeSets = Effect.gen(function* () {
  const { client } = yield* TestEnv;
  const { documents } = yield* client["variations.list"]({ canvas: "" });
  return documents.find((d) => d.doc === HOME)?.sets ?? {};
});

/** A variation's tree as its set keeps it. */
const treeOf = (set: VariationSet | undefined, id: string) =>
  set?.variations.find((v) => v.id === id)?.tree ?? null;

/** The heading's text on the page, as the variations in use draw it. */
const pageHeading = Effect.map(
  tool("read_page", { route: "/home#heading" }),
  ({ document }) => (document as { text?: string }).text
);

inProject(
  "reads a variation not in use by its name, the page drawn by the one in use",
  () =>
    Effect.gen(function* () {
      const quiet = yield* tool("read_page", {
        full: true,
        route: "/home",
        variation: "Quiet",
      });
      assert.strictEqual(textIn(quiet.document, "heading"), "hello");
      assert.isString(quiet.hash);
      const page = yield* tool("read_page", { route: "/home" });
      assert.notStrictEqual(page.hash, quiet.hash);
      assert.strictEqual(yield* pageHeading, "Hello");
    })
);

inProject(
  "changes a variation not in use by its name, in one undo step, the one in use left as it was",
  () =>
    Effect.gen(function* () {
      const { client } = yield* TestEnv;
      const { event, result } = yield* nextEvent(
        client["events.variations"](),
        Effect.tap(
          tool("apply_operations", {
            ops: [{ id: "heading", op: "update", set: { text: "hush" } }],
            route: "/home",
            variation: "Quiet",
          }),
          () => heardOf(HOME_VARIATIONS)
        )
      );
      const read = yield* tool("read_page", {
        full: true,
        route: "/home",
        variation: "Quiet",
      });
      assert.strictEqual(textIn(read.document, "heading"), "hush");
      assert.strictEqual(result.hash, read.hash);
      // The editor redraws the variation from the update its file sends.
      assert.strictEqual(event._tag, "Some");
      if (event._tag === "Some") {
        assert.deepStrictEqual(treeOf(event.value.sets.heading, "v3"), {
          ...heading("hush"),
        });
      }
      // What the page, the presentation and the code show is the variation in use, unchanged.
      assert.strictEqual(yield* pageHeading, "Hello");
      assert.strictEqual((yield* homeSets).heading?.inUse, "original");

      const undone = yield* client["edit.undo"]();
      assert.strictEqual(undone?.label, "Change the variation Quiet");
      assert.strictEqual(
        textIn(treeOf((yield* homeSets).heading, "v3"), "heading"),
        "hello"
      );
    })
);

inProject(
  "names a variation of a node by the node, and is told which to name when two have the name",
  () =>
    Effect.gen(function* () {
      const both = yield* refusal("read_page", {
        route: "/home",
        variation: "Bold",
      });
      assert.include(both, "root/Bold");
      assert.include(both, "heading/Bold");
      const ofPage = yield* tool("read_page", {
        full: true,
        route: "/home",
        variation: "root/Bold",
      });
      assert.strictEqual(textIn(ofPage.document, "heading"), "HELLO");
      yield* tool("apply_operations", {
        ops: [{ id: "heading", op: "update", set: { text: "Hey!" } }],
        route: "/home",
        variation: "heading/Bold",
      });
      const sets = yield* homeSets;
      assert.strictEqual(textIn(treeOf(sets.heading, "v2"), "heading"), "Hey!");
      assert.strictEqual(textIn(treeOf(sets.root, "bold"), "heading"), "HELLO");
    })
);

inProject("refuses a variation the page has not got, naming those it has", () =>
  Effect.gen(function* () {
    const typo = yield* refusal("apply_operations", {
      ops: [],
      route: "/home",
      variation: "Loud",
    });
    assert.include(typo, "no variation Loud");
    assert.include(typo, "Quiet");
    assert.include(typo, "root/Bold");
  })
);

inProject("names the variation in use as the page itself", () =>
  Effect.gen(function* () {
    yield* tool("apply_operations", {
      ops: [{ id: "heading", op: "update", set: { text: "Hi" } }],
      route: "/home",
      variation: "heading/Original",
    });
    assert.strictEqual(yield* pageHeading, "Hi");
  })
);

inProject(
  "refuses an operation on a node outside the variation's tree, or one leaving the page invalid with it in use",
  () =>
    Effect.gen(function* () {
      const before = yield* homeSets;
      assert.include(
        yield* refusal("apply_operations", {
          ops: [{ id: "root", op: "update", set: { padding: 0 } }],
          route: "/home",
          variation: "Quiet",
        }),
        "root is not in the variation Quiet"
      );
      assert.include(
        yield* refusal("apply_operations", {
          ops: [
            { id: "heading", op: "update", set: { text: "Fine" } },
            { id: "heading", op: "update", set: { width: "wide" } },
          ],
          route: "/home",
          variation: "Quiet",
        }),
        "not a valid document"
      );
      // Making a component changes the page in use and every place it goes: never a variation's.
      assert.include(
        yield* refusal("apply_operations", {
          ops: [{ ids: ["heading"], name: "Title", op: "makeComponent" }],
          route: "/home",
          variation: "Quiet",
        }),
        "makeComponent works on the page"
      );
      assert.deepStrictEqual(yield* homeSets, before);
      assert.strictEqual(yield* pageHeading, "Hello");
    })
);

inProject("reads a variation's outline as a page's, saying whose it is", () =>
  Effect.gen(function* () {
    const read = yield* tool("read_page", {
      route: "/home",
      variation: "Quiet",
    });
    assert.strictEqual(read.outline, 'heading text "hello"');
    assert.strictEqual(read.variation, "Quiet");
  })
);

inProject(
  "refuses a change to a variation changed since its hash was read",
  () =>
    Effect.gen(function* () {
      const { hash } = yield* tool("read_page", {
        route: "/home",
        variation: "Quiet",
      });
      yield* tool("apply_operations", {
        ops: [{ id: "heading", op: "update", set: { text: "the person's" } }],
        route: "/home",
        variation: "Quiet",
      });
      assert.include(
        yield* refusal("apply_operations", {
          expectedHash: hash,
          ops: [{ id: "heading", op: "update", set: { text: "mine" } }],
          route: "/home",
          variation: "Quiet",
        }),
        "changed since"
      );
    })
);

inProject(
  "reaches the variation a link's variant= or an old variant file's reference names",
  () =>
    Effect.gen(function* () {
      const linked = yield* tool("read_page", {
        route: "http://localhost:4643/?route=/home&variant=bold&node=heading",
      });
      assert.strictEqual((linked.document as { text?: string }).text, "HELLO");
      const referenced = yield* tool("read_page", {
        route: "home@bold.page.json#heading",
      });
      assert.strictEqual(
        (referenced.document as { text?: string }).text,
        "HELLO"
      );
      yield* tool("apply_operations", {
        ops: [{ id: "heading", op: "update", set: { text: "LOUD" } }],
        route: "http://localhost:4643/?page=home@bold.page.json&node=heading",
      });
      assert.strictEqual(
        textIn(treeOf((yield* homeSets).root, "bold"), "heading"),
        "LOUD"
      );
      assert.strictEqual(yield* pageHeading, "Hello");
      // A tool that draws or shows the page works on the variation in use: it says where to go.
      assert.include(
        yield* refusal("focus", { route: "home@bold.page.json#heading" }),
        "read_page and apply_operations"
      );
    })
);

inProject(
  "changes a variation not in use of an app component's node, the component's file left as it was",
  () =>
    Effect.gen(function* () {
      const { repo } = yield* TestEnv;
      const fs = yield* FileSystem.FileSystem;
      const file = `${repo}/designs/components/Promo.component.json`;
      const before = yield* fs.readFileString(file);
      yield* tool("apply_operations", {
        ops: [{ id: "t", op: "update", set: { text: "SALE!" } }],
        route: "component:Promo",
        variation: "Loud",
      });
      const loud = yield* tool("read_page", {
        full: true,
        route: "component:Promo",
        variation: "Loud",
      });
      assert.strictEqual(textIn(loud.document, "t"), "SALE!");
      assert.strictEqual(yield* fs.readFileString(file), before);
    })
);
