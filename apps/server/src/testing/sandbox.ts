import type { SandboxStatus } from "@ultrapaint/contracts/threads";
import { Effect } from "effect";
import type { TestContext } from "vitest";

/**
 * Skips a test of the sandbox where this machine cannot confine an agent, saying why as the
 * server does: a test that returned early instead would pass having checked nothing.
 */
export const skipUnlessConfined = (
  skip: TestContext["skip"],
  sandbox: SandboxStatus
) =>
  sandbox.available
    ? Effect.void
    : // vitest's skip throws, which is how a test is told to stop: the throw is its signal.
      Effect.sync(() =>
        skip(
          `agents are not confined here: ${
            sandbox.problem ??
            (sandbox.platform === "linux"
              ? "bubblewrap is not installed"
              : `no sandbox on ${sandbox.platform}`)
          }`
        )
      );
