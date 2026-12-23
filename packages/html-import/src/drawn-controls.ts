/**
 * The controls a page draws itself, as the system components they are (ADR 0010): a box or a track
 * drawn over a checkbox it hides, and an element whose `role` says it is one. What each holds and
 * its state are read as those of the control it stands for (`controls`). Null, or no drawing, for
 * anything a component could not say whole, which stays the boxes it is. Pure, and reads the DOM it
 * is given.
 */
import { fieldOf, isDisabled, isUnread } from "./controls.ts";
import {
  collapsed,
  control,
  type Drawn,
  HELD,
  hiddenNameOf,
  isIcon,
  isNamedInView,
  isSvg,
  labelsOf,
  linesOf,
  MARK_RE,
  type Named,
  PRESSED,
  shownInside,
  shownNodes,
  shownWords,
  tagOf,
  written,
} from "./markup.ts";

/** How many times as wide as it is tall a drawing is, at least, to be a switch's track. */
const TRACK_RATIO = 1.5;
/** The arrow a list draws after what it shows, in a line with it. */
const ARROW_RE = /\s*[\u2193\u25BC\u25BE\u2304]\uFE0E?$/u;
const ROLES: Readonly<Record<string, string>> = {
  checkbox: "Checkbox",
  combobox: "Select",
  switch: "Switch",
};
/** The controls a page hides to draw them itself. */
const HIDEABLE = new Set(["checkbox", "radio", "select"]);
const BY_ROLE = "[role=checkbox], [role=combobox], [role=radio], [role=switch]";
/** What a drawing cannot hold: a field, a picture of its own, what is pressed, another control. */
const MORE_THAN_DRAWN = `${HELD}, ${PRESSED}, ${BY_ROLE}`;

/** A control a page draws itself. */
export interface DrawnControl extends Named {
  /** What its layer is called; undefined where words that are shown name it, or none do. */
  readonly name: string | undefined;
  /** The control hidden under it, with the box that hides it when that one does. */
  readonly stoodInFor: readonly Element[];
}

export interface DrawnControls {
  /** Each by the element that draws it. */
  readonly controls: ReadonlyMap<Element, DrawnControl>;
  /** The one drawing of each checkbox and radio that is hidden for it. */
  readonly drawings: ReadonlyMap<Element, Element>;
  /** The control hidden for each element whose role says it is one. */
  readonly mirrors: ReadonlyMap<Element, Element>;
}

const roleOf = (element: Element) =>
  written(element, "role")?.toLowerCase() ?? "";

const typeOf = (field: Element) =>
  tagOf(field) === "select"
    ? "select"
    : (written(field, "type")?.toLowerCase() ?? "");

/** What hides a field: the field itself, or the box around it alone. */
const hiderOf = (field: Element, drawn: Drawn): Element | null => {
  const box = field.parentElement;
  if (
    box &&
    box.children.length === 1 &&
    collapsed(box.textContent) === collapsed(field.textContent) &&
    drawn.unseen(box)
  ) {
    return box;
  }
  return isUnread(field) || drawn.unseen(field) ? field : null;
};

/** Whether all that is around an element shows, read from the outermost, as what is in a hidden one is not read. */
const isAroundShown = (element: Element, drawn: Drawn): boolean => {
  const around = element.parentElement;
  return !around || (isAroundShown(around, drawn) && drawn.shown(around));
};

/** Each box, radio and select a page hides where what is around it shows, by what hides it. */
const hiddenIn = (body: Element, drawn: Drawn): Map<Element, Element> => {
  const hidden = new Map<Element, Element>();
  const fields = [...body.querySelectorAll("input, select")].filter((field) =>
    HIDEABLE.has(typeOf(field))
  );
  for (const field of fields) {
    const box = field.parentElement ?? body;
    const hider = isAroundShown(box, drawn) ? hiderOf(field, drawn) : null;
    if (hider && (hider === box || drawn.shown(box))) {
      hidden.set(field, hider);
    }
  }
  return hidden;
};

/** Elements in the order of their markup. */
const inOrder = (elements: readonly Element[]) =>
  [...elements].sort((a, b) =>
    // biome-ignore lint/suspicious/noBitwiseOperators: a set of flags, as the DOM gives it.
    a.compareDocumentPosition(b) & a.DOCUMENT_POSITION_FOLLOWING ? -1 : 1
  );

/**
 * Which of `others` is of each of `ones`: the only one of an only one, or the next to each where
 * they come in turn. Null where it cannot be told.
 */
const inTurn = (
  ones: readonly Element[],
  others: readonly Element[]
): Map<Element, Element> | null => {
  const all = inOrder([...ones, ...others]);
  const isOne = (at: number) => ones.includes(all[at] as Element);
  const isInTurn =
    ones.length === others.length &&
    all.every((_, at) => isOne(at) === isOne(at % 2));
  if (!isInTurn) {
    return null;
  }
  const [first, second] = [inOrder(ones), inOrder(others)];
  return new Map(
    first.flatMap((one, at) => {
      const other = second[at];
      return other ? [[one, other] as const] : [];
    })
  );
};

/** Whether an element is what a page draws for a control: a box with a fill or a line, a tick in it at most. */
const isDrawing = (
  element: Element,
  hidden: ReadonlyMap<Element, Element>,
  drawn: Drawn
): boolean => {
  if (
    !(drawn.size(element) && drawn.painted(element)) ||
    element.matches(MORE_THAN_DRAWN) ||
    shownWords(element, drawn) !== ""
  ) {
    return false;
  }
  const held = [...element.querySelectorAll(MORE_THAN_DRAWN)];
  const inside = shownInside(element, drawn);
  return (
    held.length <= 1 &&
    held.every((field) => hidden.has(field)) &&
    inside.filter(isSvg).length <= 1 &&
    !inside.some(drawn.pictured)
  );
};

/** The drawings in an element, itself one of them; what is in one is a part of it. */
const drawingsIn = (
  element: Element,
  hidden: ReadonlyMap<Element, Element>,
  drawn: Drawn
): Element[] => {
  if (!drawn.shown(element) || element.matches(MORE_THAN_DRAWN)) {
    return [];
  }
  if (isDrawing(element, hidden, drawn)) {
    return [element];
  }
  return tagOf(element) === "svg"
    ? []
    : [...element.children].flatMap((child) =>
        drawingsIn(child, hidden, drawn)
      );
};

/** The drawings of what an element holds hidden: all in a label, and in any other what is beside its words. */
const drawingsAround = (
  scope: Element,
  hidden: ReadonlyMap<Element, Element>,
  drawn: Drawn
): Element[] =>
  tagOf(scope) === "label" || isDrawing(scope, hidden, drawn)
    ? drawingsIn(scope, hidden, drawn)
    : [...scope.children]
        .filter(
          (child) => tagOf(child) !== "label" && shownWords(child, drawn) === ""
        )
        .flatMap((child) => drawingsIn(child, hidden, drawn));

/**
 * The one drawing of each checkbox and radio a page hides: in its label, or beside it in the
 * element that holds both. A field with none or several has none here.
 */
const drawingsOf = (
  hidden: ReadonlyMap<Element, Element>,
  drawn: Drawn
): Map<Element, Element> => {
  const scopes = new Map<Element, Element[]>();
  for (const [field, hider] of hidden) {
    const scope = field.closest("label") ?? hider.parentElement;
    if (scope && typeOf(field) !== "select") {
      scopes.set(scope, [...(scopes.get(scope) ?? []), field]);
    }
  }
  const drawings = new Map<Element, Element>();
  for (const [scope, fields] of scopes) {
    const found = drawingsAround(scope, hidden, drawn);
    const pairs = inTurn(fields, found);
    if (!pairs && found.length > 0) {
      continue;
    }
    for (const field of fields) {
      const pair = pairs?.get(field);
      const own = labelsOf(field)
        .filter((label) => label !== scope)
        .flatMap((label) => drawingsIn(label, hidden, drawn));
      const [only, ...others] = [...(pair ? [pair] : []), ...own];
      if (only && others.length === 0) {
        drawings.set(field, only);
      }
    }
  }
  return drawings;
};

/** Whether an element shows more than one line of words and what is drawn in it for a control. */
const isCard = (card: Element, drawing: Element, drawn: Drawn): boolean => {
  const inside = shownInside(card, drawn).filter(
    (inner) => !drawing.contains(inner)
  );
  return (
    linesOf(shownNodes(card, drawn), drawn.apart(card), drawn).length > 1 ||
    inside.some(
      (inner) => inner.matches("img, picture, svg") || drawn.pictured(inner)
    )
  );
};

/** A checkbox a page hides, as the component its drawing is of; null for one whose label is a card. */
const checkboxOf = (
  field: Element,
  hider: Element,
  drawing: Element,
  drawn: Drawn
): DrawnControl | null => {
  const named = fieldOf(field);
  const { height = 0, width = 0 } = drawn.size(drawing) ?? {};
  const isTrack = width >= height * TRACK_RATIO;
  const isPlain = !shownInside(drawing, drawn).some(isSvg);
  const isSwitch = named?.component === "Switch" || isTrack;
  // A row of settings has a switch beside its lines, which stay; a card is itself what is chosen.
  const isBeside = named?.component === "Switch" || (isTrack && isPlain);
  const isInCard = labelsOf(field).some(
    (label) => label.contains(drawing) && isCard(label, drawing, drawn)
  );
  return named && (isBeside || !isInCard)
    ? {
        ...named,
        component: isSwitch ? "Switch" : "Checkbox",
        name: hiddenNameOf(field, drawn),
        stoodInFor: [field, hider],
      }
    : null;
};

/** The controls hidden for the elements whose role says they are one: in each, or beside it. */
const mirrorsOf = (
  elements: readonly Element[],
  hidden: ReadonlyMap<Element, Element>
): Map<Element, Element> => {
  const mirrors = new Map<Element, Element>();
  const typed = (element: Element) =>
    ({ combobox: "select", radio: "radio" })[roleOf(element)] ?? "checkbox";
  for (const element of elements) {
    if (mirrors.has(element)) {
      continue;
    }
    const type = typed(element);
    const inside = [...hidden.keys()].filter(
      (field) => element.contains(field) && typeOf(field) === type
    );
    if (inside.length > 0) {
      if (inside.length === 1 && inside[0]) {
        mirrors.set(element, inside[0]);
      }
      continue;
    }
    const isBeside = (other: Element | undefined) =>
      other?.parentElement === element.parentElement;
    const pairs = inTurn(
      elements.filter((other) => isBeside(other) && typed(other) === type),
      [...hidden]
        .filter(([field, hider]) => isBeside(hider) && typeOf(field) === type)
        .map(([field]) => field)
    );
    for (const [other, field] of pairs ?? []) {
      mirrors.set(other, field);
    }
  }
  return mirrors;
};

/** The one line of words a control that is drawn shows; null for one that holds more than a control does. */
export const drawnWords = (
  element: Element,
  mirror: Element | undefined,
  drawn: Drawn
): string | null => {
  const lines = linesOf(
    shownNodes(element, drawn).filter((node) => node !== mirror),
    drawn.apart(element),
    drawn
  ).filter((line) => !MARK_RE.test(line));
  const inside = shownInside(element, drawn);
  const holdsMore =
    [...element.querySelectorAll(MORE_THAN_DRAWN)].some(
      (inner) => inner !== mirror
    ) ||
    inside.filter(isSvg).length > 1 ||
    inside.some(drawn.pictured);
  return holdsMore || lines.length > 1 ? null : (lines[0] ?? "");
};

/** Whether an element or the control under it says something of its state. */
const says = (
  name: string,
  element: Element,
  mirror: Element | undefined
): boolean =>
  [element, mirror].some((one) => one?.getAttribute(name) === "true");

/** Whether an element that is a control by its role is disabled, or the control under it is. */
export const isDrawnOff = (element: Element, mirror: Element | undefined) =>
  says("aria-disabled", element, mirror) ||
  [element, mirror].some((one) => one && isDisabled(one, "fieldset"));

/** Whether what is chosen is: as `aria-checked` says, else as the control under it is. */
export const isDrawnOn = (element: Element, mirror: Element | undefined) =>
  element.hasAttribute("aria-checked")
    ? element.getAttribute("aria-checked") === "true"
    : (mirror?.hasAttribute("checked") ?? false);

/** A select showing the words of what is drawn for it: its value, another of its options, or what it asks. */
const selectShowing = (select: Element, words: string): Named | null => {
  const named = fieldOf(select);
  if (named?.component !== "Select") {
    return null;
  }
  const { items, value, ...rest } = named.props;
  if (words === "" || words === value) {
    return named;
  }
  if (value !== undefined && select.querySelector("option[selected]")) {
    return null;
  }
  const isItem = Array.isArray(items) && items.includes(words);
  return {
    ...named,
    ...control(
      "Select",
      isItem
        ? { ...rest, items, value: words }
        : { ...rest, items, placeholder: words }
    ),
  };
};

/** What a control that is drawn and the one under it say of its state. */
const stateOf = (element: Element, mirror: Element | undefined) => ({
  disabled: isDrawnOff(element, mirror) || undefined,
  invalid: says("aria-invalid", element, mirror) || undefined,
});

/** An element that says it opens a list, as a Select with the options of the select its form sends. */
const listByRole = (
  element: Element,
  mirror: Element | undefined,
  drawn: Drawn
): Named | null => {
  const words = drawnWords(element, mirror, drawn);
  const svg = shownInside(element, drawn).find(isSvg);
  if (!mirror || words === null || (svg && isIcon(svg, element))) {
    return null;
  }
  const list = selectShowing(mirror, words.replace(ARROW_RE, ""));
  return (
    list && {
      ...control(list.component, {
        ...list.props,
        ...stateOf(element, mirror),
      }),
      left: list.left,
    }
  );
};

/** An element that says it is a checkbox or a switch, as that one, the words in it its label. */
const boxByRole = (
  component: string,
  element: Element,
  mirror: Element | undefined,
  drawn: Drawn
): Named | null => {
  const words = drawnWords(element, mirror, drawn);
  return words === null
    ? null
    : {
        ...control(component, {
          checked: isDrawnOn(element, mirror) || undefined,
          label: words || undefined,
          name: mirror && written(mirror, "name"),
          ...stateOf(element, mirror),
        }),
        looks: element.getAttribute("aria-checked") === "mixed",
      };
};

/** What an element that is a control by its role is called for screen readers alone. */
const nameByRole = (
  element: Element,
  mirror: Element | undefined,
  drawn: Drawn
): string | undefined => {
  const isNamed =
    shownWords(element, drawn) !== "" ||
    [element, mirror].some((one) => one && isNamedInView(one, drawn));
  return isNamed
    ? undefined
    : (hiddenNameOf(element, drawn) ??
        // The words in it for screen readers, which are those of its options in a list.
        (collapsed(mirror?.matches("select") ? "" : element.textContent) ||
          (mirror && hiddenNameOf(mirror, drawn))));
};

/** An element whose role says it is a control, as that one; null for one that holds more than it. */
const controlByRole = (
  element: Element,
  mirror: Element | undefined,
  hidden: ReadonlyMap<Element, Element>,
  drawn: Drawn
): DrawnControl | null => {
  const component = ROLES[roleOf(element)] ?? "";
  const named =
    component === "Select"
      ? listByRole(element, mirror, drawn)
      : boxByRole(component, element, mirror, drawn);
  return (
    named && {
      ...named,
      name: nameByRole(element, mirror, drawn),
      stoodInFor: mirror ? [mirror, hidden.get(mirror) ?? mirror] : [],
    }
  );
};

/** The controls the markup draws itself, for the components `has` says the project has. */
export const drawnControlsOf = (
  body: Element,
  has: (component: string) => boolean,
  drawn: Drawn
): DrawnControls => {
  const hidden = hiddenIn(body, drawn);
  const controls = new Map<Element, DrawnControl>();
  const add = (element: Element, found: DrawnControl | null) => {
    if (found && has(found.component)) {
      controls.set(element, found);
    }
  };
  const byRole = [...body.querySelectorAll(BY_ROLE)].filter(
    (element) =>
      !element.matches(HELD) &&
      isAroundShown(element, drawn) &&
      drawn.shown(element)
  );
  const mirrors = mirrorsOf(byRole, hidden);
  for (const element of byRole) {
    if (roleOf(element) !== "radio") {
      add(element, controlByRole(element, mirrors.get(element), hidden, drawn));
    }
  }
  const mirrored = new Set(mirrors.values());
  const drawings = drawingsOf(
    new Map([...hidden].filter(([field]) => !mirrored.has(field))),
    drawn
  );
  for (const [field, drawing] of drawings) {
    const hider = hidden.get(field);
    if (hider && typeOf(field) === "checkbox") {
      add(drawing, checkboxOf(field, hider, drawing, drawn));
    }
  }
  return { controls, drawings, mirrors };
};
