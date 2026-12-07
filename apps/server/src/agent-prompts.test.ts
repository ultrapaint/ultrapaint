import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = new URL(".", import.meta.url).pathname;

/**
 * Every place that prompts an agent, by its file, and why each prompt is the person's (ADR
 * 0074): a turn of a chat sends what they sent or queued, or the review's findings in the run
 * their prompt started; a review model looks at that run's pages; a chat their prompt asked to
 * start another sends it its prompts (ADR 0002). Nothing prompts an agent on its own. A file has
 * a reason for each `.prompt(` or `.steer(` in it, an agent's or a chat session's: one more call
 * needs its own.
 */
const PROMPTED_BY_THE_PERSON: Record<string, readonly string[]> = {
  "rpc-handlers.ts": ["the prompt the person sent from a chat's composer"],
  "services/mcp/chat-tools.ts": [
    "a chat the person's prompt asked its agent to start: its first prompt and each follow-up that run sends it (ADR 0002)",
  ],
  "services/review/reviewer.ts": [
    "a review model of the run the person's prompt started (ADR 0020)",
  ],
  "services/threads/thread-session.ts": [
    "a chat's turn: the person's prompt, one they queued, or their run's review findings",
    "a prompt the person sent into the turn under way, from the composer or the queue (ADR 0019)",
  ],
};

// A prompt put into the turn under way is a prompt too (ADR 0019), and so is one sent to a
// chat's session, which starts its agent's turn (ADR 0002).
const PROMPTS = /\.(?:prompt|steer)\(/g;
const SKIPPED = ["testing/"];
const SOURCE = /\.ts$/;
const TEST = /\.test\.ts$/;

const sources = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      return sources(path);
    }
    return SOURCE.test(entry.name) && !TEST.test(entry.name) ? [path] : [];
  });

describe("agent prompts", () => {
  it("are sent only for what the person sent", () => {
    const sites = Object.fromEntries(
      sources(SRC)
        .map((file) => relative(SRC, file))
        .filter((file) => !SKIPPED.some((skip) => file.startsWith(skip)))
        .map(
          (file) =>
            [
              file,
              readFileSync(join(SRC, file), "utf8").match(PROMPTS)?.length ?? 0,
            ] as const
        )
        .filter(([, count]) => count > 0)
    );
    expect(sites).toEqual(
      Object.fromEntries(
        Object.entries(PROMPTED_BY_THE_PERSON).map(([file, why]) => [
          file,
          why.length,
        ])
      )
    );
  });
});
