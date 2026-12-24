/**
 * The design chat's review loop (ADR 0020): when a design turn that changed pages
 * ends, the round's review models look at them, each in a fresh session that can only look
 * (`reviewer.ts`), a round of more than five pages in parts, a session each (UP-249); each
 * answers with findings and whether it approves, which contracts' `review` scores; and unless the review ends there, the findings go to the designer as its next prompt,
 * marked as the review's, and the next round looks at what that turn changed. The checks'
 * findings (ADR 0020), measured on the pages the reviewers are shown, go to the designer with the
 * round's outcome, never to the reviewers, and never hold back approval.
 *
 * A review **run** starts at the person's last prompt, and its rounds are the `review` items after
 * it, each written when the round starts and updated as its reviewers answer. The pages a turn
 * changed wait here, by thread, for the next round, which looks at those whose tree changed, told
 * the nodes the turns touched and the fixes asked for before (ADR 0020). A review spends only on
 * what can reach the designer (ADR 0020): a designer that declined every finding and changed no page
 * ends the run, a second look is given only the pages with a finding it checks, a model never
 * looks again at pages it just approved unchanged, and each run's sessions are logged as it ends.
 * The thread session decides when a round runs (`due`, then `run`), shows the thread as reviewing
 * meanwhile, and sends the findings.
 */
import type { ContentBlock } from "@ultrapaint/acp/acp-agent";
import {
  formatReviewModel,
  type LoggedFinding,
  MAX_ROUNDS,
  type ReviewerRound,
  type ReviewModel,
  type ReviewSettings,
  type Round,
  reviewersOfRound,
  reviewSettingsOf,
  verdictOf,
} from "@ultrapaint/contracts/review";
import { parseCommand } from "@ultrapaint/contracts/tasks";
import {
  isModelOption,
  isReviewed,
  type ReviewEnd,
  type RoundFinding,
  type RoundReviewer,
  type ThreadItem,
  waitsForAnswers,
} from "@ultrapaint/contracts/threads";
import {
  Clock,
  Context,
  DateTime,
  Effect,
  Layer,
  Option,
  Path,
  Result,
} from "effect";
import { AppLog } from "../../app-log.ts";
import { ServerConfig } from "../../config.ts";
import { makeId } from "../../ids.ts";
import { OpenProject } from "../../project.ts";
import { DesignSkill } from "../design-skill.ts";
import { ProfileService } from "../profile.ts";
import { ProjectPaths } from "../project-paths.ts";
import { toldDesignSkillIn } from "../skills.ts";
import { AgentConfigs } from "../threads/agent-configs.ts";
import { agentWays } from "../threads/agent-ways.ts";
import { ProjectBriefing } from "../threads/briefing.ts";
import { ChatPreferences } from "../threads/chat-preferences.ts";
import { ThreadStore } from "../threads/thread-store.ts";
import { type Checked, checksOf } from "./check-findings.ts";
import { makeFindingsLog } from "./findings-log.ts";
import { makePageViews } from "./page-views.ts";
import {
  findingsPrompt,
  type PageView,
  reviewerPrompt,
  reviewerRulesOf,
  type SecondLook,
} from "./review-prompts.ts";
import {
  answeredRound,
  bySeverity,
  checkedOnSecondLook,
  type Decline,
  declinedChecksOf,
  declinedEverything,
  declinedOf,
  endedRound,
  type Found,
  fixedBeforeOf,
  handsToAll,
  isPageFile,
  isSent,
  keptOnSecondLook,
  listedInRound,
  onPart,
  type PartAnswer,
  type PassedOver,
  partsOf,
  partsResult,
  REVIEW_TIMEOUT,
  type RequestPrompt,
  type ReviewItem,
  roundEndOf,
  roundOf,
  runOf,
  saidSinceLastPrompt,
  secondLookPages,
  standInFor,
  strongestOf,
  TIMED_OUT,
  toRoundFinding,
  turnsOf,
} from "./review-rounds.ts";
import { type LookedPage, makeRoundScope } from "./review-scope.ts";
import { makeReviewer, ReviewerFailure } from "./reviewer.ts";
import { makeTurnBefores } from "./turn-befores.ts";

/** A round the thread's review is due: the pages it looks at, and where the run stands. */
export interface DueRound {
  /**
   * The reviewers' findings the last round sent the designer and it declined, each with its
   * reason: a second look is told them (UP-224). Empty on a first look.
   */
  readonly declined: readonly RoundFinding[];
  /**
   * The checks' findings the designer declined in the thread (ADR 0020): what they name, as it
   * read then, is not sent again.
   */
  readonly declinedChecks: readonly RoundFinding[];
  /**
   * The fixes asked for before on its pages, newest first (ADR 0020): its review models are told
   * not to ask to undo one.
   */
  readonly fixedBefore: readonly RoundFinding[];
  /** The round's number, from 1. */
  readonly number: number;
  /**
   * The findings the last round sent the designer and it didn't decline: what a second look
   * checks (ADR 0020). Empty on a first look.
   */
  readonly open: readonly RoundFinding[];
  /**
   * The pages it looks at, repository-relative: those whose tree the turns it covers changed
   * (ADR 0020).
   */
  readonly pages: readonly LookedPage[];
  /** The run's rounds so far, as the verdict reads them. */
  readonly previous: readonly Round[];
  /** What the person asked, their prompts since the brief, which the reviewers keep to (ADR 0020). */
  readonly request: readonly RequestPrompt[];
  readonly settings: ReviewSettings;
  /**
   * When the thread's last round started (0 before any): the turns that ended after it are the
   * ones this round covers, and the checks read what they changed (ADR 0020).
   */
  readonly since: number;
  /** How many rounds were reviewed in turn so far: who reviews this one. */
  readonly turns: number;
}

/** A round's findings for the designer, and the round's item, which its prompt names. */
export interface ToDesigner {
  readonly review: string;
  readonly text: string;
}

/**
 * How a round ends (ADR 0020): with nothing to send, approved, or as its verdict says; at a cap
 * with blockers or majors left, they are sent once more and the review ends there; else they go.
 */
const outcomeOf = (
  sent: number,
  verdict: ReturnType<typeof verdictOf>
): { readonly end?: ReviewItem["end"]; readonly send: boolean } => {
  if (!verdict.stop) {
    return sent === 0
      ? { end: { reason: "approved", unmet: [] }, send: false }
      : { send: true };
  }
  const capped =
    verdict.reason === "max-rounds" ||
    verdict.reason === "plateau" ||
    verdict.reason === "budget";
  return { end: roundEndOf(verdict), send: capped && sent > 0 };
};

/** When the thread's last round started; 0 before any. */
const lastRoundAt = (items: readonly ThreadItem[]) =>
  items.findLast((i) => i.kind === "review")?.at ?? 0;

/**
 * The checks' findings a round that ends as `end` lists, and the declines they carried: none
 * when no model could score the design, which sends nothing, the checks' findings included.
 */
const checkedAtEnd = (checked: Checked, end: ReviewItem["end"]): Checked =>
  end?.reason === "no-scores" ? { carried: [], found: [] } : checked;

/** What the review shows when nobody can review. */
const NOBODY =
  "No review model can be reached: sign in to an agent, or choose the review models in Settings › Agents › Review.";

/** What a reviewer still looking is shown with when the review is stopped. */
export const STOPPED = "The review was stopped.";

/**
 * A round's findings, the project's name and the round's number, as the log keeps them, and the
 * thread whose designer answers them.
 */
interface Logged {
  readonly found: readonly Found[];
  readonly project: string;
  readonly round: number;
  readonly threadId: string;
}

/**
 * Whether the thread's last prompt asked for variations: a turn the review never looks at
 * (ADR 0021), its takes being the person's to choose.
 */
const askedForVariations = (items: readonly ThreadItem[]) => {
  const asked = items.findLast((i) => i.kind === "user");
  const parsed = asked?.kind === "user" ? parseCommand(asked.text) : null;
  return parsed?._tag === "Request" && parsed.request._tag === "Variations";
};

/**
 * Whether the round waits past this turn's end for the next one's, the pages kept: after a turn
 * of variations, and while a question of the turn waits for the answers, which come first, so
 * that the round after the turn they begin looks at what they decided (ADR 0020).
 */
const waitsPastTurn = (items: readonly ThreadItem[]) =>
  askedForVariations(items) || waitsForAnswers(items);

/**
 * A part of a round's pages a review model is given in a session of its own (UP-249): its pages,
 * its prompt, and how many characters of text the prompt has, which its session spends.
 */
interface Part {
  readonly characters: number;
  readonly pages: readonly PageView[];
  readonly prompt: readonly ContentBlock[];
}

/** A round under way: its item, who is in it, and what its reviewers gave so far. */
interface RoundState {
  /**
   * On a second look, the ids of the elements the designer's answer changed, one of which a new
   * major has to name (ADR 0020); empty on a first and in a closing round, which no fix precedes.
   */
  readonly changed: ReadonlySet<string>;
  readonly found: Found[];
  readonly id: string;
  /**
   * The models in it, by key: those that looked or tried to, stand-ins included, and in a closing
   * round the look's before it too, so that none of them stands in (ADR 0020).
   */
  readonly inRound: Set<string>;
  readonly left: string[];
  /**
   * On a second look, the findings it checks (ADR 0020), what it may give back besides blockers;
   * absent on a first. A declined one comes back only as a blocker (UP-224).
   */
  readonly open: readonly RoundFinding[] | undefined;
  /** What each of its review models is given: its pages in parts, one after another (UP-249). */
  readonly parts: readonly Part[];
  readonly scores: Record<string, ReviewerRound>;
}

/** What a review run spent so far (ADR 0020): its reviewer sessions and their prompts' characters. */
interface Spent {
  readonly characters: number;
  readonly sessions: number;
}

const NOTHING_SPENT: Spent = { characters: 0, sessions: 0 };

/** The characters of text a prompt has; its pictures are none. */
const charactersOf = (prompt: readonly ContentBlock[]) =>
  prompt.reduce(
    (n, block) => n + (block.type === "text" ? block.text.length : 0),
    0
  );

/** What every round of one review shares. */
interface Review {
  /**
   * The checks' findings on its pages (ADR 0020), sent with the round's outcome, and the
   * declines carried, which held back what the checks measured again (ADR 0020): listed in the
   * round after the rest, never sent or logged again.
   */
  readonly checked: Checked;
  /** Whether the person chose its models: a model of theirs is never passed over (UP-222). */
  readonly chosen: boolean;
  /** The round under way, which a stop ends. */
  current: string | null;
  /** The fixes asked for before on its pages, which every round's prompt names (ADR 0020). */
  readonly fixedBefore: readonly RoundFinding[];
  readonly maxRounds: number;
  /** Who reviews; with none chosen, a model refused in a round gives way to its agent's next. */
  models: readonly ReviewModel[];
  /** With none chosen, the strongest models refused for the account, said in every round. */
  passedOver: readonly PassedOver[];
  /** What the product chose, as its review models are told it, read once a review (ADR 0020). */
  readonly productChoices: string;
  readonly projectName: string;
  /** The question tool as the designer knows it, which its findings name (ADR 0020). */
  readonly questionTool: string;
  /** What the person asked, which every round's prompt keeps to (ADR 0020). */
  readonly request: readonly RequestPrompt[];
  readonly root: string;
  readonly settings: ReviewSettings;
  readonly threadId: string;
  readonly views: readonly PageView[];
}

export class ReviewLoop extends Context.Service<
  ReviewLoop,
  {
    /**
     * The round due now for the thread, its pages taken from those waiting; null when its design
     * isn't to be reviewed now: an implement thread, review off, no page changed, the run over,
     * or a question of the turn waiting for the answers (ADR 0020), its pages kept for the next.
     */
    readonly due: (threadId: string) => Effect.Effect<DueRound | null>;
    /**
     * Whether the thread's turns are reviewed, as `due` decides it: a design thread whose review,
     * its own over the project's, is on. What its agent is told to expect (its briefing).
     */
    readonly enabled: (threadId: string) => Effect.Effect<boolean>;
    /**
     * The thread was deleted: none of its pages waits for a round, and findings its designer had
     * not answered are logged as unanswered.
     */
    readonly forget: (threadId: string) => Effect.Effect<void>;
    /**
     * Runs the round, and when its reviewers are satisfied while every review model is to
     * approve, the closing round of those that weren't in it (ADR 0020): the findings for the
     * designer, or null when the review ended. Interrupted, the round under way ends "stopped".
     */
    readonly run: (
      threadId: string,
      due: DueRound,
      /** Whether the designer has the editor's tools: its findings name its question tool. */
      options: { readonly tools: boolean }
    ) => Effect.Effect<ToDesigner | null>;
    /**
     * The agent was signed in, with another account maybe: the models its account refused are
     * tried again from the next round (UP-222).
     */
    readonly signedIn: (agentId: string) => Effect.Effect<void>;
    /**
     * A turn of the thread ended: the pages it changed wait for the next round, and when it
     * answered a round's findings, the round says what was fixed and declined.
     */
    readonly turnEnded: (
      threadId: string,
      options: { readonly cancelled: boolean }
    ) => Effect.Effect<void>;
  }
>()("ultrapaint/server/ReviewLoop") {
  static readonly layer = Layer.effect(
    ReviewLoop,
    Effect.gen(function* () {
      const store = yield* ThreadStore;
      const agents = yield* AgentConfigs;
      const preferences = yield* ChatPreferences;
      const project = yield* OpenProject;
      const log = yield* AppLog;
      const { version } = yield* ServerConfig;
      const path = yield* Path.Path;
      const lookWith = yield* makeReviewer();
      const viewsOf = yield* makePageViews();
      const beforesOf = yield* makeTurnBefores();
      const scopeOf = yield* makeRoundScope();
      const findingsLog = yield* makeFindingsLog();
      const profile = yield* ProfileService;
      const briefing = yield* ProjectBriefing;
      const shipped = yield* DesignSkill;
      /**
       * The skill's rules as a round's reviewers are told them: the design skill the project's
       * agents are told now (ADR 0022), the tool's own when no project is open.
       */
      const rulesNow = Effect.map(toldDesignSkillIn(project), (told) =>
        reviewerRulesOf(told?.skill ?? shipped)
      );
      const newItemId = makeId("item");

      /** The pages each thread's turns changed since its last round. */
      const pending = new Map<string, Set<string>>();
      /**
       * The pages each thread's last round looked at, with the nodes it judged: the next looks
       * again at them if none changed.
       */
      const lastPages = new Map<string, readonly LookedPage[]>();
      /** A round's findings waiting for the designer's answer, for the log, by the round's item. */
      const unanswered = new Map<string, Logged>();
      /** How many of a round's findings the designer was sent, the first of its list, by item. */
      const askedOf = new Map<string, number>();
      /** What each thread's review run spent so far, logged as it ends (ADR 0020). */
      const spent = new Map<string, Spent>();
      /**
       * The models the person's account refused this server session, with the agent's error, by
       * model (UP-222): with none chosen, they are passed over until the server restarts or the
       * agent is signed in again (`signedIn`).
       */
      const refused = new Map<string, PassedOver>();

      const currentPaths = project
        .use(ProjectPaths)
        .pipe(Effect.option, Effect.map(Option.getOrNull));

      const patchRound = (
        threadId: string,
        itemId: string,
        patch: (item: ReviewItem) => ReviewItem
      ) =>
        store.patchItem(threadId, itemId, (item) =>
          item.kind === "review" ? patch(item) : item
        );

      /**
       * The thread's review run ended as `reason`: what it spent is logged, so that what a review
       * costs is measured rather than assumed (ADR 0020).
       */
      const settle = Effect.fnUntraced(function* (
        threadId: string,
        reason: ReviewEnd
      ) {
        const run = spent.get(threadId) ?? NOTHING_SPENT;
        spent.delete(threadId);
        yield* log.log(
          "agent",
          "info",
          `a review of ${threadId} ended ${reason}: ${run.sessions} reviewer ${run.sessions === 1 ? "session" : "sessions"}, ${run.characters} prompt characters`
        );
      });

      /** The pages wait for the next round. */
      const wait = (threadId: string, pages: readonly string[]) =>
        Effect.sync(() => {
          const waiting = pending.get(threadId) ?? new Set<string>();
          for (const page of pages) {
            waiting.add(page);
          }
          pending.set(threadId, waiting);
        });

      /** Findings as the log keeps them, with what the designer did with each. */
      const logFindings = Effect.fnUntraced(function* (
        entry: Logged,
        did: (index: number) => LoggedFinding["designer"]
      ) {
        const at = DateTime.formatIso(
          DateTime.makeUnsafe(yield* Clock.currentTimeMillis)
        );
        yield* findingsLog.append(
          entry.project,
          entry.found.map((f, i) => ({
            ...f.finding,
            agreedBy: [],
            at,
            ...(f.check !== undefined && { check: f.check }),
            designer: did(i),
            page: f.page,
            project: entry.project,
            reviewer: f.reviewer,
            round: entry.round,
            section: f.page,
            skill: version,
            ...(f.withoutPicture !== undefined && {
              withoutPicture: f.withoutPicture,
            }),
          }))
        );
      });

      /**
       * The thread's findings that no turn answers any more are logged as unanswered: those of
       * every round but `answering`.
       */
      const giveUp = Effect.fnUntraced(function* (
        threadId: string,
        answering?: string
      ) {
        for (const [id, waiting] of [...unanswered]) {
          if (waiting.threadId === threadId && id !== answering) {
            unanswered.delete(id);
            yield* logFindings(waiting, () => ({ did: "unanswered" }));
          }
        }
      });

      // ---- a turn's end ----

      /** The turn answered a round: the round says what it fixed and declined, and so does the log. */
      const recordAnswer = Effect.fnUntraced(function* (
        threadId: string,
        items: readonly ThreadItem[],
        cancelled: boolean
      ) {
        const round = runOf(items).answering;
        // A round whose answering turn failed is not the one this turn answers: nothing will.
        yield* giveUp(threadId, round?.id);
        if (round === undefined || round.fixed !== undefined) {
          return;
        }
        // A turn stopped answered nothing.
        const declined = cancelled
          ? new Map<number, Decline>()
          : // A decline carried is none of the round's to answer: it comes after those that are.
            declinedOf(
              saidSinceLastPrompt(items),
              round.findings.filter((f) => f.carried !== true)
            );
        const asked = askedOf.get(round.id);
        askedOf.delete(round.id);
        if (!cancelled) {
          yield* patchRound(threadId, round.id, (item) =>
            answeredRound(item, declined, asked)
          );
        }
        const waiting = unanswered.get(round.id);
        unanswered.delete(round.id);
        if (waiting) {
          yield* logFindings(waiting, (i): LoggedFinding["designer"] => {
            const decline = declined.get(i);
            if (cancelled) {
              return { did: "unanswered" };
            }
            return decline === undefined
              ? { did: "fixed" }
              : {
                  ...(decline.decidedBy && { decidedBy: decline.decidedBy }),
                  did: "declined",
                  reason: decline.reason,
                };
          });
        }
      });

      const turnEnded = Effect.fn("ReviewLoop.turnEnded")(function* (
        threadId: string,
        options: { readonly cancelled: boolean }
      ) {
        const thread = yield* store.get(threadId);
        const paths = yield* currentPaths;
        if (!thread || paths === null) {
          return;
        }
        const items = yield* store.items(threadId);
        const end = items.findLast((i) => i.kind === "turn_end");
        if (
          end?.kind === "turn_end" &&
          !askedForVariations(items) &&
          (thread.purpose ?? "design") === "design"
        ) {
          yield* wait(
            threadId,
            end.changedFiles.filter(
              (file) => isPageFile(file) && paths.isInDesigns(file)
            )
          );
        }
        yield* recordAnswer(threadId, items, options.cancelled);
      });

      // ---- when a round is due ----

      /**
       * The pages the round looks at, taken from those waiting: of the pages the turns changed,
       * those whose tree changed (ADR 0020); after a designer that answered findings and changed
       * nothing, what the last round looked at, again. A second look, which checks `checking`,
       * is given only the pages they are on (ADR 0020). Whether a page's tree changed, too.
       */
      const lookAt = Effect.fn("ReviewLoop.lookAt")(function* (
        paths: ProjectPaths["Service"],
        threadId: string,
        since: number,
        checking: readonly RoundFinding[] | undefined
      ) {
        const changed = [...(pending.get(threadId) ?? [])].sort();
        pending.delete(threadId);
        const fresh =
          changed.length === 0
            ? []
            : yield* scopeOf(paths, threadId, since, changed);
        const last = lastPages.get(threadId) ?? [];
        const pages =
          checking === undefined
            ? fresh
            : secondLookPages(
                fresh.length === 0 ? last : fresh,
                last,
                checking
              );
        if (pages.length > 0) {
          lastPages.set(threadId, pages);
        }
        return { changed: fresh.length > 0, pages };
      });

      const due = Effect.fn("ReviewLoop.due")(function* (threadId: string) {
        const thread = yield* store.get(threadId);
        const paths = yield* currentPaths;
        if (!thread || paths === null) {
          return null;
        }
        // Keeping findings is the person's (their profile), or a project's that still says so.
        const { keepFindings } = yield* profile.get;
        const settings = {
          ...reviewSettingsOf(paths.settings.review, thread.review),
          ...(keepFindings === true && { findingsLog: true }),
        };
        if (!isReviewed(thread, settings)) {
          // Not reviewed: what it changed is not owed a review later.
          pending.delete(threadId);
          return null;
        }
        const items = yield* store.items(threadId);
        // After a turn of variations, or one whose question waits, none starts: what the turns
        // changed waits for the next.
        if (waitsPastTurn(items)) {
          return null;
        }
        const run = runOf(items);
        const maxRounds = settings.goal?.maxRounds ?? MAX_ROUNDS;
        if (
          run.rounds.at(-1)?.end !== undefined ||
          run.rounds.length >= maxRounds
        ) {
          return null;
        }
        const since = lastRoundAt(items);
        const lastFindings = run.rounds.at(-1)?.findings ?? [];
        // The reviewers' findings only: a second look is never shown the checks' (ADR 0020).
        const answered = lastFindings.filter(
          (f) => isSent(f) && f.check === undefined
        );
        const { answering } = run;
        const { changed, pages } = yield* lookAt(
          paths,
          threadId,
          since,
          answering === undefined
            ? undefined
            : checkedOnSecondLook(lastFindings)
        );
        if (
          answering !== undefined &&
          !changed &&
          declinedEverything(lastFindings)
        ) {
          // Every finding declined and no page changed: a second look would find what the first
          // did, so the run ends there (ADR 0020).
          yield* patchRound(threadId, answering.id, (item) => ({
            ...item,
            end: { reason: "declined", unmet: [] },
          }));
          yield* settle(threadId, "declined");
          return null;
        }
        if (pages.length === 0) {
          return null;
        }
        const round: DueRound = {
          declined: answered.filter((f) => f.declined !== undefined),
          declinedChecks: declinedChecksOf(items),
          fixedBefore: fixedBeforeOf(
            items,
            pages.map((p) => p.file),
            answering?.id
          ),
          number: run.rounds.length + 1,
          open: answered.filter((f) => f.declined === undefined),
          pages,
          previous: run.rounds.map(roundOf),
          request: run.request,
          settings,
          since,
          turns: turnsOf(run.rounds),
        };
        return round;
      });

      const enabled = Effect.fn("ReviewLoop.enabled")(function* (
        threadId: string
      ) {
        const thread = yield* store.get(threadId);
        const paths = yield* currentPaths;
        return (
          thread !== undefined &&
          paths !== null &&
          isReviewed(
            thread,
            reviewSettingsOf(paths.settings.review, thread.review)
          )
        );
      });

      const forget = Effect.fn("ReviewLoop.forget")(function* (
        threadId: string
      ) {
        pending.delete(threadId);
        lastPages.delete(threadId);
        spent.delete(threadId);
        yield* giveUp(threadId);
      });

      // ---- who reviews ----

      /**
       * With no review models chosen, the strongest model of each agent that has said what it
       * offers (a session or discovery started, so it is there and signed in), those its account
       * refused passed over (`strongestOf`).
       */
      const strongest = Effect.gen(function* () {
        return strongestOf(
          yield* agents.list,
          yield* preferences.options,
          refused
        );
      });

      /** The model in the round, as its agent names it, still looking. */
      const looking = Effect.fnUntraced(function* (model: ReviewModel) {
        const known = yield* preferences.options;
        const option = known
          .find((a) => a.agentId === model.agentId)
          ?.configOptions.find(isModelOption);
        const entry: RoundReviewer = {
          findings: 0,
          key: formatReviewModel(model),
          name:
            option?.options.find((o) => o.value === model.model)?.name ??
            model.model,
          status: "looking",
        };
        return entry;
      });

      // ---- a round ----

      const setReviewer = (
        review: Review,
        state: RoundState,
        key: string,
        patch: Partial<RoundReviewer>
      ) =>
        patchRound(review.threadId, state.id, (item) => ({
          ...item,
          findings: bySeverity(state.found).map(toRoundFinding),
          reviewers: item.reviewers.map((r) =>
            r.key === key ? { ...r, ...patch } : r
          ),
        }));

      /**
       * Who takes the round of a model that gave no review, and what its line says. Refused for
       * the account, a model the person didn't choose gives way to its agent's next, from now on,
       * and its line names it (UP-222); else, silent past the time or failed (signed out, its
       * prompt too long), the next model in turn takes the round.
       */
      const handOn = Effect.fnUntraced(function* (
        review: Review,
        state: RoundState,
        model: ReviewModel,
        failure: ReviewerFailure
      ) {
        const passOver = failure.refused === true && !review.chosen;
        if (passOver) {
          refused.set(formatReviewModel(model), {
            model,
            reason: failure.message,
          });
        }
        // Who reviews now its refusal is known: of it, only its own agent's are taken.
        const lineup = passOver ? yield* strongest : undefined;
        const ofItsAgent = (m: ReviewModel) => m.agentId === model.agentId;
        const sameAgent = lineup?.models.find(
          (m) => ofItsAgent(m) && !state.inRound.has(formatReviewModel(m))
        );
        // With none chosen, never a model refused meanwhile, perhaps in another thread's review.
        const candidates = review.chosen
          ? review.models
          : review.models.filter(
              (m) =>
                formatReviewModel(m) === formatReviewModel(model) ||
                !refused.has(formatReviewModel(m))
            );
        const next = sameAgent ?? standInFor(candidates, model, state.inRound);
        if (lineup !== undefined) {
          const key = formatReviewModel(model);
          review.models = review.models.flatMap((m) => {
            if (formatReviewModel(m) !== key) {
              return [m];
            }
            return sameAgent === undefined ? [] : [sameAgent];
          });
          review.passedOver = [
            ...review.passedOver.filter((p) => !ofItsAgent(p.model)),
            ...lineup.passedOver.filter((p) => ofItsAgent(p.model)),
          ];
        }
        const standIn = next === undefined ? undefined : yield* looking(next);
        const reason =
          sameAgent !== undefined && standIn !== undefined
            ? `${failure.message} ${standIn.name} reviews in its place.`
            : failure.message;
        return { next, reason, standIn };
      });

      /** One part's look by a review model, in a session of its own with its own time limit. */
      const lookAtPart = Effect.fnUntraced(function* (
        review: Review,
        model: ReviewModel,
        part: Part
      ) {
        const run = spent.get(review.threadId) ?? NOTHING_SPENT;
        spent.set(review.threadId, {
          characters: run.characters + part.characters,
          sessions: run.sessions + 1,
        });
        return yield* lookWith(model, review.root, part.prompt).pipe(
          Effect.timeoutOrElse({
            duration: REVIEW_TIMEOUT,
            orElse: () =>
              Effect.fail(new ReviewerFailure({ message: TIMED_OUT })),
          }),
          Effect.result
        );
      });

      /**
       * A review model's parts, one after another (UP-249): each one's answer or why it gave none,
       * and its last failure. A refusal of the model stops it: its other parts would be refused too.
       */
      const lookAtParts = Effect.fnUntraced(function* (
        review: Review,
        state: RoundState,
        model: ReviewModel
      ) {
        const looked: PartAnswer[] = [];
        let failure: ReviewerFailure | undefined;
        for (const part of state.parts) {
          const answered =
            failure?.refused === true
              ? Result.fail(failure)
              : yield* lookAtPart(review, model, part);
          if (Result.isSuccess(answered)) {
            looked.push({ answers: answered.success, pages: part.pages });
          } else {
            ({ failure } = answered);
            looked.push({ failed: failure.message, pages: part.pages });
          }
        }
        return { failure, looked };
      });

      /**
       * One review model's look, its parts one after another (UP-249), their answers merged as its
       * one answer and written in the round; a part that failed names its pages on the line.
       * With no part answered, it hands the round on (`handOn`) to a model that isn't in it.
       */
      const lookBy = (
        review: Review,
        state: RoundState,
        model: ReviewModel
      ): Effect.Effect<void> =>
        Effect.gen(function* () {
          const key = formatReviewModel(model);
          const { failure, looked } = yield* lookAtParts(review, state, model);
          const entry = yield* looking(model);
          const given = partsResult(
            looked,
            { key, name: entry.name },
            state.open === undefined
              ? undefined
              : keptOnSecondLook(state.open, state.changed)
          );
          if (given !== undefined) {
            state.scores[key] = given.result;
            state.found.push(...given.found);
            state.left.push(...given.left);
            return yield* setReviewer(review, state, key, given.patch);
          }
          // A round has a page (`reviewFrom`): a model with no part answered had a failure.
          if (failure === undefined) {
            return;
          }
          const { next, reason, standIn } = yield* handOn(
            review,
            state,
            model,
            failure
          );
          state.scores[key] = {
            score: { kind: "none", reason },
            signedOff: false,
          };
          yield* setReviewer(review, state, key, {
            reason,
            status: "no-score",
          });
          if (next !== undefined && standIn !== undefined) {
            state.inRound.add(formatReviewModel(next));
            yield* patchRound(review.threadId, state.id, (item) => ({
              ...item,
              reviewers: [...item.reviewers, standIn],
            }));
            yield* lookBy(review, state, next);
          }
        });

      /**
       * The lines of the models passed over that the round's reviewers stand for: those of an
       * agent reviewing in it, or of one with no model left, which drops out (UP-222). Each is in
       * the round's scores too, with no score, as the transcript's round reads it.
       */
      const passedOverIn = (review: Review, who: readonly ReviewModel[]) =>
        Effect.forEach(
          review.passedOver.filter(
            ({ model }) =>
              who.some((m) => m.agentId === model.agentId) ||
              !review.models.some((m) => m.agentId === model.agentId)
          ),
          ({ model, reason }) =>
            Effect.map(
              looking(model),
              (entry): RoundReviewer => ({
                ...entry,
                reason: `Passed over: ${reason}`,
                status: "no-score",
              })
            )
        );

      /** A round's item, written as it starts. */
      const pushRound = Effect.fnUntraced(function* (
        review: Review,
        number: number,
        fields: Partial<ReviewItem>
      ) {
        const id = yield* newItemId;
        review.current = id;
        // The pages the editor drew no picture of, which the card names with why (UP-221).
        const withoutPictures = review.views.flatMap((v) =>
          v.picture.kind === "none"
            ? [{ file: v.file, why: v.picture.why }]
            : []
        );
        yield* store.push(review.threadId, {
          at: yield* Clock.currentTimeMillis,
          findings: [],
          id,
          kind: "review",
          maxRounds: review.maxRounds,
          pages: review.views.map((v) => v.file),
          reviewers: [],
          round: number,
          ...(withoutPictures.length > 0 && { withoutPictures }),
          ...fields,
        } satisfies ThreadItem);
        return id;
      });

      /**
       * How a round that hands nothing to every model ends (ADR 0020): its end written,
       * and what the designer is sent. The reviewers' blockers and majors when the round sends
       * them; the checks' findings beside them, or alone once the review is over (approved, or
       * at a cap), holding nothing back. Null when nothing goes.
       */
      const outcome = Effect.fnUntraced(function* (
        review: Review,
        state: RoundState,
        round: {
          readonly logged: Logged;
          readonly sent: readonly Found[];
          readonly verdict: ReturnType<typeof verdictOf>;
        }
      ): Effect.fn.Return<ToDesigner | null> {
        const { logged, sent, verdict } = round;
        const { end, send } = outcomeOf(sent.length, verdict);
        const { carried, found: checks } = checkedAtEnd(review.checked, end);
        const listed = listedInRound(state.found, checks, send);
        if (end !== undefined || checks.length > 0 || carried.length > 0) {
          yield* patchRound(review.threadId, state.id, (item) => ({
            ...item,
            ...(end !== undefined && { end }),
            // The declines carried come last: the designer's numbers are the list's before them.
            findings: [...listed.map(toRoundFinding), ...carried],
          }));
        }
        if (!send && checks.length === 0) {
          // Findings the designer is not asked about are logged as such.
          if (review.settings.findingsLog) {
            yield* logFindings(logged, () => ({ did: "unanswered" }));
          }
          return null;
        }
        const asked = [...(send ? sent : []), ...checks];
        askedOf.set(state.id, asked.length);
        if (review.settings.findingsLog) {
          // Only what the designer is sent waits for its answer, in the order its declines are
          // numbered in; the rest of the round is logged as not asked about.
          const notAsked = listed.filter((f) => !asked.includes(f));
          if (notAsked.length > 0) {
            yield* logFindings({ ...logged, found: notAsked }, () => ({
              did: "unanswered",
            }));
          }
          unanswered.set(state.id, { ...logged, found: asked });
        }
        return {
          review: state.id,
          text: findingsPrompt(
            review.views,
            asked.map(toRoundFinding),
            send ? state.left : [],
            review.questionTool
          ),
        };
      });

      /**
       * One round by `who`, a first look or, with `look`, a second; then the closing one or the
       * end, or the findings to send. A closing round after a look that approved the pages
       * (`approvedBy`, the models in it) never has one of them stand in, and with no score of its
       * own keeps the look's verdict (ADR 0020).
       */
      const roundBy = (
        review: Review,
        who: readonly ReviewModel[],
        closing: boolean,
        number: number,
        previous: readonly Round[],
        look?: SecondLook,
        approvedBy?: ReadonlySet<string>
      ): Effect.Effect<ToDesigner | null> =>
        Effect.gen(function* () {
          const passed = yield* passedOverIn(review, who);
          const rules = yield* rulesNow;
          // A second look after the designer's answer; a closing round has none before it.
          const answered =
            look !== undefined && look.open.length + look.declined.length > 0;
          // Each part is told the findings and fixes on its own pages (UP-249).
          const all = review.views.map((v) => v.file);
          const parts = partsOf(review.views).map((pages): Part => {
            const files = pages.map((p) => p.file);
            const prompt = reviewerPrompt(
              rules,
              review.request,
              pages,
              review.productChoices,
              look && {
                answered,
                declined: onPart(look.declined, files, all),
                open: onPart(look.open, files, all),
              },
              onPart(review.fixedBefore, files, all)
            );
            return { characters: charactersOf(prompt), pages, prompt };
          });
          const state: RoundState = {
            changed: new Set(
              answered
                ? review.views.flatMap((v) =>
                    (v.touched ?? []).map((n) => n.id)
                  )
                : []
            ),
            found: [],
            id: yield* pushRound(review, number, {
              reviewers: [...passed, ...(yield* Effect.forEach(who, looking))],
              ...(closing && { closing: true }),
            }),
            inRound: new Set([
              ...(approvedBy ?? []),
              ...who.map(formatReviewModel),
            ]),
            left: [],
            open: look?.open,
            parts,
            // The models passed over have no score in it, as the transcript keeps the round.
            scores: Object.fromEntries(
              passed.map((r): [string, ReviewerRound] => [
                r.key,
                {
                  score: { kind: "none", reason: r.reason ?? "" },
                  signedOff: false,
                },
              ])
            ),
          };
          yield* Effect.forEach(who, (m) => lookBy(review, state, m), {
            concurrency: "unbounded",
            discard: true,
          });
          const rounds: Round[] = [
            ...previous,
            { costUsd: 0, reviewers: state.scores },
          ];
          // No model of a closing round could say: the pages stand as the look before approved them.
          const unscored =
            approvedBy !== undefined &&
            Object.values(state.scores).every((r) => r.score.kind === "none");
          const verdict = verdictOf(
            review.settings.goal ?? {},
            unscored ? previous : rounds
          );
          const logged: Logged = {
            found: state.found,
            project: review.projectName,
            round: number,
            threadId: review.threadId,
          };
          // Findings the designer is not asked about are logged as such.
          const unsent = review.settings.findingsLog
            ? logFindings(logged, () => ({ did: "unanswered" }))
            : Effect.void;
          // Blockers and majors go to the designer; the rest stays in the round (ADR 0020).
          const sent = bySeverity(state.found).filter((f) => isSent(f.finding));
          // The models that weren't in it: a model that approved or failed here isn't asked again.
          const unseen = review.models.filter(
            (m) => !state.inRound.has(formatReviewModel(m))
          );
          const toAll = handsToAll({
            approval: review.settings.approval ?? "all",
            closing,
            found: sent.length,
            unseen: unseen.length,
            verdict,
          });
          // Satisfied on a first look while every model is to approve: the others look at the
          // pages as they stand, for blockers only, within the cap.
          if (toAll && number < review.maxRounds) {
            yield* unsent;
            return yield* roundBy(
              review,
              unseen,
              true,
              number + 1,
              rounds,
              { declined: [], open: [] },
              state.inRound
            );
          }
          return yield* outcome(review, state, { logged, sent, verdict });
        });

      /** The round under way ends, its reviewers still looking stopped with it. */
      const endCurrent = (
        review: Review,
        end: NonNullable<ReviewItem["end"]>
      ) =>
        Effect.suspend(() =>
          review.current === null
            ? Effect.void
            : patchRound(review.threadId, review.current, (item) =>
                endedRound(item, end, STOPPED)
              )
        );

      /** The review's rounds from `due`, or the item that says none can run. */
      const reviewFrom = Effect.fnUntraced(function* (
        threadId: string,
        round: DueRound,
        shared: { review: Review | null },
        tools: boolean
      ) {
        const paths = yield* currentPaths;
        const { settings } = round;
        const chosen = settings.reviewModels ?? [];
        const { models, passedOver } =
          chosen.length > 0
            ? { models: chosen, passedOver: [] }
            : yield* strongest;
        if (paths === null) {
          return null;
        }
        const files = round.pages.map((p) => p.file);
        const touched = new Map(round.pages.map((p) => [p.file, p.touched]));
        const views = (yield* viewsOf(
          paths.root,
          files,
          yield* beforesOf(threadId, round.since, files)
        )).map((view) => ({ ...view, touched: touched.get(view.file) }));
        if (views.length === 0) {
          return null;
        }
        const started: Review = {
          checked: checksOf(views, round.declinedChecks),
          chosen: chosen.length > 0,
          current: null,
          fixedBefore: round.fixedBefore,
          maxRounds: settings.goal?.maxRounds ?? MAX_ROUNDS,
          models,
          passedOver,
          productChoices: yield* briefing.forReview,
          projectName: path.basename(paths.root),
          questionTool: agentWays(tools).questionTool,
          request: round.request,
          root: paths.root,
          settings,
          threadId,
          views,
        };
        shared.review = started;
        if (models.length === 0) {
          yield* pushRound(started, round.number, {
            end: { problem: NOBODY, reason: "failed", unmet: [] },
            reviewers: yield* passedOverIn(started, []),
          });
          return null;
        }
        if (round.number === 1) {
          return yield* roundBy(
            started,
            reviewersOfRound(
              models,
              settings.eachRound ?? "rotate",
              round.turns
            ),
            false,
            round.number,
            round.previous
          );
        }
        // A second look: every review model when all are to approve, else the first look's.
        const first = new Set(Object.keys(round.previous[0]?.reviewers ?? {}));
        const theFirst = models.filter((m) => first.has(formatReviewModel(m)));
        const all = (settings.approval ?? "all") === "all";
        const who = all || theFirst.length === 0 ? models : theFirst;
        return yield* roundBy(
          started,
          who,
          all && models.length > 1,
          round.number,
          round.previous,
          { declined: round.declined, open: round.open }
        );
      });

      const run = Effect.fn("ReviewLoop.run")(function* (
        threadId: string,
        round: DueRound,
        options: { readonly tools: boolean }
      ) {
        const shared: { review: Review | null } = { review: null };
        const ending = (end: NonNullable<ReviewItem["end"]>) =>
          shared.review === null ? Effect.void : endCurrent(shared.review, end);
        if (round.number === 1) {
          // A new run: one left without an end (its answer stopped) spent nothing of this one's.
          spent.delete(threadId);
        }
        const toDesigner = yield* reviewFrom(
          threadId,
          round,
          shared,
          options.tools
        ).pipe(
          Effect.onInterrupt(() =>
            // Not reviewed after all: the pages wait for the next round.
            Effect.andThen(
              ending({ reason: "stopped", unmet: [] }),
              Effect.andThen(
                wait(
                  threadId,
                  round.pages.map((p) => p.file)
                ),
                // A round stopped ends the run; none started, the run goes on.
                Effect.suspend(() =>
                  (shared.review?.current ?? null) === null
                    ? Effect.void
                    : settle(threadId, "stopped")
                )
              )
            )
          ),
          Effect.catchDefect((defect) => {
            const problem =
              defect instanceof Error ? defect.message : String(defect);
            return log
              .log(
                "agent",
                "error",
                `a review of ${threadId} broke: ${problem}`
              )
              .pipe(
                Effect.andThen(
                  ending({ problem, reason: "failed", unmet: [] })
                ),
                Effect.as(null)
              );
          })
        );
        const ended = runOf(yield* store.items(threadId)).rounds.at(-1)?.end;
        if (ended !== undefined) {
          yield* settle(threadId, ended.reason);
        }
        return toDesigner;
      });

      const signedIn = Effect.fn("ReviewLoop.signedIn")(function* (
        agentId: string
      ) {
        yield* Effect.sync(() => {
          for (const [key, passed] of refused) {
            if (passed.model.agentId === agentId) {
              refused.delete(key);
            }
          }
        });
      });

      return ReviewLoop.of({
        due,
        enabled,
        forget,
        run,
        signedIn,
        turnEnded,
      });
    })
  );
}
