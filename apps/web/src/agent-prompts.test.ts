import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = new URL(".", import.meta.url).pathname;

/**
 * Every file that prompts an agent, and why the prompt is the person's (ADR 0002): an agent is
 * prompted only for what the person sent or pressed, never on opening, on a timer or on a state
 * the editor notices. What the editor would have an agent do it drafts instead (`startTask`).
 */
const PROMPTED_BY_THE_PERSON: Record<string, string> = {
  "canvas/ask-agent.tsx":
    "the prompt they typed and sent in the selection's Ask an agent popover, or in the Actions bar (to a new chat, or to the open one when they chose it)",
  "lib/first-prompt.ts":
    "the prompt they typed on the start screen, or sent once they chose its look",
  "lib/start-thread.ts":
    "a button they pressed: Make from code, Ask an agent's Enter with Variations or Start from set (opened by them, or by Make variations… or Make more…, a Fresh round's Make more in its own chat), a failed variation's Try again (`runTask`, `runTaskIn`)",
  "panels/thread-composer.tsx":
    "the composer's Send, Send now or Queue, and ⌘⇧↵ on a prompt they queued (ADR 0019)",
  "panels/thread-failed.tsx": "a failed turn's Go on or Try again (ADR 0019)",
  "panels/thread-queue.tsx": "Send now on a prompt they queued (ADR 0019)",
  "panels/thread-review.tsx": "the run card's Go on",
  "state/comments.ts":
    "a comment's Send to agent, or a comment or reply they posted that tags @Ultrapaint",
};

const PROMPTS = /"threads\.(?:prompt|sendQueued)"/;
const SOURCE = /\.tsx?$/;
const TEST = /\.test\.tsx?$/;

const sources = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      return sources(path);
    }
    return SOURCE.test(entry.name) && !TEST.test(entry.name) ? [path] : [];
  });

describe("agent prompts", () => {
  it("are sent only where the person sends them", () => {
    const prompting = sources(SRC)
      .filter((file) => PROMPTS.test(readFileSync(file, "utf8")))
      .map((file) => relative(SRC, file))
      .sort();
    expect(prompting).toEqual(Object.keys(PROMPTED_BY_THE_PERSON).sort());
  });
});
