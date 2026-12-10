/**
 * Asking an agent for variations (ADR 0021): the count Ask an agent's Variations control is set
 * to and where its takes start from (Start from, and Keep at Fresh), remembered in the browser;
 * the `Variations` task for a thing, sent in a new chat on the person's Enter, Make variations…
 * or Make more… (ADR 0002), a Fresh round's Make more in that round's own chat; and Try again on
 * the takes that failed, in the round's own chat. The popover is opened from the right-click menu
 * and the inspector through `requestAsk`.
 */
import {
  DEFAULT_TAKES,
  MAX_TAKES,
  type VariationsTask,
} from "@ultrapaint/contracts/tasks";
import {
  takesIn,
  VariationDistance,
  VariationKeep,
  type VariationRound,
  type VariationTarget,
  variationRefOf,
} from "@ultrapaint/contracts/variations";
import { Option, Schema } from "effect";
import { create } from "zustand";
import { runTask, runTaskIn } from "./start-thread.ts";

/** One change: the popover as it always was. */
export const ONE_CHANGE = 1;

const TAKES_KEY = "ultrapaint:variations-count";

const readTakes = (): number => {
  try {
    const n = Number(localStorage.getItem(TAKES_KEY));
    return Number.isInteger(n) && n >= ONE_CHANGE && n <= MAX_TAKES
      ? n
      : ONE_CHANGE;
  } catch {
    // Nothing kept, or no storage: One change, the popover as it always was.
    return ONE_CHANGE;
  }
};

/** Where a round starts from and what a Fresh one keeps: the popover's Start from and Keep. */
export interface StartFrom {
  readonly distance: VariationDistance;
  readonly keep: VariationKeep;
}

/** This design, keeping the system: the popover as it always was. */
export const THIS_DESIGN: StartFrom = { distance: "this", keep: "system" };

const START_KEY = "ultrapaint:variations-start";

const decodeStart = Schema.decodeUnknownOption(
  Schema.fromJsonString(
    Schema.Struct({ distance: VariationDistance, keep: VariationKeep })
  )
);

const readStart = (): StartFrom => {
  try {
    const kept = localStorage.getItem(START_KEY);
    // Nothing kept, or a value no longer known: This design.
    return kept === null
      ? THIS_DESIGN
      : Option.getOrElse(decodeStart(kept), () => THIS_DESIGN);
  } catch {
    // No storage: This design.
    return THIS_DESIGN;
  }
};

/** What an ask opens the popover at: the count, and for Make more where its round started. */
export interface Ask {
  readonly at: number;
  /** Where the round Make more continues started from; absent, as the popover was left. */
  readonly start?: StartFrom;
  readonly takes: number;
  /** The Fresh chat Make more's round ran in, which its takes go on in. */
  readonly thread?: string;
}

interface AskStore {
  /** The popover asked open on the selection, from the right-click menu or the inspector. */
  readonly request: Ask | null;
  /** What the popover's Start from and Keep are set to. */
  readonly start: StartFrom;
  /** What the popover's Variations control is set to: One change (1), or 2 to 4 takes. */
  readonly takes: number;
}

export const useAsk = create<AskStore>(() => ({
  request: null,
  start: readStart(),
  takes: readTakes(),
}));

/** The Variations control set, and remembered for next time. */
export const chooseTakes = (takes: number) => {
  useAsk.setState({ takes });
  try {
    localStorage.setItem(TAKES_KEY, String(takes));
  } catch {
    // Not kept: the control is set for now all the same.
  }
};

/** Start from and Keep set, and remembered for next time. */
export const chooseStart = (start: StartFrom) => {
  useAsk.setState({ start });
  try {
    localStorage.setItem(START_KEY, JSON.stringify(start));
  } catch {
    // Not kept: the controls are set for now all the same.
  }
};

/** The count Make variations… and Make more… open at: the one chosen last, three the first time. */
export const takesForMore = (): number => {
  const { takes } = useAsk.getState();
  return takes > ONE_CHANGE ? takes : DEFAULT_TAKES;
};

/**
 * Opens Ask an agent's popover on the selection, set to make variations: at the count chosen
 * last and, for Make more on a round, where that round started (`round`; This design and the
 * whole system where it says none) and, for a Fresh round seen, its chat.
 */
export const requestAsk = (
  round?: Partial<Pick<VariationRound, "distance" | "keep" | "thread">>
) => {
  const start: StartFrom | undefined = round && { ...THIS_DESIGN, ...round };
  useAsk.setState({
    request: {
      at: Date.now(),
      takes: takesForMore(),
      ...(start && { start: { distance: start.distance, keep: start.keep } }),
      // A Fresh round's chat is never shown the original: its next takes are asked there too.
      ...(start?.distance === "fresh" &&
        round?.thread !== undefined && { thread: round.thread }),
    },
  });
};

/** How long an ask waits for the selection's popover: one left over opens nothing later. */
const ASK_FRESH_MS = 1500;

/** The ask the popover opens at, while it is fresh. */
export const freshAsk = (
  request: AskStore["request"] = useAsk.getState().request
): AskStore["request"] =>
  request !== null && Date.now() - request.at < ASK_FRESH_MS ? request : null;

/** The popover's ask taken: it is open now. */
export const askTaken = () => useAsk.setState({ request: null });

/**
 * The task for `takes` variations of a thing, `vary` saying what should vary, `start` where they
 * start from; this design, keeping the system, when left out.
 */
export const variationsTask = (
  target: VariationTarget,
  takes: number,
  vary: string,
  { distance, keep }: Partial<Pick<VariationRound, "distance" | "keep">> = {}
): VariationsTask => ({
  _tag: "Variations",
  count: takes,
  target: variationRefOf(target),
  ...(distance !== undefined && distance !== "this" && { distance }),
  ...(keep !== undefined && distance === "fresh" && { keep }),
  ...(vary.trim() !== "" && { vary: vary.trim() }),
});

/**
 * Asks an agent for variations of a thing, in a new chat opened in front (ADR 0002), or in the
 * Fresh chat `thread` a Make more goes on in; a chat that cannot take it gives way to a new one.
 */
export const askForVariations = async (
  target: VariationTarget,
  takes: number,
  vary: string,
  subject: string,
  start: StartFrom = THIS_DESIGN,
  thread?: string
) => {
  const task = variationsTask(target, takes, vary, start);
  if (thread !== undefined && (await runTaskIn(thread, task))) {
    return;
  }
  await runTask(task, `Variations of ${subject}`);
};

/**
 * The rounds asked again: once each, as its red boxes go only when the round that replaces it
 * begins. One whose asking failed can be asked again.
 */
const askedAgain = new Set<string>();

/** Asks the round's chat again for as many takes as failed, from where it started, on Try again. */
export const tryAgain = async (round: VariationRound) => {
  if (askedAgain.has(round.id)) {
    return;
  }
  askedAgain.add(round.id);
  const sent = await runTaskIn(
    round.thread,
    variationsTask(round, takesIn(round, "failed"), round.vary ?? "", round)
  );
  if (!sent) {
    askedAgain.delete(round.id);
  }
};
