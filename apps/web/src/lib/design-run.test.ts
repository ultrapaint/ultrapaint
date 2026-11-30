import type { ThreadItem } from "@ultrapaint/contracts/threads";
import { describe, expect, it } from "vitest";
import {
  endLine,
  isRunPlan,
  type ReviewItem,
  roundsByPlan,
  runSteps,
  stoppedRuns,
  waitingRun,
} from "./design-run.ts";
import { groupWork } from "./thread-work.ts";

type Status = "pending" | "in_progress" | "completed";

const plan = (
  id: string,
  entries: readonly (readonly [string, Status])[]
): Extract<ThreadItem, { kind: "plan" }> => ({
  at: 0,
  entries: entries.map(([content, status]) => ({ content, status })),
  id,
  kind: "plan",
});

const round = (
  n: number,
  scores: readonly (number | undefined)[],
  end?: ReviewItem["end"]
): ReviewItem => ({
  at: n,
  findings: [],
  id: `r${n}`,
  kind: "review",
  maxRounds: 6,
  reviewers: scores.map((score, i) => ({
    approved: end?.reason === "approved",
    findings: 0,
    key: `m${i}`,
    name: `Model ${i}`,
    ...(score === undefined
      ? { reason: "timed out", status: "no-score" as const }
      : { score, status: "done" as const }),
  })),
  round: n,
  ...(end ? { end } : {}),
});

const user = (id: string, review?: string): ThreadItem => ({
  at: 0,
  attachments: [],
  id,
  kind: "user",
  text: "Design billing settings",
  ...(review ? { review } : {}),
});

describe("the run card", () => {
  const building = plan("p1", [
    ["Outline the page", "completed"],
    ["Build Plan", "completed"],
    ["Build Payment method", "completed"],
    ["Build Invoices", "in_progress"],
    ["Build Invoice emails", "pending"],
  ]);

  it("reads a design thread's plan as Outline, Build and Review", () => {
    expect(isRunPlan(building)).toBe(true);
    expect(isRunPlan(plan("p", [["Read the code", "pending"]]))).toBe(false);
    expect(runSteps(building, [], "Standard · 3 review models")).toEqual([
      { detail: "4 sections", status: "completed", title: "Outline" },
      {
        detail: "3 of 4",
        now: "Invoices",
        status: "in_progress",
        title: "Build",
      },
      {
        detail: "Standard · 3 review models",
        status: "pending",
        title: "Review",
      },
    ]);
  });

  it("follows the review round by round, then says how it ended", () => {
    expect(runSteps(building, [round(2, [84])], "")[2]).toMatchObject({
      detail: "Round 2 of up to 6",
      status: "in_progress",
    });
    const approved = round(3, [90, 94, 92], {
      reason: "approved",
      unmet: [],
    });
    expect(runSteps(building, [approved], "")[2]).toMatchObject({
      detail: "Approved by all 3 · 90–94 · 3 rounds",
      status: "completed",
    });
  });

  it("marks a review that ended without approval as stopped, not done", () => {
    const capped = round(6, [80], { best: 4, reason: "max-rounds", unmet: [] });
    expect(runSteps(building, [capped], "")[2]?.status).toBe("stopped");
    const met = round(2, [92], { reason: "goal", unmet: [] });
    expect(runSteps(building, [met], "")[2]?.status).toBe("completed");
  });

  it("says a review the designer declined ended there, not approved (UP-223)", () => {
    const declined = round(1, [70], { reason: "declined", unmet: [] });
    expect(runSteps(building, [declined], "")[2]).toMatchObject({
      detail: "Declined: the designer declined every finding",
      status: "stopped",
    });
  });

  it("names the models that approved, a closing round's and the look's before it (UP-223)", () => {
    const first = round(1, [100]);
    const closing: ReviewItem = {
      ...round(2, [98, undefined], { reason: "approved", unmet: [] }),
      closing: true,
      reviewers: [
        {
          approved: true,
          findings: 0,
          key: "m1",
          name: "Model 1",
          score: 98,
          status: "done",
        },
        {
          findings: 0,
          key: "m2",
          name: "Model 2",
          reason: "timed out",
          status: "no-score",
        },
      ],
    };
    const approvedFirst: ReviewItem = {
      ...first,
      reviewers: [
        {
          ...first.reviewers[0],
          approved: true,
        } as ReviewItem["reviewers"][number],
      ],
    };
    expect(runSteps(building, [approvedFirst, closing], "")[2]).toMatchObject({
      detail: "Approved by both · 98 · 2 rounds",
    });
    // Alone, the closing round names only its own.
    expect(endLine(closing, 2)).toBe("Approved by Model 1 · 98 · 2 rounds");
  });

  it("names a capped review's kept round, and why a review couldn't start", () => {
    expect(
      endLine(round(6, [80], { best: 4, reason: "max-rounds", unmet: [] }), 6)
    ).toBe("Stopped after 6 rounds, the most a review runs · round 4 kept");
    expect(
      endLine(
        round(1, [], {
          problem: "Codex isn’t signed in.",
          reason: "failed",
          unmet: [],
        }),
        1
      )
    ).toBe("Review couldn’t start: Codex isn’t signed in.");
  });

  it("gives each plan the rounds of its run, the review's own prompts included", () => {
    const items: ThreadItem[] = [
      user("u1"),
      building,
      round(1, [70]),
      user("u2", "r1"),
      round(2, [91], { reason: "approved", unmet: [] }),
      user("u3"),
      round(1, [undefined]),
    ];
    expect(
      roundsByPlan(items)
        .get("p1")
        ?.map((r) => r.id)
    ).toEqual(["r1", "r2"]);
  });

  it("says where a run the person stopped stopped, until a turn ends on its own", () => {
    const end = (
      id: string,
      stopReason: "cancelled" | "end_turn"
    ): ThreadItem => ({
      at: 0,
      changedFiles: [],
      id,
      kind: "turn_end",
      stopReason,
    });
    const half = plan("p2", [
      ["Build Plan", "completed"],
      ["Build Invoices", "in_progress"],
    ]);
    expect(stoppedRuns([user("u1"), half, end("t1", "cancelled")])).toEqual(
      new Set(["p2"])
    );
    expect(
      stoppedRuns([
        user("u1"),
        half,
        end("t1", "cancelled"),
        end("t2", "end_turn"),
      ])
    ).toEqual(new Set());
    expect(runSteps(half, [], "", true)[0]).toMatchObject({
      detail: "Stopped at 1 of 2",
      now: "Stopped before Invoices. What was built is on the canvas.",
      status: "stopped",
    });
  });

  const question = (answers: Record<string, string> | null): ThreadItem => ({
    answers,
    at: 0,
    id: "q1",
    kind: "question",
    questions: [{ id: "q", options: [], question: "Keep the sidebar?" }],
  });
  const ended: ThreadItem = {
    at: 0,
    changedFiles: [],
    id: "t1",
    kind: "turn_end",
    stopReason: "end_turn",
  };

  it("finds the run whose last turn left a question unanswered, a steer staying in the run", () => {
    expect(waitingRun([user("u1"), building, question(null), ended])).toBe(
      "p1"
    );
    const steer: ThreadItem = {
      at: 0,
      attachments: [],
      id: "u2",
      kind: "user",
      steer: true,
      text: "Keep the header",
    };
    expect(
      waitingRun([user("u1"), building, steer, question(null), ended])
    ).toBe("p1");
    // Answered, or left behind by the person's next prompt, it holds nothing.
    expect(
      waitingRun([user("u1"), building, question({ q: "yes" }), ended])
    ).toBeNull();
    expect(
      waitingRun([user("u1"), building, question(null), ended, user("u3")])
    ).toBeNull();
  });

  it("leaves the prompts that carry a round's findings out of the chat", () => {
    const entries = groupWork([user("u1"), round(1, [70]), user("u2", "r1")]);
    expect(entries.map((e) => (e.kind === "work" ? e.id : e.item.id))).toEqual([
      "u1",
      "r1",
    ]);
  });
});
