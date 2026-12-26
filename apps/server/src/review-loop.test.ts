/**
 * A design's review loop (ADR 0020) against agents the test plays, in-process
 * (`testing/threads.ts`): a design turn that changed a page is reviewed by fresh review models,
 * whose answers become the round's scores; the findings go back to the designer, who fixes or
 * declines them; a model that doesn't answer hands the round on; Stop stops it; the findings log
 * is kept when asked. No editor is open, so the reviewers get the page's document and no picture,
 * unless the test plays one: then it draws each page and answers what its checks measured, which
 * go to the designer and never to the reviewers (ADR 0020).
 */
import path from "node:path";
import { assert, describe } from "@effect/vitest";
import type { CreateElicitationRequest } from "@ultrapaint/acp/acp-agent";
import { emptyDesignSystem } from "@ultrapaint/contracts/design-system";
import { MAX_ROUNDS, type ReviewSettings } from "@ultrapaint/contracts/review";
import type {
  RenderedFinding,
  ScreenshotRequest,
} from "@ultrapaint/contracts/screenshots";
import type { Settings } from "@ultrapaint/contracts/settings";
import type { Question, ThreadItem } from "@ultrapaint/contracts/threads";
import { Clock, Effect, Fiber, FileSystem, Ref, Stream } from "effect";
import { TestClock } from "effect/testing";
import { AppLog } from "./app-log.ts";
import { OpenProject } from "./project.ts";
import { DesignSkill } from "./services/design-skill.ts";
import { History } from "./services/history.ts";
import { ProfileService } from "./services/profile.ts";
import { ReviewLoop, STOPPED } from "./services/review/review-loop.ts";
import {
  REVIEWER_ROLE,
  reviewerRulesOf,
} from "./services/review/review-prompts.ts";
import { TIMED_OUT, UNREADABLE } from "./services/review/review-rounds.ts";
import { Screenshots } from "./services/screenshots.ts";
import { ChatPreferences } from "./services/threads/chat-preferences.ts";
import { ThreadSessions } from "./services/threads/thread-session.ts";
import { ThreadStore } from "./services/threads/thread-store.ts";
import { writeComponentFile } from "./testing/components.ts";
import { perTest } from "./testing/each-test.ts";
import {
  type LaunchedAgent,
  ScriptedAgents,
} from "./testing/scripted-agents.ts";
import {
  briefingFor,
  onThread,
  promptThread,
  ThreadFixture,
  type ThreadTestServices,
  threadTest,
  threadWhen,
} from "./testing/threads.ts";
import { turnEnded, turnsEnded } from "./testing/turns.ts";

/**
 * A test on its own thread services, on a project with `settings` and every service, as the
 * composition root builds it: the review reads the pages and their documents, and asks for their
 * pictures. With no editor the test plays, nothing draws them: the server has no browser here.
 * On the test clock from `TEST_EPOCH` (docs/TESTING.md rule 3).
 */
const test = <A, E>(
  name: string,
  body: () => Effect.Effect<A, E, ThreadTestServices>,
  settings?: Partial<Settings>
) => perTest(threadTest({ fullProject: true, settings })).effect(name, body);

const PAGE = "designs/home.page.json";
const REQUEST = "A calm settings page";

/**
 * A reviewer's major. In `content`, which a page with no picture (nothing draws one here) keeps at
 * its severity: one on how the page looks would count as minor (UP-221).
 */
const finding = (title: string) => ({
  category: "content",
  fix: "Use the 16px step.",
  problem: "The gap between the groups is uneven.",
  rule: "references/words/interface.md › one step between groups",
  severity: "major",
  title,
  where: "the settings groups",
});

/** A review model's answer: its findings, and whether it approves the page. */
const answer = (findings: readonly object[], done: boolean) =>
  `Here is my review.\n\`\`\`json\n${JSON.stringify({
    findings,
    reached: ["content"],
    signOff: { done, left: done ? "" : "Even out the groups." },
  })}\n\`\`\``;

/**
 * A design thread, its review settings `review`, whose first turn wrote `file`: the designer.
 * `purpose` makes it an implement thread. Its page's padding is `padding`, 16 by default, a step
 * of the spacing scale; 13 is off it.
 */
const designed = Effect.fnUntraced(function* (
  options: {
    /** Questions the designer leaves on a card before its turn ends, as one that cannot wait. */
    readonly asking?: readonly Question[];
    readonly file?: string;
    readonly padding?: number;
    readonly purpose?: "implement";
    readonly review?: ReviewSettings;
    readonly skills?: readonly string[];
  } = {}
) {
  const threads = yield* ThreadSessions;
  const agents = yield* ScriptedAgents;
  const store = yield* ThreadStore;
  const { repo } = yield* ThreadFixture;
  const { id: threadId } = yield* threads.create({
    agentId: "scripted",
    purpose: options.purpose,
  });
  yield* store.update(threadId, {
    review: options.review,
    skills: options.skills,
  });
  yield* promptThread({ attachments: [], text: REQUEST, threadId });
  const designer = yield* agents.next;
  const turn = yield* designer.nextTurn;
  yield* designer.host.writeTextFile({
    content: `{ "version": 1, "root": { "id": "c_1", "type": "page", "padding": ${options.padding ?? 16}, "children": [] } }\n`,
    path: path.join(repo, options.file ?? PAGE),
    sessionId: turn.sessionId,
  });
  const { asking } = options;
  if (asking) {
    yield* onThread(threadId, (session) => session.cards.ask(asking));
  }
  yield* turn.end();
  return { designer, threadId };
});

/**
 * The person prompts the design thread again, and the designer's turn writes its page with a
 * root of `fields`, as `designed` wrote it, and ends.
 */
const designTurn = Effect.fnUntraced(function* (
  threadId: string,
  designer: LaunchedAgent,
  fields: object
) {
  const { repo } = yield* ThreadFixture;
  yield* promptThread({ attachments: [], text: "Once more", threadId });
  const turn = yield* designer.nextTurn;
  yield* designer.host.writeTextFile({
    content: `${JSON.stringify({ root: { children: [], id: "c_1", type: "page", ...fields }, version: 1 })}\n`,
    path: path.join(repo, PAGE),
    sessionId: turn.sessionId,
  });
  yield* turn.end();
});

/** The designer's turn `sessionId` writes the page with a padding of `padding`: its tree changed. */
const rewritesPage = (
  designer: LaunchedAgent,
  sessionId: string,
  padding: number
) =>
  Effect.gen(function* () {
    const { repo } = yield* ThreadFixture;
    yield* designer.host.writeTextFile({
      content: `{ "version": 1, "root": { "id": "c_1", "type": "page", "padding": ${padding}, "children": [] } }\n`,
      path: path.join(repo, PAGE),
      sessionId,
    });
  });

/** The next review model started, and the prompt it was given. */
const nextReviewer = Effect.gen(function* () {
  const agents = yield* ScriptedAgents;
  const reviewer = yield* agents.next;
  const turn = yield* reviewer.nextTurn;
  return { reviewer, turn };
});

/** A review model's turn, as the test plays it. */
type ReviewerTurn = Effect.Success<typeof nextReviewer>["turn"];

/** What Codex says of a model the person's account can't use (codex-acp 2.2.2, recorded). */
const notSupported = (model: string) =>
  `The '${model}' model is not supported when using Codex with a ChatGPT account.`;

/**
 * The turn ends as codex-acp ends one that failed (recorded from 2.2.2): its thread's status turns
 * to a system error, the error comes as text, and the prompt ends as any other does.
 */
const failsAsCodex = (turn: ReviewerTurn, error: string) =>
  Effect.gen(function* () {
    yield* turn.update({
      _meta: { codex: { threadStatus: { type: "systemError" } } },
      sessionUpdate: "session_info_update",
    });
    yield* turn.say(`${error}\n\n`);
    yield* turn.end();
  });

/** A round's lines: each reviewer's key, status and why it has no score. */
const linesOf = (round: ThreadItem | undefined) =>
  round?.kind === "review"
    ? round.reviewers.map((r) => [r.key, r.status, r.reason])
    : [];

/**
 * A design reviewed with no review models chosen: Scripted's first model is refused for the
 * account, as Codex refuses one, and its next, Smart, approves in its place.
 */
const refusedThenStoodIn = Effect.gen(function* () {
  const designedThread = yield* designed();
  const refused = yield* nextReviewer;
  yield* failsAsCodex(refused.turn, notSupported("fast"));
  const standIn = yield* nextReviewer;
  assert.strictEqual(standIn.reviewer.config.id, "scripted");
  yield* standIn.turn.say(answer([], true));
  yield* standIn.turn.end();
  return designedThread;
});

/**
 * A design whose root's 13px padding the designer declined in the first run, then a prompt of
 * the person's naming the page: its root changed, its spacing as it was declined. Its review
 * model approves. The findings log is kept.
 */
const declinedThenNamed = Effect.gen(function* () {
  const { designer, threadId } = yield* designed({
    padding: 13,
    review: { findingsLog: true },
  });
  const first = yield* nextReviewer;
  yield* first.turn.say(answer([], true));
  yield* first.turn.end();
  const fixing = yield* designer.nextTurn;
  assert.include(
    fixing.texts.join("\n"),
    "1. **Hand-set spacing 13px on c_1**"
  );
  yield* fixing.say("Declined: 1 — the page's own inset");
  yield* fixing.end();
  yield* threadWhen(threadId, turnsEnded(2));
  yield* TestClock.adjust("1 second");
  yield* designTurn(threadId, designer, { name: "Home", padding: 13 });
  const second = yield* nextReviewer;
  yield* second.turn.say(answer([], true));
  yield* second.turn.end();
  return { designer, threadId };
});

/** The pages a reviewer's prompt shows. */
const pagesShown = (said: string) =>
  [...said.matchAll(/^## The page (.+)$/gm)].map((m) => m[1]);

/** A review model's answer of several pages: each page's findings, and whether it approves it. */
const pagesAnswer = (
  pages: readonly {
    readonly done: boolean;
    readonly findings?: readonly object[];
    readonly page: string;
  }[]
) =>
  `\`\`\`json\n${JSON.stringify({
    pages: pages.map(({ done, findings = [], page }) => ({
      findings,
      page,
      reached: ["content"],
      signOff: { done, left: done ? "" : "Even out the groups." },
    })),
  })}\n\`\`\``;

const reviewsOf = (items: readonly ThreadItem[]) =>
  items.flatMap((i) => (i.kind === "review" ? [i] : []));

/** The review is over: its last round says why, and the thread is idle again. */
const reviewEnded = (
  thread: { readonly status: string },
  items: readonly ThreadItem[]
) => reviewsOf(items).at(-1)?.end !== undefined && thread.status === "idle";

/**
 * What the thread's review runs spent, as the loop logs each when it ends: its reviewer sessions
 * and the characters of their prompts, oldest run first.
 */
const spentOn = (threadId: string) =>
  Effect.gen(function* () {
    const lines = yield* (yield* AppLog).recent(500);
    return lines.flatMap((line) => {
      const spent = line.text.includes(threadId) ? SPENT.exec(line.text) : null;
      return spent === null
        ? []
        : [{ characters: Number(spent[2]), sessions: Number(spent[1]) }];
    });
  });
const SPENT = /(\d+) reviewer sessions?, (\d+) prompt characters/;

/** The findings log's lines, as they were written. */
const logged = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const { home, repo } = yield* ThreadFixture;
  const text = yield* fs.readFileString(
    path.join(home, "findings", `${path.basename(repo)}.jsonl`)
  );
  return text
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line) as Record<string, unknown>);
});

describe("a design's review", () => {
  test("runs in a chat that chose no design skill when its own review is on", () =>
    Effect.gen(function* () {
      const { threadId } = yield* designed({
        review: { on: true },
        skills: [],
      });
      const { reviewer, turn } = yield* nextReviewer;
      yield* threadWhen(threadId, (t) => t.status === "reviewing");
      yield* turn.say(answer([], true));
      yield* turn.end();
      yield* reviewer.stopped;
    }));

  test("starts when a design turn that changed a page ends, the thread reviewing meanwhile", () =>
    Effect.gen(function* () {
      const { repo } = yield* ThreadFixture;
      const { threadId } = yield* designed();
      const { reviewer, turn } = yield* nextReviewer;
      const { items, thread } = yield* threadWhen(
        threadId,
        (t) => t.status === "reviewing"
      );
      assert.strictEqual(thread.status, "reviewing");
      const [round] = reviewsOf(items);
      assert.deepStrictEqual(round?.reviewers, [
        { findings: 0, key: "scripted:fast", name: "Fast", status: "looking" },
      ]);
      // It only looks: no thread to work for, the repository read-only around a directory of its own.
      assert.strictEqual(reviewer.root, repo);
      assert.isDefined(reviewer.writable);
      assert.strictEqual(reviewer.writable, reviewer.tmpDir);
      assert.isFalse(reviewer.writable?.startsWith(repo));
      const said = turn.texts.join("\n");
      assert.include(said, REVIEWER_ROLE);
      // Told the skill's rules (ADR 0020).
      const rules = reviewerRulesOf(yield* DesignSkill);
      assert.include(said, rules);
      assert.include(said, "<rules>");
      // The review's method is the skill's (ADR 0020): its job, its scope and its severities,
      // which the role no longer says of its own.
      assert.include(rules, "<review-job>");
      assert.include(rules, "A careful designer would not ship what is drawn");
      assert.include(rules, "A second look");
      assert.notInclude(REVIEWER_ROLE, "it fails at its job");
      assert.notInclude(
        REVIEWER_ROLE,
        "asking for more of them makes the design bigger"
      );
      assert.include(said, REQUEST);
      assert.include(said, PAGE);
      assert.include(said, "no browser to draw pictures with");
      assert.include(said, '"type":"page"');
      // Nothing the checks measured (ADR 0020).
      assert.notInclude(said, "What the checks measured");
      yield* turn.say(answer([], true));
      yield* turn.end();
      yield* reviewer.stopped;
    }));

  test(
    "tells the reviewers the rules of the project's copy of the design skill, when the settings choose it (ADR 0022)",
    () =>
      Effect.gen(function* () {
        const { repo } = yield* ThreadFixture;
        const fs = yield* FileSystem.FileSystem;
        const rule = "- Sketch three layouts before drawing one.";
        // The copy is the release told, with a rule of its own.
        yield* Effect.forEach(
          (yield* DesignSkill).installedFiles,
          ([file, text]) =>
            Effect.gen(function* () {
              const to = path.join(repo, ".agents/skills/ultrapaint", file);
              yield* fs.makeDirectory(path.dirname(to), { recursive: true });
              yield* fs.writeFileString(
                to,
                file === "SKILL.md"
                  ? text.replace(
                      "## The rules\n\n",
                      `## The rules\n\n${rule}\n\n`
                    )
                  : text
              );
            })
        );
        yield* designed();
        const { reviewer, turn } = yield* nextReviewer;
        assert.include(turn.texts.join("\n"), rule);
        yield* turn.say(answer([], true));
        yield* turn.end();
        yield* reviewer.stopped;
      }),
    { skills: { designSkill: "project" } }
  );

  test("shows the reviewer of a later prompt's turn the thread's first prompt too (ADR 0020)", () =>
    Effect.gen(function* () {
      const { designer, threadId } = yield* designed();
      const first = yield* nextReviewer;
      yield* first.turn.say(answer([], true));
      yield* first.turn.end();
      yield* threadWhen(threadId, reviewEnded);
      yield* TestClock.adjust("1 second");
      yield* designTurn(threadId, designer, { padding: 24 });
      const { turn } = yield* nextReviewer;
      const said = turn.texts.join("\n");
      assert.include(said, `<prompt>\n${REQUEST}\n</prompt>`);
      assert.include(said, '<prompt turn="this">\nOnce more\n</prompt>');
      yield* turn.say(answer([], true));
      yield* turn.end();
    }));

  test("scores the round from the reviewer's answer, and an approval ends it with nothing sent", () =>
    Effect.gen(function* () {
      const { threadId } = yield* designed();
      const { turn } = yield* nextReviewer;
      yield* turn.say(answer([finding("Uneven gap")], true));
      yield* turn.end();
      const { items } = yield* threadWhen(threadId, reviewEnded);
      const [round] = reviewsOf(items);
      assert.deepStrictEqual(round?.reviewers, [
        {
          approved: true,
          findings: 1,
          key: "scripted:fast",
          name: "Fast",
          score: 98,
          status: "done",
        },
      ]);
      assert.deepStrictEqual(round?.end, {
        best: 1,
        reason: "approved",
        unmet: [],
      });
      assert.strictEqual(round?.round, 1);
      assert.strictEqual(round?.maxRounds, MAX_ROUNDS);
      // The designer is asked nothing.
      assert.strictEqual(items.filter((i) => i.kind === "user").length, 1);
    }));

  test("sends the findings to the designer, marked as the round's, and reads what it declined", () =>
    Effect.gen(function* () {
      const { designer, threadId } = yield* designed();
      const reviewing = yield* nextReviewer;
      yield* reviewing.turn.say(
        answer([finding("Uneven gap"), finding("Loud title")], false)
      );
      yield* reviewing.turn.end();
      const fixing = yield* designer.nextTurn;
      const asked = fixing.texts.join("\n");
      assert.include(asked, "Uneven gap");
      assert.include(asked, "Loud title");
      assert.include(asked, "Declined: <the finding's number> — <your reason>");
      const sent = yield* threadWhen(threadId, (t) => t.status === "running");
      const [round] = reviewsOf(sent.items);
      const prompt = sent.items.findLast((i) => i.kind === "user");
      assert.strictEqual(
        prompt?.kind === "user" ? prompt.review : undefined,
        round?.id
      );
      yield* fixing.say(
        "Evened the title out.\n\nDeclined: Uneven gap — the grid sets that gap"
      );
      yield* fixing.end();
      // The designer changed no page: the next round looks at the same one again.
      yield* nextReviewer;
      const { items } = yield* threadWhen(
        threadId,
        (_, all) => reviewsOf(all).length === 2
      );
      const [answered, next] = reviewsOf(items);
      assert.strictEqual(answered?.fixed, 1);
      assert.deepStrictEqual(
        answered?.findings.map((f) => [f.title, f.declined, f.reviewer]),
        [
          ["Uneven gap", "the grid sets that gap", "scripted:fast"],
          ["Loud title", undefined, "scripted:fast"],
        ]
      );
      assert.strictEqual(next?.round, 2);
    }));

  test("ends declined, starting no reviewer, when the designer declined every finding and changed no page (UP-223)", () =>
    Effect.gen(function* () {
      const agents = yield* ScriptedAgents;
      const { designer, threadId } = yield* designed();
      const first = yield* nextReviewer;
      yield* first.turn.say(
        answer([finding("Uneven gap"), finding("Loud title")], false)
      );
      yield* first.turn.end();
      const declining = yield* designer.nextTurn;
      yield* declining.say(
        "Declined: 1 — the grid sets that gap\nDeclined: 2 — the brand is loud"
      );
      yield* declining.end();
      const { items } = yield* threadWhen(
        threadId,
        (thread, all) => reviewEnded(thread, all) && turnsEnded(2)(thread, all)
      );
      assert.deepStrictEqual(
        reviewsOf(items).map((r) => [r.round, r.end, r.fixed]),
        [[1, { reason: "declined", unmet: [] }, 0]]
      );
      // The designer and the first look: no second.
      assert.strictEqual(yield* agents.launched, 2);
      assert.deepStrictEqual(
        (yield* spentOn(threadId)).map((s) => s.sessions),
        [1]
      );
    }));

  test("logs each finding of a review that ended declined as the designer declined it (UP-223)", () =>
    Effect.gen(function* () {
      const { designer, threadId } = yield* designed({
        review: { findingsLog: true },
      });
      const first = yield* nextReviewer;
      yield* first.turn.say(
        answer([finding("Uneven gap"), finding("Loud title")], false)
      );
      yield* first.turn.end();
      const declining = yield* designer.nextTurn;
      yield* declining.say(
        "Declined: 1 — the grid sets that gap\nDeclined: 2 — the brand is loud"
      );
      yield* declining.end();
      yield* threadWhen(threadId, reviewEnded);
      assert.deepStrictEqual(
        (yield* logged).map((l) => [l.title, l.designer]),
        [
          ["Uneven gap", { did: "declined", reason: "the grid sets that gap" }],
          ["Loud title", { did: "declined", reason: "the brand is loud" }],
        ]
      );
    }));

  test("sends the designer only blockers and majors, the minor ones kept in the round", () =>
    Effect.gen(function* () {
      const { designer, threadId } = yield* designed();
      const reviewing = yield* nextReviewer;
      yield* reviewing.turn.say(
        answer(
          [
            { ...finding("Tight label"), severity: "minor" },
            finding("Uneven gap"),
          ],
          false
        )
      );
      yield* reviewing.turn.end();
      const fixing = yield* designer.nextTurn;
      const asked = fixing.texts.join("\n");
      assert.include(asked, "Uneven gap");
      assert.notInclude(asked, "Tight label");
      const { items } = yield* threadWhen(
        threadId,
        (t) => t.status === "running"
      );
      assert.deepStrictEqual(
        reviewsOf(items)[0]?.findings.map((f) => [f.title, f.severity]),
        [
          ["Uneven gap", "major"],
          ["Tight label", "minor"],
        ]
      );
    }));

  test("reviews a page with no picture, says so on its round, and sends what its document shows but not how it looks (UP-221)", () =>
    Effect.gen(function* () {
      const { designer, threadId } = yield* designed({
        review: { findingsLog: true },
      });
      const reviewing = yield* nextReviewer;
      yield* reviewing.turn.say(
        answer(
          [
            { ...finding("Uneven gap"), category: "spacing" },
            finding("No error"),
          ],
          false
        )
      );
      yield* reviewing.turn.end();
      const asked = (yield* designer.nextTurn).texts.join("\n");
      assert.include(asked, "No error");
      assert.notInclude(asked, "Uneven gap");
      assert.include(
        asked,
        `The review models had no picture of ${PAGE} and judged it from its document alone`
      );
      const { items } = yield* threadWhen(
        threadId,
        (t) => t.status === "running"
      );
      const [round] = reviewsOf(items);
      assert.deepStrictEqual(
        round?.withoutPictures?.map(({ file }) => file),
        [PAGE]
      );
      assert.include(
        round?.withoutPictures?.[0]?.why,
        "no browser to draw pictures with"
      );
      assert.deepStrictEqual(
        round?.findings.map((f) => [f.title, f.severity]),
        [
          ["No error", "major"],
          ["Uneven gap", "minor"],
        ]
      );
      // Still scored, on what it could see.
      assert.isNumber(round?.reviewers[0]?.score);
      // Logged as made without a picture (ADR 0020).
      assert.deepInclude((yield* logged)[0], {
        title: "Uneven gap",
        withoutPicture: true,
      });
    }));

  test("looks a second time at what it sent and new blockers only, then ends at the cap", () =>
    Effect.gen(function* () {
      const { designer, threadId } = yield* designed();
      const first = yield* nextReviewer;
      yield* first.turn.say(answer([finding("Uneven gap")], false));
      yield* first.turn.end();
      const fixing = yield* designer.nextTurn;
      yield* fixing.say("Evened the gap out.");
      yield* fixing.end();
      // The second look is told what was sent, and gives back a new major (let go) and the gap.
      const second = yield* nextReviewer;
      assert.include(second.turn.texts.join("\n"), "This is a second look");
      assert.include(second.turn.texts.join("\n"), "Uneven gap");
      yield* second.turn.say(
        answer([finding("Uneven gap"), finding("A new major")], false)
      );
      yield* second.turn.end();
      // At the cap, what is left is sent once more and the review ends.
      const last = yield* designer.nextTurn;
      assert.include(last.texts.join("\n"), "Uneven gap");
      assert.notInclude(last.texts.join("\n"), "A new major");
      const { items } = yield* threadWhen(
        threadId,
        (_, all) => reviewsOf(all)[1]?.end !== undefined
      );
      assert.strictEqual(reviewsOf(items)[1]?.end?.reason, "max-rounds");
      assert.deepStrictEqual(
        reviewsOf(items)[1]?.findings.map((f) => f.title),
        ["Uneven gap"]
      );
    }));

  test("tells a second look what the designer fixed and what it declined, with its reason (UP-224)", () =>
    Effect.gen(function* () {
      const { designer } = yield* designed();
      const first = yield* nextReviewer;
      yield* first.turn.say(
        answer([finding("Uneven gap"), finding("Loud title")], false)
      );
      yield* first.turn.end();
      const fixing = yield* designer.nextTurn;
      yield* fixing.say(
        "Evened the title out.\n\nDeclined: 1 — the grid sets that gap"
      );
      yield* fixing.end();
      const second = yield* nextReviewer;
      const said = second.turn.texts.join("\n");
      assert.include(said, "has answered them:\n\n1. **Loud title**");
      assert.include(said, "Declined: the grid sets that gap");
      assert.notInclude(said, "found nothing");
      yield* second.turn.say(answer([], true));
      yield* second.turn.end();
    }));

  test("tells a second look after the designer declined everything and changed the page what it declined, never that nothing was found (UP-224)", () =>
    Effect.gen(function* () {
      const { designer } = yield* designed();
      const first = yield* nextReviewer;
      yield* first.turn.say(answer([finding("Uneven gap")], false));
      yield* first.turn.end();
      const fixing = yield* designer.nextTurn;
      yield* rewritesPage(designer, fixing.sessionId, 24);
      yield* fixing.say("Declined: 1 — the grid sets that gap");
      yield* fixing.end();
      const second = yield* nextReviewer;
      const said = second.turn.texts.join("\n");
      assert.notInclude(said, "Another review model");
      assert.notInclude(said, "found nothing");
      assert.include(said, "Declined: the grid sets that gap");
      yield* second.turn.say(answer([], true));
      yield* second.turn.end();
    }));

  test("sends a declined finding the second look gives back only when it is a blocker (UP-224)", () =>
    Effect.gen(function* () {
      const { designer, threadId } = yield* designed();
      const first = yield* nextReviewer;
      yield* first.turn.say(
        answer([finding("Uneven gap"), finding("Loud title")], false)
      );
      yield* first.turn.end();
      const fixing = yield* designer.nextTurn;
      yield* rewritesPage(designer, fixing.sessionId, 24);
      yield* fixing.say(
        "Declined: 1 — the grid sets that gap\nDeclined: 2 — the brand is loud"
      );
      yield* fixing.end();
      const second = yield* nextReviewer;
      yield* second.turn.say(
        answer(
          [
            { ...finding("Uneven gap"), severity: "blocker" },
            finding("Loud title"),
          ],
          false
        )
      );
      yield* second.turn.end();
      const last = yield* designer.nextTurn;
      assert.include(last.texts.join("\n"), "Uneven gap");
      assert.notInclude(last.texts.join("\n"), "Loud title");
      const { items } = yield* threadWhen(
        threadId,
        (_, all) => reviewsOf(all)[1]?.end !== undefined
      );
      assert.deepStrictEqual(
        reviewsOf(items)[1]?.findings.map((f) => [f.title, f.severity]),
        [["Uneven gap", "blocker"]]
      );
    }));

  test("reviews with a model the agent no longer lists but still takes", () =>
    Effect.gen(function* () {
      const agents = yield* ScriptedAgents;
      yield* agents.script({ takesUnlisted: ["fast-1"] });
      const { threadId } = yield* designed({
        review: {
          approval: "one",
          reviewModels: [{ agentId: "scripted", model: "fast-1" }],
        },
      });
      const { reviewer, turn } = yield* nextReviewer;
      assert.deepInclude(yield* reviewer.calls, {
        method: "session/set_config_option",
        params: {
          configId: "model",
          sessionId: turn.sessionId,
          value: "fast-1",
        },
      });
      yield* turn.say(answer([], true));
      yield* turn.end();
      const { items } = yield* threadWhen(threadId, reviewEnded);
      assert.deepStrictEqual(linesOf(reviewsOf(items)[0]), [
        ["scripted:fast-1", "done", undefined],
      ]);
    }));

  /** Scripted's models since its update: `large`, Large 1 until then, is a newer model's value. */
  const updated = {
    configOptions: [
      {
        category: "model",
        currentValue: "small",
        id: "model",
        name: "Model",
        options: [
          { name: "Large 2", value: "large" },
          { name: "Large 1", value: "large-1" },
          { name: "Small 1", value: "small" },
        ],
        type: "select" as const,
      },
    ],
  };
  const largeOne = { agentId: "scripted", model: "large", name: "Large 1" };

  /** The model the reviewer's session was set to. */
  const modelAsked = (reviewer: LaunchedAgent) =>
    Effect.map(reviewer.calls, (calls) =>
      calls.flatMap(({ method, params }) =>
        method === "session/set_config_option"
          ? [params as { readonly configId: string; readonly value: unknown }]
          : []
      )
    ).pipe(
      Effect.map((set) =>
        set.flatMap((o) => (o.configId === "model" ? [o.value] : []))
      )
    );

  test("reviews with the model that was chosen when its agent's update lists it another way", () =>
    Effect.gen(function* () {
      const agents = yield* ScriptedAgents;
      yield* agents.script(updated);
      const { threadId } = yield* designed({
        review: { approval: "one", reviewModels: [largeOne] },
      });
      const { reviewer, turn } = yield* nextReviewer;
      assert.deepStrictEqual(yield* modelAsked(reviewer), ["large-1"]);
      yield* turn.say(answer([], true));
      yield* turn.end();
      const { items } = yield* threadWhen(threadId, reviewEnded);
      assert.deepStrictEqual(
        reviewsOf(items)[0]?.reviewers.map((r) => [r.key, r.name]),
        // By the short name it was saved with, as its goal and the findings log have it.
        [["scripted:large", "Large 1"]]
      );
    }));

  /** Other's models before its update, as the last session it had said. */
  const otherBefore = Effect.gen(function* () {
    const agents = yield* ScriptedAgents;
    yield* agents.script(updated, "other");
    yield* (yield* ChatPreferences).remember({
      agentId: "other",
      configOptions: [
        {
          category: "model",
          currentValue: "large",
          id: "model",
          name: "Model",
          options: [{ name: "Large 1", value: "large" }],
        },
      ],
    });
  });

  test("has the same model look twice when its first look's session tells of the update", () =>
    Effect.gen(function* () {
      yield* otherBefore;
      const { designer } = yield* designed({
        review: {
          approval: "one",
          eachRound: "one",
          reviewModels: [
            { ...largeOne, agentId: "other" },
            { agentId: "scripted", model: "fast" },
          ],
        },
      });
      const first = yield* nextReviewer;
      assert.deepStrictEqual(yield* modelAsked(first.reviewer), ["large-1"]);
      yield* first.turn.say(answer([finding("Uneven gap")], false));
      yield* first.turn.end();
      const fixing = yield* designer.nextTurn;
      yield* fixing.say("Evened the gap out.");
      yield* fixing.end();
      const second = yield* nextReviewer;
      assert.strictEqual(second.reviewer.config.id, "other");
      assert.deepStrictEqual(yield* modelAsked(second.reviewer), ["large-1"]);
      const agents = yield* ScriptedAgents;
      // The designer and the two looks: the other model isn't asked for a second one.
      assert.strictEqual(yield* agents.launched, 3);
    }));

  test("names the model that reviews once its session tells of the update", () =>
    Effect.gen(function* () {
      yield* otherBefore;
      const { threadId } = yield* designed({
        review: {
          approval: "one",
          reviewModels: [{ agentId: "other", model: "large" }],
        },
      });
      const { turn } = yield* nextReviewer;
      yield* turn.say(answer([], true));
      yield* turn.end();
      const { items } = yield* threadWhen(threadId, reviewEnded);
      assert.deepStrictEqual(
        reviewsOf(items)[0]?.reviewers.map((r) => r.name),
        ["Large 2"]
      );
    }));

  test("holds a model that goes by another value now to its own target", () =>
    Effect.gen(function* () {
      const agents = yield* ScriptedAgents;
      yield* agents.script(updated);
      const { threadId } = yield* designed({
        review: {
          approval: "one",
          goal: { reviewers: { "scripted:large": null } },
          reviewModels: [largeOne],
        },
      });
      const { turn } = yield* nextReviewer;
      yield* turn.say(answer([], false));
      yield* turn.end();
      // Advisory: the review ends approved though it didn't sign off.
      const { items } = yield* threadWhen(threadId, reviewEnded);
      assert.strictEqual(reviewsOf(items)[0]?.end?.reason, "approved");
    }));

  test("names the newer model where the one that was chosen is offered no more", () =>
    Effect.gen(function* () {
      const agents = yield* ScriptedAgents;
      yield* agents.script(updated);
      const { threadId } = yield* designed({
        review: {
          approval: "one",
          reviewModels: [{ ...largeOne, name: "Large 0" }],
        },
      });
      const { reviewer, turn } = yield* nextReviewer;
      assert.deepStrictEqual(yield* modelAsked(reviewer), ["large"]);
      yield* turn.say(answer([], true));
      yield* turn.end();
      const { items } = yield* threadWhen(threadId, reviewEnded);
      assert.deepStrictEqual(
        reviewsOf(items)[0]?.reviewers.map((r) => [r.key, r.name]),
        [["scripted:large", "Large 2"]]
      );
    }));

  test("says a review model's agent doesn't offer it when the agent refuses it", () =>
    Effect.gen(function* () {
      const { threadId } = yield* designed({
        review: {
          approval: "one",
          eachRound: "all",
          reviewModels: [
            { agentId: "scripted", model: "gone" },
            { agentId: "other", model: "fast" },
          ],
        },
      });
      const agents = yield* ScriptedAgents;
      const launched = [yield* agents.next, yield* agents.next];
      const other = launched.find((a) => a.config.id === "other");
      assert.isDefined(other);
      const turn = yield* other.nextTurn;
      yield* turn.say(answer([], true));
      yield* turn.end();
      const { items } = yield* threadWhen(threadId, reviewEnded);
      assert.deepStrictEqual(linesOf(reviewsOf(items)[0]), [
        ["scripted:gone", "no-score", "Scripted doesn't offer the model gone."],
        ["other:fast", "done", undefined],
      ]);
    }));

  test("says an agent isn't signed in when it is asked for a model it no longer lists", () =>
    Effect.gen(function* () {
      const agents = yield* ScriptedAgents;
      yield* agents.script({ signInEnds: true });
      const { threadId } = yield* designed({
        review: {
          approval: "one",
          reviewModels: [{ agentId: "scripted", model: "fast-1" }],
        },
      });
      const { items } = yield* threadWhen(threadId, reviewEnded);
      assert.deepStrictEqual(linesOf(reviewsOf(items)[0]), [
        ["scripted:fast-1", "no-score", "Scripted isn't signed in."],
      ]);
    }));

  test("hands the round on when a review model doesn't answer in 5 minutes", () =>
    Effect.gen(function* () {
      const { threadId } = yield* designed({
        review: {
          approval: "one",
          eachRound: "one",
          reviewModels: [
            { agentId: "scripted", model: "fast" },
            { agentId: "other", model: "fast" },
          ],
        },
      });
      const silent = yield* nextReviewer;
      assert.strictEqual(silent.reviewer.config.id, "scripted");
      yield* TestClock.adjust("5 minutes");
      yield* silent.reviewer.stopped;
      const standIn = yield* nextReviewer;
      assert.strictEqual(standIn.reviewer.config.id, "other");
      yield* standIn.turn.say(answer([], true));
      yield* standIn.turn.end();
      const { items } = yield* threadWhen(threadId, reviewEnded);
      const [round] = reviewsOf(items);
      assert.deepStrictEqual(
        round?.reviewers.map((r) => [r.key, r.status, r.score, r.reason]),
        [
          ["scripted:fast", "no-score", undefined, TIMED_OUT],
          ["other:fast", "done", 100, undefined],
        ]
      );
      assert.strictEqual(round?.end?.reason, "approved");
    }));

  test("has the review models that didn't look take the closing round when all are to approve (UP-223)", () =>
    Effect.gen(function* () {
      const agents = yield* ScriptedAgents;
      const { threadId } = yield* designed({
        review: {
          reviewModels: [
            { agentId: "scripted", model: "fast" },
            { agentId: "other", model: "fast" },
          ],
        },
      });
      const first = yield* nextReviewer;
      assert.strictEqual(first.reviewer.config.id, "scripted");
      yield* first.turn.say(answer([], true));
      yield* first.turn.end();
      // No designer turn between: the same page, by the model that hasn't seen it, told only what
      // is true of it (UP-224).
      const closing = yield* nextReviewer;
      assert.strictEqual(closing.reviewer.config.id, "other");
      const said = closing.turn.texts.join("\n");
      assert.include(
        said,
        "A first look found nothing the designer had to fix. Give back only blockers."
      );
      assert.notInclude(said, "Another review model");
      yield* closing.turn.say(answer([], true));
      yield* closing.turn.end();
      const { items } = yield* threadWhen(threadId, reviewEnded);
      const rounds = reviewsOf(items);
      assert.deepStrictEqual(
        rounds.map((r) => [r.round, r.closing, r.reviewers.map((x) => x.key)]),
        [
          [1, undefined, ["scripted:fast"]],
          [2, true, ["other:fast"]],
        ]
      );
      assert.isUndefined(rounds[0]?.end);
      assert.strictEqual(rounds[1]?.end?.reason, "approved");
      assert.strictEqual(items.filter((i) => i.kind === "user").length, 1);
      // The designer and one session each.
      assert.strictEqual(yield* agents.launched, 3);
      assert.deepStrictEqual(
        (yield* spentOn(threadId)).map((s) => s.sessions),
        [2]
      );
    }));

  test("ends approved with no closing round when the only working model approved (UP-223)", () =>
    Effect.gen(function* () {
      const agents = yield* ScriptedAgents;
      const { threadId } = yield* designed({
        review: {
          reviewModels: [
            { agentId: "scripted", model: "fast" },
            { agentId: "other", model: "fast" },
          ],
        },
      });
      const failing = yield* nextReviewer;
      assert.strictEqual(failing.reviewer.config.id, "scripted");
      yield* failsAsCodex(failing.turn, "Scripted isn't signed in.");
      const working = yield* nextReviewer;
      assert.strictEqual(working.reviewer.config.id, "other");
      yield* working.turn.say(answer([], true));
      yield* working.turn.end();
      const { items } = yield* threadWhen(threadId, reviewEnded);
      const rounds = reviewsOf(items);
      assert.deepStrictEqual(
        rounds.map((r) => [r.round, r.closing, r.end?.reason]),
        [[1, undefined, "approved"]]
      );
      // The designer, the model that failed and the one that approved, once.
      assert.strictEqual(yield* agents.launched, 3);
      assert.deepStrictEqual(
        (yield* spentOn(threadId)).map((s) => s.sessions),
        [2]
      );
    }));

  test("keeps the first look's approval when the closing round's model gives no review (UP-223)", () =>
    Effect.gen(function* () {
      const { threadId } = yield* designed({
        review: {
          reviewModels: [
            { agentId: "scripted", model: "fast" },
            { agentId: "other", model: "fast" },
          ],
        },
      });
      const first = yield* nextReviewer;
      yield* first.turn.say(answer([], true));
      yield* first.turn.end();
      // The model that approved doesn't stand in for the one that fails.
      const closing = yield* nextReviewer;
      assert.strictEqual(closing.reviewer.config.id, "other");
      yield* failsAsCodex(closing.turn, "Other isn't signed in.");
      const { items } = yield* threadWhen(threadId, reviewEnded);
      const rounds = reviewsOf(items);
      assert.deepStrictEqual(
        rounds.map((r) => [
          r.round,
          r.reviewers.map((x) => x.key),
          r.end?.reason,
        ]),
        [
          [1, ["scripted:fast"], undefined],
          [2, ["other:fast"], "approved"],
        ]
      );
    }));

  test("has no score from a model whose answer can't be read, and ends without scores", () =>
    Effect.gen(function* () {
      const { threadId } = yield* designed();
      const { turn } = yield* nextReviewer;
      yield* turn.say("Looks great to me!");
      yield* turn.end();
      const { items } = yield* threadWhen(threadId, reviewEnded);
      const [round] = reviewsOf(items);
      assert.strictEqual(round?.reviewers[0]?.reason, UNREADABLE);
      assert.strictEqual(round?.end?.reason, "no-scores");
    }));

  test("says a review model ended its turn without an answer when it said nothing", () =>
    Effect.gen(function* () {
      const { threadId } = yield* designed();
      const { turn } = yield* nextReviewer;
      yield* turn.end();
      const { items } = yield* threadWhen(threadId, reviewEnded);
      assert.strictEqual(
        reviewsOf(items)[0]?.reviewers[0]?.reason,
        "Scripted ended its turn without an answer."
      );
    }));

  test("says why a review model's turn stopped short of an answer", () =>
    Effect.gen(function* () {
      const { threadId } = yield* designed();
      const { turn } = yield* nextReviewer;
      yield* turn.say("I can't help with that.");
      yield* turn.end("refusal");
      const { items } = yield* threadWhen(threadId, reviewEnded);
      assert.strictEqual(
        reviewsOf(items)[0]?.reviewers[0]?.reason,
        "Scripted refused to review."
      );
    }));

  test("shows the agent's error on a chosen model's line every round, never replacing it", () =>
    Effect.gen(function* () {
      const { designer, threadId } = yield* designed({
        review: { reviewModels: [{ agentId: "scripted", model: "fast" }] },
      });
      const first = yield* nextReviewer;
      yield* failsAsCodex(first.turn, notSupported("fast"));
      yield* threadWhen(threadId, reviewEnded);
      yield* designTurn(threadId, designer, { name: "Home" });
      // The person's choice holds: the same model is started again.
      const again = yield* nextReviewer;
      yield* failsAsCodex(again.turn, notSupported("fast"));
      const { items } = yield* threadWhen(
        threadId,
        (thread, all) => reviewEnded(thread, all) && reviewsOf(all).length === 2
      );
      const shown = [
        ["scripted:fast", "no-score", `Scripted: ${notSupported("fast")}`],
      ];
      assert.deepStrictEqual(
        reviewsOf(items).map((r) => ({
          end: r.end?.reason,
          lines: linesOf(r),
        })),
        [
          { end: "no-scores", lines: shown },
          { end: "no-scores", lines: shown },
        ]
      );
    }));

  test("has the agent's next model review in place of one its account can't use, in the same round", () =>
    Effect.gen(function* () {
      const { threadId } = yield* refusedThenStoodIn;
      const { items } = yield* threadWhen(threadId, reviewEnded);
      const [round] = reviewsOf(items);
      assert.deepStrictEqual(linesOf(round), [
        [
          "scripted:fast",
          "no-score",
          `Scripted: ${notSupported("fast")} Smart reviews in its place.`,
        ],
        ["scripted:smart", "done", undefined],
      ]);
      assert.strictEqual(round?.end?.reason, "approved");
    }));

  test("passes over a model its account can't use in the runs after, saying why", () =>
    Effect.gen(function* () {
      const { designer, threadId } = yield* refusedThenStoodIn;
      yield* threadWhen(threadId, reviewEnded);
      yield* designTurn(threadId, designer, { name: "Home" });
      const next = yield* nextReviewer;
      const { items } = yield* threadWhen(
        threadId,
        (_, all) => reviewsOf(all).length === 2
      );
      assert.deepStrictEqual(linesOf(reviewsOf(items)[1]), [
        [
          "scripted:fast",
          "no-score",
          `Passed over: Scripted: ${notSupported("fast")}`,
        ],
        ["scripted:smart", "looking", undefined],
      ]);
      yield* next.turn.say(answer([], true));
      yield* next.turn.end();
      yield* threadWhen(
        threadId,
        (thread, all) => reviewEnded(thread, all) && reviewsOf(all).length === 2
      );
    }));

  test("tries a model passed over again once its agent is signed in, maybe with another account", () =>
    Effect.gen(function* () {
      const reviews = yield* ReviewLoop;
      const { designer, threadId } = yield* refusedThenStoodIn;
      yield* threadWhen(threadId, reviewEnded);
      yield* reviews.signedIn("scripted");
      yield* designTurn(threadId, designer, { name: "Home" });
      const next = yield* nextReviewer;
      const { items } = yield* threadWhen(
        threadId,
        (_, all) => reviewsOf(all).length === 2
      );
      assert.deepStrictEqual(linesOf(reviewsOf(items)[1]), [
        ["scripted:fast", "looking", undefined],
      ]);
      yield* next.turn.say(answer([], true));
      yield* next.turn.end();
      yield* threadWhen(
        threadId,
        (thread, all) => reviewEnded(thread, all) && reviewsOf(all).length === 2
      );
    }));

  test("leaves out an agent none of whose models its account can use, the others reviewing", () =>
    Effect.gen(function* () {
      const preferences = yield* ChatPreferences;
      // Other has said what it offers, as Scripted will when the designer starts.
      yield* preferences.remember({
        agentId: "other",
        configOptions: [
          {
            currentValue: "fast",
            id: "model",
            name: "Model",
            options: [{ name: "Fast", value: "fast" }],
            type: "select",
          },
        ],
      });
      const { designer, threadId } = yield* designed({
        review: { approval: "one", eachRound: "all" },
      });
      // Every Scripted model is refused; Other approves.
      const play = Effect.gen(function* () {
        const { reviewer, turn } = yield* nextReviewer;
        yield* reviewer.config.id === "scripted"
          ? failsAsCodex(turn, notSupported("a model"))
          : Effect.andThen(turn.say(answer([], true)), turn.end());
      });
      yield* play;
      yield* play;
      yield* play;
      const ended = yield* threadWhen(threadId, reviewEnded);
      assert.strictEqual(
        reviewsOf(ended.items).at(-1)?.end?.reason,
        "approved"
      );
      // Another agent signed in leaves Scripted's refusals as they are.
      yield* (yield* ReviewLoop).signedIn("other");
      yield* designTurn(threadId, designer, { name: "Home again" });
      yield* play;
      const { items } = yield* threadWhen(
        threadId,
        (thread, all) => reviewEnded(thread, all) && reviewsOf(all).length === 2
      );
      const last = reviewsOf(items).at(-1);
      assert.deepStrictEqual(linesOf(last), [
        [
          "scripted:fast",
          "no-score",
          `Passed over: Scripted: ${notSupported("a model")}`,
        ],
        ["other:fast", "done", undefined],
      ]);
      assert.strictEqual(last?.end?.reason, "approved");
    }));

  test("ends stopped when the thread is stopped while it reviews", () =>
    Effect.gen(function* () {
      const { threadId } = yield* designed();
      const { reviewer } = yield* nextReviewer;
      yield* onThread(threadId, (session) => session.stop);
      yield* reviewer.stopped;
      const { items } = yield* threadWhen(threadId, reviewEnded);
      const [round] = reviewsOf(items);
      assert.deepStrictEqual(round?.end, { reason: "stopped", unmet: [] });
      assert.deepStrictEqual(
        round?.reviewers.map((r) => [r.status, r.reason]),
        [["no-score", STOPPED]]
      );
    }));

  test("is stopped by a queued prompt sent now, which goes to the designer instead (ADR 0019)", () =>
    Effect.gen(function* () {
      const store = yield* ThreadStore;
      const { designer, threadId } = yield* designed();
      const { reviewer } = yield* nextReviewer;
      yield* threadWhen(threadId, (t) => t.status === "reviewing");
      yield* promptThread({
        attachments: [],
        text: "Make the title smaller",
        threadId,
      });
      const id = (yield* store.get(threadId))?.queued?.[0]?.id ?? "";
      yield* onThread(threadId, (session) => session.sendNow(id));
      yield* reviewer.stopped;
      const fixing = yield* designer.nextTurn;
      assert.include(fixing.texts, "Make the title smaller");
      const { items, thread } = yield* threadWhen(
        threadId,
        (t) => t.status === "running"
      );
      assert.deepStrictEqual(thread.queued ?? [], []);
      assert.deepStrictEqual(reviewsOf(items).at(-1)?.end, {
        reason: "stopped",
        unmet: [],
      });
    }));

  test("stopped by the person, leaves what is queued waiting for them, an edit finished included (ADR 0019)", () =>
    Effect.gen(function* () {
      const store = yield* ThreadStore;
      const { threadId } = yield* designed();
      const { reviewer } = yield* nextReviewer;
      yield* threadWhen(threadId, (t) => t.status === "reviewing");
      yield* promptThread({
        attachments: [],
        text: "Then the footer",
        threadId,
      });
      const id = (yield* store.get(threadId))?.queued?.[0]?.id ?? "";
      yield* onThread(threadId, (session) => session.stop);
      yield* reviewer.stopped;
      yield* threadWhen(threadId, reviewEnded);
      yield* onThread(threadId, (session) =>
        session.editQueued(id, { action: "start" })
      );
      yield* onThread(threadId, (session) =>
        session.editQueued(id, { action: "cancel" })
      );
      const thread = yield* store.get(threadId);
      assert.strictEqual(thread?.status, "idle");
      assert.deepStrictEqual(
        thread?.queued?.map((q) => q.text),
        ["Then the footer"]
      );
    }));

  test("keeps the findings log only when it is on", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const { home, repo } = yield* ThreadFixture;
      const logFile = path.join(
        home,
        "findings",
        `${path.basename(repo)}.jsonl`
      );
      const off = yield* designed();
      const first = yield* nextReviewer;
      yield* first.turn.say(answer([finding("Uneven gap")], true));
      yield* first.turn.end();
      yield* threadWhen(off.threadId, reviewEnded);
      assert.isFalse(yield* fs.exists(logFile));

      // Not the same tree as the first page, which it would be a copy of (ADR 0020).
      const on = yield* designed({
        file: "designs/settings.page.json",
        padding: 24,
        review: { findingsLog: true },
      });
      const second = yield* nextReviewer;
      yield* second.turn.say(answer([finding("Uneven gap")], true));
      yield* second.turn.end();
      yield* threadWhen(on.threadId, reviewEnded);
      const lines = (yield* fs.readFileString(logFile)).trim().split("\n");
      assert.strictEqual(lines.length, 1);
      assert.deepInclude(JSON.parse(lines[0] ?? "{}"), {
        designer: { did: "unanswered" },
        page: "designs/settings.page.json",
        project: path.basename(repo),
        reviewer: "scripted:fast",
        round: 1,
        title: "Uneven gap",
      });
    }));

  /** A design whose first round sent "Uneven gap" to the designer, the findings log kept. */
  const sentToDesigner = Effect.gen(function* () {
    const { designer, threadId } = yield* designed({
      review: { findingsLog: true },
    });
    const reviewing = yield* nextReviewer;
    yield* reviewing.turn.say(answer([finding("Uneven gap")], false));
    yield* reviewing.turn.end();
    return { designer, fixing: yield* designer.nextTurn, threadId };
  });

  test("logs findings as unanswered when their thread is deleted before the designer answers", () =>
    Effect.gen(function* () {
      const { threadId } = yield* sentToDesigner;
      yield* (yield* ThreadSessions).delete(threadId);
      const lines = yield* logged;
      assert.strictEqual(lines.length, 1);
      assert.deepInclude(lines[0], {
        designer: { did: "unanswered" },
        round: 1,
        title: "Uneven gap",
      });
    }));

  test("logs findings as unanswered when the turn that answers them fails", () =>
    Effect.gen(function* () {
      const { designer, fixing, threadId } = yield* sentToDesigner;
      yield* fixing.fail("usage limit reached");
      yield* threadWhen(threadId, (t) => t.status === "error");
      // The person's next prompt starts another run: nothing answers that round any more.
      yield* promptThread({ attachments: [], text: "again", threadId });
      yield* Effect.andThen(designer.nextTurn, (t) => t.end());
      yield* threadWhen(threadId, turnEnded);
      const lines = yield* logged;
      assert.strictEqual(lines.length, 1);
      assert.deepInclude(lines[0], {
        designer: { did: "unanswered" },
        round: 1,
        title: "Uneven gap",
      });
    }));

  test("keeps the findings when the person keeps them, whatever the project says", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const { home, repo } = yield* ThreadFixture;
      yield* (yield* ProfileService).set({ keepFindings: true });
      const logFile = path.join(
        home,
        "findings",
        `${path.basename(repo)}.jsonl`
      );
      const kept = yield* designed();
      const reviewer = yield* nextReviewer;
      yield* reviewer.turn.say(answer([finding("Uneven gap")], true));
      yield* reviewer.turn.end();
      yield* threadWhen(kept.threadId, reviewEnded);
      assert.isTrue(yield* fs.exists(logFile));
    }));
});

/** A 1×1 PNG, as an editor would deliver it. */
const PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

/**
 * An editor open on the project, which draws every picture it is asked for and answers with
 * `findings`, what its checks measured on it (none: an editor that does not measure); open once
 * the screenshots count it. Gives the requests it was asked.
 */
const anEditor = (findings?: readonly RenderedFinding[]) =>
  Effect.gen(function* () {
    const screenshots = yield* Screenshots;
    const asked = yield* Ref.make<readonly ScreenshotRequest[]>([]);
    yield* screenshots.requests.pipe(
      Stream.runForEach((request) =>
        Effect.andThen(
          Ref.update(asked, (all) => [...all, request]),
          screenshots.deliver({
            dataUrl: `data:image/png;base64,${PNG}`,
            requestId: request.requestId,
            ...(findings !== undefined && { findings }),
          })
        )
      ),
      Effect.forkScoped
    );
    yield* Stream.runHead(Stream.filter(screenshots.editors, (n) => n > 0));
    return asked;
  });

/** The Components panel's two groups, 27px apart over rows 10px apart: under 3×. */
const GROUPS: RenderedFinding = {
  above: "App components",
  below: "System components",
  between: 27,
  box: { height: 287, width: 200, x: 0, y: 259 },
  kind: "groups-apart",
  ratio: 3,
  within: 10,
};

/** The Files list's filled rows, touching. */
const TOUCHING: RenderedFinding = {
  box: { height: 112, width: 240, x: 8, y: 40 },
  kind: "touching-rows",
  list: "Files",
  rowHeight: 28,
};

describe("what the product chose (ADR 0020)", () => {
  /** A DESIGN.md with front matter and a token block, which the review models are not told. */
  const DESIGN_MD = [
    "---",
    "name: Handout",
    "---",
    "## Overview",
    "Quiet paper for a careful team.",
    "",
    "## Colors",
    "Ink is for text, never for fills.",
    "",
    "```yaml",
    "colors:",
    "  ink: '#1E1A14'",
    "```",
    "",
  ].join("\n");

  /** What the first review model of a design turn is shown. */
  const shownToReviewer = Effect.gen(function* () {
    yield* designed();
    const { turn } = yield* nextReviewer;
    const shown = turn.texts.join("\n");
    yield* turn.say(answer([], true));
    yield* turn.end();
    return shown;
  });

  test("is told the review models: DESIGN.md's sections and the components, after the rules and before the request", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const { repo } = yield* ThreadFixture;
      yield* fs.writeFileString(path.join(repo, "DESIGN.md"), DESIGN_MD);
      yield* writeComponentFile(path.join(repo, "designs"), {
        name: "PlanCard",
        origin: "app",
        properties: [],
        slots: [],
        tree: { children: [], id: "r", type: "row" },
        version: 1,
      });
      const shown = yield* shownToReviewer;
      assert.include(
        shown,
        "## Overview\n\nQuiet paper for a careful team.\n\n## Colors\n\nInk is for text, never for fills.\n</design-md>"
      );
      assert.notInclude(shown, "name: Handout");
      assert.notInclude(shown, "#1E1A14");
      assert.include(shown, "<components>\n- Button");
      assert.include(shown, "\n- PlanCard (app)\n");
      const at = (text: string) => shown.indexOf(text);
      assert.isTrue(at("</rules>") < at("<design-md>"));
      assert.isTrue(at("</design-md>") < at("## What the person asked"));
    }).pipe(Effect.scoped));

  test("is told nothing of when the project has no DESIGN.md", () =>
    Effect.gen(function* () {
      const shown = yield* shownToReviewer;
      assert.include(shown, "## What the person asked");
      assert.notInclude(shown, "<design-md>");
      assert.notInclude(shown, "<components>");
    }).pipe(Effect.scoped));
});

describe("a question left for the designer (ADR 0020)", () => {
  const QUESTIONS: readonly Question[] = [
    {
      id: "sidebar",
      options: [
        { id: "keep", label: "Keep it" },
        { id: "fold", label: "Fold it" },
      ],
      question: "Should the sidebar stay?",
    },
  ];
  const PRICING = "designs/pricing.page.json";

  /** The designer's next turn draws `file`, then ends. */
  const draws = Effect.fnUntraced(function* (
    designer: Effect.Success<ReturnType<typeof designed>>["designer"],
    file: string
  ) {
    const { repo } = yield* ThreadFixture;
    const turn = yield* designer.nextTurn;
    yield* designer.host.writeTextFile({
      content: `{ "version": 1, "root": { "id": "c_1", "type": "page", "padding": 16, "children": [] } }\n`,
      path: path.join(repo, file),
      sessionId: turn.sessionId,
    });
    yield* turn.end();
    return turn;
  });

  /** The card the designer's turn left open, once that turn has ended. */
  const heldCard = Effect.fnUntraced(function* (threadId: string) {
    const { items } = yield* threadWhen(threadId, turnEnded);
    const card = items.findLast((i) => i.kind === "question");
    assert.isDefined(card);
    return card?.id ?? "";
  });

  test("holds the round while it waits, and nothing but a turn's end starts it", () =>
    Effect.gen(function* () {
      const { threadId } = yield* designed({ asking: QUESTIONS });
      const card = yield* heldCard(threadId);
      // Not time, and not the card: one no agent waits on has no decline (ADRs 0002 and 0003).
      yield* TestClock.adjust("1 hour");
      const declined = yield* Effect.flip(
        onThread(threadId, (s) => s.cards.decline(card))
      );
      assert.strictEqual(declined._tag, "NotFound");
      const { items } = yield* threadWhen(threadId, turnEnded);
      assert.deepStrictEqual(reviewsOf(items), []);
      assert.strictEqual(yield* (yield* ScriptedAgents).launched, 1);
    }));

  test("reviews the turn its answers began, with both turns' pages", () =>
    Effect.gen(function* () {
      const { designer, threadId } = yield* designed({ asking: QUESTIONS });
      const card = yield* heldCard(threadId);
      yield* onThread(threadId, (s) => s.answer(card, { sidebar: "fold" }));
      const answering = yield* draws(designer, PRICING);
      assert.include(answering.texts.join("\n"), "Fold it");
      const { turn } = yield* nextReviewer;
      const said = turn.texts.join("\n");
      assert.include(said, PAGE);
      assert.include(said, PRICING);
    }));

  test("holds nothing once the person sends a different prompt: its turn's round has both turns' pages", () =>
    Effect.gen(function* () {
      const { designer, threadId } = yield* designed({ asking: QUESTIONS });
      yield* heldCard(threadId);
      yield* promptThread({
        attachments: [],
        text: "Add a pricing page",
        threadId,
      });
      yield* draws(designer, PRICING);
      const { turn } = yield* nextReviewer;
      const said = turn.texts.join("\n");
      assert.include(said, PAGE);
      assert.include(said, PRICING);
    }));
});

describe("a decline put to the person (ADR 0020)", () => {
  /** The question a designer that cannot wait leaves on a card for a decline. */
  const KEEP_GAP: readonly Question[] = [
    {
      id: "gap",
      options: [
        { id: "keep", label: "Keep it as it is: the grid sets that gap" },
        { id: "fix", label: "Use the 16px step" },
      ],
      question: "Uneven gap: keep it, or even it out?",
    },
  ];

  /** The form a designer that waits within its turn asks about the second finding. */
  const keepForm = (sessionId: string) =>
    ({
      message: "Loud title",
      mode: "form",
      requestedSchema: {
        properties: {
          title: {
            oneOf: [
              { const: "keep", title: "Keep it as it is: they want it loud" },
              { const: "fix", title: "Quiet the title" },
            ],
            title: "Loud title: keep it, or quiet it?",
            type: "string",
          },
        },
        required: ["title"],
        type: "object",
      },
      sessionId,
    }) as CreateElicitationRequest;

  /** A first round of the review models' findings `titles`, sent to the designer: its turn. */
  const sentFindings = Effect.fnUntraced(function* (
    designer: Effect.Success<ReturnType<typeof designed>>["designer"],
    titles: readonly string[]
  ) {
    const reviewing = yield* nextReviewer;
    yield* reviewing.turn.say(answer(titles.map(finding), false));
    yield* reviewing.turn.end();
    return yield* designer.nextTurn;
  });

  test("tells the designer to ask the person first of a decline the page would show, its call suggested", () =>
    Effect.gen(function* () {
      const { designer } = yield* designed();
      const told = (yield* sentFindings(designer, ["Uneven gap"])).texts.join(
        "\n"
      );
      // Without the editor's tools, on the agent's own question tool.
      assert.include(told, "ask them with your own question tool");
      assert.include(told, '"Keep it as it is: <your reason>"');
      assert.include(told, "then the fix");
      assert.include(told, "or do what they wrote instead");
      assert.include(told, "a finding the design already meets");
      assert.include(
        told,
        "Declined by the user: <the finding's number> — <the reason>"
      );
      assert.include(told, "your reply says they haven't answered");
    }));

  test("keeps a decline the person kept when asked as theirs, on the round and in the findings log", () =>
    Effect.gen(function* () {
      const { designer, threadId } = yield* designed({
        review: { findingsLog: true },
      });
      const fixing = yield* sentFindings(designer, [
        "Uneven gap",
        "Loud title",
      ]);
      // It waits on its question within the turn, and the person keeps its call.
      const reply = yield* Effect.forkChild(
        fixing.elicit(keepForm(fixing.sessionId))
      );
      const { items: asking } = yield* threadWhen(threadId, (_, all) =>
        all.some((i) => i.kind === "question")
      );
      const card = asking.findLast((i) => i.kind === "question");
      yield* onThread(threadId, (s) =>
        s.answer(card?.id ?? "", { title: "keep" })
      );
      yield* Fiber.join(reply);
      yield* fixing.say(
        "Declined: 1 — the grid sets that gap\nDeclined by the user: 2 — they want it loud"
      );
      yield* fixing.end();
      // A decline the person kept is still the designer's answer: the run ends declined (UP-223).
      const { items } = yield* threadWhen(threadId, reviewEnded);
      assert.strictEqual(reviewsOf(items)[0]?.end?.reason, "declined");
      assert.deepStrictEqual(
        reviewsOf(items)[0]?.findings.map((f) => [
          f.title,
          f.declined,
          f.decidedBy,
        ]),
        [
          ["Uneven gap", "the grid sets that gap", undefined],
          ["Loud title", "they want it loud", "person"],
        ]
      );
      const lines = yield* logged;
      assert.deepStrictEqual(
        lines.map((l) => [l.title, l.designer]),
        [
          ["Uneven gap", { did: "declined", reason: "the grid sets that gap" }],
          [
            "Loud title",
            {
              decidedBy: "person",
              did: "declined",
              reason: "they want it loud",
            },
          ],
        ]
      );
    }));

  test("holds the next round until the turn the answers begin ends, for a findings reply that left its questions on a card", () =>
    Effect.gen(function* () {
      const { repo } = yield* ThreadFixture;
      const { designer, threadId } = yield* designed();
      const fixing = yield* sentFindings(designer, ["Uneven gap"]);
      yield* onThread(threadId, (s) => s.cards.ask(KEEP_GAP));
      yield* fixing.say("Declined: 1 — the grid sets that gap");
      yield* fixing.end();
      const { items } = yield* threadWhen(threadId, turnsEnded(2));
      assert.strictEqual(reviewsOf(items).length, 1);
      assert.strictEqual(yield* (yield* ScriptedAgents).launched, 2);
      const card = items.findLast((i) => i.kind === "question");
      yield* onThread(threadId, (s) =>
        s.answer(card?.id ?? "", { gap: "fix" })
      );
      const answering = yield* designer.nextTurn;
      assert.include(answering.texts.join("\n"), "Use the 16px step");
      yield* designer.host.writeTextFile({
        content: `{ "version": 1, "root": { "id": "c_1", "type": "page", "padding": 16, "gap": 16, "children": [] } }\n`,
        path: path.join(repo, PAGE),
        sessionId: answering.sessionId,
      });
      yield* answering.end();
      // The round after the answers' turn judges the design they produced.
      const { turn } = yield* nextReviewer;
      assert.include(turn.texts.join("\n"), '"gap":16');
    }));

  perTest(threadTest({ fullProject: true, mcp: true })).effect(
    "names the editor's question tool to a designer that has its tools",
    () =>
      Effect.gen(function* () {
        const { designer } = yield* designed();
        const fixing = yield* sentFindings(designer, ["Uneven gap"]);
        assert.include(
          fixing.texts.join("\n"),
          "ask them with ask_user, one question per finding"
        );
      })
  );
});

describe("the checks' findings", () => {
  test("go to the designer after the reviewers', each marked as a check's with what it measured", () =>
    Effect.gen(function* () {
      yield* anEditor([TOUCHING]);
      const { designer } = yield* designed({ padding: 13 });
      const reviewing = yield* nextReviewer;
      yield* reviewing.turn.say(answer([finding("Loud title")], false));
      yield* reviewing.turn.end();
      const told = (yield* designer.nextTurn).texts.join("\n");
      assert.include(
        told,
        "1. **Loud title** (the settings groups; content, major)"
      );
      assert.include(
        told,
        "2. **Rows touching in “Files”** (the rows of “Files”; a check's, spacing): touching rows: rows of 28px"
      );
      assert.include(
        told,
        "3. **Hand-set spacing 13px on c_1** (c_1 (`padding`); a check's, spacing): off the system: 13px spacing, 1 place"
      );
    }).pipe(Effect.scoped));

  test("leave out groups set too close, read near 10 to 20% real (ADR 0020)", () =>
    Effect.gen(function* () {
      yield* anEditor([GROUPS, TOUCHING]);
      const { designer } = yield* designed();
      const reviewing = yield* nextReviewer;
      yield* reviewing.turn.say(answer([finding("Loud title")], false));
      yield* reviewing.turn.end();
      const told = (yield* designer.nextTurn).texts.join("\n");
      assert.include(told, "2. **Rows touching in “Files”**");
      assert.notInclude(told, "System components");
      assert.notInclude(told, "too close");
    }).pipe(Effect.scoped));

  test("are measured on the review's picture and shown to no reviewer", () =>
    Effect.gen(function* () {
      const asked = yield* anEditor([GROUPS, TOUCHING]);
      yield* designed({ padding: 13 });
      const reviewing = yield* nextReviewer;
      const shown = reviewing.turn.texts.join("\n");
      for (const measured of [
        "App components",
        "Files",
        "27px",
        "off the system",
        "What the checks measured",
      ]) {
        assert.notInclude(shown, measured);
      }
      assert.deepStrictEqual(
        (yield* Ref.get(asked)).map((r) => r.checks),
        [true]
      );
      yield* reviewing.turn.say(answer([], true));
      yield* reviewing.turn.end();
    }).pipe(Effect.scoped));

  test("show the reviewers a page's views in a theme, each drawn in it (ADR 0011)", () =>
    Effect.gen(function* () {
      const asked = yield* anEditor();
      const fs = yield* FileSystem.FileSystem;
      const { repo } = yield* ThreadFixture;
      yield* fs.makeDirectory(path.join(repo, "designs"), {
        recursive: true,
      });
      yield* fs.writeFileString(
        path.join(repo, "designs/canvas.json"),
        JSON.stringify({
          frames: {
            "home.page.json": {
              height: 900,
              preset: "desktop",
              views: [
                { height: 844, id: "w390", width: 390, x: 1520, y: 0 },
                {
                  height: 844,
                  id: "w390-dark",
                  theme: "dark",
                  width: 390,
                  x: 1990,
                  y: 0,
                },
              ],
              width: 1440,
              x: 0,
              y: 0,
            },
          },
          version: 1,
        })
      );
      yield* designed();
      const reviewing = yield* nextReviewer;
      assert.include(
        reviewing.turn.texts.join("\n"),
        "The same page in the dark theme, 390px wide:"
      );
      assert.deepStrictEqual(
        (yield* Ref.get(asked)).map((r) => [r.width, r.theme]),
        [
          [1440, undefined],
          [390, "dark"],
        ]
      );
      yield* reviewing.turn.say(answer([], true));
      yield* reviewing.turn.end();
    }).pipe(Effect.scoped));

  test("show the reviewers no view in the theme the page is drawn in, the design system's default (ADR 0011)", () =>
    Effect.gen(function* () {
      const asked = yield* anEditor();
      const fs = yield* FileSystem.FileSystem;
      const { repo } = yield* ThreadFixture;
      yield* fs.makeDirectory(path.join(repo, "designs"), {
        recursive: true,
      });
      yield* fs.writeFileString(
        path.join(repo, "designs/canvas.json"),
        JSON.stringify({
          frames: {
            "home.page.json": {
              height: 900,
              preset: "desktop",
              views: [
                {
                  height: 844,
                  id: "w390-light",
                  theme: "light",
                  width: 390,
                  x: 1520,
                  y: 0,
                },
                {
                  height: 844,
                  id: "w390-dark",
                  theme: "dark",
                  width: 390,
                  x: 1990,
                  y: 0,
                },
              ],
              width: 1440,
              x: 0,
              y: 0,
            },
          },
          version: 1,
        })
      );
      yield* fs.writeFileString(
        path.join(repo, "designs/design-system.json"),
        JSON.stringify({ ...emptyDesignSystem(), themes: ["dark", "light"] })
      );
      yield* designed();
      const reviewing = yield* nextReviewer;
      assert.include(
        reviewing.turn.texts.join("\n"),
        "The same page in the light theme, 390px wide:"
      );
      assert.deepStrictEqual(
        (yield* Ref.get(asked)).map((r) => [r.width, r.theme]),
        [
          [1440, undefined],
          [390, "light"],
        ]
      );
      yield* reviewing.turn.say(answer([], true));
      yield* reviewing.turn.end();
    }).pipe(Effect.scoped));

  test("are sent alone when the reviewers approve, the review still ending approved", () =>
    Effect.gen(function* () {
      yield* anEditor([TOUCHING]);
      const { designer, threadId } = yield* designed();
      const reviewing = yield* nextReviewer;
      yield* reviewing.turn.say(answer([], true));
      yield* reviewing.turn.end();
      const fixing = yield* designer.nextTurn;
      const told = fixing.texts.join("\n");
      assert.include(told, "is over");
      assert.include(told, "1. **Rows touching in “Files”**");
      yield* fixing.end();
      const { items } = yield* threadWhen(threadId, turnsEnded(2));
      const rounds = reviewsOf(items);
      assert.strictEqual(rounds.length, 1);
      assert.strictEqual(rounds[0]?.end?.reason, "approved");
      // Every page drawn: the round names none as reviewed without its picture (UP-221).
      assert.isUndefined(rounds[0]?.withoutPictures);
    }).pipe(Effect.scoped));

  test("ask the person nothing of them, only a review model's finding is (ADR 0020)", () =>
    Effect.gen(function* () {
      yield* anEditor([TOUCHING]);
      const { designer } = yield* designed();
      const reviewing = yield* nextReviewer;
      yield* reviewing.turn.say(answer([], true));
      yield* reviewing.turn.end();
      const told = (yield* designer.nextTurn).texts.join("\n");
      assert.include(told, "Rows touching");
      assert.notInclude(told, "question tool");
      assert.notInclude(told, "Declined by the user");
    }).pipe(Effect.scoped));

  test("keep a decline on the round and in the findings log with the check's kind", () =>
    Effect.gen(function* () {
      yield* anEditor([TOUCHING]);
      const { designer, threadId } = yield* designed({
        review: { findingsLog: true },
      });
      const reviewing = yield* nextReviewer;
      yield* reviewing.turn.say(answer([], true));
      yield* reviewing.turn.end();
      const fixing = yield* designer.nextTurn;
      yield* fixing.say(
        "Declined: Rows touching in “Files” — the rows are one strip by design"
      );
      yield* fixing.end();
      const { items } = yield* threadWhen(threadId, turnsEnded(2));
      assert.deepStrictEqual(
        reviewsOf(items)[0]?.findings.map((f) => [
          f.title,
          f.check,
          f.reviewer,
          f.severity,
          f.declined,
        ]),
        [
          [
            "Rows touching in “Files”",
            "touching-rows",
            "check",
            "minor",
            "the rows are one strip by design",
          ],
        ]
      );
      const lines = yield* logged;
      assert.strictEqual(lines.length, 1);
      assert.deepInclude(lines[0], {
        check: "touching-rows",
        designer: {
          did: "declined",
          reason: "the rows are one strip by design",
        },
        title: "Rows touching in “Files”",
      });
    }).pipe(Effect.scoped));

  test("log a reviewer's minor finding left beside them as not asked about, not as fixed", () =>
    Effect.gen(function* () {
      yield* anEditor([TOUCHING]);
      const { designer, threadId } = yield* designed({
        review: { findingsLog: true },
      });
      const reviewing = yield* nextReviewer;
      yield* reviewing.turn.say(
        answer(
          [{ ...finding("Caption a touch large"), severity: "minor" }],
          true
        )
      );
      yield* reviewing.turn.end();
      const fixing = yield* designer.nextTurn;
      assert.notInclude(fixing.texts.join("\n"), "Caption a touch large");
      yield* fixing.end();
      yield* threadWhen(threadId, turnsEnded(2));
      const lines = yield* logged;
      assert.deepStrictEqual(
        lines.map((l) => [l.title, l.designer]),
        [
          ["Caption a touch large", { did: "unanswered" }],
          ["Rows touching in “Files”", { did: "fixed" }],
        ]
      );
    }).pipe(Effect.scoped));

  test("leave a design approved with a declined one left, which is not sent again", () =>
    Effect.gen(function* () {
      yield* anEditor([TOUCHING]);
      const { designer, threadId } = yield* designed();
      const first = yield* nextReviewer;
      yield* first.turn.say(answer([finding("Uneven gap")], false));
      yield* first.turn.end();
      const fixing = yield* designer.nextTurn;
      yield* fixing.say(
        "Evened the gap.\n\nDeclined: Rows touching in “Files” — one strip by design"
      );
      yield* fixing.end();
      const second = yield* nextReviewer;
      yield* second.turn.say(answer([], true));
      yield* second.turn.end();
      const { items } = yield* threadWhen(threadId, reviewEnded);
      const rounds = reviewsOf(items);
      assert.strictEqual(rounds[1]?.end?.reason, "approved");
      // Listed in the round as the decline it was, carried, and not sent.
      assert.deepStrictEqual(
        rounds[1]?.findings.map((f) => [f.title, f.declined, f.carried]),
        [["Rows touching in “Files”", "one strip by design", true]]
      );
      // The person's request and the first round's findings: nothing more is asked.
      assert.strictEqual(items.filter((i) => i.kind === "user").length, 2);
    }).pipe(Effect.scoped));

  test("hold a finding declined in one of the thread's runs back from the next, carried in its round", () =>
    Effect.gen(function* () {
      const { threadId } = yield* declinedThenNamed;
      const { items } = yield* threadWhen(
        threadId,
        (t, all) => reviewsOf(all).length === 2 && reviewEnded(t, all)
      );
      assert.strictEqual(reviewsOf(items)[1]?.end?.reason, "approved");
      assert.deepStrictEqual(
        reviewsOf(items)[1]?.findings.map((f) => [
          f.title,
          f.declined,
          f.carried,
        ]),
        [["Hand-set spacing 13px on c_1", "the page's own inset", true]]
      );
      // Two prompts of the person's and the first round's findings: nothing more is asked.
      assert.strictEqual(items.filter((i) => i.kind === "user").length, 3);
    }));

  test("log a decline carried into a later run once, with its kind", () =>
    Effect.gen(function* () {
      const { threadId } = yield* declinedThenNamed;
      yield* threadWhen(
        threadId,
        (t, all) => reviewsOf(all).length === 2 && reviewEnded(t, all)
      );
      assert.deepStrictEqual(
        (yield* logged).map((l) => [l.check, l.designer]),
        [["off-system", { did: "declined", reason: "the page's own inset" }]]
      );
    }));

  test("send a finding declined before again once its node has another value of its kind", () =>
    Effect.gen(function* () {
      const { designer, threadId } = yield* declinedThenNamed;
      yield* threadWhen(
        threadId,
        (t, all) => reviewsOf(all).length === 2 && reviewEnded(t, all)
      );
      // A wider inset is another value on the node: the finding comes back.
      yield* TestClock.adjust("1 second");
      yield* designTurn(threadId, designer, { name: "Home", padding: 15 });
      const third = yield* nextReviewer;
      yield* third.turn.say(answer([], true));
      yield* third.turn.end();
      assert.include(
        (yield* designer.nextTurn).texts.join("\n"),
        "1. **Hand-set spacing 15px on Home**"
      );
    }));

  test("read only the nodes the turn changed on a page made before it", () =>
    Effect.gen(function* () {
      const { designer, threadId } = yield* designed({ padding: 13 });
      const first = yield* nextReviewer;
      yield* first.turn.say(answer([], true));
      yield* first.turn.end();
      yield* Effect.andThen(designer.nextTurn, (t) => t.end());
      yield* threadWhen(threadId, turnsEnded(2));
      yield* TestClock.adjust("1 second");
      // A footer added, its text size set by hand; the root's 13px left as it was.
      yield* designTurn(threadId, designer, {
        children: [
          {
            id: "c_2",
            name: "Footer",
            role: "paragraph",
            size: 15,
            text: "Made with care",
            type: "text",
          },
        ],
        padding: 13,
      });
      const second = yield* nextReviewer;
      yield* second.turn.say(answer([], true));
      yield* second.turn.end();
      const told = (yield* designer.nextTurn).texts.join("\n");
      assert.include(told, "1. **Hand-set text size 15px on Footer**");
      assert.notInclude(told, "13px");
    }));

  test("go nowhere when no review model could score the design", () =>
    Effect.gen(function* () {
      yield* anEditor([TOUCHING]);
      const { threadId } = yield* designed();
      const reviewing = yield* nextReviewer;
      yield* reviewing.turn.say("Looks great to me!");
      yield* reviewing.turn.end();
      const { items } = yield* threadWhen(threadId, reviewEnded);
      assert.strictEqual(reviewsOf(items)[0]?.end?.reason, "no-scores");
      assert.strictEqual(items.filter((i) => i.kind === "user").length, 1);
    }).pipe(Effect.scoped));

  test("leave the round as it was when the editor answers with no findings: the reviewers' and the document's go on", () =>
    Effect.gen(function* () {
      yield* anEditor();
      const { designer } = yield* designed({ padding: 13 });
      const reviewing = yield* nextReviewer;
      yield* reviewing.turn.say(answer([finding("Uneven gap")], false));
      yield* reviewing.turn.end();
      const told = (yield* designer.nextTurn).texts.join("\n");
      assert.include(told, "1. **Uneven gap**");
      assert.include(told, "2. **Hand-set spacing 13px on c_1**");
      assert.notInclude(told, "3. ");
    }).pipe(Effect.scoped));

  test("are none on a page with neither fault: an approval asks the designer nothing", () =>
    Effect.gen(function* () {
      yield* anEditor([]);
      const { threadId } = yield* designed();
      const reviewing = yield* nextReviewer;
      yield* reviewing.turn.say(answer([], true));
      yield* reviewing.turn.end();
      const { items } = yield* threadWhen(threadId, reviewEnded);
      assert.strictEqual(reviewsOf(items)[0]?.end?.reason, "approved");
      assert.deepStrictEqual(reviewsOf(items)[0]?.findings, []);
      assert.strictEqual(items.filter((i) => i.kind === "user").length, 1);
    }).pipe(Effect.scoped));
});

describe("no review", () => {
  /** The turn is over and nothing more was started for it: one agent, the designer. */
  const noReview = (threadId: string) =>
    Effect.gen(function* () {
      const { items } = yield* threadWhen(threadId, turnEnded);
      assert.deepStrictEqual(reviewsOf(items), []);
      assert.strictEqual(yield* (yield* ScriptedAgents).launched, 1);
    });

  test("when the turn changed no page", () =>
    Effect.gen(function* () {
      const { threadId } = yield* designed({ file: "designs/notes.tsx" });
      yield* noReview(threadId);
    }));

  test("when the design's review is off", () =>
    Effect.gen(function* () {
      const { threadId } = yield* designed({ review: { on: false } });
      yield* noReview(threadId);
    }));

  test(
    "when the project's review is off",
    () =>
      Effect.gen(function* () {
        const { threadId } = yield* designed();
        yield* noReview(threadId);
      }),
    { review: { on: false } }
  );

  test("in a chat that chose no design skill", () =>
    Effect.gen(function* () {
      const { threadId } = yield* designed({ skills: [] });
      yield* noReview(threadId);
    }));

  test("in an implement thread", () =>
    Effect.gen(function* () {
      const { threadId } = yield* designed({ purpose: "implement" });
      yield* noReview(threadId);
    }));

  /** What the designer of a new thread, its review settings `review`, is briefed with. */
  const briefed = Effect.fnUntraced(function* (review?: ReviewSettings) {
    const threads = yield* ThreadSessions;
    const agents = yield* ScriptedAgents;
    const store = yield* ThreadStore;
    const { id: threadId } = yield* threads.create({ agentId: "scripted" });
    if (review) {
      yield* store.update(threadId, { review });
    }
    yield* promptThread({ attachments: [], text: REQUEST, threadId });
    const turn = yield* Effect.flatMap(agents.next, (a) => a.nextTurn);
    return turn.texts[0];
  });

  test("is announced to a designer whose review is off", () =>
    Effect.gen(function* () {
      assert.strictEqual(yield* briefed(), briefingFor("design"));
      assert.strictEqual(
        yield* briefed({ on: false }),
        briefingFor("design", false, false)
      );
    }));

  test(
    "is announced to a designer when the project's review is off, unless its own is on",
    () =>
      Effect.gen(function* () {
        assert.strictEqual(
          yield* briefed(),
          briefingFor("design", false, false)
        );
        assert.strictEqual(yield* briefed({ on: true }), briefingFor("design"));
      }),
    { review: { on: false } }
  );
});

describe("what a round looks at (ADR 0020)", () => {
  // Pages the fixture doesn't have: the turn that writes them first makes them.
  const HOME = "designs/start.page.json";
  const ABOUT = "designs/about.page.json";

  /** A page's document whose root holds a text node for each entry, by id. */
  const pageOf = (texts: Readonly<Record<string, string>>) =>
    `${JSON.stringify({
      root: {
        children: Object.entries(texts).map(([id, text]) => ({
          id,
          role: "paragraph",
          text,
          type: "text",
        })),
        id: "c_1",
        type: "page",
      },
      version: 1,
    })}\n`;

  /**
   * A design thread whose person prompts `text` and whose designer's turn writes `files`, then
   * renames each of `renames` (from, to) on disk.
   */
  const designerWrites = Effect.fnUntraced(function* (
    threadId: string,
    designer: LaunchedAgent,
    text: string,
    files: Readonly<Record<string, string>>,
    renames: readonly (readonly [string, string])[] = []
  ) {
    const fs = yield* FileSystem.FileSystem;
    const { repo } = yield* ThreadFixture;
    yield* promptThread({ attachments: [], text, threadId });
    const turn = yield* designer.nextTurn;
    for (const [file, content] of Object.entries(files)) {
      yield* designer.host.writeTextFile({
        content,
        path: path.join(repo, file),
        sessionId: turn.sessionId,
      });
    }
    for (const [from, to] of renames) {
      yield* fs.makeDirectory(path.dirname(path.join(repo, to)), {
        recursive: true,
      });
      yield* fs.rename(path.join(repo, from), path.join(repo, to));
    }
    yield* turn.end();
  });

  /**
   * A design thread whose first turn wrote `files`, its review approved and over: given in `parts`
   * sessions, over five pages (UP-249).
   */
  const approved = Effect.fnUntraced(function* (
    files: Readonly<Record<string, string>>,
    parts = 1
  ) {
    const threads = yield* ThreadSessions;
    const agents = yield* ScriptedAgents;
    const { id: threadId } = yield* threads.create({ agentId: "scripted" });
    const designerTurn = promptThread({
      attachments: [],
      text: REQUEST,
      threadId,
    });
    yield* designerTurn;
    const designer = yield* agents.next;
    const turn = yield* designer.nextTurn;
    const { repo } = yield* ThreadFixture;
    for (const [file, content] of Object.entries(files)) {
      yield* designer.host.writeTextFile({
        content,
        path: path.join(repo, file),
        sessionId: turn.sessionId,
      });
    }
    yield* turn.end();
    const said: string[] = [];
    for (const _ of Array.from({ length: parts })) {
      const part = yield* nextReviewer;
      said.push(part.turn.texts.join("\n"));
      yield* part.turn.say(answer([], true));
      yield* part.turn.end();
    }
    yield* threadWhen(threadId, reviewEnded);
    yield* TestClock.adjust("1 second");
    return { designer, said: said.join("\n"), threadId };
  });

  test("sends a one-node follow-up's page alone, naming the node; a page the turn made is looked at whole", () =>
    Effect.gen(function* () {
      const { designer, said, threadId } = yield* approved({
        [ABOUT]: pageOf({ a_1: "About" }),
        [HOME]: pageOf({ t_1: "Title", t_2: "Body" }),
      });
      assert.deepStrictEqual(pagesShown(said), [ABOUT, HOME]);
      assert.notInclude(said, "What the designer just changed");
      yield* designerWrites(threadId, designer, "A warmer title", {
        [HOME]: pageOf({ t_1: "A warmer title", t_2: "Body" }),
      });
      const next = yield* nextReviewer;
      const told = next.turn.texts.join("\n");
      assert.deepStrictEqual(pagesShown(told), [HOME]);
      assert.include(
        told,
        'What the designer just changed on it:\n- changed text "A warmer title" (t_1)\n\nJudge these.'
      );
      yield* next.turn.say(answer([], true));
      yield* next.turn.end();
      const { items } = yield* threadWhen(threadId, reviewEnded);
      assert.deepStrictEqual(reviewsOf(items).at(-1)?.pages, [HOME]);
    }));

  test("sends 1 page, not 10, after a one-node follow-up that also renamed nine reviewed pages", () =>
    Effect.gen(function* () {
      const nine = Array.from(
        { length: 9 },
        (_, i) => `designs/p${i}.page.json`
      );
      const { designer, threadId } = yield* approved(
        {
          [HOME]: pageOf({ t_1: "Title" }),
          ...Object.fromEntries(
            nine.map((file, i) => [file, pageOf({ n: `${i}` })])
          ),
        },
        2
      );
      yield* designerWrites(
        threadId,
        designer,
        "File the old ones away, and warm the title",
        { [HOME]: pageOf({ t_1: "A warmer title" }) },
        nine.map((file) => [file, file.replace("designs/", "designs/old/")])
      );
      const next = yield* nextReviewer;
      assert.deepStrictEqual(pagesShown(next.turn.texts.join("\n")), [HOME]);
      yield* next.turn.say(answer([], true));
      yield* next.turn.end();
    }));

  test("tells a new run's first look the fix asked for in an earlier run, and the second look checking it nothing more", () =>
    Effect.gen(function* () {
      const { designer, threadId } = yield* designed();
      const { repo } = yield* ThreadFixture;
      const first = yield* nextReviewer;
      yield* first.turn.say(answer([finding("Uneven gap")], false));
      yield* first.turn.end();
      const fixing = yield* designer.nextTurn;
      yield* designer.host.writeTextFile({
        content: pageOf({ t_1: "Even" }),
        path: path.join(repo, PAGE),
        sessionId: fixing.sessionId,
      });
      yield* fixing.end();
      const second = yield* nextReviewer;
      assert.notInclude(second.turn.texts.join("\n"), "## Fixed before");
      yield* second.turn.say(answer([], true));
      yield* second.turn.end();
      yield* threadWhen(threadId, reviewEnded);
      yield* TestClock.adjust("1 second");
      yield* designerWrites(threadId, designer, "Now a footer", {
        [PAGE]: pageOf({ f_1: "Footer", t_1: "Even" }),
      });
      const next = yield* nextReviewer;
      assert.include(
        next.turn.texts.join("\n"),
        "## Fixed before\n\nEarlier in this thread the designer was asked for these fixes on these pages, and made them. Don't ask to undo any of them.\n\n- **Uneven gap** (the settings groups): Use the 16px step."
      );
      yield* next.turn.say(answer([], true));
      yield* next.turn.end();
    }));

  test("looks again at the same nodes when the designer said it fixed a finding and changed no page", () =>
    Effect.gen(function* () {
      const { designer, threadId } = yield* approved({
        [HOME]: pageOf({ t_1: "Title", t_2: "Body" }),
      });
      yield* designerWrites(threadId, designer, "A warmer title", {
        [HOME]: pageOf({ t_1: "A warmer title", t_2: "Body" }),
      });
      const first = yield* nextReviewer;
      yield* first.turn.say(answer([finding("Uneven gap")], false));
      yield* first.turn.end();
      const answering = yield* designer.nextTurn;
      yield* answering.say("Evened the gap out.");
      yield* answering.end();
      const second = yield* nextReviewer;
      const told = second.turn.texts.join("\n");
      assert.deepStrictEqual(pagesShown(told), [HOME]);
      assert.include(told, '- changed text "A warmer title" (t_1)');
      yield* second.turn.say(answer([], true));
      yield* second.turn.end();
    }));

  test("sends a new major the second look says a fix caused, naming the changed element, and lets go one that was there before (ADR 0020)", () =>
    Effect.gen(function* () {
      const { repo } = yield* ThreadFixture;
      const { designer, threadId } = yield* approved({
        [HOME]: pageOf({ t_1: "Title", t_2: "Body" }),
      });
      yield* designerWrites(threadId, designer, "A warmer title", {
        [HOME]: pageOf({ t_1: "A warmer title", t_2: "Body" }),
      });
      const first = yield* nextReviewer;
      yield* first.turn.say(answer([finding("Uneven gap")], false));
      yield* first.turn.end();
      // The fix ends after the round it answers started, as it does by the clock.
      yield* TestClock.adjust("1 second");
      const fixing = yield* designer.nextTurn;
      yield* designer.host.writeTextFile({
        content: pageOf({ t_1: "An even title", t_2: "Body" }),
        path: path.join(repo, HOME),
        sessionId: fixing.sessionId,
      });
      yield* fixing.end();
      const second = yield* nextReviewer;
      assert.include(
        second.turn.texts.join("\n"),
        '- changed text "An even title" (t_1)'
      );
      yield* second.turn.say(
        answer(
          [
            { ...finding("Title cut off"), causedBy: "t_1" },
            { ...finding("Body too faint"), causedBy: "t_2" },
            finding("No way back"),
          ],
          false
        )
      );
      yield* second.turn.end();
      const asked = (yield* designer.nextTurn).texts.join("\n");
      assert.include(asked, "Title cut off");
      assert.notInclude(asked, "Body too faint");
      assert.notInclude(asked, "No way back");
    }));

  test("gives a second look only the pages with a finding it checks, of the three the fix changed (UP-223)", () =>
    Effect.gen(function* () {
      const PRICING = "designs/pricing.page.json";
      const { repo } = yield* ThreadFixture;
      const { designer, threadId } = yield* approved({
        [ABOUT]: pageOf({ a_1: "About" }),
        [HOME]: pageOf({ t_1: "Title" }),
        [PRICING]: pageOf({ p_1: "Pricing" }),
      });
      yield* designerWrites(threadId, designer, "Warmer words", {
        [ABOUT]: pageOf({ a_1: "About us" }),
        [HOME]: pageOf({ t_1: "A warmer title" }),
        [PRICING]: pageOf({ p_1: "Plans" }),
      });
      const first = yield* nextReviewer;
      assert.deepStrictEqual(pagesShown(first.turn.texts.join("\n")), [
        ABOUT,
        PRICING,
        HOME,
      ]);
      const page = (file: string, findings: readonly object[]) => ({
        findings,
        page: file,
        reached: ["content"],
        signOff: { done: findings.length === 0, left: "" },
      });
      yield* first.turn.say(
        `\`\`\`json\n${JSON.stringify({
          pages: [
            page(ABOUT, []),
            page(PRICING, []),
            page(HOME, [finding("Uneven gap")]),
          ],
        })}\n\`\`\``
      );
      yield* first.turn.end();
      // The fix changes every page.
      const fixing = yield* designer.nextTurn;
      for (const [file, text] of [
        [ABOUT, "About the team"],
        [HOME, "An even title"],
        [PRICING, "Our plans"],
      ] as const) {
        yield* designer.host.writeTextFile({
          content: pageOf({ x_1: text }),
          path: path.join(repo, file),
          sessionId: fixing.sessionId,
        });
      }
      yield* fixing.end();
      const second = yield* nextReviewer;
      assert.deepStrictEqual(pagesShown(second.turn.texts.join("\n")), [HOME]);
      yield* second.turn.say(answer([], true));
      yield* second.turn.end();
      const { items } = yield* threadWhen(threadId, reviewEnded);
      assert.deepStrictEqual(reviewsOf(items).at(-1)?.pages, [HOME]);
    }));

  test("after a restart, a fresh loop sends a one-node follow-up's page alone, naming the node", () =>
    Effect.gen(function* () {
      const store = yield* ThreadStore;
      const project = yield* OpenProject;
      const fs = yield* FileSystem.FileSystem;
      const { repo } = yield* ThreadFixture;
      // A thread no turn of this server ran: its file and the designs' history say it all.
      const { id: threadId } = yield* (yield* ThreadSessions).create({
        agentId: "scripted",
      });
      // No session of this server said what its agent offers: the model is chosen.
      yield* store.update(threadId, {
        review: { reviewModels: [{ agentId: "scripted", model: "fast" }] },
      });
      const turnOf = Effect.fnUntraced(function* (
        id: string,
        text: string,
        files: Readonly<Record<string, string>>
      ) {
        yield* store.push(threadId, {
          at: yield* Clock.currentTimeMillis,
          attachments: [],
          id: `${id}-asked`,
          kind: "user",
          text,
        });
        yield* project.use(
          Effect.flatMap(History, (h) =>
            h.turnStarted(threadId, { agentId: "scripted", label: text })
          )
        );
        for (const [file, content] of Object.entries(files)) {
          yield* fs.writeFileString(path.join(repo, file), content);
        }
        yield* project.use(
          Effect.flatMap(History, (h) => h.turnEnded(threadId))
        );
        yield* store.push(threadId, {
          at: yield* Clock.currentTimeMillis,
          changedFiles: Object.keys(files),
          id: `${id}-end`,
          kind: "turn_end",
          stopReason: "end_turn",
        });
      });
      yield* turnOf("t1", REQUEST, {
        [ABOUT]: pageOf({ a_1: "About" }),
        [HOME]: pageOf({ t_1: "Title", t_2: "Body" }),
      });
      yield* TestClock.adjust("1 second");
      yield* store.push(threadId, {
        at: yield* Clock.currentTimeMillis,
        end: { reason: "approved", unmet: [] },
        findings: [],
        id: "r1",
        kind: "review",
        maxRounds: MAX_ROUNDS,
        pages: [ABOUT, HOME],
        reviewers: [],
        round: 1,
      });
      yield* TestClock.adjust("1 second");
      yield* turnOf("t2", "A warmer title", {
        [HOME]: pageOf({ t_1: "A warmer title", t_2: "Body" }),
      });
      const loop = yield* ReviewLoop;
      yield* loop.turnEnded(threadId, { cancelled: false });
      const due = yield* loop.due(threadId);
      assert.isNotNull(due);
      if (due === null) {
        return;
      }
      const running = yield* Effect.forkChild(
        loop.run(threadId, due, { tools: false })
      );
      const reviewer = yield* nextReviewer;
      const told = reviewer.turn.texts.join("\n");
      assert.deepStrictEqual(pagesShown(told), [HOME]);
      assert.include(told, '- changed text "A warmer title" (t_1)');
      yield* reviewer.turn.say(answer([], true));
      yield* reviewer.turn.end();
      yield* Fiber.join(running);
    }));
});

describe("a review in parts (UP-249)", () => {
  const pagesOf = (n: number) =>
    Array.from({ length: n }, (_, i) => `designs/p${i}.page.json`);
  const SEVEN = pagesOf(7);

  /** A design thread, its review settings `review`, whose first turn wrote `files`. */
  const designedPages = Effect.fnUntraced(function* (
    files: readonly string[],
    review: ReviewSettings,
    padding = 16
  ) {
    const threads = yield* ThreadSessions;
    const agents = yield* ScriptedAgents;
    const store = yield* ThreadStore;
    const { repo } = yield* ThreadFixture;
    const { id: threadId } = yield* threads.create({ agentId: "scripted" });
    yield* store.update(threadId, { review });
    yield* promptThread({ attachments: [], text: REQUEST, threadId });
    const designer = yield* agents.next;
    const turn = yield* designer.nextTurn;
    for (const [i, file] of files.entries()) {
      yield* designer.host.writeTextFile({
        content: `{ "version": 1, "root": { "id": "c_${i}", "type": "page", "padding": ${padding}, "children": [] } }\n`,
        path: path.join(repo, file),
        sessionId: turn.sessionId,
      });
    }
    yield* turn.end();
    return { designer, threadId };
  });

  const ONE_MODEL: ReviewSettings = {
    approval: "one",
    eachRound: "one",
    findingsLog: true,
    reviewModels: [{ agentId: "scripted", model: "fast" }],
  };

  /**
   * Seven pages reviewed by one model: its first part finds a major on the first page and approves
   * the rest, its second doesn't answer in 5 minutes. The designer's turn that the findings start,
   * and what each part was told.
   */
  const secondPartSilent = Effect.gen(function* () {
    const { designer, threadId } = yield* designedPages(SEVEN, ONE_MODEL);
    const first = yield* nextReviewer;
    const told = [first.turn.texts.join("\n")];
    yield* first.turn.say(
      pagesAnswer(
        SEVEN.slice(0, 5).map((page, i) => ({
          done: i !== 0,
          findings: i === 0 ? [finding("Uneven gap")] : [],
          page,
        }))
      )
    );
    yield* first.turn.end();
    const second = yield* nextReviewer;
    told.push(second.turn.texts.join("\n"));
    yield* TestClock.adjust("5 minutes");
    yield* second.reviewer.stopped;
    const fixing = yield* designer.nextTurn;
    return { fixing, threadId, told };
  });

  test("gives seven pages to a model as two prompts, each keeping to three minors a page", () =>
    Effect.gen(function* () {
      const { told } = yield* secondPartSilent;
      assert.deepStrictEqual(told.map(pagesShown), [
        SEVEN.slice(0, 5),
        SEVEN.slice(5),
      ]);
      for (const prompt of told) {
        assert.include(prompt, "at most three minors a page");
      }
    }));

  test("keeps the findings and score of a part that answered when another times out, naming its pages on the line", () =>
    Effect.gen(function* () {
      const { fixing, threadId } = yield* secondPartSilent;
      assert.include(fixing.texts.join("\n"), "1. **Uneven gap**");
      const { items } = yield* threadWhen(
        threadId,
        (_, all) => reviewsOf(all)[0]?.reviewers[0]?.status === "done"
      );
      const [round] = reviewsOf(items);
      assert.deepStrictEqual(
        round?.reviewers.map((r) => [
          r.key,
          r.status,
          r.findings,
          r.unreviewed,
        ]),
        [
          [
            "scripted:fast",
            "done",
            1,
            `Didn't review designs/p5.page.json, designs/p6.page.json: ${TIMED_OUT}`,
          ],
        ]
      );
      assert.isNumber(round?.reviewers[0]?.score);
      assert.deepStrictEqual(
        round?.findings.map((f) => [f.title, f.pages]),
        [["Uneven gap", ["designs/p0.page.json"]]]
      );
    }));

  test("logs a split review's findings as any other's (ADR 0020)", () =>
    Effect.gen(function* () {
      const { fixing, threadId } = yield* secondPartSilent;
      yield* fixing.say("Declined: 1 — the grid sets that gap");
      yield* fixing.end();
      yield* threadWhen(threadId, turnsEnded(2));
      assert.deepStrictEqual(
        (yield* logged).map((l) => [l.title, l.reviewer, l.page, l.designer]),
        [
          [
            "Uneven gap",
            "scripted:fast",
            "designs/p0.page.json",
            { did: "declined", reason: "the grid sets that gap" },
          ],
        ]
      );
    }));

  test("asks a part with only the checks' findings on its pages for a major their fix caused, telling it none of them (ADR 0020)", () =>
    Effect.gen(function* () {
      const { repo } = yield* ThreadFixture;
      const { designer } = yield* designedPages(SEVEN, ONE_MODEL, 13);
      const parts = [SEVEN.slice(0, 5), SEVEN.slice(5)];
      for (const pages of parts) {
        const { turn } = yield* nextReviewer;
        yield* turn.say(
          pagesAnswer(
            pages.map((page) => ({
              done: page !== SEVEN[0],
              findings: page === SEVEN[0] ? [finding("Uneven gap")] : [],
              page,
            }))
          )
        );
        yield* turn.end();
      }
      const fixing = yield* designer.nextTurn;
      assert.include(fixing.texts.join("\n"), "Hand-set spacing 13px");
      yield* TestClock.adjust("1 second");
      for (const [i, file] of SEVEN.entries()) {
        yield* designer.host.writeTextFile({
          content: `{ "version": 1, "root": { "id": "c_${i}", "type": "page", "padding": 16, "children": [] } }\n`,
          path: path.join(repo, file),
          sessionId: fixing.sessionId,
        });
      }
      yield* fixing.end();
      const again = yield* nextReviewer;
      assert.include(again.turn.texts.join("\n"), "1. **Uneven gap**");
      yield* again.turn.say(
        pagesAnswer(
          (parts[0] ?? []).map((page) => ({ done: true, findings: [], page }))
        )
      );
      yield* again.turn.end();
      const last = yield* nextReviewer;
      const told = last.turn.texts.join("\n");
      assert.deepStrictEqual(pagesShown(told), parts[1]);
      assert.notInclude(told, "Hand-set spacing");
      assert.notInclude(told, "Uneven gap");
      assert.include(told, "any new major that what the designer just changed");
      yield* last.turn.say(
        pagesAnswer(
          (parts[1] ?? []).map((page) => ({
            done: page !== SEVEN[6],
            findings:
              page === SEVEN[6]
                ? [{ ...finding("Title cut off"), causedBy: "c_6" }]
                : [],
            page,
          }))
        )
      );
      yield* last.turn.end();
      const asked = (yield* designer.nextTurn).texts.join("\n");
      assert.include(asked, "Title cut off");
    }));

  test("gives five pages to a model as one prompt", () =>
    Effect.gen(function* () {
      const pages = pagesOf(5);
      const { threadId } = yield* designedPages(pages, ONE_MODEL);
      const reviewer = yield* nextReviewer;
      assert.deepStrictEqual(pagesShown(reviewer.turn.texts.join("\n")), pages);
      yield* reviewer.turn.say(answer([], true));
      yield* reviewer.turn.end();
      const { items } = yield* threadWhen(threadId, reviewEnded);
      assert.strictEqual(reviewsOf(items)[0]?.end?.reason, "approved");
      assert.deepStrictEqual(
        (yield* spentOn(threadId)).map((s) => s.sessions),
        [1]
      );
    }));

  test("hands the round on when every part of a model fails, the next taking it in parts too", () =>
    Effect.gen(function* () {
      const { threadId } = yield* designedPages(SEVEN, {
        ...ONE_MODEL,
        reviewModels: [
          { agentId: "scripted", model: "fast" },
          { agentId: "other", model: "fast" },
        ],
      });
      for (const _part of [0, 1]) {
        const silent = yield* nextReviewer;
        assert.strictEqual(silent.reviewer.config.id, "scripted");
        yield* TestClock.adjust("5 minutes");
        yield* silent.reviewer.stopped;
      }
      for (const part of [SEVEN.slice(0, 5), SEVEN.slice(5)]) {
        const standIn = yield* nextReviewer;
        assert.strictEqual(standIn.reviewer.config.id, "other");
        assert.deepStrictEqual(pagesShown(standIn.turn.texts.join("\n")), part);
        yield* standIn.turn.say(
          pagesAnswer(part.map((page) => ({ done: true, page })))
        );
        yield* standIn.turn.end();
      }
      const { items } = yield* threadWhen(threadId, reviewEnded);
      const [round] = reviewsOf(items);
      assert.deepStrictEqual(
        round?.reviewers.map((r) => [r.key, r.status, r.score, r.reason]),
        [
          ["scripted:fast", "no-score", undefined, TIMED_OUT],
          ["other:fast", "done", 100, undefined],
        ]
      );
      assert.strictEqual(round?.end?.reason, "approved");
      assert.deepStrictEqual(
        (yield* spentOn(threadId)).map((s) => s.sessions),
        [4]
      );
    }));
});
