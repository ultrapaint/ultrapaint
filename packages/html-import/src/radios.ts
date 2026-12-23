/**
 * The radios of one question as the system component RadioGroup (ADR 0010): their labels its
 * options, the chosen one its value, a fieldset's legend its label. Pure, and reads the DOM it is
 * given.
 */
import { isDisabled, isUnread } from "./controls.ts";
import {
  type DrawnControls,
  isChosenByRole,
  isOffByRole,
  wordsByRole,
} from "./drawn-controls.ts";
import { partsOf } from "./drawn-pairs.ts";
import {
  collapsed,
  control,
  type Drawn,
  every,
  HELD,
  hiddenNameOf,
  holdsOnly,
  isSvg,
  labelsOf,
  linesOf,
  NATIVE,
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
const GROUP = "[role=radiogroup]";
/** What no option says, wherever it is in the group: a picture, or a line between two. */
const DRAWN = "hr, svg";

const isRadio = (element: Element) =>
  written(element, "type")?.toLowerCase() === "radio";

/** What a page draws for its radios. */
export type DrawnRadios = Pick<DrawnControls, "drawings" | "twins">;

interface Option {
  /** The boxes the page draws for it; none for one a browser draws. */
  readonly boxes: readonly Element[];
  readonly isChosen: boolean;
  readonly isOff: boolean;
  readonly label: Element;
  readonly radio: Element;
  /** The hidden radio a form sends for one that is drawn by its role. */
  readonly twin?: Element | undefined;
  readonly words: string;
}

/** The label of a radio, where `holder` holds and shows it. */
const labelIn = (radio: Element, holder: Element, drawn: Drawn) => {
  const label =
    radio.closest("label") ??
    labelsOf(radio).find((other) => holder.contains(other));
  return label && holder.contains(label) && showsIn(label, holder, drawn)
    ? label
    : undefined;
};

/** The one line of words a radio's label is; null for one that is more. */
const labelWords = (
  label: Element,
  radio: Element,
  twin: Element | undefined,
  drawn: Drawn
): string | null => {
  const lines = linesOf(shownNodes(label, drawn), drawn.apart(label), drawn);
  const holdsMore = [...label.querySelectorAll(`${HELD}, ${PRESSED}`)].some(
    (inner) => inner !== radio && inner !== twin
  );
  return lines.length > 1 || holdsMore ? null : (lines[0] ?? null);
};

/** A radio with its words; null for one whose label is more than a line, or is not in `holder`. */
const optionOf = (
  radio: Element,
  holder: Element,
  { drawings }: DrawnRadios,
  drawn: Drawn
): Option | null => {
  const drawing = drawings.get(radio);
  const label = labelIn(radio, holder, drawn);
  const words = label && labelWords(label, radio, undefined, drawn);
  return !(label && words) || (isUnread(radio) && !drawing)
    ? null
    : {
        boxes: drawing ? partsOf(drawing) : [],
        isChosen: radio.hasAttribute("checked"),
        isOff: isDisabled(radio, FIELDSET),
        label,
        radio,
        words,
      };
};

/** An element whose role says it is a radio, with its words: its own, or its label's. */
const optionByRole = (
  radio: Element,
  holder: Element,
  { twins }: DrawnRadios,
  drawn: Drawn
): Option | null => {
  const twin = twins.get(radio);
  const own = wordsByRole(radio, twin, drawn);
  const label = own === "" ? labelIn(radio, holder, drawn) : radio;
  const words = own || (label && labelWords(label, radio, twin, drawn));
  return own === null || !(label && words)
    ? null
    : {
        boxes: [radio],
        isChosen: isChosenByRole(radio, twin),
        isOff: isOffByRole(radio, twin),
        label,
        radio,
        twin,
        words,
      };
};

/** The radios an element shows, when they are all those of one question; none for any other. */
const questionIn = (
  element: Element,
  { drawings, twins }: DrawnRadios,
  drawn: Drawn
): readonly Element[] => {
  const twinned = new Set(twins.values());
  const isIn = (input: Element, root: Element) =>
    isRadio(input) &&
    !twinned.has(input) &&
    (drawings.has(input) || showsIn(input, root, drawn));
  const radios = [...element.querySelectorAll("input")].filter((input) =>
    isIn(input, element)
  );
  /** Whether one that is hidden, with no drawing, still has its words shown. */
  const isLabelled = (input: Element) =>
    isRadio(input) &&
    !twinned.has(input) &&
    labelsOf(input).some((label) => showsIn(label, body, drawn));
  const { body } = element.ownerDocument;
  const [first] = radios;
  const name = first && written(first, "name");
  if (!name || radios.some((radio) => written(radio, "name") !== name)) {
    return [];
  }
  const isElsewhere = [
    ...(first.closest("form") ?? body).querySelectorAll("input"),
  ].some(
    (input) =>
      written(input, "name") === name &&
      !element.contains(input) &&
      (isIn(input, body) || isLabelled(input))
  );
  return isElsewhere ? [] : radios;
};

/** The radios by their role of the group an element is or is in, when it shows all of them. */
const byRoleIn = (element: Element, drawn: Drawn): readonly Element[] => {
  const all = [
    ...(element.closest(GROUP)?.querySelectorAll("[role=radio]") ?? []),
  ].filter((radio) => !radio.matches(NATIVE));
  return all.every(
    (radio) =>
      element !== radio &&
      element.contains(radio) &&
      showsIn(radio, element, drawn)
  )
    ? all
    : [];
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
  const parts = options.flatMap(({ label, twin, radio }) => [
    label,
    radio,
    ...(twin ? [twin] : []),
  ]);
  const isRadioIn = (box: Element) =>
    options.some(({ radio }) => box.contains(radio));
  const isOfRadio = (inner: Element) =>
    options.some(({ boxes }) => boxes.some((box) => box.contains(inner)));
  /** Whether it is a picture, or a fill or a line with no words in it, as a colour's swatch is. */
  const isPicture = (inner: Element) =>
    inner.matches(DRAWN) ||
    drawn.pictured(inner) ||
    (drawn.painted(inner) &&
      !isRadioIn(inner) &&
      shownWords(inner, drawn) === "");
  return (
    holdsOnly(element, new Set(legend ? [...parts, legend] : parts), drawn) &&
    !legend?.querySelector(`${HELD}, ${PRESSED}`) &&
    !shownInside(element, drawn).some(
      (inner) => !isOfRadio(inner) && isPicture(inner)
    )
  );
};

/** Whether what is drawn for the options tells them apart, as a colour to choose does: more than whether each is chosen. */
const areSwatches = (options: readonly Option[], drawn: Drawn) => {
  const isWordless = (inner: Element) => shownWords(inner, drawn) === "";
  /** The boxes of an option, and each box in those with no words. */
  const wordlessIn = (boxes: readonly Element[]) =>
    boxes.flatMap((box) =>
      shownInside(box, drawn).filter(
        (inner) => inner === box || isWordless(inner)
      )
    );
  /** What an option is filled with. */
  const fillsOf = (boxes: readonly Element[]) =>
    wordlessIn(boxes).map(drawn.fill).join(" ");
  /** The pictures drawn for an option. */
  const signOf = (boxes: readonly Element[]) =>
    boxes
      .flatMap((box) => shownInside(box, drawn))
      .filter(isSvg)
      .map((svg) => svg.innerHTML)
      .join(" ");
  const markOf = ([, mark]: readonly Element[]) => mark;
  /** Where the middle of an option's mark is: a layout to choose has a pane in its own place. */
  const placeOf = (boxes: readonly Element[]) => {
    const mark = markOf(boxes);
    if (!mark) {
      return "";
    }
    const { x, y } = drawn.placedAt(mark);
    const { height = 0, width = 0 } = drawn.size(mark) ?? {};
    const middleOf = (place: typeof x, length: number) =>
      typeof place === "number" ? place + length / 2 : place;
    return `${middleOf(x, width)} ${middleOf(y, height)}`;
  };
  const sizeOf = (boxes: readonly Element[]) => {
    const mark = markOf(boxes);
    const size = mark && drawn.size(mark);
    return size ? `${size.width} ${size.height}` : "";
  };
  const resting = options.flatMap(({ boxes, isChosen, isOff }) =>
    boxes.length > 0 && !(isChosen || isOff) ? [boxes] : []
  );
  const [only, ...others] = resting;
  if (!only || others.length > 0) {
    return [fillsOf, signOf, placeOf, sizeOf].some(
      (seen) => new Set(resting.map(seen)).size > 1
    );
  }
  // Beside the chosen one alone, a box of one colour and no line is a colour, not a box to tick.
  const chosen = options.find(({ isChosen }) => isChosen)?.boxes ?? [];
  if (chosen.length === 0) {
    return false;
  }
  const isColoured =
    fillsOf(chosen) !== fillsOf(only) &&
    wordlessIn(only).some(
      (inner) =>
        isWordless(inner) && drawn.fill(inner) !== "" && !drawn.lined(inner)
    );
  const isMoved =
    markOf(only) !== undefined &&
    markOf(chosen) !== undefined &&
    placeOf(only) !== placeOf(chosen);
  return (
    isColoured ||
    isMoved ||
    (signOf(only) !== "" && signOf(chosen) !== signOf(only))
  );
};

/** What a group, the boxes around its options and their radios say of its state. */
const stateOf = (
  boxes: readonly Element[],
  options: readonly Option[],
  isOff: boolean
) => ({
  disabled: isOff || undefined,
  invalid:
    [...boxes, ...options.map(({ radio }) => radio)].some(
      (part) => part.getAttribute("aria-invalid") === "true"
    ) || undefined,
});

/** The name of the radios of a question, which is one. */
const nameIn = (radios: readonly Element[]): string | undefined => {
  const [name, ...others] = new Set(
    radios.map((radio) => written(radio, "name"))
  );
  return others.length === 0 ? name : undefined;
};

/** The options an element shows, each with its words, and what says of itself that it is their group. */
const optionsIn = (
  element: Element,
  drawnRadios: DrawnRadios,
  drawn: Drawn
) => {
  const inputs = questionIn(element, drawnRadios, drawn);
  // What a group by its role says is its own, wherever its radios are in it.
  const roles = inputs.length > 0 ? [] : byRoleIn(element, drawn);
  const options = every([
    ...inputs.map((radio) => optionOf(radio, element, drawnRadios, drawn)),
    ...roles.map((radio) => optionByRole(radio, element, drawnRadios, drawn)),
  ]);
  const words = new Set(options?.map((option) => option.words));
  return !options || options.length < 2 || words.size < options.length
    ? null
    : {
        group: roles.length > 0 ? element.closest(GROUP) : null,
        options,
        words: [...words],
      };
};

/**
 * An element as the RadioGroup it is: the innermost one around two radios or more of one name and
 * their labels, a fieldset around that one and its legend, or one that shows all the radios of a
 * group by its role. Null for one holding anything else, so that no words, picture or field are
 * lost.
 */
export const radioGroupOf = (
  element: Element,
  drawnRadios: DrawnRadios,
  drawn: Drawn
): RadioGroup | null => {
  const found = optionsIn(element, drawnRadios, drawn);
  const holder = innermostAround(
    found?.options.flatMap(({ label, radio }) => [label, radio]) ?? []
  );
  const legend = legendOf(element);
  if (
    !(
      found &&
      holder &&
      (holder === element || legend || found.group) &&
      !areSwatches(found.options, drawn) &&
      isOnly(element, found.options, legend, drawn)
    )
  ) {
    return null;
  }
  const { options, words } = found;
  const group = found.group ?? element;
  const off = options.filter((option) => option.isOff);
  const isOff =
    off.length === options.length ||
    group.getAttribute("aria-disabled") === "true";
  // The radios its form sends.
  const sent = options.flatMap(({ twin, radio }) =>
    isRadio(radio) ? [radio] : (twin ?? [])
  );
  const question = legend && drawn.shown(legend) && shownWords(legend, drawn);
  const direction = drawn.direction(holder);
  const isRow =
    direction === "row" ||
    group.getAttribute("aria-orientation") === "horizontal";
  return {
    ...control("RadioGroup", {
      ...stateOf([group, element, holder], options, isOff),
      items: words,
      label: question || undefined,
      name: nameIn(sent),
      orientation: isRow ? "horizontal" : undefined,
      value: options.findLast(({ isChosen }) => isChosen)?.words,
    }),
    layerName: question
      ? undefined
      : (hiddenNameOf(group, drawn) ??
        hiddenNameOf(holder, drawn) ??
        (legend && collapsed(legend.textContent))),
    left: {
      grid: drawn.apart(holder) && direction === null ? 1 : 0,
      inline: shownInside(element, drawn).filter(drawn.formats).length,
      itemDetail: isOff ? 0 : off.length,
      reversed: drawn.reversed(holder) ? 1 : 0,
    },
    stoodInFor: sent,
  };
};
