/**
 * The radios of one question as the system component RadioGroup (ADR 0010): their labels its
 * options, the chosen one its value, a fieldset's legend its label. Pure, and reads the DOM it is
 * given.
 */
import { isDisabled, isUnread } from "./controls.ts";
import {
  collapsed,
  control,
  type Drawn,
  every,
  HELD,
  hiddenNameOf,
  holdsOnly,
  labelsOf,
  linesOf,
  type Named,
  PRESSED,
  shownInside,
  shownNodes,
  shownWords,
  showsIn,
  tagOf,
  written,
} from "./markup.ts";

const FIELDSET = "fieldset";
/** What no option says, wherever it is in the group: a picture, or a line between two. */
const DRAWN = "hr, svg";

const isRadio = (element: Element) =>
  written(element, "type")?.toLowerCase() === "radio";

interface Option {
  readonly label: Element;
  readonly radio: Element;
  readonly words: string;
}

/** A radio with the one line of words its label is; null for one whose label is more, or is not in `holder`. */
const optionOf = (
  radio: Element,
  holder: Element,
  drawn: Drawn
): Option | null => {
  const label =
    radio.closest("label") ??
    labelsOf(radio).find((other) => holder.contains(other));
  if (
    !(label && holder.contains(label) && showsIn(label, holder, drawn)) ||
    isUnread(radio)
  ) {
    return null;
  }
  const lines = linesOf(shownNodes(label, drawn), drawn.apart(label), drawn);
  const holdsMore = [...label.querySelectorAll(`${HELD}, ${PRESSED}`)].some(
    (inner) => inner !== radio
  );
  const [words] = lines;
  return words === undefined || lines.length > 1 || holdsMore
    ? null
    : { label, radio, words };
};

/** The radios an element shows, when they are all those of one question; none for any other. */
const questionIn = (element: Element, drawn: Drawn): readonly Element[] => {
  const radios = [...element.querySelectorAll("input")].filter(
    (input) => isRadio(input) && showsIn(input, element, drawn)
  );
  const [first] = radios;
  const name = first && written(first, "name");
  if (!name || radios.some((radio) => written(radio, "name") !== name)) {
    return [];
  }
  const { body } = element.ownerDocument;
  const isElsewhere = [
    ...(first.closest("form") ?? body).querySelectorAll("input"),
  ].some(
    (input) =>
      isRadio(input) &&
      written(input, "name") === name &&
      !element.contains(input) &&
      showsIn(input, body, drawn)
  );
  return isElsewhere ? [] : radios;
};

/** The innermost element around all of some. */
const innermostAround = (elements: readonly Element[]): Element | null => {
  let box = elements[0]?.parentElement ?? null;
  while (box && !elements.every((element) => box?.contains(element))) {
    box = box.parentElement;
  }
  return box;
};

/** What the radios of a question come in as. */
export interface RadioGroup extends Named {
  /** What it is called for screen readers alone. */
  readonly layerName: string | undefined;
}

const legendOf = (element: Element) =>
  tagOf(element) === FIELDSET
    ? [...element.children].find((child) => tagOf(child) === "legend")
    : undefined;

/** Whether an element shows the options and the legend and nothing else. */
const isOnly = (
  element: Element,
  options: readonly Option[],
  legend: Element | undefined,
  drawn: Drawn
): boolean => {
  const parts = options.flatMap(({ label, radio }) => [label, radio]);
  const isRadioIn = (box: Element) =>
    options.some(({ radio }) => box.contains(radio));
  /** Whether it is a picture, or a fill or a line with no words in it, as a colour's swatch is. */
  const isDrawing = (inner: Element) =>
    inner.matches(DRAWN) ||
    drawn.pictured(inner) ||
    (drawn.painted(inner) &&
      !isRadioIn(inner) &&
      shownWords(inner, drawn) === "");
  return (
    holdsOnly(element, new Set(legend ? [...parts, legend] : parts), drawn) &&
    !legend?.querySelector(`${HELD}, ${PRESSED}`) &&
    !shownInside(element, drawn).some(isDrawing)
  );
};

/**
 * An element as the RadioGroup it is: the innermost one around two radios or more of one name and
 * their labels, or a fieldset around that one and its legend. Null for one holding anything else,
 * so that no words, picture or field are lost.
 */
export const radioGroupOf = (
  element: Element,
  drawn: Drawn
): RadioGroup | null => {
  const radios = questionIn(element, drawn);
  const options = every(radios.map((radio) => optionOf(radio, element, drawn)));
  const words = new Set(options?.map((option) => option.words));
  if (!options || options.length < 2 || words.size < options.length) {
    return null;
  }
  const holder = innermostAround(
    options.flatMap(({ label, radio }) => [label, radio])
  );
  const legend = legendOf(element);
  if (
    !(
      holder &&
      (holder === element || legend) &&
      isOnly(element, options, legend, drawn)
    )
  ) {
    return null;
  }
  const parts = [element, holder, ...radios];
  const disabled = radios.filter((radio) => isDisabled(radio, FIELDSET));
  const question = legend && drawn.shown(legend) && shownWords(legend, drawn);
  const direction = drawn.direction(holder);
  return {
    ...control("RadioGroup", {
      disabled: disabled.length === radios.length || undefined,
      invalid:
        parts.some((part) => part.getAttribute("aria-invalid") === "true") ||
        undefined,
      items: [...words],
      label: question || undefined,
      name: radios[0] && written(radios[0], "name"),
      orientation: direction === "row" ? "horizontal" : undefined,
      value: options.findLast(({ radio }) => radio.hasAttribute("checked"))
        ?.words,
    }),
    layerName: question
      ? undefined
      : (hiddenNameOf(element, drawn) ??
        hiddenNameOf(holder, drawn) ??
        (legend && collapsed(legend.textContent))),
    left: {
      grid: drawn.apart(holder) && direction === null ? 1 : 0,
      inline: shownInside(element, drawn).filter(drawn.formats).length,
      itemDetail: disabled.length < radios.length ? disabled.length : 0,
      reversed: drawn.reversed(holder) ? 1 : 0,
    },
  };
};
