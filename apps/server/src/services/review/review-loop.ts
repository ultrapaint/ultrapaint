/**
 * The design chat's review loop (ADR 0060, 0061, 0063): when a design turn that changed pages
 * ends, the round's review models look at them, each in a fresh session that can only look
 * (`reviewer.ts`); each answers with findings and whether it approves, which contracts' `review`
 * scores; and unless the review ends there, the findings go to the designer as its next prompt,
 * marked as the review's, and the next round looks at what that turn changed. The checks'
 * findings (ADR 0081), measured on the pages the reviewers are shown, go to the designer with the
 * round's outcome, never to the reviewers, and never hold back approval.
 *
 * A review **run** starts at the person's last prompt, and its rounds are the `review` items after
 * it, each written when the round starts and updated as its reviewers answer. The pages a turn
 * changed wait here, by thread, for the next round, which looks at those whose tree changed, told
 * the nodes the turns touched and the fixes asked for before (ADR 0171). The thread session
 * decides when a round runs (`due`, then `run`), shows the thread as reviewing meanwhile, and
 * sends the findings.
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
import { ProfileService } from "../profile.ts";
import { RepoPaths } from "../repo-paths.ts";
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
  type SecondLook,
} from "./review-prompts.ts";
import {
  answeredRound,
  bySeverity,
  type Decline,
  declinedChecksOf,
  declinedOf,
  endedRound,
  type Found,
  fixedBeforeOf,
  handsToAll,
  isPageFile,
  isSent,
  keptOnSecondLook,
  listedInRound,
  type PassedOver,
  REVIEW_TIMEOUT,
  type RequestPrompt,
  type ReviewItem,
  reviewerResult,
  roundEndOf,
  roundOf,
  runOf,
  saidSinceLastPrompt,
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
   * The checks' findings the designer declined in the thread (ADR 0156): what they name, as it
   * read then, is not sent again.
   */
  readonly declinedChecks: readonly RoundFinding[];
  /**
   * The fixes asked for before on its pages, newest first (ADR 0171): its review models are told
   * not to ask to undo one.
   */
  readonly fixedBefore: readonly RoundFinding[];
  /** The round's number, from 1. */
  readonly number: number;
  /**
   * The findings the last round sent the designer and it didn't decline: what a second look
   * checks (ADR 0063). Empty on a first look.
   */
  readonly open: readonly RoundFinding[];
  /**
   * The pages it looks at, repository-relative: those whose tree the turns it covers changed
   * (ADR 0171).
   */
  readonly pages: readonly LookedPage[];
  /** The run's rounds so far, as the verdict reads them. */
  readonly previous: readonly Round[];
  /** What the person asked, their prompts since the brief, which the reviewers keep to (ADR 0159). */
  readonly request: readonly RequestPrompt[];
  readonly settings: ReviewSettings;
  /**
   * When the thread's last round started (0 before any): the turns that ended after it are the
   * ones this round covers, and the checks read what they changed (ADR 0156).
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
 * How a round ends (ADR 0063): with nothing to send, approved, or as its verdict says; at a cap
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
 * (ADR 0098), its takes being the person's to choose.
 */
const askedForVariations = (items: readonly ThreadItem[]) => {
  const asked = items.findLast((i) => i.kind === "user");
  const parsed = asked?.kind === "user" ? parseCommand(asked.text) : null;
  return parsed?._tag === "Request" && parsed.request._tag === "Variations";
};

/**
 * Whether the round waits past this turn's end for the next one's, the pages kept: after a turn
 * of variations, and while a question of the turn waits for the answers, which come first, so
 * that the round after the turn they begin looks at what they decided (ADR 0151).
 */
const waitsPastTurn = (items: readonly ThreadItem[]) =>
  askedForVariations(items) || waitsForAnswers(items);

/** A round under way: its item, who is in it, and what its reviewers gave so far. */
interface RoundState {
  readonly found: Found[];
  readonly id: string;
  readonly inRound: Set<string>;
  readonly left: string[];
  /**
   * On a second look, the findings it checks (ADR 0063), what it may give back besides blockers;
   * absent on a first. A declined one comes back only as a blocker (UP-224).
   */
  readonly open: readonly RoundFinding[] | undefined;
  /** What its review models are given. */
  readonly prompt: readonly ContentBlock[];
  readonly scores: Record<string, ReviewerRound>;
}

/** What every round of one review shares. */
interface Review {
  /**
   * The checks' findings on its pages (ADR 0081), sent with the round's outcome, and the
   * declines carried, which held back what the checks measured again (ADR 0156): listed in the
   * round after the rest, never sent or logged again.
   */
  readonly checked: Checked;
  /** Whether the person chose its models: a model of theirs is never passed over (UP-222). */
  readonly chosen: boolean;
  /** The round under way, which a stop ends. */
  current: string | null;
  /** The fixes asked for before on its pages, which every round's prompt names (ADR 0171). */
  readonly fixedBefore: readonly RoundFinding[];
  readonly maxRounds: number;
  /** Who reviews; with none chosen, a model refused in a round gives way to its agent's next. */
  models: readonly ReviewModel[];
  /** With none chosen, the strongest models refused for the account, said in every round. */
  passedOver: readonly PassedOver[];
  /** What the product chose, as its review models are told it, read once a review (ADR 0168). */
  readonly productChoices: string;
  readonly projectName: string;
  /** The question tool as the designer knows it, which its findings name (ADR 0157). */
  readonly questionTool: string;
  /** What the person asked, which every round's prompt keeps to (ADR 0159). */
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
     * or a question of the turn waiting for the answers (ADR 0151), its pages kept for the next.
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
     * approve, the closing round of all of them: the findings for the designer, or null when the
     * review ended. Interrupted, the round under way ends "stopped".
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
      /**
       * The models the person's account refused this server session, with the agent's error, by
       * model (UP-222): with none chosen, they are passed over until the server restarts or the
       * agent is signed in again (`signedIn`).
       */
      const refused = new Map<string, PassedOver>();

      const currentPaths = project
        .use(RepoPaths)
        .pipe(Effect.option, Effect.map(Option.getOrNull));

      const patchRound = (
        threadId: string,
        itemId: string,
        patch: (item: ReviewItem) => ReviewItem
      ) =>
        store.patchItem(threadId, itemId, (item) =>
          item.kind === "review" ? patch(item) : item
        );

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
       * those whose tree changed (ADR 0171); after a designer that answered by declining
       * everything, which changed nothing, what the last round looked at, again.
       */
      const lookAt = Effect.fn("ReviewLoop.lookAt")(function* (
        paths: RepoPaths["Service"],
        threadId: string,
        since: number,
        answering: boolean
      ) {
        const changed = [...(pending.get(threadId) ?? [])].sort();
        pending.delete(threadId);
        const fresh =
          changed.length === 0
            ? []
            : yield* scopeOf(paths, threadId, since, changed);
        const pages =
          fresh.length === 0 && answering
            ? (lastPages.get(threadId) ?? [])
            : fresh;
        if (pages.length > 0) {
          lastPages.set(threadId, pages);
        }
        return pages;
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
        const pages = yield* lookAt(
          paths,
          threadId,
          since,
          run.answering !== undefined
        );
        if (pages.length === 0) {
          return null;
        }
        // The reviewers' findings only: a second look is never shown the checks' (ADR 0081).
        const answered = (run.rounds.at(-1)?.findings ?? []).filter(
          (f) => isSent(f) && f.check === undefined
        );
        const round: DueRound = {
          declined: answered.filter((f) => f.declined !== undefined),
          declinedChecks: declinedChecksOf(items),
          fixedBefore: fixedBeforeOf(
            items,
            pages.map((p) => p.file),
            run.answering?.id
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

      /**
       * One review model's look, its answer written in the round. With no review, it hands the
       * round on (`handOn`) to a model that isn't in it.
       */
      const lookBy = (
        review: Review,
        state: RoundState,
        model: ReviewModel
      ): Effect.Effect<void> =>
        Effect.gen(function* () {
          const key = formatReviewModel(model);
          const answered = yield* lookWith(
            model,
            review.root,
            state.prompt
          ).pipe(
            Effect.timeoutOrElse({
              duration: REVIEW_TIMEOUT,
              orElse: () =>
                Effect.fail(new ReviewerFailure({ message: TIMED_OUT })),
            }),
            Effect.result
          );
          if (Result.isSuccess(answered)) {
            const entry = yield* looking(model);
            const given = reviewerResult(
              review.views,
              answered.success,
              { key, name: entry.name },
              state.open === undefined
                ? undefined
                : keptOnSecondLook(state.open)
            );
            state.scores[key] = given.result;
            state.found.push(...given.found);
            state.left.push(...given.left);
            return yield* setReviewer(review, state, key, given.patch);
          }
          const { next, reason, standIn } = yield* handOn(
            review,
            state,
            model,
            answered.failure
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
       * How a round that hands nothing to every model ends (ADR 0063, 0081): its end written,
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
       * end, or the findings to send.
       */
      const roundBy = (
        review: Review,
        who: readonly ReviewModel[],
        closing: boolean,
        number: number,
        previous: readonly Round[],
        look?: SecondLook
      ): Effect.Effect<ToDesigner | null> =>
        Effect.gen(function* () {
          const passed = yield* passedOverIn(review, who);
          const state: RoundState = {
            found: [],
            id: yield* pushRound(review, number, {
              reviewers: [...passed, ...(yield* Effect.forEach(who, looking))],
              ...(closing && { closing: true }),
            }),
            inRound: new Set(who.map(formatReviewModel)),
            left: [],
            open: look?.open,
            prompt: reviewerPrompt(
              review.request,
              review.views,
              review.productChoices,
              look,
              review.fixedBefore
            ),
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
          const verdict = verdictOf(review.settings.goal ?? {}, rounds);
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
          // Blockers and majors go to the designer; the rest stays in the round (ADR 0063).
          const sent = bySeverity(state.found).filter((f) => isSent(f.finding));
          const toAll = handsToAll({
            approval: review.settings.approval ?? "all",
            closing,
            found: sent.length,
            models: review.models.length,
            verdict,
            who: who.length,
          });
          // Satisfied on a first look while every model is to approve: they all look a second
          // time, for blockers only, within the cap.
          if (toAll && number < review.maxRounds) {
            yield* unsent;
            return yield* roundBy(
              review,
              review.models,
              true,
              number + 1,
              rounds,
              { declined: [], open: [] }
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
        return yield* reviewFrom(threadId, round, shared, options.tools).pipe(
          Effect.onInterrupt(() =>
            // Not reviewed after all: the pages wait for the next round.
            Effect.andThen(
              ending({ reason: "stopped", unmet: [] }),
              wait(
                threadId,
                round.pages.map((p) => p.file)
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
