/**
 * A number names a row of a question, in its card and in the empty composer alike (ADR 0019). In
 * the composer it picks that option of the question the agent waits on and takes the focus to it,
 * so Enter sends it, or puts the caret in the last row: the number alone, sent as a message, would
 * let the question go.
 */

import { useAgents } from "../state/agents.ts";
import { draftOf, pick, useAnswers } from "../state/answers.ts";
import { holdingQuestionOf, takesTyping } from "./answers.ts";

const DIGIT = /^[1-9]$/;

/** The row a key names, from 0; -1 for a key that is no row's. */
export const rowOfKey = (key: string) =>
  DIGIT.test(key) ? Number(key) - 1 : -1;

interface Key {
  altKey: boolean;
  ctrlKey: boolean;
  key: string;
  metaKey: boolean;
}

export const pickByNumber = (e: Key, threadId: string) => {
  const at = rowOfKey(e.key);
  if (at < 0 || e.altKey || e.ctrlKey || e.metaKey) {
    return false;
  }
  const item = holdingQuestionOf(useAgents.getState().items[threadId] ?? []);
  const step = item ? draftOf(useAnswers.getState().drafts, item.id).step : 0;
  const question = item?.questions[step];
  if (!(item && question)) {
    return false;
  }
  const card = `[data-question="${CSS.escape(item.id)}"]`;
  const option = question.options[at];
  if (option) {
    pick(item.id, question, option.id);
    document
      .querySelectorAll<HTMLElement>(`${card} button[aria-pressed]`)
      [at]?.focus();
    return true;
  }
  if (at > 0 && at === question.options.length && takesTyping(question)) {
    document.querySelector<HTMLElement>(`${card} textarea`)?.focus();
    return true;
  }
  return false;
};
