import { Clock, Context, Effect, Layer, type Scope } from "effect";

/**
 * Whether anything uses the server, for the desktop app to stop one nobody does (ADR 0005): an
 * editor while its socket is open, an agent while its MCP request is. The agents at work and
 * waiting in the server's own threads are counted apart, by the health check.
 */
export class ServerUse extends Context.Service<
  ServerUse,
  {
    /** In use until the surrounding scope closes: an editor's socket. */
    readonly hold: Effect.Effect<void, never, Scope.Scope>;
    /** In use while the effect runs: an agent's request. */
    readonly during: <A, E, R>(
      effect: Effect.Effect<A, E, R>
    ) => Effect.Effect<A, E, R>;
    /** For how long nothing has used it, in milliseconds: 0 while something does. */
    readonly unusedFor: Effect.Effect<number>;
  }
>()("ultrapaint/server/ServerUse") {
  static readonly layer = Layer.effect(
    ServerUse,
    Effect.gen(function* () {
      let users = 0;
      // A server that just started counts from its start: whoever started it is on the way.
      let last = yield* Clock.currentTimeMillis;
      const begin = Effect.sync(() => {
        users += 1;
      });
      const end = Effect.map(Clock.currentTimeMillis, (now) => {
        users -= 1;
        last = now;
      });
      return ServerUse.of({
        during: (effect) =>
          Effect.acquireUseRelease(
            begin,
            () => effect,
            () => end
          ),
        hold: Effect.acquireRelease(begin, () => end),
        unusedFor: Effect.map(Clock.currentTimeMillis, (now) =>
          users > 0 ? 0 : Math.max(0, now - last)
        ),
      });
    })
  );
}
