/**
 * `chats` (ADR 0186): a chat's agent starts other chats, sends them prompts marked as its own,
 * waits for them inside its turn, reads them and stops them, on the agents a test plays.
 */
import { assert, describe } from "@effect/vitest";
import type { ThreadItem } from "@ultrapaint/contracts/threads";
import { Effect, Exit, Fiber, Layer, Path } from "effect";
import { TestClock } from "effect/testing";
import {
  type Chats,
  ChatTools,
  ChatToolsLive,
} from "./services/mcp/chat-tools.ts";
import { ThreadSessions } from "./services/threads/thread-session.ts";
import { ThreadStore } from "./services/threads/thread-store.ts";
import { perTest } from "./testing/each-test.ts";
import { callTool } from "./testing/project.ts";
import { ScriptedAgents } from "./testing/scripted-agents.ts";
import {
  onThread,
  promptThread,
  ThreadFixture,
  ThreadTest,
  threadWhen,
} from "./testing/threads.ts";
import { turnEnded } from "./testing/turns.ts";

const World = Layer.provideMerge(ChatToolsLive, ThreadTest);

const test = <A, E>(
  name: string,
  body: () => Effect.Effect<A, E, Layer.Success<typeof World>>
) => perTest(World).effect(name, body);

type Params = Parameters<typeof Chats.parametersSchema.make>[0];

/** `chats`, called by the agent of `thread`. */
const chats = (params: Params, thread?: string) =>
  callTool(ChatTools, "chats", params, thread);

/** What `chats` refuses with, called by the agent of `thread`. */
const refused = (params: Params, thread?: string) =>
  Effect.gen(function* () {
    const exit = yield* Effect.exit(chats(params, thread));
    assert.isTrue(Exit.isFailure(exit), "expected a refusal");
    return Exit.isFailure(exit) ? String(exit.cause) : "";
  });

/** A chat the person started, whose agent works on a turn: the one calling `chats`. */
const parentAtWork = Effect.fnUntraced(function* (title = "Pricing page") {
  const sessions = yield* ThreadSessions;
  const agents = yield* ScriptedAgents;
  const parent = yield* sessions.create({ agentId: "scripted", title });
  yield* promptThread({
    attachments: [],
    text: "Ask another chat",
    threadId: parent.id,
  });
  const agent = yield* agents.next;
  const turn = yield* agent.nextTurn;
  return { parent, turn };
});

/** A chat the parent started, and the turn its agent plays. */
const childAtWork = Effect.fnUntraced(function* (
  parentId: string,
  params: Partial<Params> = {}
) {
  const agents = yield* ScriptedAgents;
  const report = yield* chats(
    {
      action: "start",
      prompt: "Review the pricing page",
      title: "Review",
      ...params,
    },
    parentId
  );
  const agent = yield* agents.next;
  const turn = yield* agent.nextTurn;
  return { agent, report, turn };
});

const userItems = (items: readonly ThreadItem[]) =>
  items.flatMap((i) => (i.kind === "user" ? [i] : []));

describe("starting a chat", () => {
  test("starts a chat on the caller's agent, sent the prompt as from the caller", () =>
    Effect.gen(function* () {
      const store = yield* ThreadStore;
      const { parent } = yield* parentAtWork();
      const { agent, report, turn } = yield* childAtWork(parent.id);
      assert.strictEqual(agent.config.id, "scripted");
      assert.include(turn.texts.join("\n"), "Review the pricing page");
      assert.strictEqual(report.state, "working");
      const child = yield* store.get(report.chat);
      assert.deepStrictEqual(child?.startedBy, {
        threadId: parent.id,
        title: "Pricing page",
      });
      assert.strictEqual(child?.title, "Review");
      const [prompt] = userItems(yield* store.items(report.chat));
      assert.deepStrictEqual(prompt?.from, {
        threadId: parent.id,
        title: "Pricing page",
      });
    }));

  test("starts it on another agent, named by its id or its name", () =>
    Effect.gen(function* () {
      const { parent } = yield* parentAtWork();
      const { agent } = yield* childAtWork(parent.id, { agent: "Other" });
      assert.strictEqual(agent.config.id, "other");
    }));

  test("refuses an agent there is not, naming those there are, and makes no chat", () =>
    Effect.gen(function* () {
      const store = yield* ThreadStore;
      const { parent } = yield* parentAtWork();
      const message = yield* refused(
        { action: "start", agent: "gemini", prompt: "Go" },
        parent.id
      );
      assert.include(message, "no agent gemini");
      assert.include(message, "other (Other)");
      assert.lengthOf(yield* store.list, 1);
    }));

  test("starts it on a model the agent offers, named by its value or its name", () =>
    Effect.gen(function* () {
      const store = yield* ThreadStore;
      const { parent } = yield* parentAtWork();
      const { report } = yield* childAtWork(parent.id, { model: "Smart" });
      const model = (yield* store.get(report.chat))?.configOptions?.find(
        (o) => o.id === "model"
      );
      assert.strictEqual(model?.currentValue, "smart");
    }));

  test("starts it on the caller's model when on the caller's agent and naming none", () =>
    Effect.gen(function* () {
      const store = yield* ThreadStore;
      const { parent } = yield* parentAtWork();
      yield* onThread(parent.id, (s) => s.setConfigOption("model", "smart"));
      const { report } = yield* childAtWork(parent.id);
      const model = (yield* store.get(report.chat))?.configOptions?.find(
        (o) => o.id === "model"
      );
      assert.strictEqual(model?.currentValue, "smart");
    }));

  test("refuses a model the agent does not offer, naming those it does, and makes no chat", () =>
    Effect.gen(function* () {
      const store = yield* ThreadStore;
      const { parent } = yield* parentAtWork();
      const message = yield* refused(
        { action: "start", model: "huge", prompt: "Go" },
        parent.id
      );
      assert.include(message, "Scripted has no model huge; it has fast, smart");
      assert.lengthOf(yield* store.list, 1);
    }));

  test("a started chat starts none", () =>
    Effect.gen(function* () {
      const { parent } = yield* parentAtWork();
      const { report } = yield* childAtWork(parent.id);
      const message = yield* refused(
        { action: "start", prompt: "Go" },
        report.chat
      );
      assert.include(message, "starts none");
    }));

  test("starts no more while four it started are working", () =>
    Effect.gen(function* () {
      const store = yield* ThreadStore;
      const { parent } = yield* parentAtWork();
      for (let i = 0; i < 4; i += 1) {
        yield* childAtWork(parent.id, { title: `Review ${i}` });
      }
      const message = yield* refused(
        { action: "start", prompt: "Go" },
        parent.id
      );
      assert.include(message, "4 chats you started are working");
      assert.lengthOf(yield* store.list, 5);
    }));

  test("starts no more than four when the starts come side by side", () =>
    Effect.gen(function* () {
      const store = yield* ThreadStore;
      const { parent } = yield* parentAtWork();
      for (let i = 0; i < 3; i += 1) {
        yield* childAtWork(parent.id, { title: `Review ${i}` });
      }
      const exits = yield* Effect.all(
        [1, 2].map((i) =>
          Effect.exit(
            chats(
              { action: "start", prompt: "Go", title: `Side ${i}` },
              parent.id
            )
          )
        ),
        { concurrency: "unbounded" }
      );
      assert.deepStrictEqual(exits.map((e) => Exit.isSuccess(e)).sort(), [
        false,
        true,
      ]);
      assert.lengthOf(yield* store.list, 5);
    }));

  test("is refused to an agent outside the editor", () =>
    Effect.gen(function* () {
      const message = yield* refused({ action: "start", prompt: "Go" });
      assert.include(message, "outside the editor");
    }));
});

describe("driving a started chat", () => {
  test("wait returns its answer and the files its turn changed once its turn ends", () =>
    Effect.gen(function* () {
      const { parent } = yield* parentAtWork();
      const { report, turn } = yield* childAtWork(parent.id);
      const waiting = yield* Effect.forkChild(
        chats({ action: "wait", chat: report.chat }, parent.id)
      );
      yield* turn.say("The tiers read well.");
      yield* turn.end();
      const done = yield* Fiber.join(waiting);
      assert.strictEqual(done.state, "done");
      assert.strictEqual(done.answer, "The tiers read well.");
    }));

  test("names the files the chat's turn changed", () =>
    Effect.gen(function* () {
      const { repo } = yield* ThreadFixture;
      const path = yield* Path.Path;
      const { parent } = yield* parentAtWork();
      const { agent, report, turn } = yield* childAtWork(parent.id);
      yield* agent.host.writeTextFile({
        content: "export default function Pricing() {}\n",
        path: path.join(repo, "designs/pricing.tsx"),
        sessionId: turn.sessionId,
      });
      yield* turn.end();
      yield* threadWhen(report.chat, turnEnded);
      const read = yield* chats(
        { action: "read", chat: report.chat },
        parent.id
      );
      assert.deepStrictEqual(read.files, ["designs/pricing.tsx"]);
    }));

  test("answers nothing for a turn stopped before it said anything", () =>
    Effect.gen(function* () {
      const { parent } = yield* parentAtWork();
      const { agent, report, turn } = yield* childAtWork(parent.id);
      yield* turn.say("First answer.");
      yield* turn.end();
      yield* threadWhen(report.chat, turnEnded);
      yield* chats(
        { action: "send", chat: report.chat, prompt: "Now the footer" },
        parent.id
      );
      const next = yield* agent.nextTurn;
      yield* chats({ action: "stop", chat: report.chat }, parent.id).pipe(
        Effect.forkChild
      );
      yield* next.cancelled;
      yield* next.end("cancelled");
      const read = yield* threadWhen(
        report.chat,
        (_, items) => items.filter((i) => i.kind === "turn_end").length === 2
      ).pipe(
        Effect.andThen(() =>
          chats({ action: "read", chat: report.chat }, parent.id)
        )
      );
      assert.strictEqual(read.state, "stopped");
      assert.isUndefined(read.answer);
    }));

  test("read gives where a chat stands and its answer, named by its title", () =>
    Effect.gen(function* () {
      const { parent } = yield* parentAtWork();
      const { report, turn } = yield* childAtWork(parent.id);
      yield* turn.say("The tiers read well.");
      yield* turn.end();
      yield* threadWhen(report.chat, turnEnded);
      const read = yield* chats({ action: "read", chat: "Review" }, parent.id);
      assert.strictEqual(read.state, "done");
      assert.strictEqual(read.answer, "The tiers read well.");
    }));

  test("wait answers working at its cap, and the chat goes on", () =>
    Effect.gen(function* () {
      const { parent } = yield* parentAtWork();
      const { report } = yield* childAtWork(parent.id);
      const waiting = yield* Effect.forkChild(
        chats({ action: "wait", chat: report.chat }, parent.id),
        { startImmediately: true }
      );
      yield* TestClock.adjust("50 seconds");
      const answered = yield* Fiber.join(waiting);
      assert.strictEqual(answered.state, "working");
    }));

  test("wait returns when the chat waits on the user, with what it asks", () =>
    Effect.gen(function* () {
      const { parent } = yield* parentAtWork();
      const { report, turn } = yield* childAtWork(parent.id);
      const waiting = yield* Effect.forkChild(
        chats({ action: "wait", chat: report.chat }, parent.id)
      );
      yield* Effect.forkChild(
        turn.requestPermission({
          options: [
            { kind: "allow_once", name: "Allow", optionId: "allow" },
            { kind: "reject_once", name: "Reject", optionId: "reject" },
          ],
          toolCall: { kind: "edit", title: "Edit home", toolCallId: "call_1" },
        })
      );
      const answered = yield* Fiber.join(waiting);
      assert.strictEqual(answered.state, "waiting on the user");
      assert.include(answered.question, "Edit home");
    }));

  test("stopping the caller's turn stops the chat it waits on", () =>
    Effect.gen(function* () {
      const { parent, turn: parentTurn } = yield* parentAtWork();
      const { report, turn } = yield* childAtWork(parent.id);
      const waiting = yield* Effect.forkChild(
        chats({ action: "wait", chat: report.chat }, parent.id)
      );
      yield* onThread(parent.id, (s) => s.cancel);
      yield* turn.cancelled;
      yield* turn.end("cancelled");
      const answered = yield* Fiber.join(waiting);
      assert.strictEqual(answered.state, "stopped");
      yield* parentTurn.end("cancelled");
    }));

  test("send queues a prompt from the caller while the chat works", () =>
    Effect.gen(function* () {
      const store = yield* ThreadStore;
      const { parent } = yield* parentAtWork();
      const { report, turn, agent } = yield* childAtWork(parent.id);
      yield* chats(
        { action: "send", chat: report.chat, prompt: "Check the footer too" },
        parent.id
      );
      const queued = (yield* store.get(report.chat))?.queued ?? [];
      assert.deepStrictEqual(
        queued.map((q) => [q.text, q.from?.threadId]),
        [["Check the footer too", parent.id]]
      );
      yield* turn.end();
      const next = yield* agent.nextTurn;
      assert.include(next.texts.join("\n"), "Check the footer too");
      const { items } = yield* threadWhen(
        report.chat,
        (_, all) => userItems(all).length === 2
      );
      assert.strictEqual(userItems(items)[1]?.from?.threadId, parent.id);
    }));

  test("stop ends the chat's turn", () =>
    Effect.gen(function* () {
      const { parent } = yield* parentAtWork();
      const { report, turn } = yield* childAtWork(parent.id);
      const stopping = yield* Effect.forkChild(
        chats({ action: "stop", chat: report.chat }, parent.id)
      );
      yield* turn.cancelled;
      yield* turn.end("cancelled");
      const stopped = yield* Fiber.join(stopping);
      assert.strictEqual(stopped.state, "stopped");
    }));

  test("refuses a chat it did not start, naming those it did", () =>
    Effect.gen(function* () {
      const sessions = yield* ThreadSessions;
      const { parent } = yield* parentAtWork();
      const { report } = yield* childAtWork(parent.id);
      const mine = yield* sessions.create({
        agentId: "scripted",
        title: "Mine",
      });
      const message = yield* refused(
        { action: "read", chat: mine.id },
        parent.id
      );
      assert.include(message, `${mine.id} is no chat you started`);
      assert.include(message, report.chat);
    }));

  test("tells a chat that started none so", () =>
    Effect.gen(function* () {
      const sessions = yield* ThreadSessions;
      const { parent } = yield* parentAtWork();
      const { report } = yield* childAtWork(parent.id);
      const other = yield* sessions.create({ agentId: "scripted" });
      assert.include(
        yield* refused({ action: "read", chat: report.chat }, other.id),
        "you started none"
      );
    }));

  test("a started chat keeps its sender's name once the sender is deleted", () =>
    Effect.gen(function* () {
      const store = yield* ThreadStore;
      const sessions = yield* ThreadSessions;
      const { parent, turn: parentTurn } = yield* parentAtWork();
      const { report, turn } = yield* childAtWork(parent.id);
      yield* turn.end();
      yield* threadWhen(report.chat, turnEnded);
      yield* parentTurn.end();
      yield* sessions.delete(parent.id);
      const [prompt] = userItems(yield* store.items(report.chat));
      assert.strictEqual(prompt?.from?.title, "Pricing page");
      assert.strictEqual(
        (yield* store.get(report.chat))?.startedBy?.title,
        "Pricing page"
      );
    }));
});
