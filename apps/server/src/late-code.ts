/**
 * The server's modules that are heavy and that many projects never use: each loaded with its first
 * use, or shortly after the start, whichever comes first (ADR 0001). Not only with its first use:
 * an update of the package replaces the files under a running server, which would then miss
 * the ones it had not read.
 */
import { Effect, Layer } from "effect";

/** DESIGN.md's linter: a project may have no DESIGN.md. */
export const linter = Effect.promise(() => import("@google/design.md/linter"));

/** What draws the system components as markup, with React: for a design read as HTML. */
export const systemMarkup = Effect.promise(
  () => import("@ultrapaint/system-components/resting-markup")
);

/** The connection to an agent, with ACP's SDK. */
export const acp = Effect.promise(() => import("@ultrapaint/acp/acp-agent"));

/** Tailwind 4's style system. */
export const tailwindV4 = Effect.promise(
  () => import("@ultrapaint/style-tailwind-v4/preset")
);

/** Loads all of it once the start is over. */
export const LateCode = Layer.effectDiscard(
  Effect.all([linter, systemMarkup, acp, tailwindV4], { discard: true }).pipe(
    Effect.delay("2 seconds"),
    // Whatever cannot be loaded says so where it is used.
    Effect.ignoreCause({ log: true }),
    Effect.forkScoped
  )
);
