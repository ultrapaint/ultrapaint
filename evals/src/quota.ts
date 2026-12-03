/**
 * How much of Claude's quota the person has used (ADR 0199): the week's share, which the board
 * shows against the person's stop (`queue stop`), and the five hours', which the lab's guard stops
 * a job at. Read as the guard reads it, from Claude's usage endpoint with the person's own sign-in.
 */
import { Context, Effect, FileSystem, Layer, Option, Schema } from "effect";
import {
  FetchHttpClient,
  HttpClient,
  HttpClientRequest,
  HttpClientResponse,
} from "effect/http";
import { EvalsConfig } from "./config.ts";
import { EvalsError } from "./errors.ts";

export interface Usage {
  /** Percent of the five-hour window used, when Claude says. */
  readonly fiveHours?: number | undefined;
  /** Percent of the week used. */
  readonly week: number;
  /** When the week's window starts again (ISO), when Claude says. */
  readonly weekResets?: string | undefined;
}

const USAGE_URL = "https://api.anthropic.com/api/oauth/usage";
const Window = Schema.NullOr(
  Schema.Struct({
    resets_at: Schema.optional(Schema.NullOr(Schema.String)),
    utilization: Schema.Number,
  })
);
const UsageAnswer = Schema.Struct({
  five_hour: Schema.optional(Window),
  seven_day: Schema.optional(Window),
});
const Credentials = Schema.Struct({
  claudeAiOauth: Schema.Struct({ accessToken: Schema.String }),
});
const decodeCredentials = Schema.decodeUnknownEffect(
  Schema.fromJsonString(Credentials)
);

const failure = (message: string) =>
  new EvalsError({ message: `quota: ${message}` });

/** The person's use of Claude's quota. */
export class Quota extends Context.Service<
  Quota,
  {
    /** How much of the week and of the five hours is used now. */
    readonly usage: Effect.Effect<Usage, EvalsError>;
  }
>()("ultrapaint/evals/Quota") {
  static readonly layer = Layer.effect(
    Quota,
    Effect.gen(function* () {
      const { claudeCredentials } = yield* EvalsConfig;
      const fs = yield* FileSystem.FileSystem;
      const client = (yield* HttpClient.HttpClient).pipe(
        HttpClient.filterStatusOk
      );

      const usage = Effect.gen(function* () {
        const { claudeAiOauth } = yield* fs
          .readFileString(claudeCredentials)
          .pipe(
            Effect.flatMap(decodeCredentials),
            Effect.mapError(() =>
              failure(`no Claude sign-in could be read at ${claudeCredentials}`)
            )
          );
        const answer = yield* HttpClientRequest.get(USAGE_URL).pipe(
          HttpClientRequest.bearerToken(claudeAiOauth.accessToken),
          HttpClientRequest.setHeader("anthropic-beta", "oauth-2025-04-20"),
          client.execute,
          Effect.flatMap(HttpClientResponse.schemaBodyJson(UsageAnswer)),
          Effect.mapError((cause) =>
            failure(`Claude's usage could not be read: ${cause._tag}`)
          )
        );
        const week = Option.fromNullishOr(answer.seven_day);
        if (Option.isNone(week)) {
          return yield* failure("Claude's usage says nothing of the week");
        }
        return {
          fiveHours: answer.five_hour?.utilization,
          week: week.value.utilization,
          weekResets: week.value.resets_at ?? undefined,
        } satisfies Usage;
      }).pipe(Effect.withSpan("Quota.usage"));

      return Quota.of({ usage });
    })
  ).pipe(Layer.provide(FetchHttpClient.layer));

  /** The usage given; none given: the quota cannot be read. */
  static readonly layerTest = (usage?: Usage) =>
    Layer.succeed(
      Quota,
      Quota.of({
        usage:
          usage === undefined
            ? Effect.fail(failure("no usage in this test"))
            : Effect.succeed(usage),
      })
    );
}
