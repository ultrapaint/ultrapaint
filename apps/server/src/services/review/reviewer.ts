/**
 * One review model at work (ADR 0020): a fresh session of its agent that can only look. It is
 * started without a thread, so every file, terminal, form and permission it asks for is refused;
 * the sandbox keeps the repository read-only to it, its only writable directory a temporary one
 * that goes with it; and it is put in its agent's read-only mode where the agent has one. Its
 * model and effort are set, it is given the review's prompt, and what it says is read as its
 * answer. A turn that ended in the agent's error, or with nothing said, fails with what the agent
 * said or why it stopped, never as an answer that couldn't be read (UP-222). Closing the scope it
 * runs in stops it.
 */

import type {
  ContentBlock,
  SessionUpdate,
  StopReason,
} from "@ultrapaint/acp/acp-agent";
import type { AcpError } from "@ultrapaint/acp/errors";
import {
  AUTH_REQUIRED,
  INVALID_PARAMS,
  negotiated,
  promptBlock,
} from "@ultrapaint/acp/negotiated";
import type { ReviewModel } from "@ultrapaint/contracts/review";
import {
  type AgentConfig,
  isEffortOption,
  isModelOption,
  offeredReviewModel,
} from "@ultrapaint/contracts/threads";
import {
  Effect,
  FileSystem,
  Option,
  Predicate,
  Schema,
  type Scope,
} from "effect";
import { AgentConfigs } from "../threads/agent-configs.ts";
import { AgentLauncher } from "../threads/agent-launcher.ts";
import { ChatPreferences } from "../threads/chat-preferences.ts";
import { offeredBy, optionValue } from "../threads/transcript.ts";
import {
  answerOf,
  type PageAnswer,
  refusesModel,
  UNREADABLE,
} from "./review-rounds.ts";

/**
 * Why a review model gave no review: what the round shows instead of its score. `refused` when
 * the agent said its account can't use the model, which the review then passes over.
 */
export class ReviewerFailure extends Schema.TaggedError<ReviewerFailure>()(
  "ReviewerFailure",
  { message: Schema.String, refused: Schema.optional(Schema.Boolean) }
) {}

/** The modes in which an agent only reads: Codex's, then Claude Code's. */
const READ_ONLY_MODES: readonly string[] = ["read-only", "plan"];

/** The agent's own error, said for the round, and whether it refuses the model. */
const agentError = (config: AgentConfig, error: string) =>
  new ReviewerFailure({
    message: `${config.name}: ${error}`,
    refused: refusesModel(error),
  });

/** What went wrong with the agent, said for the round. */
const failureOf = (config: AgentConfig) => (error: AcpError) =>
  error._tag === "AcpRequestError" && error.code === AUTH_REQUIRED
    ? new ReviewerFailure({
        message: `${config.name} isn't signed in.${config.authHint ? ` ${config.authHint}` : ""}`,
      })
    : agentError(config, error.message);

/**
 * Whether the update says the turn failed. codex-acp (2.2.2, recorded for UP-222) answers a failed
 * turn as an ended one: its thread's status turns to a system error, in the update's `_meta`, and
 * the error follows as the agent's text.
 */
const turnFailed = (update: SessionUpdate) => {
  if (update.sessionUpdate !== "session_info_update") {
    return false;
  }
  const codex = update._meta?.codex;
  const status = Predicate.isObject(codex) ? codex.threadStatus : undefined;
  return Predicate.isObject(status) && status.type === "systemError";
};

/** Why a turn that stopped for `reason` has no answer. */
const STOPPED_BEFORE: Partial<Record<StopReason, string>> = {
  cancelled: "stopped before it answered",
  max_tokens: "reached its output limit before it answered",
  max_turn_requests: "reached its limit of requests before it answered",
  refusal: "refused to review",
};

/**
 * Why what the agent said, its turn stopped for `stopReason`, is no answer: why it stopped, or
 * that it said nothing; "couldn't be read" only of an answer that came and isn't the asked JSON.
 */
const unanswered = (
  config: AgentConfig,
  stopReason: StopReason,
  said: string
) => {
  const stopped = STOPPED_BEFORE[stopReason];
  if (stopped !== undefined) {
    return `${config.name} ${stopped}.`;
  }
  return said.trim() === ""
    ? `${config.name} ended its turn without an answer.`
    : UNREADABLE;
};

export const makeReviewer = Effect.fnUntraced(function* () {
  const agents = yield* AgentConfigs;
  const launcher = yield* AgentLauncher;
  const preferences = yield* ChatPreferences;
  const fs = yield* FileSystem.FileSystem;

  /** The model's answer to `prompt`, page by page, in a session of its own on `root`. */
  return Effect.fn("ReviewLoop.reviewer")(function* (
    model: ReviewModel,
    root: string,
    prompt: readonly ContentBlock[]
  ): Effect.fn.Return<readonly PageAnswer[], ReviewerFailure, Scope.Scope> {
    const config = yield* Effect.mapError(
      agents.get(model.agentId),
      () =>
        new ReviewerFailure({
          message: `No agent ${model.agentId} is configured.`,
        })
    );
    const failed = failureOf(config);
    // Its only writable directory, which goes with it: the repository is read-only around it.
    const scratch = yield* Effect.orDie(
      fs.makeTempDirectoryScoped({ prefix: "ultrapaint-review-" })
    );
    const said: string[] = [];
    /** Where in what it said its turn failed, and its error begins; none while it hasn't. */
    let failedAt: number | undefined;
    const agent = yield* launcher
      .launch({
        config,
        host: null,
        listen: ({ update }) =>
          Effect.sync(() => {
            if (failedAt === undefined && turnFailed(update)) {
              failedAt = said.length;
            }
            if (
              update.sessionUpdate === "agent_message_chunk" &&
              update.content.type === "text"
            ) {
              said.push(update.content.text);
            }
          }),
        root,
        tmpDir: scratch,
        writable: scratch,
      })
      .pipe(Effect.mapError(failed));
    const agreed = negotiated(yield* Effect.mapError(agent.initialize, failed));
    const session = yield* Effect.mapError(
      agent.newSession(root, {
        meta: agent.confined ? config.sandboxMeta : undefined,
      }),
      failed
    );
    const { sessionId } = session;
    const offered = offeredBy(config.id, session);
    const options = offered.configOptions;
    // The round's line and Settings › Review find the model's name among the options remembered:
    // these, so that both name the model that reviews.
    yield* preferences.remember(offered);
    const set = Effect.fnUntraced(function* (
      is: (option: (typeof options)[number]) => boolean,
      value: string | undefined,
      what: string,
      /** What to do with a value the option does not list: refuse it here, or ask the agent. */
      unlisted: "refuse" | "ask"
    ) {
      const option = options.find(is);
      if (value === undefined || option === undefined) {
        return;
      }
      const listed = option.options.some((o) => o.value === value);
      const notOffered = new ReviewerFailure({
        message: `${config.name} doesn't offer ${what} ${value}.`,
      });
      if (!listed && unlisted === "refuse") {
        return yield* notOffered;
      }
      if (option.currentValue !== value) {
        yield* Effect.mapError(
          agent.setConfigOption(
            sessionId,
            option.id,
            optionValue(option, value)
          ),
          (error) =>
            !listed &&
            error._tag === "AcpRequestError" &&
            error.code === INVALID_PARAMS
              ? notOffered
              : failed(error)
        );
      }
    });
    // A model chosen before the agent's update may go by another value now, or have left its list
    // and still run, by a value the agent knows for it.
    const { model: offeredValue } = offeredReviewModel(model, options);
    yield* set(isModelOption, offeredValue, "the model", "ask");
    yield* set(isEffortOption, model.effort, "the effort", "refuse");
    const readOnly = session.modes?.availableModes.find((m) =>
      READ_ONLY_MODES.includes(m.id)
    );
    if (readOnly && readOnly.id !== session.modes?.currentModeId) {
      // The sandbox and the refusals keep it from writing whatever its mode.
      yield* Effect.ignore(agent.setMode(sessionId, readOnly.id));
    }
    // What it can't take (a picture, for an agent that sees none) is said as text instead.
    const { stopReason } = yield* Effect.mapError(
      agent.prompt(
        sessionId,
        prompt.map((block) => promptBlock(agreed, block))
      ),
      failed
    );
    if (failedAt !== undefined) {
      const error = said.slice(failedAt).join("").trim();
      return yield* agentError(config, error || "its turn failed.");
    }
    const answer = said.join("");
    const pages = answerOf(answer);
    if (Option.isSome(pages)) {
      return pages.value;
    }
    return yield* new ReviewerFailure({
      message: unanswered(config, stopReason, answer),
    });
  }, Effect.scoped);
});
