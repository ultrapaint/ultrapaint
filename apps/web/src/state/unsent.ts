/**
 * Whether the editor holds something the person began and that is kept nowhere else (ADR 0005): a
 * message, a comment, an answer to an agent, colours not applied. The desktop app lets a page
 * nobody looks at go after a while, and never one that holds any.
 *
 * What lives in a store is read from it. A form whose text is its own says so while it is drawn
 * (`unsent-forms.ts`). A field that saves as it loses the focus holds nothing: leaving saves it.
 */
import { useAnswers } from "./answers.ts";
import { useAttachments } from "./attachments.ts";
import { useBoard } from "./board.ts";
import { usePendingColors } from "./color-system-draft.ts";
import { useCommitDraft } from "./commit-draft.ts";
import { useDrafts } from "./drafts.ts";
import { useLookPage } from "./look-page.ts";
import { useQueuedEdits } from "./queued-edit.ts";
import { useUnsentForms } from "./unsent-forms.ts";

/** A store, and whether what it has now is unsent. */
const held = <T>(
  store: {
    getState: () => T;
    subscribe: (changed: () => void) => () => void;
  },
  holds: (state: T) => boolean
) => ({
  holds: () => holds(store.getState()),
  subscribe: store.subscribe,
});

/** Everywhere something unsent is held. */
const HELD = [
  held(useUnsentForms, (s) => s.holding > 0),
  held(useDrafts, (s) => Object.keys(s.byThread).length > 0),
  held(useAttachments, (s) =>
    Object.values(s.byThread).some((chips) => chips.length > 0)
  ),
  held(useQueuedEdits, (s) => Object.keys(s.byThread).length > 0),
  held(useAnswers, (s) =>
    Object.values(s.drafts).some(
      (d) =>
        d.busy ||
        Object.values(d.picked).some((answer) => answer.length > 0) ||
        Object.values(d.other).some((text) => text !== "")
    )
  ),
  held(usePendingColors, (s) => s.pending !== null),
  held(useBoard, (s) => s.guideDraft !== null),
  held(
    useCommitDraft,
    (s) => s.message.trim() !== "" || s.ticked.size > 0 || s.unticked.size > 0
  ),
  // The look tried on the look page is written only once it is chosen.
  held(useLookPage, (s) => s.open),
];

/** Whether anything is held now. */
export const holdsUnsent = () => HELD.some((one) => one.holds());

/** Calls `changed` whenever what is held may have changed, until the answer is called. */
export const followUnsent = (changed: () => void) => {
  const stops = HELD.map((one) => one.subscribe(changed));
  return () => {
    for (const stop of stops) {
      stop();
    }
  };
};
