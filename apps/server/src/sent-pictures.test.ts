/**
 * The pictures sent with a chat's prompts (ADR 0019): kept with the chat for its transcript,
 * served to the editor, and gone with the chat.
 */
import { NodeHttpServer } from "@effect/platform-node";
import { assert, describe } from "@effect/vitest";
import {
  type PromptAttachment,
  SENT_PICTURE_ROUTE,
} from "@ultrapaint/contracts/threads";
import { Effect, FileSystem, Layer, Path } from "effect";
import { HttpRouter } from "effect/http";
import { SentPictureRoute } from "./asset-route.ts";
import { SENT_PICTURES_DIR, Storage } from "./services/storage.ts";
import { SentPictures } from "./services/threads/sent-pictures.ts";
import { ThreadSessions } from "./services/threads/thread-session.ts";
import { perTest } from "./testing/each-test.ts";
import { TINY_PNG } from "./testing/pictures.ts";
import { ScriptedAgents } from "./testing/scripted-agents.ts";
import {
  promptThread,
  ThreadTest,
  type ThreadTestServices,
  threadWhen,
} from "./testing/threads.ts";
import { turnEnded, turnsEnded } from "./testing/turns.ts";

const test = <A, E>(
  name: string,
  body: () => Effect.Effect<A, E, ThreadTestServices>
) => perTest(ThreadTest).effect(name, body);

const picture = (name: string): PromptAttachment => ({
  dataUrl: `data:image/png;base64,${TINY_PNG}`,
  kind: "image",
  name,
});

/** The editor's request for a chat's picture: its status, its type and what it holds. */
const served = Effect.gen(function* () {
  const context = yield* Effect.context<SentPictures>();
  const { dispose, handler } = HttpRouter.toWebHandler(
    SentPictureRoute.pipe(
      Layer.provide(Layer.succeedContext(context)),
      Layer.provideMerge(NodeHttpServer.layerHttpServices)
    ),
    { disableLogger: true }
  );
  yield* Effect.addFinalizer(() => Effect.promise(dispose));
  return (thread: string, file: string) =>
    Effect.promise(async () => {
      const asked = new URLSearchParams({ file, thread });
      const response = await handler(
        new Request(`http://127.0.0.1${SENT_PICTURE_ROUTE}?${asked}`)
      );
      return {
        body: Buffer.from(await response.arrayBuffer()).toString("base64"),
        status: response.status,
        type: response.headers.get("content-type"),
      };
    });
});

/** A chat whose first prompt carried these. */
const sentWith = Effect.fnUntraced(function* (
  attachments: readonly PromptAttachment[]
) {
  const threads = yield* ThreadSessions;
  const agents = yield* ScriptedAgents;
  const { id: threadId } = yield* threads.create({ agentId: "scripted" });
  yield* promptThread({ attachments, text: "like this", threadId });
  const agent = yield* agents.next;
  const turn = yield* agent.nextTurn;
  return { agent, threadId, turn };
});

const picturesDir = Effect.gen(function* () {
  const path = yield* Path.Path;
  return path.join(yield* (yield* Storage).stateDir, SENT_PICTURES_DIR);
});

describe("a picture sent with a prompt", () => {
  test("is kept with the chat, under its place among what was attached, and served", () =>
    Effect.gen(function* () {
      const { threadId, turn } = yield* sentWith([
        { kind: "text", name: "notes.md", text: "Three plans" },
        picture("sketch.png"),
      ]);
      yield* turn.end();
      const { items } = yield* threadWhen(threadId, turnEnded);
      const prompt = items.find((i) => i.kind === "user");
      const pictures = prompt?.pictures ?? [];
      assert.deepStrictEqual(
        pictures.map((p) => prompt?.attachments[p.attachment]),
        ["sketch.png"]
      );
      const get = yield* served;
      assert.deepStrictEqual(yield* get(threadId, pictures[0]?.file ?? ""), {
        body: TINY_PNG,
        status: 200,
        type: "image/png",
      });
    }).pipe(Effect.scoped));

  test("is kept when the prompt waited in the queue", () =>
    Effect.gen(function* () {
      const { agent, threadId, turn } = yield* sentWith([]);
      yield* promptThread({
        attachments: [picture("next.png")],
        text: "then this",
        threadId,
      });
      yield* turn.end();
      yield* (yield* agent.nextTurn).end();
      const { items } = yield* threadWhen(threadId, turnsEnded(2));
      assert.deepStrictEqual(
        items.flatMap((i) =>
          i.kind === "user" ? [i.pictures?.length ?? 0] : []
        ),
        [0, 1]
      );
    }));

  test("sent twice is one file, and goes with its chat", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const { threadId } = yield* sentWith([
        picture("one.png"),
        picture("same.png"),
      ]);
      const dir = path.join(yield* picturesDir, threadId);
      assert.lengthOf(yield* fs.readDirectory(dir), 1);
      yield* (yield* ThreadSessions).delete(threadId);
      assert.isFalse(yield* fs.exists(dir));
    }));

  test("that cannot be kept holds no prompt back: the transcript names it", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      // A file stands where the pictures' folder would be.
      const dir = yield* picturesDir;
      yield* fs.remove(dir, { force: true, recursive: true });
      yield* fs.writeFileString(dir, "");
      const { threadId, turn } = yield* sentWith([picture("sketch.png")]);
      assert.isTrue(turn.prompt.some((block) => block.type === "image"));
      yield* turn.end();
      const { items } = yield* threadWhen(threadId, turnEnded);
      const prompt = items.find((i) => i.kind === "user");
      assert.deepStrictEqual(prompt?.attachments, ["sketch.png"]);
      assert.isUndefined(prompt?.pictures);
    }));
});

describe("the address of a sent picture", () => {
  test("answers for a picture of that chat only, and for no other file", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const pictures = yield* SentPictures;
      const [kept] = yield* pictures.keep("t_one", [picture("sketch.png")]);
      const file = kept?.file ?? "";
      const dir = yield* picturesDir;
      yield* fs.writeFileString(
        path.join(dir, "t_one", "notes.txt"),
        "private"
      );
      const get = yield* served;
      assert.strictEqual((yield* get("t_one", file)).status, 200);
      const refused = yield* Effect.forEach(
        [
          ["t_two", file],
          ["t_one", "notes.txt"],
          ["t_one", `../t_one/${file}`],
          ["../sent-pictures/t_one", file],
          ["", ""],
        ] as const,
        ([thread, name]) => get(thread, name)
      );
      assert.deepStrictEqual(
        refused.map((r) => r.status),
        [404, 404, 404, 404, 404]
      );
    }).pipe(Effect.scoped));
});
