/**
 * A dialog that asks before it goes on (`role="alertdialog"`) as the system component AlertDialog
 * (ADR 0010): its title, what it says and its answers its props, what else it holds its children.
 * Pure, and reads the DOM it is given.
 */
import {
  attribute,
  collapsed,
  control,
  type Drawn,
  HELD,
  holdsOnly,
  LETTER_RE,
  type Named,
  namedBy,
  PRESSED,
  shownWords,
  showsIn,
} from "./markup.ts";

/** A component that takes some of what an element holds as its props: the rest is its children. */
export interface Holder extends Named {
  readonly taken: readonly Element[];
}

const HEADINGS = "h1, h2, h3, h4, h5, h6, [role=heading]";
/** What makes an element more than a line of words. */
const BLOCKS = `address, blockquote, div, dl, ol, p, pre, section, table, ul, ${HEADINGS}, ${HELD}, ${PRESSED}`;
const ANSWERS =
  "button, [role=button], input[type=button], input[type=reset], input[type=submit]";
/** Bars, whose buttons answer nothing. */
const BARS = "[role=menubar], [role=toolbar], nav";
/** The words of an answer that goes back. */
const CANCELS_RE = /^(?:cancel|close|dismiss|go back|keep|no|not now)\b/i;

const answerWords = (answer: Element, drawn: Drawn) =>
  answer.matches("input")
    ? (attribute(answer, "value") ?? "")
    : shownWords(answer, drawn);

/**
 * A dialog's answers, in the order they are drawn: its last button and those right beside it, each
 * alone in its box or not. Any other button is among what the dialog holds.
 */
const answersOf = (dialog: Element, drawn: Drawn): Element[] => {
  const buttons = [...dialog.querySelectorAll(ANSWERS)].filter(
    (button) =>
      showsIn(button, dialog, drawn) &&
      !button.parentElement?.closest(BARS) &&
      LETTER_RE.test(answerWords(button, drawn))
  );
  const last = buttons.at(-1);
  if (!last) {
    return [];
  }
  let box = last;
  while (
    box.parentElement &&
    box.parentElement !== dialog &&
    holdsOnly(box.parentElement, new Set([last]), drawn)
  ) {
    box = box.parentElement;
  }
  const answers = [last];
  for (
    let beside = box.previousElementSibling;
    beside;
    beside = beside.previousElementSibling
  ) {
    const at = beside;
    const answer = buttons.find((button) => at.contains(button));
    if (answer && (answer === at || holdsOnly(at, new Set([answer]), drawn))) {
      answers.unshift(answer);
    } else if (drawn.shown(at)) {
      break;
    }
  }
  return box.parentElement && drawn.reversed(box.parentElement)
    ? answers.reverse()
    : answers;
};

/**
 * An alert dialog, open; null for any other element, for one without a title, and for one with no
 * answer or more than two.
 */
export const alertDialogOf = (dialog: Element, drawn: Drawn): Holder | null => {
  if (dialog.getAttribute("role") !== "alertdialog") {
    return null;
  }
  const isLine = (element: Element | undefined): element is Element =>
    element !== undefined &&
    dialog.contains(element) &&
    !element.querySelector(BLOCKS) &&
    collapsed(element.textContent) !== "";
  const heading = [
    namedBy(dialog, "aria-labelledby"),
    ...dialog.querySelectorAll(HEADINGS),
  ].find(isLine);
  const title = heading
    ? collapsed(heading.textContent)
    : attribute(dialog, "aria-label");
  const described = namedBy(dialog, "aria-describedby");
  const said = [
    described,
    ...(described?.querySelectorAll("p") ?? []),
    ...dialog.querySelectorAll("p"),
  ].find(
    (line) => isLine(line) && line !== heading && showsIn(line, dialog, drawn)
  );
  const answers = answersOf(dialog, drawn);
  const spoken = answers.map((answer) => answerWords(answer, drawn));
  const [first, second] = spoken;
  if (!(title && first) || answers.length > 2) {
    return null;
  }
  const swapped =
    second !== undefined && CANCELS_RE.test(second) && !CANCELS_RE.test(first);
  const [cancel, action] =
    second === undefined || swapped ? [second ?? "", first] : [first, second];
  return {
    ...control("AlertDialog", {
      action,
      cancel,
      description: said && shownWords(said, drawn),
      open: true,
      title,
    }),
    taken: [heading, said, ...answers].filter((part) => part !== undefined),
  };
};
