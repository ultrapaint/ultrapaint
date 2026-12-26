import { NodeServices } from "@effect/platform-node";
import { assert, describe, it } from "@effect/vitest";
import { Effect, FileSystem, Layer } from "effect";
import { AppLog } from "./app-log.ts";
import { ServerConfig } from "./config.ts";
import { EventBus } from "./events.ts";
import { ChatPreferences } from "./services/threads/chat-preferences.ts";

/** The preferences as a project's server has them, for the user in `userDir`. */
const preferencesOf = (userDir: string) =>
  ChatPreferences.layer.pipe(
    Layer.provide(AppLog.layer),
    Layer.provide(EventBus.layer),
    Layer.provide(ServerConfig.layerTest({ userDir }))
  );

describe("the chat's preferences", () => {
  it.effect("follow the user from one project to the next (ADR 0007)", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const user = yield* fs.makeTempDirectoryScoped();
      yield* Effect.scoped(
        ChatPreferences.use((p) =>
          p.setDefaults({ agentId: "codex", model: "gpt" })
        ).pipe(Effect.provide(preferencesOf(user)))
      );
      // Another project's server, started later for the same user.
      const defaults = yield* Effect.scoped(
        ChatPreferences.use((p) => p.defaults).pipe(
          Effect.provide(preferencesOf(user))
        )
      );
      assert.deepStrictEqual(defaults, { agentId: "codex", model: "gpt" });
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer))
  );
});

/** An agent as its last session offered it: a model, an effort and two modes. */
const OFFERED = {
  agentId: "claude-code",
  configOptions: [
    {
      currentValue: "sonnet",
      id: "model",
      name: "Model",
      options: [
        { name: "Opus", value: "opus" },
        { name: "Sonnet", value: "sonnet" },
      ],
      type: "select" as const,
    },
    {
      category: "thought_level",
      currentValue: "medium",
      id: "effort",
      name: "Effort",
      options: [
        { name: "Medium", value: "medium" },
        { name: "High", value: "high" },
      ],
      type: "select" as const,
    },
  ],
  currentModeId: "default",
  modes: [
    { id: "default", name: "Default" },
    { id: "plan", name: "Plan" },
    { id: "acceptEdits", name: "Accept edits" },
  ],
};

/** What a new thread of `agentId` starts with, the defaults set to `defaults`. */
const startsWith = (
  defaults: Parameters<ChatPreferences["Service"]["setDefaults"]>[0],
  agentId = "claude-code"
) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const user = yield* fs.makeTempDirectoryScoped();
    return yield* Effect.scoped(
      ChatPreferences.use((p) =>
        Effect.gen(function* () {
          yield* p.remember(OFFERED);
          yield* p.remember({ ...OFFERED, agentId: "other" });
          yield* p.setDefaults(defaults);
          const options = yield* p.optionsFor(agentId);
          const current = (id: string) =>
            options.configOptions?.find((o) => o.id === id)?.currentValue;
          return {
            effort: current("effort"),
            mode: options.currentModeId,
            model: current("model"),
          };
        })
      ).pipe(Effect.provide(preferencesOf(user)))
    );
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer));

describe("a new thread of the default agent (ADR 0020)", () => {
  it.effect("starts with the default model, effort and mode", () =>
    Effect.gen(function* () {
      const started = yield* startsWith({
        agentId: "claude-code",
        effort: "high",
        modeId: "plan",
        model: "opus",
      });
      assert.deepStrictEqual(started, {
        effort: "high",
        mode: "plan",
        model: "opus",
      });
    })
  );

  it.effect("keeps the agent's own where it doesn't offer the default", () =>
    Effect.gen(function* () {
      const started = yield* startsWith({
        agentId: "claude-code",
        effort: "max",
        modeId: "yolo",
      });
      assert.deepStrictEqual(started, {
        effort: "medium",
        mode: "default",
        model: "sonnet",
      });
    })
  );

  it.effect("leaves another agent as it last offered", () =>
    Effect.gen(function* () {
      const started = yield* startsWith(
        { agentId: "claude-code", effort: "high", modeId: "plan" },
        "other"
      );
      assert.deepStrictEqual(started, {
        effort: "medium",
        mode: "default",
        model: "sonnet",
      });
    })
  );
});

/** The agent as OFFERED, offering the models `models`, each a value and its name. */
const offering = (
  models: Readonly<Record<string, string>>,
  agentId = OFFERED.agentId
) => ({
  ...OFFERED,
  agentId,
  configOptions: OFFERED.configOptions.map((o) =>
    o.id === "model"
      ? {
          ...o,
          currentValue: Object.keys(models)[0] ?? "",
          options: Object.entries(models).map(([value, name]) => ({
            name,
            value,
          })),
        }
      : o
  ),
});

describe("the default model, when the agent offers other models than before (ADR 0007)", () => {
  /** The defaults kept, and the model a new thread takes, after `agentId` offers `now`. */
  const afterUpdate = (
    model: string,
    now: Readonly<Record<string, string>>,
    agentId = "claude-code"
  ) =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const user = yield* fs.makeTempDirectoryScoped();
      yield* Effect.scoped(
        ChatPreferences.use((p) =>
          Effect.gen(function* () {
            yield* p.remember(
              offering({
                "claude-large-2": "Large 2",
                large: "Large 1",
                small: "Small 1",
              })
            );
            yield* p.setDefaults({ agentId: "claude-code", model });
          })
        ).pipe(Effect.provide(preferencesOf(user)))
      );
      // Updated between two starts of the editor, and read back as a third start reads it.
      yield* Effect.scoped(
        ChatPreferences.use((p) => p.remember(offering(now, agentId))).pipe(
          Effect.provide(preferencesOf(user))
        )
      );
      return yield* Effect.scoped(
        ChatPreferences.use((p) =>
          Effect.gen(function* () {
            const options = yield* p.optionsFor("claude-code");
            return {
              kept: (yield* p.defaults).model,
              started: options.configOptions?.find((o) => o.id === "model")
                ?.currentValue,
            };
          })
        ).pipe(Effect.provide(preferencesOf(user)))
      );
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer));

  it.effect("stays the model it was where that has another value", () =>
    Effect.gen(function* () {
      const now = { large: "Large 2", "large-1": "Large 1", small: "Small 1" };
      assert.deepStrictEqual(yield* afterUpdate("large", now), {
        kept: "large-1",
        started: "large-1",
      });
      assert.deepStrictEqual(yield* afterUpdate("claude-large-2", now), {
        kept: "large",
        started: "large",
      });
    })
  );

  it.effect(
    "is kept where the agent offers it no more, and a thread takes the agent's own",
    () =>
      Effect.gen(function* () {
        assert.deepStrictEqual(
          yield* afterUpdate("claude-large-2", { small: "Small 1" }),
          { kept: "claude-large-2", started: "small" }
        );
      })
  );

  it.effect("is not touched by what another agent offers", () =>
    Effect.gen(function* () {
      assert.deepStrictEqual(
        yield* afterUpdate("large", { "large-1": "Large 1" }, "other"),
        { kept: "large", started: "large" }
      );
    })
  );
});
