import type { LogLine } from "@ultrapaint/contracts/project";
import { Clock, Context, Effect, Layer } from "effect";
import { EventBus } from "./events.ts";

const CAPACITY = 500;

/** What stands in a line for a secret it would have shown. */
const REDACTED = "[redacted]";

/** An `Authorization` header's value, as JSON, a header line or an argument writes it. */
const AUTHORIZATION_RE =
  /(authorization["']?\s*[:=]\s*["']?)(?:(?:bearer|basic|token)\s+)?[^\s"',}]+/gi;

/** A query parameter or an assignment that carries a credential: `?token=…`, `api_key=…`. */
const CREDENTIAL_PARAM_RE =
  /\b([\w-]*(?:token|api[_-]?key|secret|password)=)[^&\s"',}]+/gi;

/** A secret written after its scheme (`Bearer tk-…`). */
const SCHEMED_RE = /^(?:bearer|basic|token)\s+(\S+)$/i;

/** The token of a secret written after its scheme (`tk-…` of `Bearer tk-…`), else the secret. */
export const bareSecret = (secret: string): string =>
  secret.replace(SCHEMED_RE, "$1");

/** A secret shorter than this is no word a line could be told it from: it is left as it is. */
const SHORTEST_KNOWN = 6;

/**
 * A line with every credential it would show replaced (ADR 0028): `Authorization` headers, token
 * parameters and each secret the server has handed out, wherever it appears.
 */
export const redact = (text: string, known: Iterable<string>): string => {
  let out = text
    .replace(AUTHORIZATION_RE, `$1${REDACTED}`)
    .replace(CREDENTIAL_PARAM_RE, `$1${REDACTED}`);
  for (const secret of known) {
    out = out.replaceAll(secret, REDACTED);
  }
  return out;
};

/**
 * The server's notices and its agents' stderr. Kept in a ring buffer for `logs.recent` and pushed
 * to subscribers as they arrive.
 */
export class AppLog extends Context.Service<
  AppLog,
  {
    readonly log: (
      source: LogLine["source"],
      level: LogLine["level"],
      text: string
    ) => Effect.Effect<void>;
    readonly recent: (count: number) => Effect.Effect<readonly LogLine[]>;
    /** A secret the server handed out: no line shows it from now on. */
    readonly conceal: (secret: string) => Effect.Effect<void>;
  }
>()("ultrapaint/server/AppLog") {
  static readonly layer = Layer.effect(
    AppLog,
    Effect.gen(function* () {
      const events = yield* EventBus;
      const lines: LogLine[] = [];
      const known = new Set<string>();

      const log = Effect.fnUntraced(function* (
        source: LogLine["source"],
        level: LogLine["level"],
        text: string
      ) {
        const line: LogLine = {
          at: yield* Clock.currentTimeMillis,
          level,
          source,
          text: redact(text, known),
        };
        lines.push(line);
        if (lines.length > CAPACITY) {
          lines.shift();
        }
        yield* events.publish("log", line);
        if (level === "error") {
          yield* Effect.logError(`[${source}] ${line.text}`);
        } else if (level === "warn") {
          yield* Effect.logWarning(`[${source}] ${line.text}`);
        } else if (source === "server") {
          yield* Effect.logInfo(`[${source}] ${line.text}`);
        }
      });

      return AppLog.of({
        conceal: (secret) =>
          Effect.sync(() => {
            // The token alone is hidden too, wherever it is written without its scheme.
            for (const word of [secret, bareSecret(secret)]) {
              if (word.length >= SHORTEST_KNOWN) {
                known.add(word);
              }
            }
          }),
        log,
        recent: (count) => Effect.sync(() => lines.slice(-count)),
      });
    })
  );
}
