import { describe, expect, it } from "@effect/vitest";
import { CATEGORIES, formatReviewModel } from "@ultrapaint/contracts/review";
import type { RoundFinding, ThreadItem } from "@ultrapaint/contracts/threads";
import type { TouchedNode } from "@ultrapaint/design-document/diff";
import { Option } from "effect";
import { withoutDataUrls } from "./page-views.ts";
import {
  answeredRound,
  answerOf,
  answersByPage,
  checkedOnSecondLook,
  declinedChecksOf,
  declinedEverything,
  declinedOf,
  FIXED_BEFORE_CAP,
  fixedBeforeOf,
  handsToAll,
  keptOnSecondLook,
  mergeFound,
  onPart,
  type PageAnswer,
  partsOf,
  partsResult,
  refusesModel,
  requestOf,
  reviewerResult,
  reviewerScore,
  runOf,
  secondLookPages,
  shownRequest,
  standInFor,
  strongestOf,
  TIMED_OUT,
  UNREADABLE,
} from "./review-rounds.ts";

const user = (id: string, text: string, review?: string): ThreadItem => ({
  at: 1,
  attachments: [],
  id,
  kind: "user",
  text,
  ...(review !== undefined && { review }),
});

const round = (id: string, closing = false): ThreadItem => ({
  at: 1,
  findings: [],
  id,
  kind: "review",
  maxRounds: 6,
  reviewers: [],
  round: 1,
  ...(closing && { closing }),
});

const finding = {
  category: "spacing",
  fix: "Use 16px.",
  problem: "The gap is uneven.",
  rule: "",
  severity: "minor",
  title: "Uneven gap",
  where: "the header",
} as const;

const answer = (fields: Partial<PageAnswer> = {}): PageAnswer => ({
  findings: [],
  reached: [],
  signOff: { done: true, left: "" },
  ...fields,
});

describe("a review run", () => {
  it("starts at the person's last prompt, its rounds the reviews since", () => {
    const run = runOf([
      user("u1", "a page"),
      round("r0"),
      user("u2", "make it calmer"),
      round("r1"),
      user("u3", "findings", "r1"),
      round("r2"),
    ]);
    expect(run.rounds.map((r) => r.id)).toEqual(["r1", "r2"]);
    expect(run.answering).toBeUndefined();
    // What the reviewers keep to reaches back past where the run starts (ADR 0020).
    expect(run.request.map((p) => p.text)).toEqual([
      "a page",
      "make it calmer",
    ]);
  });

  it("is answering the round whose findings the last prompt carried", () => {
    const run = runOf([
      user("u1", "a page"),
      round("r1"),
      user("u2", "x", "r1"),
    ]);
    expect(run.answering?.id).toBe("r1");
  });
});

/** A round the designer answered, holding `findings`. */
const answeredWith = (
  id: string,
  findings: readonly RoundFinding[]
): ThreadItem => ({
  at: 1,
  findings,
  fixed: findings.filter((f) => f.declined === undefined).length,
  id,
  kind: "review",
  maxRounds: 6,
  reviewers: [],
  round: 1,
});

/** A review model's finding on `pages`. */
const fixOn = (
  title: string,
  pages: readonly string[] | undefined,
  more: Partial<RoundFinding> = {}
): RoundFinding => ({
  category: "spacing",
  fix: `Fix ${title}.`,
  ...(pages !== undefined && { pages }),
  problem: "",
  reviewer: "m0",
  severity: "major",
  title,
  where: "the header",
  ...more,
});

describe("the fixes asked for before (ADR 0020)", () => {
  const HOME = "designs/home.page.json";
  const ABOUT = "designs/about.page.json";

  it("are the reviewers' findings the designer fixed on the round's pages in the thread, newest first", () => {
    const items = [
      user("u1", "a page"),
      answeredWith("r1", [
        fixOn("Old fix", [HOME]),
        fixOn("On another page", [ABOUT]),
        fixOn("Declined", [HOME], { declined: "the grid sets it" }),
        fixOn("Kept minor", [HOME], { severity: "minor" }),
        fixOn("Stored before pages", undefined),
      ]),
      user("u2", "findings", "r1"),
      round("r2"),
      user("u3", "now the footer"),
      answeredWith("r3", [fixOn("New fix", [HOME, ABOUT])]),
      user("u4", "findings", "r3"),
    ];
    expect(fixedBeforeOf(items, [HOME]).map((f) => f.title)).toEqual([
      "New fix",
      "Old fix",
    ]);
  });

  it("leave out the round a second look checks, and what the designer wasn't sent: a reviewer's after a check's", () => {
    const items = [
      answeredWith("r1", [
        fixOn("Hand-set gap", [HOME], {
          check: "off-system",
          reviewer: "check",
        }),
        fixOn("Not sent", [HOME]),
      ]),
      answeredWith("r2", [fixOn("Being checked", [HOME])]),
    ];
    expect(fixedBeforeOf(items, [HOME], "r2")).toEqual([]);
  });

  it("are at most FIXED_BEFORE_CAP", () => {
    const items = [
      answeredWith(
        "r1",
        Array.from({ length: FIXED_BEFORE_CAP + 2 }, (_, i) =>
          fixOn(`Fix ${i}`, [HOME])
        )
      ),
    ];
    expect(fixedBeforeOf(items, [HOME])).toHaveLength(FIXED_BEFORE_CAP);
  });
});

/** A card of one question the designer waited on, answered "Pro" unless left unanswered. */
const asked = (id: string, answered = true): ThreadItem => ({
  answers: answered ? { plan: "pro" } : null,
  at: 1,
  elicitation: { message: "To size the page." },
  id,
  kind: "question",
  questions: [
    {
      id: "plan",
      options: [{ id: "pro", label: "Pro" }],
      question: "Which plan?",
    },
  ],
});

describe("the request a review keeps to", () => {
  const ANSWERS = "Answers to your questions:\n1. Which plan? — Pro [pro]";

  it("is the person's prompts since the brief, oldest first, their answers marked", () => {
    expect(
      requestOf([
        user("u1", "A settings page for a team"),
        round("r1"),
        user("u2", "Focus only on the layout, leave the content empty"),
        user("u3", "ask me again the declined questions"),
        user("u4", ANSWERS),
      ])
    ).toEqual([
      { answers: false, text: "A settings page for a team" },
      {
        answers: false,
        text: "Focus only on the layout, leave the content empty",
      },
      // Kept as the newest would be: no prompt is dropped by its words.
      { answers: false, text: "ask me again the declined questions" },
      { answers: true, text: ANSWERS },
    ]);
  });

  it("holds the answers the designer waited on within its turn, not those still open", () => {
    expect(
      requestOf([user("u1", "A pricing page"), asked("q1"), asked("q2", false)])
    ).toEqual([
      { answers: false, text: "A pricing page" },
      { answers: true, inTurn: true, text: ANSWERS },
    ]);
  });

  it("keeps the earlier prompts through a round's findings, which are not the person's", () => {
    const items = [
      user("u1", "Layout only, no design system"),
      round("r1"),
      user("u2", "findings", "r1"),
      round("r2"),
      user("u3", "findings", "r2"),
    ];
    expect(requestOf(items).map((p) => p.text)).toEqual([
      "Layout only, no design system",
    ]);
  });

  it("starts again at a task the editor knows", () => {
    expect(
      requestOf([
        user("u1", "A pricing page"),
        user("u2", "/redraw redesign to finished screens"),
        user("u3", "warmer"),
      ]).map((p) => p.text)
    ).toEqual(["/redraw redesign to finished screens", "warmer"]);
  });

  it("keeps the brief through variations, which work on the same design", () => {
    expect(
      requestOf([
        user("u1", "Layout only, leave the content empty"),
        user("u2", "/variations designs/home.page.json#c_1 2 the header"),
        user("u3", "keep the second, warmer"),
      ]).map((p) => p.text)
    ).toEqual([
      "Layout only, leave the content empty",
      "/variations designs/home.page.json#c_1 2 the header",
      "keep the second, warmer",
    ]);
  });

  it("is the one prompt of a thread that has one", () => {
    expect(requestOf([user("u1", "a page"), round("r1")])).toEqual([
      { answers: false, text: "a page" },
    ]);
  });
});

describe("the request as a review model is shown it", () => {
  const prompt = (text: string) => ({ answers: false, text });

  it("cuts each earlier prompt to 400 characters, never the newest", () => {
    const newest = "y".repeat(1200);
    const shown = shownRequest([prompt("x".repeat(500)), prompt(newest)]);
    expect(shown.leftOut).toBe(0);
    expect(shown.prompts[0]?.text).toBe(`${"x".repeat(400)}…`);
    expect(shown.prompts[1]?.text).toBe(newest);
  });

  it("leaves out the oldest past 4,000 characters, and says how many", () => {
    const request = [
      ...Array.from({ length: 20 }, (_, i) => prompt(`${i}`.padEnd(400, "z"))),
      prompt("the newest"),
    ];
    const shown = shownRequest(request);
    const total = shown.prompts.reduce((n, p) => n + p.text.length, 0);
    expect(total).toBeLessThanOrEqual(4000);
    // The newest and the nine before it fit; the oldest go first.
    expect(shown.prompts.map((p) => p.text.slice(0, 2))).toEqual([
      "11",
      "12",
      "13",
      "14",
      "15",
      "16",
      "17",
      "18",
      "19",
      "th",
    ]);
    expect(shown.leftOut).toBe(11);
  });
});

describe("a review model's answer", () => {
  it("is its last fenced JSON block", () => {
    const said = `Looking.\n\`\`\`json\n{"nope": 1}\n\`\`\`\nThen:\n\`\`\`json\n${JSON.stringify(
      {
        pages: [
          {
            findings: [finding],
            page: "designs/home.page.json",
            reached: ["content"],
            signOff: { done: false, left: "The gap." },
          },
        ],
      }
    )}\n\`\`\``;
    const pages = Option.getOrThrow(answerOf(said));
    expect(pages).toHaveLength(1);
    expect(pages[0]?.findings[0]?.title).toBe("Uneven gap");
  });

  it("may be one page's answer alone, a finding's rule left out", () => {
    const { rule: _rule, ...withoutRule } = finding;
    const pages = Option.getOrThrow(
      answerOf(
        JSON.stringify({
          findings: [withoutRule],
          signOff: { done: true, left: "" },
        })
      )
    );
    expect(pages[0]?.findings[0]?.rule).toBe("");
    expect(pages[0]?.reached).toEqual([]);
  });

  it("can't be read when it isn't the asked JSON", () => {
    expect(Option.isNone(answerOf("Looks great!"))).toBe(true);
  });

  it("is matched to the pages by name, then in order", () => {
    const pages = [
      { file: "designs/a.page.json" },
      { file: "designs/b.page.json", route: "/b" },
    ];
    const named = answersByPage(pages, [
      answer({ page: "/b", signOff: { done: false, left: "b" } }),
      answer({ page: "elsewhere" }),
    ]);
    expect(named[1]?.signOff.left).toBe("b");
    expect(named[0]?.page).toBe("elsewhere");
  });

  it("scores the pages and approves only when every page is approved", () => {
    const pages = [{ file: "a" }, { file: "b" }];
    const scored = reviewerScore(pages, [
      answer(),
      answer({
        findings: [finding],
        signOff: { done: false, left: "the gap" },
      }),
    ]);
    expect(scored.approved).toBe(false);
    expect(scored.score.kind === "scored" && scored.score.overall).toBe(100);
    expect(reviewerScore(pages, [answer(), answer()]).approved).toBe(true);
  });

  it("gives a problem shared by several pages once, at its worst, naming the pages", () => {
    const at = (page: string, severity: "major" | "minor") => ({
      finding: { ...finding, severity },
      page,
      reviewer: "opus",
    });
    const merged = mergeFound([
      at("designs/share.page.json", "minor"),
      at("designs/share-copied.page.json", "major"),
      { ...at("designs/share.page.json", "minor"), reviewer: "gpt-6.1-sol" },
    ]);
    expect(merged).toHaveLength(2);
    expect(merged[0]?.finding.severity).toBe("major");
    expect(merged[0]?.finding.where).toContain(
      "on 2 pages (share, share-copied)"
    );
  });

  it("approves a page where it found nothing and left nothing", () => {
    const scored = reviewerScore(
      [{ file: "a" }],
      [answer({ signOff: { done: false, left: "" } })]
    );
    expect(scored.approved).toBe(true);
  });
});

describe("a page reviewed without its picture (UP-221)", () => {
  const home = "designs/home.page.json";
  const notDrawn = {
    file: home,
    picture: { kind: "none", why: "no editor was open to draw it." },
  } as const;
  const seen = { file: home, picture: { kind: "png" } } as const;
  const who = { key: "opus", name: "Opus" };
  const major = (category: (typeof CATEGORIES)[number], title: string) => ({
    ...finding,
    category,
    severity: "major" as const,
    title,
  });
  const given = [
    answer({
      findings: [major("spacing", "Uneven gap"), major("states", "No error")],
      reached: ["states"],
      signOff: { done: false, left: "The gap and the error." },
    }),
  ];

  it("keeps a finding on how it looks as minor, and one the document shows at its severity", () => {
    const result = reviewerResult([notDrawn], given, who);
    expect(
      result.found.map((f) => [
        f.finding.title,
        f.finding.severity,
        f.withoutPicture,
      ])
    ).toEqual([
      ["No error", "major", true],
      ["Uneven gap", "minor", true],
    ]);
  });

  it("scores it on the severities it keeps", () => {
    const judgedBlind = reviewerResult([notDrawn], given, who).result.score;
    const looked = reviewerResult([seen], given, who).result.score;
    expect(judgedBlind.kind === "scored" && looked.kind === "scored").toBe(
      true
    );
    if (judgedBlind.kind === "scored" && looked.kind === "scored") {
      expect(judgedBlind.overall).toBeGreaterThan(looked.overall);
    }
  });

  it("approves when what is left to send is only how it looks", () => {
    const result = reviewerResult(
      [notDrawn],
      [
        answer({
          findings: [major("color", "Loud accent")],
          signOff: { done: false, left: "The accent." },
        }),
      ],
      who
    );
    expect(result.patch.approved).toBe(true);
    expect(result.left).toEqual([]);
  });

  it("keeps every severity on a page it saw", () => {
    const result = reviewerResult([seen], given, who);
    expect(result.found.map((f) => f.finding.severity)).toEqual([
      "major",
      "major",
    ]);
    expect(result.found.every((f) => f.withoutPicture === false)).toBe(true);
  });

  it("caps the categories of how a page looks, picture among them, and no other", () => {
    const capped = CATEGORIES.filter((category) => {
      const [kept] = reviewerResult(
        [notDrawn],
        [answer({ findings: [major(category, category)] })],
        who
      ).found;
      return kept?.finding.severity === "minor";
    });
    expect(capped).toEqual([
      "hierarchy",
      "restraint",
      "layout",
      "spacing",
      "typography",
      "color",
      "elevation",
      "borders",
      "iconography",
      "motion",
      "picture",
    ]);
  });

  it("is said of a problem shared by several pages only when none of them had a picture", () => {
    const pages = [notDrawn, { ...seen, file: "designs/home-empty.page.json" }];
    const both = [
      answer({ findings: [major("states", "No error")], page: home }),
      answer({
        findings: [major("states", "No error")],
        page: "designs/home-empty.page.json",
      }),
    ];
    const [merged] = reviewerResult(pages, both, who).found;
    expect(merged?.withoutPicture).toBe(false);
  });
});

describe("a review in parts (UP-249)", () => {
  const pages = (n: number) =>
    Array.from({ length: n }, (_, i) => ({
      file: `designs/p${i}.page.json`,
      route: `/p${i}`,
    }));
  const who = { key: "opus", name: "Opus" };
  const files = (part: readonly { readonly file: string }[]) =>
    part.map((p) => p.file);
  const major = (title: string) => ({
    ...finding,
    category: "content" as const,
    severity: "major" as const,
    title,
  });
  const [first = [], second = []] = partsOf(pages(7));
  /** A page's answer: a major shared by the first page of each part, and three minors its own. */
  const answerOn = (page: { readonly file: string; readonly route: string }) =>
    answer({
      findings: [
        ...(page.file === first[0]?.file || page.file === second[0]?.file
          ? [major("No error state")]
          : []),
        ...["One", "Two", "Three"].map((n) => ({
          ...finding,
          title: `${n} on ${page.route}`,
        })),
      ],
      page: page.file,
      signOff: { done: false, left: "" },
    });
  const merged = partsResult(
    [
      { answers: first.map(answerOn), pages: first },
      // Unnamed, as a model may answer: matched to its own part's pages in order.
      {
        answers: second.map((p) => ({ ...answerOn(p), page: undefined })),
        pages: second,
      },
    ],
    who
  );

  it("cuts a round's pages in its order, five at most a part", () => {
    expect(partsOf(pages(7)).map(files)).toEqual([
      files(pages(7).slice(0, 5)),
      files(pages(7).slice(5)),
    ]);
    expect(partsOf(pages(11)).map((p) => p.length)).toEqual([5, 5, 1]);
  });

  it("gives five pages or fewer as one part", () => {
    expect(partsOf(pages(5)).map(files)).toEqual([files(pages(5))]);
  });

  it("scores a model's parts as one answer over all their pages", () => {
    expect(merged?.result).toEqual(
      reviewerResult(pages(7), pages(7).map(answerOn), who).result
    );
  });

  it("gives a problem two parts share once, naming its pages", () => {
    const shared = merged?.found.filter(
      (f) => f.finding.title === "No error state"
    );
    expect(shared?.map((f) => f.files)).toEqual([
      ["designs/p0.page.json", "designs/p5.page.json"],
    ]);
  });

  it("keeps each page's minors as its part gave them", () => {
    const minorsOn = (file: string) =>
      merged?.found.filter(
        (f) => f.finding.severity === "minor" && f.files?.includes(file)
      ).length;
    expect(pages(7).map((p) => minorsOn(p.file))).toEqual([
      3, 3, 3, 3, 3, 3, 3,
    ]);
  });

  it("scores a model on the parts that answered, naming the pages of one that didn't", () => {
    const given = first.map(answerOn);
    const result = partsResult(
      [
        { answers: given, pages: first },
        { failed: TIMED_OUT, pages: second },
      ],
      who
    );
    expect(result?.result).toEqual(reviewerResult(first, given, who).result);
    expect(result?.patch.unreviewed).toBe(
      `Didn't review /p5, /p6: ${TIMED_OUT}`
    );
    expect(merged?.patch.unreviewed).toBeUndefined();
  });

  it("gives no answer when every part failed: the model has no score", () => {
    expect(
      partsResult(
        [
          { failed: TIMED_OUT, pages: first },
          { failed: UNREADABLE, pages: second },
        ],
        who
      )
    ).toBeUndefined();
  });

  const on = (title: string, filesOn?: readonly string[]) => ({
    title,
    ...(filesOn && { pages: filesOn }),
  });
  const findings = [
    on("Mine", ["designs/p1.page.json"]),
    on("Theirs", ["designs/p6.page.json"]),
    on("Shared", ["designs/p4.page.json", "designs/p5.page.json"]),
    on("Stored before"),
    on("On a page the round can't show", ["designs/gone.page.json"]),
  ];

  it("tells a part the findings on its pages, and those on none of the round's", () => {
    expect(
      onPart(findings, files(first), files(pages(7))).map((f) => f.title)
    ).toEqual([
      "Mine",
      "Shared",
      "Stored before",
      "On a page the round can't show",
    ]);
  });

  it("tells a round of one part every finding", () => {
    expect(onPart(findings, files(pages(5)), files(pages(5)))).toEqual(
      findings
    );
  });
});

describe("who reviews", () => {
  const opus = { agentId: "claude-code", model: "opus" };
  const sol = { agentId: "codex", model: "gpt-6.1-sol" };
  const grok = { agentId: "cursor", model: "grok" };
  const models = [opus, sol, grok];

  it("takes the next model in turn for one that didn't answer", () => {
    expect(standInFor(models, opus, new Set(["opus"]))).toEqual(sol);
    expect(standInFor(models, grok, new Set(["cursor:grok", "opus"]))).toEqual(
      sol
    );
    expect(
      standInFor(models, opus, new Set(["opus", "gpt-6.1-sol", "cursor:grok"]))
    ).toBeUndefined();
  });

  it("knows a model refused for the account from the agent's own error", () => {
    for (const refused of [
      // Codex's, as codex-acp says it (UP-222).
      "The 'gpt-6.1-sol' model is not supported when using Codex with a ChatGPT account.",
      "The model `gpt-x` does not exist or you do not have access to it.",
      // Claude Code's, for a model its account doesn't have.
      "There's an issue with the selected model (claude-x). It may not exist or you may not have access to it. Run /model to pick a different model.",
      'API Error: 404 {"type":"error","error":{"type":"not_found_error","message":"model: claude-x"}}',
    ]) {
      expect(refusesModel(refused), refused).toBe(true);
    }
    for (const other of [
      "You've hit your usage limit. Try again in 2 hours.",
      "The model is temporarily unavailable due to high demand. Try again later.",
      "Overloaded",
      "stream disconnected before completion",
    ]) {
      expect(refusesModel(other), other).toBe(false);
    }
  });

  it("is, with none chosen, each agent's first model its account can use", () => {
    const options = (agentId: string, ...values: string[]) => ({
      agentId,
      configOptions: [
        {
          currentValue: values[0] ?? "",
          id: "model",
          name: "Model",
          options: values.map((value) => ({
            name: value.toUpperCase(),
            value,
          })),
          type: "select" as const,
        },
      ],
    });
    const known = [
      options("claude-code", "opus", "sonnet"),
      options("codex", "gpt-6.1-sol", "gpt-6-luna"),
      options("cursor", "grok"),
    ];
    const agents = [{ id: "claude-code" }, { id: "codex" }, { id: "cursor" }];
    expect(strongestOf(agents, known, new Map())).toEqual({
      models: [opus, sol, grok],
      passedOver: [],
    });
    const solRefused = "Codex: The 'gpt-6.1-sol' model is not supported.";
    const grokRefused = "Cursor: The model grok is not available.";
    expect(
      strongestOf(
        agents,
        known,
        new Map([
          [formatReviewModel(sol), { model: sol, reason: solRefused }],
          [formatReviewModel(grok), { model: grok, reason: grokRefused }],
        ])
      )
    ).toEqual({
      // Codex's next model reviews; Cursor has none left and drops out.
      models: [opus, { agentId: "codex", model: "gpt-6-luna" }],
      passedOver: [
        { model: sol, reason: solRefused },
        { model: grok, reason: grokRefused },
      ],
    });
  });

  it("hands a satisfied round to the models that weren't in it, while there are any", () => {
    const approved = {
      best: 0,
      reason: "signed-off",
      stop: true,
      unmet: [],
    } as const;
    const base = {
      approval: "all",
      closing: false,
      found: 2,
      unseen: 2,
      verdict: approved,
    } as const;
    expect(handsToAll(base)).toBe(true);
    expect(handsToAll({ ...base, approval: "one" })).toBe(false);
    expect(handsToAll({ ...base, closing: true })).toBe(false);
    expect(handsToAll({ ...base, unseen: 0 })).toBe(false);
    expect(
      handsToAll({
        ...base,
        verdict: { stop: false, unmet: ["opus hasn't signed off"] },
      })
    ).toBe(false);
  });
});

describe("a second look (ADR 0020)", () => {
  const sent = (
    title: string,
    more: Partial<RoundFinding> = {}
  ): RoundFinding => ({
    category: "content",
    fix: "Fix it.",
    pages: ["designs/home.page.json"],
    problem: "It is wrong.",
    reviewer: "opus",
    severity: "major",
    title,
    where: "the title",
    ...more,
  });
  const check = (page: string, more: Partial<RoundFinding> = {}) =>
    sent("Off the scale", {
      check: "off-system",
      pages: undefined,
      places: [{ fields: "padding 13", node: "c_1", page }],
      reviewer: "check",
      severity: "minor",
      ...more,
    });

  it("checks the reviewers' findings sent, fixed or declined, and the checks' the designer didn't decline", () => {
    const findings = [
      sent("Uneven gap"),
      sent("Loud title", { declined: "the brand is loud" }),
      sent("Tight label", { severity: "minor" }),
      check("designs/about.page.json"),
      check("designs/old.page.json", { declined: "by design" }),
      check("designs/kept.page.json", { carried: true, declined: "by design" }),
    ];
    expect(checkedOnSecondLook(findings).map((f) => f.title)).toEqual([
      "Uneven gap",
      "Loud title",
      "Off the scale",
    ]);
  });

  it("finds every finding declined only when the checks' are too", () => {
    const declined = sent("Uneven gap", { declined: "the grid sets it" });
    expect(
      declinedEverything([declined, sent("Tight label", { severity: "minor" })])
    ).toBe(true);
    expect(
      declinedEverything([declined, check("designs/about.page.json")])
    ).toBe(false);
    expect(
      declinedEverything([
        declined,
        check("designs/about.page.json", { declined: "by design" }),
      ])
    ).toBe(true);
  });

  const HOME = "designs/home.page.json";
  const ABOUT = "designs/about.page.json";
  const PRICING = "designs/pricing.page.json";
  const touched: readonly TouchedNode[] = [
    { how: "changed", id: "t_1", label: "Title", type: "text" },
  ];

  it("is given the pages a finding it checks is on, a check's by its places, one left unchanged named without what was touched", () => {
    expect(
      secondLookPages(
        [
          { file: PRICING, touched },
          { file: HOME, touched },
        ],
        [
          { file: ABOUT, touched },
          { file: HOME, touched },
        ],
        [sent("Uneven gap"), check(ABOUT)]
      )
    ).toEqual([{ file: HOME, touched }, { file: ABOUT }]);
  });

  it("is given the round's pages when a finding says nothing of where it is, or none of its pages can be shown", () => {
    const pages = [{ file: PRICING }];
    expect(
      secondLookPages(pages, [], [sent("Uneven gap", { pages: undefined })])
    ).toEqual(pages);
    expect(secondLookPages(pages, [], [sent("Uneven gap")])).toEqual(pages);
  });

  it("keeps what isn't fixed, a blocker, and a major only when it names a changed element", () => {
    const keep = keptOnSecondLook([{ title: "Uneven gap" }], new Set(["t_1"]));
    const given = (
      title: string,
      severity: "blocker" | "major" | "minor",
      causedBy?: string | null
    ) => ({
      category: "layout" as const,
      causedBy,
      fix: "",
      problem: "",
      rule: "",
      severity,
      title,
      where: "",
    });
    expect(keep(given("uneven gap", "major"))).toBe(true);
    expect(keep(given("No way back", "blocker"))).toBe(true);
    expect(keep(given("Title cut off", "major", "t_1"))).toBe(true);
    expect(keep(given("Title cut off", "major", 'text "Title" (t_1)'))).toBe(
      true
    );
    expect(keep(given("Title cut off", "minor", "t_1"))).toBe(false);
    expect(keep(given("Title cut off", "major"))).toBe(false);
    expect(keep(given("Title cut off", "major", null))).toBe(false);
    expect(keep(given("Title cut off", "major", "t_12"))).toBe(false);
  });
});

describe("the designer's answer", () => {
  const findings = [
    { title: "Uneven gap" },
    { title: "Weak title" },
    { title: "Weak title contrast" },
  ];

  it("declines a finding by its title, with the reason after the dash", () => {
    const declined = declinedOf(
      "Fixed the rest.\n\n- **Declined: Weak title contrast** — the brand asks for it\nDeclined: uneven gap - the grid sets it",
      findings
    );
    expect([...declined.entries()]).toEqual([
      [2, { reason: "the brand asks for it" }],
      [0, { reason: "the grid sets it" }],
    ]);
  });

  it("reads a decline the person kept when asked beside the designer's own (ADR 0020)", () => {
    const declined = declinedOf(
      [
        "Declined: 1 — the grid sets it",
        "- **Declined by the user: Weak title** — they want it quiet",
        "Declined by the person: #3 — the brand asks for it",
      ].join("\n"),
      findings
    );
    expect([...declined.entries()]).toEqual([
      [0, { reason: "the grid sets it" }],
      [1, { decidedBy: "person", reason: "they want it quiet" }],
      [2, { decidedBy: "person", reason: "the brand asks for it" }],
    ]);
  });

  it("keeps a check's decline the designer's, written as the person's or not: it is never asked", () => {
    const declined = declinedOf(
      "Declined by the user: 1 — one strip by design",
      [{ check: "touching-rows", title: "Rows touching" }]
    );
    expect([...declined.entries()]).toEqual([
      [0, { reason: "one strip by design" }],
    ]);
  });

  it("declines a finding by its title shortened with an ellipsis, at its end or inside it", () => {
    const checks = [
      { title: "Hand-set colour color-mix(…) on Plan and 2 more" },
      {
        title:
          "linear-gradient(180deg, $color-scrim, rgba(12, 10, 40, 0.6) 70%) color off the system",
      },
      { title: "Hand-set spacing 13px on Title" },
      { title: "Hand-set spacing 6px on Row 1 and 8 more" },
    ];
    const declined = declinedOf(
      [
        "Declined: Hand-set colour color-mix… — the brand's tint",
        "Declined: linear-gradient(…) color off the system — the hero's scrim",
        // Two titles begin so: it names neither.
        "Declined: Hand-set spacing... — the grid",
      ].join("\n"),
      checks
    );
    expect([...declined.entries()]).toEqual([
      [0, { reason: "the brand's tint" }],
      [1, { reason: "the hero's scrim" }],
    ]);
  });

  it("declines a finding by its number, and ignores a line naming none", () => {
    const declined = declinedOf(
      "Declined: #2 — out of scope\nDeclined: something else — no",
      findings
    );
    expect([...declined.entries()]).toEqual([[1, { reason: "out of scope" }]]);
  });
});

describe("the checks' declines a thread remembers", () => {
  const place = {
    fields: '[["size",15]]',
    node: "c_title",
    page: "designs/home.page.json",
  };
  const check = (
    title: string,
    more: Partial<RoundFinding> = {}
  ): RoundFinding => ({
    category: "typography",
    check: "off-system",
    fix: "Use the design system's text size token.",
    places: [place],
    problem: "off the system",
    reviewer: "check",
    severity: "minor",
    title,
    where: "Title (`size`)",
    ...more,
  });
  const reviewed = (
    id: string,
    findings: readonly RoundFinding[]
  ): ThreadItem => ({
    at: 1,
    findings,
    id,
    kind: "review",
    maxRounds: 6,
    reviewers: [],
    round: 1,
  });

  it("are the checks' findings declined in every round of the thread, each once, as it was declined", () => {
    const declined = check("Hand-set text size 15px on Title", {
      declined: "the brand's",
    });
    const remembered = declinedChecksOf([
      user("u1", "a page"),
      reviewed("r1", [
        declined,
        check("Hand-set weight 550 on Title"),
        {
          ...check("Uneven gap", { declined: "on purpose" }),
          check: undefined,
          reviewer: "m0",
        },
      ]),
      user("u2", "now the footer"),
      // Carried into a later run's round, it is the decline it was.
      reviewed("r2", [{ ...declined, carried: true }]),
      // Stored before a finding kept its places, it names none.
      reviewed("r3", [
        check("Hand-set spacing 13px on Card", {
          declined: "tight",
          places: undefined,
        }),
      ]),
    ]);
    expect(remembered).toEqual([declined]);
  });

  it("are none in a thread of its own", () => {
    expect(declinedChecksOf([user("u1", "a page"), round("r1")])).toEqual([]);
  });
});

describe("a round answered", () => {
  it("counts as fixed only what the designer was sent, less what it declined", () => {
    const answered = {
      at: 0,
      findings: [
        {
          ...finding,
          reviewer: "opus",
          severity: "major" as const,
          title: "A",
        },
        {
          ...finding,
          reviewer: "opus",
          severity: "major" as const,
          title: "B",
        },
        {
          ...finding,
          reviewer: "opus",
          severity: "minor" as const,
          title: "C",
        },
      ],
      id: "r1",
      kind: "review" as const,
      maxRounds: 2,
      reviewers: [],
      round: 1,
    };
    expect(
      answeredRound(answered, new Map([[1, { reason: "the brief" }]])).fixed
    ).toBe(1);
  });

  it("counts as fixed only what the designer was sent, when it is known", () => {
    const roundFinding = (title: string, more: Partial<RoundFinding> = {}) => ({
      category: "spacing" as const,
      fix: "",
      problem: "",
      reviewer: "m0",
      severity: "major" as const,
      title,
      where: "",
      ...more,
    });
    const answered: Extract<ThreadItem, { kind: "review" }> = {
      at: 0,
      findings: [
        roundFinding("Rows touching", {
          check: "touching-rows",
          reviewer: "check",
        }),
        roundFinding("Header too loud"),
      ],
      id: "r1",
      kind: "review",
      maxRounds: 2,
      reviewers: [],
      round: 1,
    };
    expect(answeredRound(answered, new Map(), 1).fixed).toBe(1);
    expect(
      answeredRound(answered, new Map([[0, { reason: "by design" }]]), 1).fixed
    ).toBe(0);
  });

  it("keeps who decided each decline: the person, where they kept it when asked (ADR 0020)", () => {
    const answered: Extract<ThreadItem, { kind: "review" }> = {
      at: 0,
      findings: ["A", "B", "C"].map((title) => ({
        ...finding,
        reviewer: "opus",
        severity: "major" as const,
        title,
      })),
      id: "r1",
      kind: "review",
      maxRounds: 2,
      reviewers: [],
      round: 1,
    };
    const after = answeredRound(
      answered,
      new Map([
        [0, { reason: "the grid sets it" }],
        [1, { decidedBy: "person" as const, reason: "they want it quiet" }],
      ])
    );
    expect(
      after.findings.map((f) => [f.title, f.declined, f.decidedBy])
    ).toEqual([
      ["A", "the grid sets it", undefined],
      ["B", "they want it quiet", "person"],
      ["C", undefined, undefined],
    ]);
    expect(after.fixed).toBe(1);
  });

  it("leaves a decline carried from an earlier round as it was, neither fixed nor declined again", () => {
    const carried: RoundFinding = {
      carried: true,
      category: "spacing",
      check: "off-system",
      declined: "the card's own inset",
      fix: "",
      problem: "",
      reviewer: "check",
      severity: "minor",
      title: "Hand-set spacing 13px on Card",
      where: "",
    };
    const answered: Extract<ThreadItem, { kind: "review" }> = {
      at: 0,
      findings: [carried],
      id: "r1",
      kind: "review",
      maxRounds: 2,
      reviewers: [],
      round: 1,
    };
    // Sent before the server restarted, the round counts what it sends: never a carried one.
    const again = answeredRound(
      answered,
      new Map([[0, { reason: "another reason" }]])
    );
    expect(again.fixed).toBe(0);
    expect(again.findings).toEqual([carried]);
  });
});

describe("what a reviewer is shown", () => {
  it("says an image inlined as data by its type and size, not its bytes", () => {
    const data = `data:image/png;base64,${"A".repeat(4096)}`;
    const shown = withoutDataUrls(JSON.stringify({ src: data, text: "Hi" }));
    expect(shown).not.toContain("AAAA");
    expect(shown).toContain("(a image/png inlined as data, 3 KB)");
    expect(shown).toContain('"text":"Hi"');
  });
});
