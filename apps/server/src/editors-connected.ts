import {
  Context,
  Effect,
  Layer,
  type Scope,
  Stream,
  SubscriptionRef,
} from "effect";

/**
 * How many editors hold the API's socket open. A server started for an agent outside the editor
 * (ADR 0003) is kept while an editor is connected to it after the agent has gone: the desktop
 * app may have attached to it meanwhile, and it must not lose its server. A run of
 * `ultrapaint pngs` counts as one while it lasts, for the same reason.
 */
export class EditorsConnected extends Context.Service<
  EditorsConnected,
  {
    /** Counts one until the surrounding scope closes: an editor's socket, a run's request. */
    readonly hold: Effect.Effect<void, never, Scope.Scope>;
    /** How many editors are connected now. */
    readonly connected: Effect.Effect<number>;
    /** Done once no editor is connected: at once when none is. */
    readonly noneLeft: Effect.Effect<void>;
  }
>()("ultrapaint/server/EditorsConnected") {
  static readonly layer = Layer.effect(
    EditorsConnected,
    Effect.gen(function* () {
      const count = yield* SubscriptionRef.make(0);
      return EditorsConnected.of({
        connected: SubscriptionRef.get(count),
        hold: Effect.acquireRelease(
          SubscriptionRef.update(count, (n) => n + 1),
          () => SubscriptionRef.update(count, (n) => n - 1)
        ),
        // The changes start with the count as it is.
        noneLeft: SubscriptionRef.changes(count).pipe(
          Stream.filter((n) => n === 0),
          Stream.runHead,
          Effect.asVoid
        ),
      });
    })
  );
}
