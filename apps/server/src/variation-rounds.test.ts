/**
 * A turn of variations (ADR 0021) against an agent the test plays, on a project of its own: the
 * server makes the working copies before the turn and names them in the task; the agent changes
 * a copy and hands it in by renaming it, or leaves it, and ends its turn.
 */
import path from "node:path";
import { assert } from "@effect/vitest";
import type { DesignNode } from "@ultrapaint/contracts/document";
import { findNode } from "@ultrapaint/design-document/tree";
import { Effect, FileSystem, type Layer, type Scope } from "effect";
import { OpenProject, type ProjectServices } from "./project.ts";
import { DocumentService } from "./services/documents.ts";
import { EditService } from "./services/edit.ts";
import { ChatTools } from "./services/mcp/chat-tools.ts";
import { EditorTools } from "./services/mcp/route.ts";
import { GetScreenshot } from "./services/mcp/screenshot.ts";
import { PagesService } from "./services/pages.ts";
import { ThreadSessions } from "./services/threads/thread-session.ts";
import { ThreadStore } from "./services/threads/thread-store.ts";
import { VariationRounds } from "./services/variation-rounds.ts";
import { VariationsService } from "./services/variations.ts";
import {
  callRawTool,
  callTool,
  ProjectFixture,
  ProjectTest,
} from "./testing/project.ts";
import { ScriptedAgents } from "./testing/scripted-agents.ts";
import { slowIt as it } from "./testing/slow-it.ts";
import { promptThread, threadWhen } from "./testing/threads.ts";
import { turnEnded } from "./testing/turns.ts";

const HOME = "home.page.json";
const COPY_RE = /^\d+\. (designs\/\.working-copies\/\S+)$/gm;

const textOf = (root: DesignNode | null, id: string) => {
  const node = findNode(root, id);
  return node?.type === "text" ? node.text : undefined;
};

/** A test on a project of its own, its services and its threads, the agent played by the test. */
const inProject = <A, E>(
  name: string,
  body: () => Effect.Effect<
    A,
    E,
    Layer.Success<ReturnType<typeof ProjectTest>> | Scope.Scope
  >
) =>
  it.effect(name, () =>
    body().pipe(Effect.provide(ProjectTest()), Effect.scoped)
  );

/** What the open project's services answer. */
const inProjectOf = <A, E>(effect: Effect.Effect<A, E, ProjectServices>) =>
  Effect.flatMap(OpenProject, (project) => project.use(effect));

/** A round asked for in a new chat by `/variations` with these words: the agent's turn, and the working copies its task names. */
const turnOf = Effect.fnUntraced(function* (words: string) {
  const threads = yield* ThreadSessions;
  const agents = yield* ScriptedAgents;
  const { id: threadId } = yield* threads.create();
  yield* promptThread({
    attachments: [],
    text: `/variations ${HOME}#${words}`,
    threadId,
  });
  const agent = yield* agents.next;
  const turn = yield* agent.nextTurn;
  const task = turn.texts.join("\n");
  const copies = [...task.matchAll(COPY_RE)].map((m) => m[1] ?? "");
  return { agent, copies, task, threadId, turn };
});

/** Two takes on the home page's heading, its tone to vary. */
const variationsTurn = turnOf("heading 2 the tone");

/** The node with this id in a working copy, as its file holds it. */
const nodeInCopy = Effect.fnUntraced(function* (copy: string, id: string) {
  const fs = yield* FileSystem.FileSystem;
  const { repo } = yield* ProjectFixture;
  const doc = JSON.parse(yield* fs.readFileString(path.join(repo, copy))) as {
    readonly root: DesignNode;
  };
  return findNode(doc.root, id);
});

/** The rounds the server tells the editor of. */
const roundsNow = inProjectOf(Effect.flatMap(VariationRounds, (r) => r.list));

/** The agent's take in a copy: the heading's words changed, then the copy named. */
const handIn = Effect.fnUntraced(function* (
  copy: string,
  threadId: string,
  words: string,
  name: string
) {
  yield* callTool(
    EditorTools,
    "apply_operations",
    {
      ops: [{ id: "heading", op: "update", set: { text: words } }],
      route: copy,
    },
    threadId
  );
  yield* callTool(EditorTools, "rename_page", { name, route: copy }, threadId);
});

const exists = Effect.fnUntraced(function* (file: string) {
  const fs = yield* FileSystem.FileSystem;
  const { repo } = yield* ProjectFixture;
  return yield* fs.exists(path.join(repo, file));
});

inProject(
  "the task names a working copy per take, made before the turn, and none is a page of the canvas",
  () =>
    Effect.gen(function* () {
      const { copies, task } = yield* variationsTurn;
      assert.strictEqual(copies.length, 2);
      assert.include(task, "What should vary: the tone");
      for (const copy of copies) {
        assert.isTrue(yield* exists(copy));
      }
      const listed = yield* inProjectOf(
        Effect.flatMap(PagesService, (p) => p.list)
      );
      assert.deepStrictEqual(
        listed.pages.map((p) => p.file),
        ["designs/home.page.json"]
      );
    })
);

inProject(
  "a take's working copy makes no component, which would stay placed nowhere if the take went (UP-230)",
  () =>
    Effect.gen(function* () {
      const { copies, threadId } = yield* variationsTurn;
      const refused = yield* Effect.flip(
        callTool(
          EditorTools,
          "apply_operations",
          {
            ops: [{ ids: ["heading"], name: "Title", op: "makeComponent" }],
            route: copies[0] ?? "",
          },
          threadId
        )
      );
      assert.include(
        refused.message,
        "makeComponent works on a page, not a take's working copy"
      );
      assert.isFalse(yield* exists("designs/components/Title.component.json"));
    })
);

inProject(
  "a take handed in is saved into the set by the name the agent gave it, the page as it was, its copy gone",
  () =>
    Effect.gen(function* () {
      const { copies, threadId } = yield* variationsTurn;
      const [first = ""] = copies;
      yield* handIn(
        first,
        threadId,
        "Hello, friend",
        "Warm · Tone of the copy"
      );
      assert.isFalse(yield* exists(first));
      const sets = yield* inProjectOf(
        Effect.flatMap(VariationsService, (v) => v.sets(HOME))
      );
      assert.strictEqual(sets.heading?.inUse, "original");
      assert.deepStrictEqual(
        sets.heading?.variations.map((v) => [
          v.name,
          v.varied,
          textOf(v.tree ?? null, "heading"),
        ]),
        [
          ["Original", undefined, undefined],
          ["Warm", "Tone of the copy", "Hello, friend"],
        ]
      );
      const page = yield* inProjectOf(
        Effect.flatMap(DocumentService, (d) => d.get(HOME))
      );
      assert.strictEqual(textOf(page.root, "heading"), "Hello");
    })
);

inProject(
  "the agent's edits of its copies are no undo steps: the take saved is one",
  () =>
    Effect.gen(function* () {
      const { copies, threadId } = yield* variationsTurn;
      yield* handIn(copies[0] ?? "", threadId, "Hello, friend", "Warm");
      const undo = yield* inProjectOf(
        Effect.flatMap(EditService, (e) => e.state)
      );
      assert.strictEqual(undo.undoLabel, "Variation “Warm”");
    })
);

inProject(
  "a copy still unnamed when the turn ends fails, its copy removed, and the chat says so",
  () =>
    Effect.gen(function* () {
      const { copies, threadId, turn } = yield* variationsTurn;
      const [first = "", second = ""] = copies;
      yield* handIn(first, threadId, "Hello, friend", "Warm");
      yield* turn.end();
      const { items } = yield* threadWhen(threadId, turnEnded);
      assert.isFalse(yield* exists(second));
      assert.isTrue(
        items.some(
          (i) =>
            i.kind === "status" &&
            i.text.startsWith("1 of 2 variations did not come back")
        )
      );
      const rounds = yield* inProjectOf(
        Effect.flatMap(VariationRounds, (r) => r.list)
      );
      assert.deepStrictEqual(
        rounds.map((r) => r.takes.map((t) => t.state)),
        [["handedIn", "failed"]]
      );
    })
);

inProject("a turn of variations is never reviewed", () =>
  Effect.gen(function* () {
    const { agent, threadId, turn } = yield* variationsTurn;
    const { repo } = yield* ProjectFixture;
    // A page the turn wrote would be reviewed on any other turn.
    yield* agent.host.writeTextFile({
      content:
        '{ "version": 1, "root": { "id": "c_1", "type": "page", "children": [] } }\n',
      path: path.join(repo, "designs/extra.page.json"),
      sessionId: turn.sessionId,
    });
    yield* turn.end();
    const { items, thread } = yield* threadWhen(threadId, turnEnded);
    assert.strictEqual(thread.status, "idle");
    assert.isFalse(items.some((i) => i.kind === "review"));
  })
);

inProject("a copy renamed twice at once is handed in once", () =>
  Effect.gen(function* () {
    const { copies, threadId } = yield* variationsTurn;
    const [first = ""] = copies;
    const rename = (name: string) =>
      Effect.exit(
        callTool(EditorTools, "rename_page", { name, route: first }, threadId)
      );
    const exits = yield* Effect.all([rename("Warm"), rename("Cool")], {
      concurrency: "unbounded",
    });
    assert.strictEqual(exits.filter((e) => e._tag === "Success").length, 1);
    const sets = yield* inProjectOf(
      Effect.flatMap(VariationsService, (v) => v.sets(HOME))
    );
    assert.strictEqual(sets.heading?.variations.length, 2);
  })
);

inProject(
  "a turn of variations queued after a design turn starts no review of what that turn changed",
  () =>
    Effect.gen(function* () {
      const threads = yield* ThreadSessions;
      const agents = yield* ScriptedAgents;
      const { repo } = yield* ProjectFixture;
      const { id: threadId } = yield* threads.create();
      yield* promptThread({ attachments: [], text: "A calmer home", threadId });
      const agent = yield* agents.next;
      const design = yield* agent.nextTurn;
      yield* agent.host.writeTextFile({
        content:
          '{ "version": 1, "root": { "id": "c_1", "type": "page", "children": [] } }\n',
        path: path.join(repo, "designs/extra.page.json"),
        sessionId: design.sessionId,
      });
      // Asked while the design turn runs: it waits in the queue, and the review with it.
      yield* promptThread({
        attachments: [],
        text: `/variations ${HOME}#heading 2`,
        threadId,
      });
      yield* design.end();
      const variations = yield* agent.nextTurn;
      yield* variations.end();
      const { items, thread } = yield* threadWhen(
        threadId,
        (t, all) =>
          turnEnded(t, all) &&
          all.filter((i) => i.kind === "turn_end").length === 2
      );
      assert.strictEqual(thread.status, "idle");
      assert.isFalse(items.some((i) => i.kind === "review"));
    })
);

inProject(
  "every round plans one direction per take before the first, each named",
  () =>
    Effect.gen(function* () {
      for (const words of [
        "root 2",
        "root 2 start=different",
        "root 2 start=fresh",
      ]) {
        const { task } = yield* turnOf(words);
        assert.include(task, "First plan 2 directions, one per take", words);
        assert.include(task, "name its direction's name", words);
      }
    })
);

inProject(
  "a round of this design is today's: the page copied as it is, no brief, no distance kept",
  () =>
    Effect.gen(function* () {
      const { copies, task } = yield* turnOf("root 2");
      assert.notInclude(task, "Start from:");
      assert.notInclude(task, "Texts, in reading order:");
      const root = yield* nodeInCopy(copies[0] ?? "", "root");
      assert.strictEqual(root?.type === "page" && root.children.length, 1);
      const [round] = yield* roundsNow;
      assert.isUndefined(round?.distance);
    })
);

inProject(
  "a round from a different layout asks each take for another layout, with the thing's content brief",
  () =>
    Effect.gen(function* () {
      const { task } = yield* turnOf("root 2 start=different");
      assert.include(task, "Start from: a different layout.");
      assert.include(task, 'Texts, in reading order:\n- heading 1: "Hello"');
      assert.include(task, "Today's layout, to avoid: a column of heading 1.");
    })
);

inProject(
  "a round from a different layout changes a copy of today's page, and keeps its distance",
  () =>
    Effect.gen(function* () {
      const { copies } = yield* turnOf("root 2 start=different");
      assert.isNotNull(yield* nodeInCopy(copies[0] ?? "", "heading"));
      const [round] = yield* roundsNow;
      assert.strictEqual(round?.distance, "different");
    })
);

inProject(
  "a take handed in keeps where its round started, so Make more goes on from there",
  () =>
    Effect.gen(function* () {
      const { copies, threadId } = yield* turnOf(
        "root 1 start=fresh keep=brand"
      );
      yield* callTool(
        EditorTools,
        "rename_page",
        { name: "Quiet · Calm", route: copies[0] ?? "" },
        threadId
      );
      const sets = yield* inProjectOf(
        Effect.flatMap(VariationsService, (v) => v.sets(HOME))
      );
      assert.deepInclude(sets.root?.variations.at(-1), {
        distance: "fresh",
        keep: "brand",
        name: "Quiet",
      });
    })
);

inProject(
  "a take of this design says no distance, as one from before distances",
  () =>
    Effect.gen(function* () {
      const { copies, threadId } = yield* variationsTurn;
      yield* handIn(copies[0] ?? "", threadId, "Hi", "Warm · Tone");
      const sets = yield* inProjectOf(
        Effect.flatMap(VariationsService, (v) => v.sets(HOME))
      );
      const take = sets.heading?.variations.at(-1);
      assert.strictEqual(take?.name, "Warm");
      assert.notProperty(take, "distance");
      assert.notProperty(take, "keep");
    })
);

inProject("a fresh round's copies hold the thing emptied, its id alone", () =>
  Effect.gen(function* () {
    const { copies } = yield* turnOf("root 2 start=fresh");
    for (const copy of copies) {
      assert.deepStrictEqual(yield* nodeInCopy(copy, "root"), {
        children: [],
        id: "root",
        type: "page",
      });
    }
  })
);

inProject(
  "a fresh round's task gives the brief, asks for the job first and forbids the original",
  () =>
    Effect.gen(function* () {
      const { task } = yield* turnOf("root 2 start=fresh");
      assert.include(task, "Start from: a fresh start.");
      assert.include(task, 'heading 1: "Hello"');
      assert.include(task, "what the thing is for and who uses it");
      assert.include(task, "every text, image, component, link and state");
      assert.include(task, "Do not read the original by any tool or file");
      // What the editor keeps beside a page shows the original as much as its file does.
      assert.include(
        task,
        "nor the picture (.page.png) and the brief (.page.md)"
      );
      assert.include(task, "within the design system");
      assert.notInclude(task, "Keep the brand");
    })
);

inProject(
  "a fresh round keeping the brand frees what the system holds but its colours, typeface and logo",
  () =>
    Effect.gen(function* () {
      const { task } = yield* turnOf("root 2 start=fresh keep=brand airier");
      assert.include(task, "Keep the brand: its colour tokens");
      assert.include(task, "What should vary: airier");
      const [round] = yield* roundsNow;
      assert.deepInclude(round, { distance: "fresh", keep: "brand" });
    })
);

inProject(
  "a round a design chat's agent starts with chats runs as the Variations task in the chat it started (ADR 0021)",
  () =>
    Effect.gen(function* () {
      const threads = yield* ThreadSessions;
      const agents = yield* ScriptedAgents;
      const { id: parent } = yield* threads.create({ title: "Home page" });
      const { chat } = yield* callTool(
        ChatTools,
        "chats",
        {
          action: "start",
          prompt: `/variations ${HOME}#root 2 start=fresh keep=brand airier`,
          title: "Variations of Home",
        },
        parent
      );
      const turn = yield* Effect.flatMap(agents.next, (a) => a.nextTurn);
      const task = turn.texts.join("\n");
      assert.include(task, "Start from: a fresh start.");
      assert.include(task, "What should vary: airier");
      assert.lengthOf([...task.matchAll(COPY_RE)], 2);
      const [round] = yield* roundsNow;
      assert.deepInclude(round, {
        distance: "fresh",
        keep: "brand",
        thread: chat,
      });
    })
);

/** A fresh round asked of the server for the home page's heading. */
const freshRoundOfHeading = Effect.gen(function* () {
  const { id: thread } = yield* Effect.flatMap(ThreadSessions, (t) =>
    t.create()
  );
  return yield* inProjectOf(
    Effect.flatMap(VariationRounds, (r) =>
      r.start({
        count: 2,
        distance: "fresh",
        target: { doc: HOME, node: "heading" },
        thread,
      })
    )
  );
});

inProject(
  "a take on a text starts from this design: a round of it from further away is refused",
  () =>
    Effect.gen(function* () {
      const refused = yield* Effect.flip(freshRoundOfHeading);
      assert.include(refused.message, "its takes start from this design");
      assert.deepStrictEqual(yield* roundsNow, []);
    })
);

/** What a tool answered by hand said, in words. */
const wordsOf = (answer: unknown) =>
  JSON.stringify(
    typeof answer === "object" && answer !== null && "content" in answer
      ? answer.content
      : answer
  );

const WITHHELD = "is withheld from this chat";

inProject("a fresh round's chat reads its working copies", () =>
  Effect.gen(function* () {
    const { copies, threadId } = yield* turnOf("root 1 start=fresh");
    const [copy = ""] = copies;
    const { document } = yield* callTool(
      EditorTools,
      "read_page",
      { full: true, route: copy },
      threadId
    );
    assert.deepInclude(document, {
      root: { children: [], id: "root", type: "page" },
    });
  })
);

inProject(
  "a fresh round's chat is refused the original while its round runs, by node reference too",
  () =>
    Effect.gen(function* () {
      const { threadId } = yield* turnOf("root 1 start=fresh");
      const read = yield* Effect.flip(
        callTool(
          EditorTools,
          "read_page",
          { route: `${HOME}#heading` },
          threadId
        )
      );
      assert.include(read.message, WITHHELD);
    })
);

/** A chat whose fresh round of the home page has ended. */
const freshChat = Effect.gen(function* () {
  const { threadId, turn } = yield* turnOf("root 1 start=fresh");
  yield* turn.end();
  yield* threadWhen(threadId, turnEnded);
  return threadId;
});

inProject("a fresh round's chat keeps its original as withheld", () =>
  Effect.gen(function* () {
    const threadId = yield* freshChat;
    const thread = yield* Effect.flatMap(ThreadStore, (t) => t.get(threadId));
    assert.deepStrictEqual(thread?.withheld, [HOME]);
  })
);

inProject(
  "a fresh round's chat is refused the original's tree, its round over",
  () =>
    Effect.gen(function* () {
      const threadId = yield* freshChat;
      const read = yield* Effect.flip(
        callTool(EditorTools, "read_page", { route: HOME }, threadId)
      );
      assert.include(read.message, `designs/${HOME} ${WITHHELD}`);
      assert.include(read.message, "drawn from the content brief");
    })
);

inProject("a fresh round's chat reads the project's other pages", () =>
  Effect.gen(function* () {
    const threadId = yield* freshChat;
    const about = yield* inProjectOf(
      Effect.flatMap(PagesService, (p) =>
        p.create("", { name: "About", route: "/about" })
      )
    );
    const { document } = yield* callTool(
      EditorTools,
      "read_page",
      { full: true, route: about.id },
      threadId
    );
    assert.deepInclude(document, {
      root: { children: [], id: "root", type: "page" },
    });
  })
);

inProject("a fresh round's chat is refused the original's picture", () =>
  Effect.gen(function* () {
    const threadId = yield* freshChat;
    const shot = yield* callRawTool(
      GetScreenshot,
      { route: HOME },
      { thread: threadId }
    );
    assert.include(wordsOf(shot), WITHHELD);
  })
);

inProject(
  "a fresh round's chat is refused a point of the original's picture, its layers and its size with it",
  () =>
    Effect.gen(function* () {
      const threadId = yield* freshChat;
      const at = yield* callRawTool(
        GetScreenshot,
        { at: "1,1", route: HOME },
        { thread: threadId }
      );
      assert.include(wordsOf(at), WITHHELD);
      assert.notInclude(wordsOf(at), "deepest first");
    })
);

inProject(
  "a fresh round's chat is refused the task that implements the original, which carries its tree and pictures",
  () =>
    Effect.gen(function* () {
      const threadId = yield* freshChat;
      const read = yield* Effect.flip(
        callTool(
          EditorTools,
          "handoff",
          { action: "read", target: HOME },
          threadId
        )
      );
      assert.include(read.message, `designs/${HOME} ${WITHHELD}`);
    })
);

inProject(
  "a chat given a page's implement task is not given its withheld state",
  () =>
    Effect.gen(function* () {
      const { id: threadId } = yield* Effect.flatMap(ThreadSessions, (t) =>
        t.create()
      );
      const empty = yield* inProjectOf(
        Effect.flatMap(PagesService, (p) => p.createState(HOME, "Empty"))
      );
      const read = Effect.map(
        callTool(
          EditorTools,
          "handoff",
          { action: "read", target: HOME },
          threadId
        ),
        ({ text }) => text
      );
      assert.include(yield* read, empty.id);
      yield* Effect.flatMap(ThreadStore, (t) =>
        t.update(threadId, { withheld: [empty.id] })
      );
      assert.notInclude(yield* read, empty.id);
    })
);

inProject(
  "a fresh round's chat searches past the original, named skipped",
  () =>
    Effect.gen(function* () {
      const threadId = yield* freshChat;
      const searched = yield* callTool(
        EditorTools,
        "read_page",
        { match: "Hello" },
        threadId
      );
      assert.deepInclude(searched, {
        matches: [],
        skipped: [`designs/${HOME}`],
      });
    })
);

inProject(
  "a fresh round's original stays readable to the other chats and to agents from outside",
  () =>
    Effect.gen(function* () {
      yield* turnOf("root 1 start=fresh");
      const { id: other } = yield* Effect.flatMap(ThreadSessions, (t) =>
        t.create()
      );
      for (const thread of [other, undefined]) {
        const { document } = yield* callTool(
          EditorTools,
          "read_page",
          { full: true, route: HOME },
          thread
        );
        assert.include(JSON.stringify(document), '"Hello"');
        const shot = yield* callRawTool(
          GetScreenshot,
          { route: HOME },
          {
            ...(thread !== undefined && { thread }),
          }
        );
        assert.notInclude(wordsOf(shot), WITHHELD);
      }
    })
);

inProject(
  "a chat whose rounds start from this design or a different layout reads the original",
  () =>
    Effect.gen(function* () {
      const { threadId } = yield* turnOf("root 1 start=different");
      const { document } = yield* callTool(
        EditorTools,
        "read_page",
        { full: true, route: HOME },
        threadId
      );
      assert.include(JSON.stringify(document), '"Hello"');
    })
);

inProject(
  "a chat keeps its originals withheld from what it stores, a restarted server's rounds gone",
  () =>
    Effect.gen(function* () {
      const { id: threadId } = yield* Effect.flatMap(ThreadSessions, (t) =>
        t.create()
      );
      yield* Effect.flatMap(ThreadStore, (t) =>
        t.update(threadId, { withheld: [HOME] })
      );
      const read = yield* Effect.flip(
        callTool(EditorTools, "read_page", { route: HOME }, threadId)
      );
      assert.include(read.message, WITHHELD);
    })
);
