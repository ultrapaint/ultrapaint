import path from "node:path";
import { assert, describe } from "@effect/vitest";
import type { ImplementationItem } from "@ultrapaint/contracts/implementation";
import type { Thread, ThreadItem } from "@ultrapaint/contracts/threads";
import { Effect, FileSystem } from "effect";
import { writeComponentFile } from "./testing/components.ts";
import { perTest } from "./testing/each-test.ts";
import { TestEnv, TestServer } from "./testing/harness.ts";
import { callMcp, initializeLegacy } from "./testing/mcp.ts";
import { heardOf, ProjectRpc } from "./testing/project.ts";
import { waitFor } from "./testing/wait-for.ts";

const HOME = "home.page.json";

const statusOf = (items: readonly ImplementationItem[], target: string) =>
  items.find((i) => i.target === target);

/** The text of a tool's answer, as an agent reads it. */
const toolText = (response: Response) =>
  Effect.promise(
    () =>
      response.json() as Promise<{
        result?: {
          content?: { text: string }[];
          isError?: boolean;
          structuredContent?: { text?: string };
        };
      }>
  ).pipe(
    Effect.map(
      (json) =>
        json.result?.structuredContent?.text ??
        json.result?.content?.map((c) => c.text).join("\n") ??
        ""
    )
  );

const HOME_CODE = "export const Home = () => null;\n";
const LOOP_FILE = "designs/components/Loop.component.json";

/**
 * Each test on a project of its own, the editor's requests in-process (docs/TESTING.md rules 1
 * and 3), with a file of the code that implements Home.
 */
const inProject = perTest(
  ProjectRpc({ files: { "src/home.tsx": HOME_CODE }, git: true })
);

/** What crosses the socket: an agent outside the editor over MCP, an agent's own process. */
const onAServer = perTest(TestServer, {
  realClock:
    "the editor's MCP server and an agent's process answer over a real socket",
});

/** The server's fixture opened, as saving its settings opens it. */
const opened = Effect.flatMap(TestEnv, ({ client, settings }) =>
  client["settings.set"](settings)
);

describe("the design as the source, and its link to the code (ADR 0013–0030)", () => {
  inProject.effect(
    "links a page to the files that implement it, and says what changed on either side",
    () =>
      Effect.gen(function* () {
        const { client, repo } = yield* TestEnv;
        const fs = yield* FileSystem.FileSystem;
        const list = () =>
          Effect.map(client["implementation.list"](), (l) => l.items);

        assert.strictEqual(statusOf(yield* list(), HOME)?.status, "draft");
        const ready = yield* client["implementation.setReady"]({
          ready: true,
          target: HOME,
        });
        assert.strictEqual(ready.status, "ready");

        const refused = yield* Effect.flip(
          client["implementation.mark"]({
            files: ["src/nowhere.tsx"],
            target: HOME,
          })
        );
        assert.include(refused.message, "src/nowhere.tsx");
        const marked = yield* client["implementation.mark"]({
          files: ["src/home.tsx"],
          target: HOME,
        });
        assert.strictEqual(marked.status, "implemented");
        assert.deepStrictEqual(marked.files, ["src/home.tsx"]);
        assert.isFalse(marked.ready);
        // The link and the design as it was are files of the designs, committed with them.
        assert.isTrue(
          yield* fs.exists(path.join(repo, "designs/implementation.json"))
        );
        assert.isTrue(
          yield* fs.exists(
            path.join(repo, "designs/_implemented/home.implemented.json")
          )
        );
        assert.isTrue(
          (yield* client["implementation.changes"]({ target: HOME })).empty
        );

        // The design changes: the heading's text, and a behaviour note.
        const { hash } = yield* client["documents.get"]({ doc: HOME });
        yield* client["documents.apply"]({
          edits: [
            {
              doc: HOME,
              expectedHash: hash,
              ops: [{ id: "heading", op: "update", set: { text: "World" } }],
            },
          ],
        });
        yield* client["comments.create"]({
          canvas: "",
          element: "World",
          kind: "behaviour",
          nodeId: "heading",
          page: HOME,
          text: "Only signed-in users see the greeting",
          x: 0,
          y: 0,
        });
        yield* client["comments.create"]({
          canvas: "",
          element: "World",
          nodeId: "heading",
          page: HOME,
          text: "Nice",
          x: 0,
          y: 0,
        });
        const changed = statusOf(yield* list(), HOME);
        assert.strictEqual(changed?.status, "changed");
        assert.isTrue(changed?.designChanged);
        assert.isFalse(changed?.codeChanged);
        const changes = yield* client["implementation.changes"]({
          target: HOME,
        });
        assert.isFalse(changes.empty);
        assert.include(changes.text, '"Hello" → "World"');
        assert.include(
          changes.text,
          "new behaviour note on World (heading): Only signed-in users see the greeting"
        );
        // A plain comment is not part of the design, and its file does not say it is plain.
        assert.notInclude(changes.text, "Nice");
        const comments = yield* fs.readFileString(
          path.join(repo, "designs/comments.json")
        );
        assert.strictEqual(comments.match(/"kind"/g)?.length, 1);

        // Someone changes the code.
        yield* fs.writeFileString(
          path.join(repo, "src/home.tsx"),
          "export const Home = () => 'hi';\n"
        );
        const both = statusOf(yield* list(), HOME);
        assert.isTrue(both?.codeChanged);
        assert.deepStrictEqual(both?.changedFiles, ["src/home.tsx"]);

        yield* client["implementation.mark"]({
          files: ["src/home.tsx"],
          target: HOME,
        });
        assert.strictEqual(
          statusOf(yield* list(), HOME)?.status,
          "implemented"
        );

        yield* client["implementation.unbind"]({ target: HOME });
        assert.strictEqual(statusOf(yield* list(), HOME)?.status, "draft");
      })
  );

  inProject.effect(
    "says the design as it was implemented is not kept when its file no longer reads",
    () =>
      Effect.gen(function* () {
        const { client, repo } = yield* TestEnv;
        const fs = yield* FileSystem.FileSystem;
        yield* client["implementation.mark"]({
          files: ["src/home.tsx"],
          target: HOME,
        });
        yield* fs.writeFileString(
          path.join(repo, "designs/_implemented/home.implemented.json"),
          "{ not JSON"
        );
        const { hash } = yield* client["documents.get"]({ doc: HOME });
        yield* client["documents.apply"]({
          edits: [
            {
              doc: HOME,
              expectedHash: hash,
              ops: [{ id: "heading", op: "update", set: { text: "World" } }],
            },
          ],
        });
        const changes = yield* client["implementation.changes"]({
          target: HOME,
        });
        assert.isTrue(changes.implemented);
        assert.include(changes.text, "is not kept");
      })
  );

  inProject.effect(
    "draws a page in a state, which serves no URL and goes with its page",
    () =>
      Effect.gen(function* () {
        const { client, repo } = yield* TestEnv;
        const fs = yield* FileSystem.FileSystem;
        const empty = yield* client["pages.createState"]({
          id: HOME,
          state: "Empty",
        });
        assert.strictEqual(empty.state, "empty");
        assert.isUndefined(empty.route);
        assert.strictEqual(empty.id, "home@empty.page.json");
        const layout = yield* client["canvas.get"]({ canvas: "" });
        assert.deepStrictEqual(layout.states, ["empty"]);
        const listed = yield* client["pages.list"]();
        assert.deepStrictEqual(listed.canvases[0]?.states, ["empty"]);

        // Deleting the state leaves the page; deleting the page takes the state along.
        yield* client["pages.delete"]({ ids: [empty.id] });
        const after = (yield* client["pages.list"]()).pages.map((p) => p.id);
        assert.include(after, HOME);
        assert.notInclude(after, empty.id);
        yield* client["edit.undo"]();
        assert.isTrue(
          yield* fs.exists(path.join(repo, "designs/home@empty.page.json"))
        );
      })
  );

  onAServer.effect(
    "answers agents outside the editor through handoff, and tells them how when they connect",
    () =>
      Effect.gen(function* () {
        const { client, port, repo } = yield* TestEnv;
        const fs = yield* FileSystem.FileSystem;
        yield* opened;
        // Home with a state, a behaviour note, and the code that implements it.
        yield* client["pages.createState"]({ id: HOME, state: "Empty" });
        yield* client["comments.create"]({
          canvas: "",
          element: "Hello",
          kind: "behaviour",
          nodeId: "heading",
          page: HOME,
          text: "Only signed-in users see the greeting",
          x: 0,
          y: 0,
        });
        yield* fs.makeDirectory(path.join(repo, "src"));
        yield* fs.writeFileString(path.join(repo, "src/home.tsx"), HOME_CODE);
        const { token } = yield* client["mcp.connection"]();
        const handoff = (args: Record<string, unknown>) =>
          Effect.flatMap(
            callMcp(port, token, {
              method: "tools/call",
              params: { arguments: args, name: "handoff" },
            }),
            toolText
          );
        const started = yield* initializeLegacy(port, token, "2025-06-18");
        assert.include(
          JSON.stringify(started),
          'handoff with action \\"list\\"'
        );

        yield* client["implementation.setReady"]({
          ready: true,
          target: HOME,
        });
        assert.include(
          yield* handoff({ action: "list" }),
          `- ${HOME} (Home): ready`
        );
        const task = yield* handoff({ action: "read", target: "/home" });
        assert.include(task, '<ultrapaint-task command="implement">');
        assert.include(task, "Only signed-in users see the greeting");
        assert.include(task, "home@empty.page.json");
        assert.include(task, 'call handoff with action "mark"');
        // A component the application has none for goes on its own library, or on ui-sdk.
        assert.include(
          task.replaceAll(/\s+/g, " "),
          "write one on the library its other components use, or on ui-sdk (@ui-sdk/react"
        );

        assert.include(
          yield* handoff({
            action: "mark",
            files: ["src/home.tsx"],
            target: HOME,
          }),
          "implemented"
        );
        assert.include(
          yield* handoff({
            action: "note",
            node: "heading",
            target: HOME,
            text: "Greets by first name",
          }),
          "Noted"
        );
        const notes = (yield* client["comments.list"]({
          canvas: "",
        })).comments
          .filter((c) => c.kind === "behaviour")
          .map((c) => c.text);
        assert.include(notes, "Greets by first name");
        // The note is part of the design: it changed since it was implemented.
        const item = yield* client["implementation.setReady"]({
          ready: false,
          target: HOME,
        });
        assert.isTrue(item.designChanged);
      }),
    60_000
  );

  onAServer.effect(
    "brings a page whose code changed up to date for an agent outside the editor, which marks it implemented again (ADR 0017)",
    () =>
      Effect.gen(function* () {
        const { client, port, repo } = yield* TestEnv;
        const fs = yield* FileSystem.FileSystem;
        yield* opened;
        yield* fs.makeDirectory(path.join(repo, "src"));
        yield* fs.writeFileString(path.join(repo, "src/home.tsx"), HOME_CODE);
        yield* client["implementation.mark"]({
          files: ["src/home.tsx"],
          target: HOME,
        });
        // Someone changes the code.
        yield* fs.writeFileString(
          path.join(repo, "src/home.tsx"),
          "export const Home = () => 'hi';\n"
        );
        const { token } = yield* client["mcp.connection"]();
        const mcp = (method: string, params: Record<string, unknown>) =>
          callMcp(port, token, { method, params });
        const handoff = (args: Record<string, unknown>) =>
          Effect.flatMap(
            mcp("tools/call", { arguments: args, name: "handoff" }),
            toolText
          );
        assert.include(
          yield* handoff({ action: "list" }),
          `- ${HOME} (Home): changed: the code changed (src/home.tsx)`
        );
        const prompt = yield* Effect.flatMap(
          mcp("prompts/get", {
            arguments: { argument: HOME },
            name: "update-from-code",
          }),
          (response) =>
            Effect.promise(
              () =>
                response.json() as Promise<{
                  result?: { messages?: { content: { text: string } }[] };
                }>
            )
        );
        const task = prompt.result?.messages?.[0]?.content.text ?? "";
        assert.include(task, '<ultrapaint-task command="update-from-code">');
        assert.include(task, "These files changed since: src/home.tsx.");
        assert.include(task, 'handoff with action "mark"');
        // An agent outside the editor may have no picture to compare with (UP-122).
        assert.include(
          task,
          "Where you could not compare your redraw with its picture from get_screenshot, say that too"
        );

        // The agent has rewritten the page, and marks it by the files that draw it.
        assert.include(
          yield* handoff({
            action: "mark",
            files: ["src/home.tsx"],
            target: HOME,
          }),
          "implemented"
        );
        const { items } = yield* client["implementation.list"]();
        assert.strictEqual(statusOf(items, HOME)?.status, "implemented");
      })
  );

  inProject.effect(
    "starts a system component's file from its default look, and makes an app component of nodes",
    () =>
      Effect.gen(function* () {
        const { client, repo } = yield* TestEnv;
        const fs = yield* FileSystem.FileSystem;
        // A system component (ADR 0015): nothing of the repository's is read, its parts are the
        // catalogue's, and its look starts as the system component's default.
        const read = yield* client["components.fromDefault"]({
          name: "Button",
        });
        const file = read.component;
        assert.strictEqual(read.file, "components/Button.component.json");
        assert.strictEqual(file?.origin, "system");
        if (file?.origin !== "system") {
          return;
        }
        assert.strictEqual(file.base.root?.fill, "$button-fill");
        assert.strictEqual(file.colors?.["button-fill"], "color-primary");

        // The design changes the look.
        yield* client["components.change"]({
          change: {
            op: "setStyle",
            place: { state: null, variant: null },
            slot: "root",
            style: { fill: "#ff0000" },
          },
          name: "Button",
        });
        const listed = yield* client["components.list"]();
        assert.strictEqual(listed.components[0]?.component?.origin, "system");
        const bound = yield* client["implementation.list"]();
        assert.strictEqual(
          statusOf(bound.items, "component:Button")?.kind,
          "component"
        );
        // A new app component takes a name in PascalCase, and no system component's.
        const refused = yield* Effect.flip(
          client["components.makeApp"]({
            id: HOME,
            name: "not a-name",
            nodeIds: ["heading"],
          })
        );
        assert.include(refused.message, "PascalCase");
        const clash = yield* Effect.flip(
          client["components.makeApp"]({
            id: HOME,
            name: "Card",
            nodeIds: ["heading"],
          })
        );
        assert.include(clash.message, "a system component's name");
        // A file an agent writes that places itself is listed with what is wrong with it.
        yield* writeComponentFile(path.join(repo, "designs"), {
          name: "Loop",
          origin: "app",
          properties: [],
          slots: [],
          tree: {
            children: [
              {
                component: "Loop",
                from: "#app",
                id: "again",
                type: "instance",
              },
            ],
            id: "r",
            type: "row",
          },
          version: 1,
        });
        yield* heardOf(LOOP_FILE);
        const loop = (yield* client["components.list"]()).components.find(
          (c) => c.file === "components/Loop.component.json"
        );
        assert.include(loop?.problem, "Loop places Loop");
        yield* fs.remove(path.join(repo, LOOP_FILE));
        yield* heardOf(LOOP_FILE);
        // A system component's look leaves out only an optional part, and templates only items.
        const fixedPart = yield* Effect.flip(
          client["components.change"]({
            change: { hidden: true, op: "setHidden", part: "root" },
            name: "Button",
          })
        );
        assert.include(fixedPart.message, "Button cannot leave out root");
        const noItems = yield* Effect.flip(
          client["components.change"]({
            change: {
              item: { tree: { children: [], id: "i", type: "row" } },
              op: "setItem",
            },
            name: "Button",
          })
        );
        assert.include(noItems.message, "has no items to draw");

        // A node becomes an app component: its tree in the file, an instance in its place.
        const made = yield* client["components.makeApp"]({
          id: HOME,
          name: "Hero title",
          nodeIds: ["heading"],
        });
        assert.strictEqual(made.component?.name, "HeroTitle");
        assert.strictEqual(
          made.component?.origin === "app" && made.component.tree.type,
          "text"
        );
        const page = yield* client["documents.get"]({ doc: HOME });
        const [heading] = (
          page.root as unknown as {
            children: {
              component?: string;
              from?: string;
              id: string;
              type: string;
            }[];
          }
        ).children;
        assert.deepInclude(heading, {
          component: "HeroTitle",
          from: "#app",
          id: "heading",
          type: "instance",
        });
        // One step back takes both back: the page's node and the file.
        yield* client["edit.undo"]();
        assert.isFalse(
          yield* fs.exists(
            path.join(repo, "designs/components/HeroTitle.component.json")
          )
        );

        yield* client["components.remove"]({ name: "Button" });
        assert.isFalse(
          yield* fs.exists(
            path.join(repo, "designs/components/Button.component.json")
          )
        );
      })
  );

  inProject.effect(
    "changes an app component on its file as it is now, its variants and instances following, in one undo step",
    () =>
      Effect.gen(function* () {
        const { client, repo } = yield* TestEnv;
        const fs = yield* FileSystem.FileSystem;
        yield* writeComponentFile(path.join(repo, "designs"), {
          name: "Plan",
          origin: "app",
          properties: [
            {
              default: "plain",
              kind: "choice",
              members: ["plain", "loud"],
              name: "tone",
            },
          ],
          slots: [],
          tree: {
            children: [
              {
                at: { "tone=loud": { color: "#ff0000" } },
                id: "t",
                role: "heading",
                text: "Pro",
                type: "text",
              },
            ],
            id: "root",
            type: "column",
          },
          version: 1,
        });
        yield* heardOf("designs/components/Plan.component.json");
        yield* client["documents.apply"]({
          edits: [
            {
              doc: HOME,
              ops: [
                {
                  node: {
                    component: "Plan",
                    from: "#app",
                    id: "plan",
                    props: { tone: "loud" },
                    type: "instance",
                  },
                  op: "insert",
                  parent: null,
                },
              ],
            },
          ],
        });
        // The tree edited in place; the inspector's change comes after, from its older copy.
        yield* client["documents.apply"]({
          edits: [
            {
              doc: "component:Plan",
              ops: [{ id: "t", op: "update", set: { text: "Max" } }],
            },
          ],
        });
        yield* client["components.change"]({
          change: { name: "tone", op: "renameProperty", to: "mood" },
          name: "Plan",
        });
        const read = () =>
          Effect.map(
            fs.readFileString(
              path.join(repo, "designs/components/Plan.component.json")
            ),
            (text) =>
              JSON.parse(text) as {
                properties: { name: string }[];
                tree: { children: { at?: object; text: string }[] };
              }
          );
        const plan = () =>
          Effect.map(client["documents.get"]({ doc: HOME }), (page) =>
            (
              page.root as unknown as {
                children: { id: string; props?: object }[];
              }
            ).children.find((c) => c.id === "plan")
          );
        const file = yield* read();
        assert.deepStrictEqual(
          file.properties.map((p) => p.name),
          ["mood"]
        );
        assert.strictEqual(file.tree.children[0]?.text, "Max");
        assert.deepStrictEqual(file.tree.children[0]?.at, {
          "mood=loud": { color: "#ff0000" },
        });
        assert.deepStrictEqual((yield* plan())?.props, { mood: "loud" });
        const refused = yield* Effect.flip(
          client["components.change"]({
            change: {
              op: "addProperty",
              property: { default: "", kind: "text", name: "mood" },
            },
            name: "Plan",
          })
        );
        assert.include(refused.message, "two properties are named mood");

        // One step back takes the file and the instance back together.
        yield* client["edit.undo"]();
        assert.deepStrictEqual((yield* plan())?.props, { tone: "loud" });
        const before = yield* read();
        assert.deepStrictEqual(
          before.properties.map((p) => p.name),
          ["tone"]
        );
        assert.strictEqual(before.tree.children[0]?.text, "Max");
      })
  );

  inProject.effect(
    "saves a system component's look and takes a note out on the file as it is now",
    () =>
      Effect.gen(function* () {
        const { client } = yield* TestEnv;
        const taken = yield* client["components.fromDefault"]({
          name: "Badge",
        });
        assert(taken.component?.origin === "system");
        // A note added after the look inspector read the file, which sets a style after.
        const noted = yield* client["components.change"]({
          change: { op: "addNote", text: "Reads its count aloud" },
          name: "Badge",
        });
        const note = noted.component?.notes?.at(-1) ?? { id: "" };
        const saved = yield* client["components.change"]({
          change: {
            op: "setStyle",
            place: { state: null, variant: null },
            slot: "root",
            style: { radius: 2 },
          },
          name: "Badge",
        });
        assert(saved.component?.origin === "system");
        assert.deepStrictEqual(saved.component.base.root, { radius: 2 });
        assert.deepStrictEqual(
          saved.component.notes?.map((n) => n.id),
          [note.id]
        );
        const without = yield* client["components.change"]({
          change: { id: note.id, op: "removeNote" },
          name: "Badge",
        });
        assert.deepStrictEqual(without.component?.notes, []);
        assert.deepStrictEqual(
          without.component?.origin === "system" && without.component.base.root,
          { radius: 2 }
        );
        yield* client["components.remove"]({ name: "Badge" });
      })
  );

  onAServer.effect(
    "lets a design thread write the repository, as an implement thread does (ADR 0002)",
    () =>
      Effect.gen(function* () {
        const { client, repo } = yield* TestEnv;
        const fs = yield* FileSystem.FileSystem;
        yield* opened;
        const run = (thread: Thread, text: string) =>
          Effect.gen(function* () {
            yield* client["threads.prompt"]({
              attachments: [],
              text,
              threadId: thread.id,
            });
            const items = yield* waitFor(
              client["threads.items"]({ threadId: thread.id }),
              (all: readonly ThreadItem[]) =>
                all.some((i) => i.kind === "turn_end")
            );
            return items.flatMap((i) => (i.kind === "agent" ? [i.text] : []));
          });

        const designing = yield* client["threads.create"]({
          agentId: "fake",
        });
        assert.isUndefined(designing.purpose);
        const designed = yield* run(designing, "write src/design.tsx");
        assert.include(designed.join(""), "written");
        assert.isTrue(yield* fs.exists(path.join(repo, "src/design.tsx")));

        const implementing = yield* client["threads.create"]({
          agentId: "fake",
          purpose: "implement",
        });
        assert.strictEqual(implementing.purpose, "implement");
        const written = yield* run(implementing, "write src/agent.tsx");
        assert.include(written.join(""), "written");
        assert.isTrue(yield* fs.exists(path.join(repo, "src/agent.tsx")));
      }),
    60_000
  );

  inProject.effect(
    "moves a page's link to the code with the page, and takes it away with it",
    () =>
      Effect.gen(function* () {
        const { client, repo } = yield* TestEnv;
        const fs = yield* FileSystem.FileSystem;
        const cart = yield* client["pages.create"]({
          canvas: "",
          name: "Cart",
        });
        yield* client["implementation.mark"]({
          files: ["src/home.tsx"],
          target: cart.id,
        });
        const renamed = yield* client["pages.rename"]({
          id: cart.id,
          name: "Basket",
        });
        const { items } = yield* client["implementation.list"]();
        assert.strictEqual(statusOf(items, renamed.id)?.status, "implemented");
        assert.isUndefined(statusOf(items, cart.id));
        assert.isTrue(
          yield* fs.exists(
            path.join(repo, "designs/_implemented/basket.implemented.json")
          )
        );
        yield* client["pages.delete"]({ ids: [renamed.id] });
        const linked = JSON.parse(
          yield* fs.readFileString(
            path.join(repo, "designs/implementation.json")
          )
        );
        assert.notProperty(linked.items, renamed.id);
        yield* client["edit.undo"]();
        assert.strictEqual(
          statusOf((yield* client["implementation.list"]()).items, renamed.id)
            ?.status,
          "implemented"
        );
      })
  );
});
