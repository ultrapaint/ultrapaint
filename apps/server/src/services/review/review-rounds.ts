/**
 * The review loop's rules (ADR 0020), pure: where a design's review run starts in its transcript
 * and which rounds are its, the request its reviewers keep to (ADR 0020), a reviewer's answer
 * read and scored, who reviews when none were chosen, who stands in for a reviewer that didn't
 * answer, when a round's reviewers hand the page to every review model, why a review ended, and
 * which findings the designer declined.
 * The service (`review-loop.ts`) does the rest.
 */
import {
  type Approval,
  Category,
  type CheckKind,
  type DecidedBy,
  Finding,
  formatReviewModel,
  type ReviewerRound,
  type ReviewModel,
  type Round,
  type Score,
  SignOff,
  type StopReason,
  sectionScore,
  pageScore as toPageScore,
  type Verdict,
  VISUAL_CATEGORIES,
} from "@ultrapaint/contracts/review";
import { parseCommand } from "@ultrapaint/contracts/tasks";
import {
  type AgentOptions,
  answeredInTurn,
  type CheckPlace,
  isModelOption,
  namedChoices,
  type ReviewEnd,
  type RoundFinding,
  type RoundReviewer,
  type ThreadItem,
} from "@ultrapaint/contracts/threads";
import { Effect, Option, Schema } from "effect";
import { ANSWERS_HEADING, answersText } from "../threads/elicitation.ts";
import type { LookedPage } from "./review-scope.ts";

/** One round of a review as the transcript keeps it. */
export type ReviewItem = Extract<ThreadItem, { readonly kind: "review" }>;

/** How long a review model has to answer before the next one in turn takes the round. */
export const REVIEW_TIMEOUT = "5 minutes";

/**
 * The most a review model is shown of the person's prompts, in characters (ADR 0020): a small part
 * of what it reads, one page's document being larger.
 */
export const REQUEST_CAP = 4000;

/** What each of the person's earlier prompts is cut to for a review model; the newest is whole. */
export const EARLIER_PROMPT_CAP = 400;

/** What a review model that didn't answer in time is shown with. */
export const TIMED_OUT = "It didn't answer in 5 minutes.";

/** What a review model whose answer wasn't the asked JSON is shown with. */
export const UNREADABLE = "Its answer couldn't be read.";

/** Whether a file the turn changed is a page of the designs. */
export const isPageFile = (file: string) => file.endsWith(".page.json");

/** A review run in the transcript: from the person's last prompt, with the rounds since. */
export interface ReviewRun {
  /**
   * The round the last prompt carried the findings of, while its designer's turn is the last:
   * the round it answers.
   */
  readonly answering: ReviewItem | undefined;
  /** The request the reviewers keep to (ADR 0020); empty before any prompt. */
  readonly request: readonly RequestPrompt[];
  /** The run's rounds, oldest first. */
  readonly rounds: readonly ReviewItem[];
}

/** What the person said in the request the reviewers keep to (ADR 0020). */
export interface RequestPrompt {
  /**
   * It is their answers to the designer's questions: a prompt sent from a card no agent waited
   * on, which starts with elicitation's `ANSWERS_HEADING`, or a card the designer waited on.
   */
  readonly answers: boolean;
  /** Answers given within the designer's turn, on a card it waited on: not a prompt. */
  readonly inTurn?: true;
  readonly text: string;
}

/**
 * A prompt that starts a brief of its own: a task the editor knows (`/redraw`, `/import-figma`,
 * …), but variations, which take a thing of the same design a few ways (ADR 0020).
 */
const startsBrief = (text: string) => {
  const parsed = parseCommand(text);
  return parsed?._tag === "Request" && parsed.request._tag !== "Variations";
};

/** What the person said in an item, as the request keeps it: none for any other item. */
const saidIn = (item: ThreadItem): RequestPrompt | undefined => {
  if (item.kind === "user") {
    // A round's findings, sent on by the editor, are not the person's.
    return item.review
      ? undefined
      : { answers: item.text.startsWith(ANSWERS_HEADING), text: item.text };
  }
  return item.kind === "question" &&
    item.answers !== null &&
    answeredInTurn(item)
    ? {
        answers: true,
        inTurn: true,
        text: answersText(item.questions, item.answers),
      }
    : undefined;
};

/**
 * The request the reviewers keep to (ADR 0020): what the person said since the thread's brief,
 * oldest first, their prompts and their answers to the designer's questions, the newest prompt
 * what the turn was asked. The brief is the last prompt that is a task the editor knows, else the
 * thread's first, so a thread taken to new work leaves the old brief. Nothing is left out by its
 * words.
 */
export const requestOf = (
  items: readonly ThreadItem[]
): readonly RequestPrompt[] => {
  const said = items.flatMap((i) => {
    const one = saidIn(i);
    return one === undefined ? [] : [one];
  });
  const brief = said.findLastIndex(
    (p) => p.inTurn !== true && startsBrief(p.text)
  );
  const first = said.findIndex((p) => p.inTurn !== true);
  return said.slice(Math.max(0, brief === -1 ? first : brief));
};

/** The request as a review model is shown it, and how many of the oldest it leaves out. */
export interface ShownRequest {
  readonly leftOut: number;
  readonly prompts: readonly RequestPrompt[];
}

/** An earlier prompt as a review model is shown it: its first `EARLIER_PROMPT_CAP` characters. */
const cutEarlier = (text: string) =>
  text.length <= EARLIER_PROMPT_CAP
    ? text
    : `${text.slice(0, EARLIER_PROMPT_CAP)}…`;

/** Where the newest prompt is in a request: the last of what was said that is not in-turn answers. */
export const newestPromptOf = (request: readonly RequestPrompt[]) =>
  request.findLastIndex((p) => p.inTurn !== true);

/**
 * The request as a review model is shown it (ADR 0020): the newest prompt whole, the rest cut to
 * `EARLIER_PROMPT_CAP`, the newest first, until `REQUEST_CAP`; the oldest past it left out.
 */
export const shownRequest = (
  request: readonly RequestPrompt[]
): ShownRequest => {
  const newest = newestPromptOf(request);
  const whole = request[newest]?.text.trim() ?? "";
  const kept = new Map<number, string>([[newest, whole]]);
  let room = REQUEST_CAP - whole.length;
  for (let i = request.length - 1; i >= 0; i -= 1) {
    if (i === newest) {
      continue;
    }
    const text = cutEarlier(request[i]?.text.trim() ?? "");
    if (text.length > room) {
      break;
    }
    room -= text.length;
    kept.set(i, text);
  }
  const prompts = request.flatMap((p, i) => {
    const text = kept.get(i);
    return text === undefined ? [] : [{ ...p, text }];
  });
  return { leftOut: request.length - prompts.length, prompts };
};

/**
 * The run the transcript is in: it starts at the person's last prompt (a user item that carries
 * no findings), and its rounds are the review items after it.
 */
export const runOf = (items: readonly ThreadItem[]): ReviewRun => {
  const start = items.findLastIndex((i) => i.kind === "user" && !i.review);
  const since = start === -1 ? items : items.slice(start + 1);
  const rounds = since.flatMap((i) => (i.kind === "review" ? [i] : []));
  const at = items.findLastIndex((i) => i.kind === "user");
  const last = items[at];
  // Answered once a round came after it.
  const answered =
    last?.kind === "user" &&
    last.review !== undefined &&
    !items.slice(at + 1).some((i) => i.kind === "review")
      ? rounds.find((r) => r.id === last.review)
      : undefined;
  return {
    answering: answered,
    request: requestOf(items),
    rounds,
  };
};

/** The rounds who reviewed in turn so far: a closing round is everyone's, not a turn. */
export const turnsOf = (rounds: readonly ReviewItem[]) =>
  rounds.filter((r) => r.closing !== true).length;

/**
 * A round as contracts' `verdictOf` reads it, from the transcript: each reviewer's overall, or
 * no score. The categories are not kept there; a goal's floors are read from the round just run.
 */
export const roundOf = (item: ReviewItem): Round => ({
  costUsd: 0,
  reviewers: Object.fromEntries(
    item.reviewers.map((r) => [
      r.key,
      {
        score:
          r.score === undefined
            ? { kind: "none", reason: r.reason ?? "no score" }
            : { categories: {}, kind: "scored", overall: r.score },
        signedOff: r.approved === true,
      },
    ])
  ),
});

// ---- a reviewer's answer ----

/**
 * A finding as a model writes it: the rule may be left out when the skill has none, and in a
 * second look `causedBy` is the id of the changed element that brought this one (ADR 0020).
 */
const AnsweredFinding = Schema.Struct({
  ...Finding.fields,
  causedBy: Schema.optional(Schema.NullOr(Schema.String)),
  rule: Schema.String.pipe(Schema.withDecodingDefaultKey(Effect.succeed(""))),
});

type GivenFinding = Finding & Pick<typeof AnsweredFinding.Type, "causedBy">;

/** What a review model says of one page. */
export const PageAnswer = Schema.Struct({
  findings: Schema.Array(AnsweredFinding),
  /** The page's file or URL, as it was named in the prompt. */
  page: Schema.optional(Schema.String),
  /** The categories the page has beyond the ones every screen has. */
  reached: Schema.Array(Category).pipe(
    Schema.withDecodingDefaultKey(Effect.succeed([]))
  ),
  signOff: SignOff,
});
export type PageAnswer = typeof PageAnswer.Type;

/** A review model's whole answer: one per page, or, for a single page, its answer alone. */
const ReviewerAnswer = Schema.Union([
  Schema.Struct({ pages: Schema.Array(PageAnswer) }),
  PageAnswer,
]);
const decodeAnswer = Schema.decodeUnknownOption(
  Schema.fromJsonString(ReviewerAnswer)
);

const FENCED_JSON = /```(?:json)?\s*\n([\s\S]*?)```/g;

/** The answer in what a review model said: its last fenced JSON block, or all of it. */
export const answerOf = (
  said: string
): Option.Option<readonly PageAnswer[]> => {
  const blocks = [...said.matchAll(FENCED_JSON)].map((m) => m[1] ?? "");
  const candidates = [...blocks.reverse(), said.trim()];
  for (const candidate of candidates) {
    const decoded = decodeAnswer(candidate);
    if (Option.isSome(decoded)) {
      const answer = decoded.value;
      return Option.some("pages" in answer ? answer.pages : [answer]);
    }
  }
  return Option.none();
};

/** A page under review: its file and, where it has one, its URL. */
export interface ReviewedPage {
  readonly file: string;
  /** Whether the editor drew it for the review models; unknown, judged as seen. */
  readonly picture?: { readonly kind: "png" | "none" } | undefined;
  readonly route?: string | undefined;
}

/** A page the review models judged from its document alone: the editor drew no picture of it. */
export const isWithoutPicture = (page: ReviewedPage) =>
  page.picture?.kind === "none";

/** The answers given to each page, by name where the model named it, else in order. */
export const answersByPage = (
  pages: readonly ReviewedPage[],
  answers: readonly PageAnswer[]
): readonly (PageAnswer | undefined)[] => {
  const named = (page: ReviewedPage, answer: PageAnswer) =>
    answer.page !== undefined &&
    (answer.page === page.file ||
      answer.page === page.route ||
      page.file.endsWith(answer.page));
  const left = [...answers];
  const byName = pages.map((page) => {
    const i = left.findIndex((a) => named(page, a));
    return i === -1 ? undefined : left.splice(i, 1)[0];
  });
  // A page not named takes the next answer that names no page of the review.
  const unnamed = left.filter((a) => !pages.some((p) => named(p, a)));
  return byName.map((a) => a ?? unnamed.shift());
};

/** Approved: it signed off, or found nothing and said nothing is left. */
export const approves = (answer: PageAnswer) =>
  answer.signOff.done ||
  (answer.findings.length === 0 && answer.signOff.left.trim() === "");

/** A review model's score of the pages and whether it approved every one. */
export const reviewerScore = (
  pages: readonly ReviewedPage[],
  answers: readonly (PageAnswer | undefined)[]
): { readonly approved: boolean; readonly score: Score } => {
  const sections = pages.map((page, i) => {
    const answer = answers[i];
    const score: Score =
      answer === undefined
        ? { kind: "none", reason: "it said nothing of this page" }
        : sectionScore(answer.findings, answer.reached);
    return { name: page.route ?? page.file, score };
  });
  const score = toPageScore(sections);
  return {
    approved:
      answers.length === pages.length &&
      answers.every((a) => a !== undefined && approves(a)),
    score:
      score.kind === "none"
        ? { kind: "none", reason: score.reason }
        : {
            categories: score.categories,
            kind: "scored",
            overall: score.overall,
          },
  };
};

// ---- who reviews ----

/**
 * The review model that takes the round of one that didn't answer: the next in turn after it
 * that isn't in the round already, or none.
 */
export const standInFor = (
  models: readonly ReviewModel[],
  failed: ReviewModel,
  inRound: ReadonlySet<string>
): ReviewModel | undefined => {
  const at = models.findIndex(
    (m) => formatReviewModel(m) === formatReviewModel(failed)
  );
  for (let step = 1; step <= models.length; step += 1) {
    const next = models[(at + step) % models.length];
    if (next !== undefined && !inRound.has(formatReviewModel(next))) {
      return next;
    }
  }
  return undefined;
};

/** An agent's error that says its model can't be used: not supported, not found, no access. */
const MODEL_REFUSED =
  /\bmodel\b[\s\S]{0,120}?(?:not supported|not found|does not exist|doesn't exist|may not exist|not available|unavailable|not have access)|not_found_error[\s\S]{0,80}?\bmodel\b/i;

/** What says a model is only unavailable for now: it is tried again. */
const FOR_NOW = /temporar|try again|high demand|overloaded/i;

/**
 * Whether an agent's error refuses the model for the person's account (UP-222): Codex's "not
 * supported when using Codex with a ChatGPT account", a model not found or not available. A
 * usage limit or a model busy for now is not a refusal: it passes.
 */
export const refusesModel = (error: string) =>
  MODEL_REFUSED.test(error) && !FOR_NOW.test(error);

/** A model the review passes over, its account refused, with the agent's error. */
export interface PassedOver {
  readonly model: ReviewModel;
  readonly reason: string;
}

/**
 * With no review models chosen, the strongest model of each agent that has said what it offers:
 * the first model it names, the most capable first, unless its account refused it this server
 * session (`refused`, each with the agent's error, by model). Then the agent's next model it can use
 * reviews, and its first is passed over; an agent with none left drops out (ADR 0020).
 */
export const strongestOf = (
  agents: readonly { readonly id: string }[],
  known: readonly AgentOptions[],
  refused: ReadonlyMap<string, PassedOver>
): {
  readonly models: readonly ReviewModel[];
  readonly passedOver: readonly PassedOver[];
} => {
  const models: ReviewModel[] = [];
  const passedOver: PassedOver[] = [];
  for (const agent of agents) {
    const option = known
      .find((a) => a.agentId === agent.id)
      ?.configOptions.find(isModelOption);
    const choices = (option ? namedChoices(option) : []).map(
      (c): ReviewModel => ({ agentId: agent.id, model: c.value })
    );
    const usable = choices.find((m) => !refused.has(formatReviewModel(m)));
    if (usable) {
      models.push(usable);
    }
    const [first] = choices;
    const passed = first && refused.get(formatReviewModel(first));
    if (passed) {
      passedOver.push(passed);
    }
  }
  return { models, passedOver };
};

/**
 * Whether a round's own reviewers are satisfied (the goal met or approved, or nothing found)
 * while every review model is to approve and some weren't in the round: then those look at the
 * page as it stands, before the designer is asked anything. A model
 * that just approved it, unchanged, doesn't look again (ADR 0020).
 */
export const handsToAll = (options: {
  readonly approval: Approval;
  readonly closing: boolean;
  readonly found: number;
  /** The review models that weren't in the round: neither looked nor tried to. */
  readonly unseen: number;
  readonly verdict: Verdict;
}) => {
  const { verdict } = options;
  const satisfied = verdict.stop
    ? verdict.reason === "goal" || verdict.reason === "signed-off"
    : options.found === 0;
  return (
    satisfied &&
    !options.closing &&
    options.approval === "all" &&
    options.unseen > 0
  );
};

/**
 * The findings a round sent that a second look checks (ADR 0020): the review models' it sent,
 * fixed or declined, and the checks' it sent that the designer didn't decline, which are measured
 * again. Declined ones of the checks are remembered as declined (ADR 0020), and a check's carried
 * was never this round's to send.
 */
export const checkedOnSecondLook = (
  findings: readonly RoundFinding[]
): readonly RoundFinding[] =>
  findings.filter((f) =>
    f.check === undefined
      ? isSent(f)
      : f.carried !== true && f.declined === undefined
  );

/**
 * Whether the designer declined every finding a round sent it, the checks' included (ADR 0020):
 * with no page changed, a second look would find what the first did.
 */
export const declinedEverything = (findings: readonly RoundFinding[]) =>
  checkedOnSecondLook(findings).every((f) => f.declined !== undefined);

/**
 * The pages a second look is given (ADR 0020): of those the round would look at, and those the last
 * looked at, the pages a finding it checks is on (a review model's by its pages, a check's by its
 * places), each once. A page the turns didn't change is named without what they touched. The
 * round's own, as before, when a finding stored before it kept its pages says nothing of where it
 * is, or when none of those pages is one the round could show (the server restarted meanwhile).
 */
export const secondLookPages = (
  /** What the round would look at: the pages whose tree the turns changed, else the last's. */
  pages: readonly LookedPage[],
  /** What the last round looked at. */
  last: readonly LookedPage[],
  checking: readonly Pick<RoundFinding, "check" | "pages" | "places">[]
): readonly LookedPage[] => {
  const on = checking.map((f) =>
    f.check === undefined ? f.pages : f.places?.map((p) => p.page)
  );
  if (on.some((onPages) => onPages === undefined)) {
    return pages;
  }
  const wanted = new Set(on.flat());
  const files = new Set(pages.map((p) => p.file));
  const checked = [
    ...pages,
    ...last.filter((p) => !files.has(p.file)).map(({ file }) => ({ file })),
  ].filter((p) => wanted.has(p.file));
  return checked.length > 0 ? checked : pages;
};

/** Why the review ended, as the transcript says it. */
const endReasonOf = (reason: StopReason): ReviewEnd =>
  reason === "signed-off" ? "approved" : reason;

// ---- the designer's answer ----

const LIST_MARK = /^[-*>]\s+|^\d+[.)]\s+/;
const EMPHASIS = /[*`_]/g;
// "Declined by the user:" is a decline the person kept when asked (ADR 0020).
const DECLINED =
  /^declined(\s+by\s+(?:the\s+)?(?:user|person))?\s*:?\s*(.*)$/gi;
const LEADING_NUMBER = /^#?(\d+)\b/g;
const LEADING_DASH = /^[\s:—–-]+/;
const ELLIPSIS = /…|\.{3}/;
/** The dash between a declined finding and its reason. */
const REASON_DASH = /\s+[—–-]+\s+/;

/** A line as the designer wrote it, without the markdown around it. */
const bare = (line: string) =>
  line.trim().replace(LIST_MARK, "").replaceAll(EMPHASIS, "").trim();

const normal = (text: string) =>
  text.replaceAll(EMPHASIS, "").trim().toLowerCase();

/**
 * The one title a title shortened with an ellipsis is (`Hand-set colour color-mix…`,
 * `linear-gradient(…) color off the system`): the one that starts with what comes before the
 * first ellipsis and holds each piece after it in order. A shortening two titles fit names none.
 */
const shortenedTitle = (
  rest: string,
  titles: readonly { readonly i: number; readonly title: string }[]
) => {
  const [named = ""] = rest.split(REASON_DASH);
  if (!ELLIPSIS.test(named)) {
    return;
  }
  const [start = "", ...after] = normal(named)
    .split(ELLIPSIS)
    .map((piece) => piece.trim());
  const fits = titles.filter(({ title }) => {
    if (start === "" || !title.startsWith(start)) {
      return false;
    }
    let from = start.length;
    for (const piece of after) {
      const at = title.indexOf(piece, from);
      if (at < 0) {
        return false;
      }
      from = at + piece.length;
    }
    return true;
  });
  const [only] = fits;
  // What is named is the shortened title, as long as it was written.
  return fits.length === 1 && only !== undefined
    ? { i: only.i, title: named }
    : undefined;
};

/** A finding declined: why, and who decided, where it was the person (ADR 0020). */
export interface Decline {
  readonly decidedBy?: DecidedBy;
  readonly reason: string;
}

/**
 * The findings the designer declined, by their index, each with its reason: one line each,
 * `Declined: <number> — <reason>`, or the finding's title for its number, whole or shortened
 * with an ellipsis; `Declined by the user:` for one the person kept when asked (ADR 0020), never
 * a check's, which is not asked. A line naming no finding is left out.
 */
export const declinedOf = (
  said: string,
  findings: readonly Pick<RoundFinding, "check" | "title">[]
): ReadonlyMap<number, Decline> => {
  const titles = findings.map((f, i) => ({ i, title: normal(f.title) }));
  const declined = new Map<number, Decline>();
  for (const line of said.split("\n").map(bare)) {
    const [matched] = line.matchAll(DECLINED);
    if (matched === undefined) {
      continue;
    }
    const rest = (matched[2] ?? "").trim();
    const lower = rest.toLowerCase();
    // The longest title it starts with: one title may begin another.
    const [byTitle] = titles
      .filter((f) => f.title !== "" && lower.startsWith(f.title))
      .sort((a, b) => b.title.length - a.title.length);
    const [number] = rest.matchAll(LEADING_NUMBER);
    const at =
      byTitle ??
      shortenedTitle(rest, titles) ??
      (number === undefined
        ? undefined
        : { i: Number(number[1]) - 1, title: number[0] });
    if (at !== undefined && at.i >= 0 && at.i < findings.length) {
      const reason = rest
        .slice(at.title.length)
        .replace(LEADING_DASH, "")
        .trim();
      declined.set(
        at.i,
        matched[1] === undefined || findings[at.i]?.check !== undefined
          ? { reason }
          : { decidedBy: "person", reason }
      );
    }
  }
  return declined;
};

// ---- a round's bookkeeping ----

/** A finding, with who found it and on which page, as the round keeps it until it is answered. */
export interface Found {
  /** The check that measured it (ADR 0020); none for a reviewer's. */
  readonly check?: CheckKind | undefined;
  /** A review model's: the files of the pages it is on (ADR 0020). */
  readonly files?: readonly string[] | undefined;
  readonly finding: Finding;
  readonly page: string;
  /** A check's: what it is about, so that a decline of it is remembered (ADR 0020). */
  readonly places?: readonly CheckPlace[] | undefined;
  readonly reviewer: string;
  /** A review model's: whether every page it is on was judged without its picture (UP-221). */
  readonly withoutPicture?: boolean | undefined;
}

const SEVERITY_RANK: Readonly<Record<Finding["severity"], number>> = {
  blocker: 0,
  major: 1,
  minor: 2,
  nit: 3,
};

/** A page's short name in a merged finding's `where`: `share-copied`, not its whole file. */
export const shortPage = (page: string) =>
  page.split("/").at(-1)?.replace(PAGE_SUFFIX_RE, "") ?? page;
const PAGE_SUFFIX_RE = /\.page\.json$/;

/**
 * A finding on a page judged without its picture (UP-221): one on how the page looks
 * (`VISUAL_CATEGORIES`) is a guess from its document, and counts as minor at most, so it stays in
 * the round and is never sent. One the document shows for certain keeps its severity.
 */
export const withoutPictureFinding = (finding: Finding): Finding =>
  VISUAL_CATEGORIES.includes(finding.category) &&
  SEVERITY_RANK[finding.severity] < SEVERITY_RANK.minor
    ? { ...finding, severity: "minor" }
    : finding;

/**
 * A review model's findings with each problem once: the same title in the same category on
 * several pages (the states of one screen) is one finding, at its most severe, naming the pages.
 * The designer fixes it once; the transcript counts it once.
 */
export const mergeFound = (
  found: readonly Found[],
  /** How a page is named in the merged `where`: its short name unless told otherwise. */
  pageName: (page: string) => string = shortPage
): readonly Found[] => {
  const groups = new Map<string, Found[]>();
  for (const f of found) {
    const key = `${f.reviewer}|${f.finding.category}|${f.finding.title.trim().toLowerCase()}`;
    groups.set(key, [...(groups.get(key) ?? []), f]);
  }
  return [...groups.values()].map((group) => {
    const [first] = group;
    if (first === undefined || group.length === 1) {
      return first as Found;
    }
    const worst = group.reduce((a, b) =>
      SEVERITY_RANK[b.finding.severity] < SEVERITY_RANK[a.finding.severity]
        ? b
        : a
    );
    const pages = [...new Set(group.map((f) => f.page))];
    const places = group.flatMap((f) => f.places ?? []);
    const files = [...new Set(group.flatMap((f) => f.files ?? []))];
    return {
      ...worst,
      ...(files.length > 0 && { files }),
      ...(places.length > 0 && { places }),
      ...(worst.withoutPicture !== undefined && {
        withoutPicture: group.every((f) => f.withoutPicture === true),
      }),
      finding: {
        ...worst.finding,
        where: `${worst.finding.where}, on ${pages.length} pages (${pages.map(pageName).join(", ")})`,
      },
    };
  });
};

/** A finding as the transcript shows it. */
export const toRoundFinding = (f: Found): RoundFinding => ({
  category: f.finding.category,
  ...(f.check !== undefined && { check: f.check }),
  fix: f.finding.fix,
  ...(f.files !== undefined && { pages: [...f.files] }),
  ...(f.places !== undefined && { places: [...f.places] }),
  problem: f.finding.problem,
  reviewer: f.reviewer,
  severity: f.finding.severity,
  title: f.finding.title,
  where: f.finding.where,
});

/** What a review model's answer gives the round: its score, its findings, what it still wants. */
export interface ReviewerResult {
  readonly found: readonly Found[];
  /** What it still wants before it approves, page by page, as the designer is told it. */
  readonly left: readonly string[];
  /** Its entry in the round, answered. */
  readonly patch: Partial<RoundReviewer>;
  readonly result: ReviewerRound;
}

/**
 * The findings the designer is sent (ADR 0020, the lighter review): blockers and majors, and the
 * checks' (ADR 0020), which are minor. A reviewer's minor ones and nits stay in the round for the
 * person to see; demanding them makes the designer churn without leaving fewer problems.
 */
export const isSent = (finding: {
  readonly check?: CheckKind | undefined;
  readonly severity: Finding["severity"];
}) =>
  finding.check !== undefined ||
  finding.severity === "blocker" ||
  finding.severity === "major";

/** A round's findings, those sent first and the worst first, so the prompt numbers them as the round lists them. */
export const bySeverity = <T extends { readonly finding: Finding }>(
  found: readonly T[]
): readonly T[] =>
  [...found].sort(
    (a, b) =>
      SEVERITY_RANK[a.finding.severity] - SEVERITY_RANK[b.finding.severity]
  );

/**
 * A round's findings as it lists them and the designer's prompt numbers them: the reviewers' it
 * sends, the worst first; then the checks' (ADR 0020); then the reviewers' it keeps. A round that
 * sends none of the reviewers' (`sending` false) lists the checks' first: they are all it sends.
 */
export const listedInRound = (
  found: readonly Found[],
  checks: readonly Found[],
  sending: boolean
): readonly Found[] => {
  const sorted = bySeverity(found);
  return sending
    ? [
        ...sorted.filter((f) => isSent(f.finding)),
        ...checks,
        ...sorted.filter((f) => !isSent(f.finding)),
      ]
    : [...checks, ...sorted];
};

/**
 * The checks' findings the designer declined in the thread, in any of its rounds, as they were
 * declined (ADR 0020): what the checks measure again in the places one names, while each reads
 * the same, is not sent again. A decline carried into a later round is the one it was, and a
 * finding stored without its places names none.
 */
export const declinedChecksOf = (
  items: readonly ThreadItem[]
): readonly RoundFinding[] =>
  items.flatMap((i) =>
    i.kind === "review"
      ? i.findings.filter(
          (f) =>
            f.check !== undefined &&
            f.declined !== undefined &&
            f.carried !== true &&
            (f.places ?? []).length > 0
        )
      : []
  );

/** How many of the fixes asked for before a round is told, the newest. */
export const FIXED_BEFORE_CAP = 10;

/**
 * The fixes asked for before on `pages` (ADR 0020): the review models' findings the designer was
 * sent in the thread's rounds and didn't decline, newest round first, at most `FIXED_BEFORE_CAP`.
 * A round lists the reviewers' it sends before the checks' (`listedInRound`), so one after a
 * check's was not sent. The round a second look checks (`checking`) is left out: its findings are
 * what the look checks. A finding stored before it kept its pages is on none.
 */
export const fixedBeforeOf = (
  items: readonly ThreadItem[],
  pages: readonly string[],
  checking?: string
): readonly RoundFinding[] => {
  const wanted = new Set(pages);
  const answeredRounds = items.flatMap((i) =>
    i.kind === "review" && i.fixed !== undefined && i.id !== checking ? [i] : []
  );
  return answeredRounds
    .reverse()
    .flatMap((r) => {
      const firstCheck = r.findings.findIndex((f) => f.check !== undefined);
      return r.findings.filter(
        (f, i) =>
          (firstCheck === -1 || i < firstCheck) &&
          f.check === undefined &&
          isSent(f) &&
          f.declined === undefined &&
          (f.pages ?? []).some((p) => wanted.has(p))
      );
    })
    .slice(0, FIXED_BEFORE_CAP);
};

/**
 * In a round that looks again (the second), what a model may give: a finding it was sent before
 * and finds not fixed, by its title, a new blocker, or a new major a fix caused, naming an element
 * the designer changed (`causedBy`). Everything else new was there before, or is less, and is let
 * go.
 */
export const keptOnSecondLook = (
  open: readonly Pick<RoundFinding, "title">[],
  /** The ids of the elements the designer's answer changed; none in a closing round. */
  changed: ReadonlySet<string>
) => {
  const sent = new Set(open.map((o) => normal(o.title)));
  // Named as the model was told it, `text "Title" (t_1)`, or by its id alone.
  const causedByFix = (finding: GivenFinding) =>
    (finding.causedBy ?? "").split(NOT_ID_RE).some((id) => changed.has(id));
  return (finding: GivenFinding): boolean =>
    finding.severity === "blocker" ||
    sent.has(normal(finding.title)) ||
    (finding.severity === "major" && causedByFix(finding));
};
const NOT_ID_RE = /[^\w-]+/;

/** A review model's answer, for the round: `name` is how the designer is told who said what. */
export const reviewerResult = (
  pages: readonly ReviewedPage[],
  given: readonly PageAnswer[],
  who: { readonly key: string; readonly name: string },
  /** What of its findings counts; all of them when absent. */
  keep: (finding: GivenFinding) => boolean = () => true
): ReviewerResult => {
  const answered = given.map((a) => ({
    ...a,
    findings: a.findings.filter(keep),
  }));
  // Scored on what it could see: how a page it had no picture of looks counts as minor at most.
  const answers = answersByPage(pages, answered).map((a, i) => {
    const page = pages[i];
    return a === undefined || page === undefined || !isWithoutPicture(page)
      ? a
      : { ...a, findings: a.findings.map(withoutPictureFinding) };
  });
  const { approved, score } = reviewerScore(pages, answers);
  const found: Found[] = [];
  const left: string[] = [];
  pages.forEach((view, i) => {
    const answer = answers[i];
    const page = view.route ?? view.file;
    if (answer === undefined) {
      left.push(`${who.name} said nothing of ${view.route ?? view.file}.`);
      return;
    }
    const withoutPicture = isWithoutPicture(view);
    for (const finding of answer.findings) {
      found.push({
        files: [view.file],
        finding,
        page,
        reviewer: who.key,
        withoutPicture,
      });
    }
    if (!approves(answer)) {
      left.push(
        `${who.name}: ${answer.signOff.left.trim() || "it hasn't approved it yet."}`
      );
    }
  });
  const merged = bySeverity(mergeFound(found));
  // Nothing to send is approval: what is left is minor, and the designer isn't asked for it.
  const satisfied = approved || !merged.some((f) => isSent(f.finding));
  return {
    found: merged,
    left: satisfied ? [] : left,
    patch: {
      approved: satisfied,
      findings: merged.length,
      status: "done",
      ...(score.kind === "scored"
        ? { score: score.overall }
        : { reason: score.reason }),
    },
    result: { score, signedOff: satisfied },
  };
};

// ---- a review in parts ----

/**
 * The most pages a review model is given in one prompt (UP-249): the size under which no review
 * timed out in the logs. A round of more is given in parts, each its own session and time limit.
 */
const PART_PAGES = 5;

/**
 * The parts a round's pages are given in (UP-249): in the round's order, which keeps a screen's
 * states mostly side by side, at most `PART_PAGES` each; five or fewer are one part, as before.
 */
export const partsOf = <T>(pages: readonly T[]): readonly (readonly T[])[] => {
  const parts: (readonly T[])[] = [];
  for (let at = 0; at < pages.length; at += PART_PAGES) {
    parts.push(pages.slice(at, at + PART_PAGES));
  }
  return parts;
};

/** A part a review model answered (UP-249): its pages and its answers. */
interface AnsweredPart {
  readonly answers: readonly PageAnswer[];
  readonly pages: readonly ReviewedPage[];
}

/** A part a review model gave no answer to (UP-249): its pages, and why, as its error is said. */
interface FailedPart {
  readonly failed: string;
  readonly pages: readonly ReviewedPage[];
}

/** A part a review model was given (UP-249): its pages, and its answer or why it gave none. */
export type PartAnswer = AnsweredPart | FailedPart;

/** What a model's line says of the parts it gave no answer to: their pages, and why. */
const unreviewedOf = (failed: readonly FailedPart[]) => {
  const byWhy = new Map<string, string[]>();
  for (const part of failed) {
    byWhy.set(part.failed, [
      ...(byWhy.get(part.failed) ?? []),
      ...part.pages.map((p) => p.route ?? p.file),
    ]);
  }
  return [...byWhy]
    .map(([why, pages]) => `Didn't review ${pages.join(", ")}: ${why}`)
    .join(" ");
};

/**
 * A review model's parts merged as its one answer for the round (UP-249): its score from the parts
 * that answered, a part that failed leaving its pages out as a page it said nothing of is, and its
 * line naming them (`unreviewed`); a problem two parts share is one finding (`mergeFound`). Each
 * part's answers are matched to its own pages. None when every part failed: no score.
 */
export const partsResult = (
  parts: readonly PartAnswer[],
  who: { readonly key: string; readonly name: string },
  /** What of its findings counts; all of them when absent. */
  keep?: (finding: GivenFinding) => boolean
): ReviewerResult | undefined => {
  const answered: AnsweredPart[] = [];
  const failed: FailedPart[] = [];
  for (const part of parts) {
    if ("answers" in part) {
      answered.push(part);
    } else {
      failed.push(part);
    }
  }
  if (answered.length === 0) {
    return undefined;
  }
  const given = answered.flatMap((part) =>
    answersByPage(part.pages, part.answers).flatMap((a, i) => {
      const page = part.pages[i];
      return a === undefined || page === undefined
        ? []
        : [{ ...a, page: page.file }];
    })
  );
  const result = reviewerResult(
    answered.flatMap((p) => p.pages),
    given,
    who,
    keep
  );
  return failed.length === 0
    ? result
    : {
        ...result,
        patch: { ...result.patch, unreviewed: unreviewedOf(failed) },
      };
};

/**
 * Of a second look's findings, or the fixes asked for before, those a part is told (UP-249): the
 * ones on its pages, and those on none of the round's, which could be on any: one stored before
 * it kept its pages, or on a page the round can't show (the server restarted, the page deleted).
 * A round of one part is told all of them, as before.
 */
export const onPart = <T extends Pick<RoundFinding, "pages">>(
  findings: readonly T[],
  part: readonly string[],
  round: readonly string[]
): readonly T[] =>
  findings.filter(
    (f) =>
      f.pages === undefined ||
      f.pages.some((p) => part.includes(p)) ||
      !f.pages.some((p) => round.includes(p))
  );

/**
 * The round with the designer's answer: what it declined, why and who decided, and how many it
 * fixed.
 */
export const answeredRound = (
  item: ReviewItem,
  declined: ReadonlyMap<number, Decline>,
  /**
   * How many findings the designer was sent, the first of the round's list; unknown (a round
   * sent before the server restarted), those a round sends: blockers, majors, the checks'.
   */
  asked?: number
): ReviewItem => {
  // A decline carried from an earlier round is not this round's to answer (ADR 0020).
  const wasSent = (f: RoundFinding, i: number) =>
    f.carried !== true && (asked === undefined ? isSent(f) : i < asked);
  return {
    ...item,
    findings: item.findings.map((f, i) => {
      const decline = declined.get(i);
      return decline === undefined || f.carried === true
        ? f
        : {
            ...f,
            declined: decline.reason,
            ...(decline.decidedBy && { decidedBy: decline.decidedBy }),
          };
    }),
    // What the designer was sent (ADR 0020), less what it declined.
    fixed: item.findings.filter((f, i) => wasSent(f, i) && !declined.has(i))
      .length,
  };
};

/** The round ended, the reviewers still looking stopped with it; one that ended stays as it is. */
export const endedRound = (
  item: ReviewItem,
  end: NonNullable<ReviewItem["end"]>,
  stopped: string
): ReviewItem =>
  item.end === undefined
    ? {
        ...item,
        end,
        reviewers: item.reviewers.map((r) =>
          r.status === "looking"
            ? { ...r, reason: stopped, status: "no-score" }
            : r
        ),
      }
    : item;

/** How a round that ends the review ends: why, the round kept and who was short. */
export const roundEndOf = (verdict: Verdict): NonNullable<ReviewItem["end"]> =>
  verdict.stop
    ? {
        best: verdict.best + 1,
        reason: endReasonOf(verdict.reason),
        unmet: [...verdict.unmet],
      }
    : { reason: "no-scores", unmet: [...verdict.unmet] };

/** What the designer said in the turn after the transcript's last prompt. */
export const saidSinceLastPrompt = (items: readonly ThreadItem[]) => {
  const prompt = items.findLastIndex((i) => i.kind === "user");
  return items
    .slice(prompt + 1)
    .flatMap((i) => (i.kind === "agent" ? [i.text] : []))
    .join("\n");
};
