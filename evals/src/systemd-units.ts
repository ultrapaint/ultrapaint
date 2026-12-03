/**
 * The person's systemd user units, asked whether one runs: how the queue follows a job started as
 * a unit (ADR 0199).
 */
import { Context, Effect, Layer, Stream } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import { EvalsConfig } from "./config.ts";
import { EvalsError } from "./errors.ts";

const RUNNING = new Set(["active", "activating", "reloading"]);

export class SystemdUnits extends Context.Service<
  SystemdUnits,
  {
    /** Whether the unit runs now; a unit systemd does not know (ended and collected) does not. */
    readonly running: (unit: string) => Effect.Effect<boolean, EvalsError>;
  }
>()("ultrapaint/evals/SystemdUnits") {
  static readonly layer = Layer.effect(
    SystemdUnits,
    Effect.gen(function* () {
      const { data } = yield* EvalsConfig;
      const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
      const running = Effect.fn("SystemdUnits.running")(function* (
        unit: string
      ) {
        const [out, code] = yield* Effect.scoped(
          Effect.gen(function* () {
            const child = yield* spawner.spawn(
              ChildProcess.make(
                "systemctl",
                ["--user", "show", "--property=ActiveState", "--value", unit],
                { cwd: data.root, stdin: "ignore" }
              )
            );
            return yield* Effect.all(
              [
                child.stdout.pipe(Stream.decodeText(), Stream.mkString),
                child.exitCode,
                child.stderr.pipe(Stream.runDrain),
              ],
              { concurrency: "unbounded" }
            );
          })
        ).pipe(
          Effect.mapError(
            (cause) =>
              new EvalsError({
                message: `systemctl could not be run: ${String(cause)}`,
              })
          )
        );
        if (code !== 0) {
          return yield* new EvalsError({
            message: `systemctl could not say whether ${unit} runs (exit ${code})`,
          });
        }
        return RUNNING.has(out.trim());
      });
      return SystemdUnits.of({ running });
    })
  );

  /** The units in the set run; no other does. */
  static readonly layerTest = (running: ReadonlySet<string>) =>
    Layer.succeed(
      SystemdUnits,
      SystemdUnits.of({ running: (unit) => Effect.succeed(running.has(unit)) })
    );
}
