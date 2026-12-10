/**
 * A design chat's Start from (ADR 0021): where the rounds its composer sends start, kept per chat
 * while the editor is open, This design when the chat is new. At Different or Fresh a prompt is
 * sent as a round of variations on each page and container it attaches, the rest of what it
 * attaches going with each round as context; This design sends it as it always was.
 */
import type { DocumentState } from "@ultrapaint/contracts/document";
import type { PromptAttachment, Thread } from "@ultrapaint/contracts/threads";
import {
  startsFurther,
  type VariationDistance,
  type VariationTarget,
} from "@ultrapaint/contracts/variations";
import { useMemo } from "react";
import { create } from "zustand";
import { attachmentsOf, type Chip } from "../state/attachments.ts";
import { nodeIn, rootOfFrame, useDocuments } from "../state/documents.ts";
import { useEditor } from "../state/editor.ts";
import { targetOf } from "../state/variations.ts";
import {
  type StartFrom,
  THIS_DESIGN,
  takesForMore,
  variationsTask,
} from "./ask-variations.ts";
import { runTask, runTaskIn } from "./start-thread.ts";

/** Each chat's Start from, by thread id, as the person last set it. */
export const useChatStarts = create<Readonly<Record<string, StartFrom>>>(
  () => ({})
);

const EVERY_DISTANCE: readonly VariationDistance[] = [
  "this",
  "different",
  "fresh",
];

/**
 * Where a chat's rounds can start. A Fresh chat (one a Fresh round ran in, refused its original,
 * `withheld`) offers no Different: a copy of the original would show it the design.
 */
export const distancesOf = (thread: Thread): readonly VariationDistance[] =>
  (thread.withheld?.length ?? 0) > 0 ? ["this", "fresh"] : EVERY_DISTANCE;

/** Where the chat's next rounds start: as the person set it, This design in a new chat. */
export const useChatStart = (thread: Thread): StartFrom => {
  const kept = useChatStarts((s) => s[thread.id]) ?? THIS_DESIGN;
  return distancesOf(thread).includes(kept.distance) ? kept : THIS_DESIGN;
};

/** The chat's Start from and Keep set, for as long as the editor is open. */
export const chooseChatStart = (threadId: string, start: StartFrom) =>
  useChatStarts.setState({ [threadId]: start });

/** Whether a prompt at `start` is sent as rounds: past This design, and not a slash command. */
export const sendsRounds = (start: StartFrom, text: string) =>
  start.distance !== "this" && !text.trimStart().startsWith("/");

/** A page or container a prompt's rounds vary, and its name. */
interface RoundOn {
  readonly name: string;
  readonly target: VariationTarget;
}

/** The documents a chip's node is looked up in, and the canvas they are on. */
interface Opened {
  readonly canvas: string | null;
  readonly docs: Record<string, DocumentState>;
}

const openedNow = (): Opened => ({
  canvas: useEditor.getState().canvas,
  docs: useDocuments.getState().docs,
});

/** The thing a chip names, when a round on it can start further than this design. */
const roundOn = (chip: Chip, { canvas, docs }: Opened): RoundOn | null => {
  if (chip.kind === "page") {
    const root = rootOfFrame(docs, canvas, chip.pageId);
    return root
      ? {
          name: chip.name,
          target: targetOf({ frame: chip.pageId, nodeId: root.id }),
        }
      : null;
  }
  if (chip.kind !== "node") {
    return null;
  }
  const node = nodeIn(docs, canvas, chip.frame, chip.nodeId);
  return node && startsFurther(node.type)
    ? {
        name: chip.name,
        target: targetOf({ frame: chip.frame, nodeId: chip.nodeId }),
      }
    : null;
};

/**
 * What a prompt's chips make at Different or Fresh: a round on each page and container, once
 * each, and the rest (a text, an image, a file, a board's pick) as what goes with them.
 */
export const roundsOf = (chips: readonly Chip[], opened = openedNow()) => {
  const rounds: RoundOn[] = [];
  const context: Chip[] = [];
  for (const chip of chips) {
    const on = roundOn(chip, opened);
    if (on === null) {
      context.push(chip);
    } else if (
      !rounds.some(
        (r) =>
          r.target.doc === on.target.doc && r.target.node === on.target.node
      )
    ) {
      rounds.push(on);
    }
  }
  return { context, rounds };
};

/** How many rounds `chips` make, counted again as the pages they name load or change. */
export const useRoundCount = (chips: readonly Chip[]) => {
  const docs = useDocuments((s) => s.docs);
  const canvas = useEditor((s) => s.canvas);
  return useMemo(
    () => roundsOf(chips, { canvas, docs }).rounds.length,
    [chips, canvas, docs]
  );
};

/** "Home", "Home and Settings", "Home and 2 more": what a chat of rounds is about. */
const subjectOf = (rounds: readonly RoundOn[]) => {
  const [first, second] = rounds;
  if (rounds.length > 2) {
    return `${first?.name} and ${rounds.length - 1} more`;
  }
  return second ? `${first?.name} and ${second.name}` : (first?.name ?? "");
};

/**
 * Sends a prompt as rounds of variations (ADR 0002: on the person's Send), one per page and
 * container its chips attach, at the count Ask an agent was left at, the text as what should
 * vary. Different's go to this chat, one after another; Fresh's to a new chat in front, which
 * has never seen the originals, this chat getting a line that links to it. Whether every round
 * was sent; one that could not be is said by the editor.
 */
export const sendRounds = async (
  thread: Thread,
  start: StartFrom,
  text: string,
  chips: readonly Chip[],
  more: readonly PromptAttachment[] = []
): Promise<boolean> => {
  const { context, rounds } = roundsOf(chips);
  const attachments = [...attachmentsOf(context), ...more];
  const takes = takesForMore();
  const tasks = rounds.map((r) => variationsTask(r.target, takes, text, start));
  const [first, ...rest] = tasks;
  if (first === undefined) {
    return false;
  }
  let chat: string | null = thread.id;
  if (start.distance === "fresh") {
    chat = await runTask(first, `Variations of ${subjectOf(rounds)}`, {
      attachments,
      from: thread.id,
    });
  } else if (!(await runTaskIn(thread.id, first, attachments))) {
    return false;
  }
  if (chat === null) {
    return false;
  }
  for (const task of rest) {
    // biome-ignore lint/performance/noAwaitInLoops: the rounds queue in the chat in the order attached.
    if (!(await runTaskIn(chat, task, attachments))) {
      return false;
    }
  }
  return true;
};
