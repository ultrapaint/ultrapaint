/**
 * The controls a page draws itself, as the system components they are (ADR 0010): a box or a track
 * drawn over a checkbox it hides, and an element whose `role` says it is one. What each holds and
 * its state are read as those of the control it stands for (`controls`). Null, or no drawing, for
 * anything a component could not say whole, which stays the boxes it is. Pure, and reads the DOM it
 * is given.
 */
import { fieldOf, isDisabled, isUnread } from "./controls.ts";
import {
  type Drawing,
  drawingsFrom,
  type Hidden,
  isCovered,
  MAX_HEIGHT,
} from "./drawn-pairs.ts";
import {
  attribute,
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
  NATIVE,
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
/** A sign drawn alone for a tick, a dot or an arrow; any other sign is words. */
const SIGN_RE =
  /^[\u2022\u2193\u2212\u2304\u25BC\u25BE\u25CF\u2713-\u2718\u00D7]\uFE0E?$/u;
/** The same signs, wherever they are in what is read for a name. */
const SIGNS_RE =
  /[\u2022\u2193\u2212\u2304\u25BC\u25BE\u25CF\u2713-\u2718\u00D7]\uFE0E?/gu;
/** What a drawn box or track is at most as wide, for its height: a longer one is a bar. */
const MAX_RATIO = 4;
/** The controls a role says an element is: its component, and the type of the field a form sends for it. */
const ROLES: Readonly<
  Record<string, { readonly component: string; readonly type: string }>
> = {
  checkbox: { component: "Checkbox", type: "checkbox" },
  combobox: { component: "Select", type: "select" },
  radio: { component: "RadioGroup", type: "radio" },
  switch: { component: "Switch", type: "checkbox" },
};
/** The controls a page hides to draw them itself. */
const HIDEABLE = new Set(["checkbox", "radio", "select"]);
const BY_ROLE = Object.keys(ROLES)
  .map((role) => `[role=${role}]`)
  .join(", ");
/** What a drawing cannot hold: a field, a picture of its own, what is pressed, another control. */
const MORE_THAN_DRAWN = `${HELD}, ${PRESSED}, ${BY_ROLE}`;

/** A control a page draws itself. */
export interface DrawnControl extends Named {
  /** What its layer is called; undefined where words that are shown name it, or none do. */
  readonly name: string | undefined;
  /** What comes in as it: the control hidden under it, what hides that one, and what is placed over its drawing. */
  readonly stoodInFor: readonly Element[];
}

export interface DrawnControls {
  /** Each by the element that draws it. */
  readonly controls: ReadonlyMap<Element, DrawnControl>;
  /** The one drawing of each checkbox and radio that is hidden for it. */
  readonly drawings: ReadonlyMap<Element, Drawing>;
  /** The hidden controls that have drawings: each is left out where nothing comes in for it. */
  readonly hidden: readonly Element[];
  /** The twin of each element whose role says it is a control: the hidden one its form sends. */
  readonly twins: ReadonlyMap<Element, Element>;
}

const roleOf = (element: Element) => element.getAttribute("role") ?? "";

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

/** Whether each of a list comes after the one before it in the markup. */
const isInOrder = (elements: readonly Element[]): boolean =>
  elements.every((element, at) => {
    const before = elements[at - 1];
    return (
      !before ||
      // biome-ignore lint/suspicious/noBitwiseOperators: a set of flags, as the DOM gives it.
      (before.compareDocumentPosition(element) &
        element.DOCUMENT_POSITION_FOLLOWING) !==
        0
    );
  });

/**
 * Which of `others` is of each of `ones`, both in the order of their markup: the only one of an
 * only one, or the next to each where they come in turn. Null where it cannot be told.
 */
const inTurn = (
  ones: readonly Element[],
  others: readonly Element[]
): Map<Element, Element> | null => {
  const pairs = ones.flatMap((one, at) => {
    const other = others[at];
    return other ? [[one, other] as const] : [];
  });
  const isInTurn =
    ones.length === others.length &&
    (isInOrder(pairs.flat()) ||
      isInOrder(pairs.flatMap(([one, other]) => [other, one])));
  return isInTurn ? new Map(pairs) : null;
};

const NONE: Hidden = new Set<Element>();

/** Whether an element is what a page draws for a control: a box with a fill or a line, a tick in it at most. */
const isDrawnBox = (
  element: Element,
  hidden: Hidden,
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

/** Whether a link is around an element or is it: no control says where it goes. */
const isInLink = (element: Element) => element.closest("a[href]") !== null;

/** Whether a drawing is as large as a control is, and no picture or bar. */
const isOfControl = (drawing: Element, drawn: Drawn): boolean => {
  const { height = 0, width = 0 } = drawn.size(drawing) ?? {};
  return height <= MAX_HEIGHT && width <= height * MAX_RATIO;
};

/** Whether an element is as small as a part of a control, where its size is said. */
const isSmall = (drawn: Drawn) => (element: Element) => {
  const size = drawn.size(element);
  return (
    !size || (size.height <= MAX_HEIGHT && size.width <= MAX_HEIGHT * MAX_RATIO)
  );
};

/** The boxes drawn in an element, itself one of them; what is in one is a part of it. */
const boxesIn = (
  element: Element,
  hidden: Hidden,
  drawn: Drawn,
  /** What holds the drawings of other fields. */
  others: Hidden = NONE
): Element[] => {
  if (
    others.has(element) ||
    !drawn.shown(element) ||
    element.matches(MORE_THAN_DRAWN)
  ) {
    return [];
  }
  if (isDrawnBox(element, hidden, drawn)) {
    return [element];
  }
  return tagOf(element) === "svg"
    ? []
    : [...element.children].flatMap((child) =>
        boxesIn(child, hidden, drawn, others)
      );
};

/** The boxes drawn for what an element holds hidden: all in a label, and in any other what is beside its words. */
const boxesAround = (
  scope: Element,
  hidden: Hidden,
  drawn: Drawn,
  scopes: Hidden
): Element[] => {
  if (isDrawnBox(scope, hidden, drawn)) {
    return [scope];
  }
  const isLabel = tagOf(scope) === "label";
  return [...scope.children]
    .filter(
      (child) =>
        isLabel || (tagOf(child) !== "label" && shownWords(child, drawn) === "")
    )
    .flatMap((child) => boxesIn(child, hidden, drawn, scopes));
};

/** Lists by what `keyOf` says each is of. */
const grouped = <T>(
  list: Iterable<T>,
  keyOf: (one: T) => Element | null | undefined
): Map<Element, T[]> => {
  const groups = new Map<Element, T[]>();
  for (const one of list) {
    const key = keyOf(one);
    if (key) {
      groups.set(key, [...(groups.get(key) ?? []), one]);
    }
  }
  return groups;
};

/**
 * The one drawing of each checkbox and radio a page hides: in its label, or beside it in the
 * element that holds both. Null for a field with several or a picture for one; one with none is
 * not here.
 */
const drawingsOf = (
  hidden: ReadonlyMap<Element, Element>,
  drawn: Drawn
): Map<Element, Drawing | null> => {
  const drawings = new Map<Element, Drawing | null>();
  const scopes = grouped(
    [...hidden.keys()].filter((field) => typeOf(field) !== "select"),
    (field) => field.closest("label") ?? hidden.get(field)?.parentElement
  );
  const undrawn = new Set([...hidden].flat());
  const asDrawings = (boxes: readonly Element[], controls: number) =>
    drawingsFrom(boxes, controls, undrawn, drawn);
  /** The drawings in the labels of a field that are not around it. */
  const inLabelsOf = (field: Element, scope: Element) =>
    labelsOf(field)
      .filter((label) => label !== scope)
      .flatMap((label) => asDrawings(boxesIn(label, hidden, drawn, scopes), 1));
  for (const [scope, fields] of scopes) {
    const found = asDrawings(
      boxesAround(scope, hidden, drawn, scopes),
      fields.length
    );
    const byBase = new Map(found.map((drawing) => [drawing.base, drawing]));
    const pairs = inTurn(fields, [...byBase.keys()]);
    for (const field of fields) {
      const base = pairs?.get(field);
      const own = base && byBase.get(base);
      const [only, ...others] = [
        ...(own ? [own] : found),
        ...inLabelsOf(field, scope),
      ];
      if (only) {
        const isOne =
          (own !== undefined || found.length === 0) &&
          others.length === 0 &&
          isOfControl(only.base, drawn) &&
          !isInLink(only.base) &&
          !isCovered(only, undrawn, drawn);
        drawings.set(field, isOne ? only : null);
      }
    }
  }
  return drawings;
};

/** The element shown right before another, or right after it. */
const shownBeside = (
  element: Element,
  way: "nextElementSibling" | "previousElementSibling",
  drawn: Drawn
): Element | null => {
  let other = element[way];
  while (other && !drawn.shown(other)) {
    other = other[way];
  }
  return other;
};

/** Whether what is placed beside a box is drawn over it: no larger, and at its place. */
const isTickOver = (placed: Element, box: Element, drawn: Drawn): boolean => {
  const { height = 0, width = 0 } = drawn.size(box) ?? {};
  const fits = shownInside(placed, drawn).every((inner) => {
    const size = drawn.size(inner);
    return !size || (size.height <= height && size.width <= width);
  });
  const around = placed.parentElement;
  const { x = 0, y = 0 } = drawn.placedAt(placed);
  return (
    fits &&
    // Alone with its box it is of that box, wherever it is in it.
    ((around !== null && shownWords(around, drawn) === "") ||
      (typeof x === "number" &&
        typeof y === "number" &&
        x < width &&
        y < height))
  );
};

/** The tick of a box that is drawn over it, not in it: the one picture placed right beside it. */
const tickOver = (drawing: Element, drawn: Drawn): Element | undefined => {
  const before = shownBeside(drawing, "previousElementSibling", drawn);
  const tick = [
    shownBeside(drawing, "nextElementSibling", drawn),
    // One after another box is that one's.
    before && !shownBeside(before, "previousElementSibling", drawn)
      ? before
      : null,
  ].find((other) => other && drawn.placed(other));
  return tick &&
    !tick.matches(MORE_THAN_DRAWN) &&
    !tick.querySelector(MORE_THAN_DRAWN) &&
    shownWords(tick, drawn) === "" &&
    shownInside(tick, drawn).filter(isSvg).length === 1 &&
    !shownInside(drawing, drawn).some(isSvg) &&
    isTickOver(tick, drawing, drawn)
    ? tick
    : undefined;
};

/** Whether an element shows more than one line of words and the parts of a drawing. */
const isCard = (
  card: Element,
  parts: readonly Element[],
  drawn: Drawn
): boolean => {
  const inside = shownInside(card, drawn).filter(
    (inner) => !parts.some((part) => part.contains(inner))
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
  { base: drawing, mark }: Drawing,
  drawn: Drawn
): DrawnControl | null => {
  const named = fieldOf(field);
  const { height = 0, width = 0 } = drawn.size(drawing) ?? {};
  const isTrack = width >= height * TRACK_RATIO;
  const over = mark ?? (isTrack ? undefined : tickOver(drawing, drawn));
  const parts = over ? [drawing, over] : [drawing];
  const inside = shownInside(drawing, drawn);
  const isPlain = !inside.some(isSvg);
  // A picture in a long box is a sign of its own, where no thumb is drawn in it.
  const isSign =
    isTrack &&
    !isPlain &&
    !inside.some((inner) => inner !== drawing && drawn.painted(inner));
  const isSwitch = named?.component === "Switch" || isTrack;
  // A row of settings has a switch beside its lines, which stay; a card is itself what is chosen.
  const isBeside = named?.component === "Switch" || (isTrack && isPlain);
  const isInCard = labelsOf(field).some(
    (label) => label.contains(drawing) && isCard(label, parts, drawn)
  );
  return named && !isSign && (isBeside || !isInCard)
    ? {
        ...named,
        component: isSwitch ? "Switch" : "Checkbox",
        name: hiddenNameOf(field, drawn),
        stoodInFor: [field, hider, ...(over ? [over] : [])],
      }
    : null;
};

/** An element, or the outermost box around it alone. */
const outermostOf = (element: Element, body: Element): Element => {
  const box = element.parentElement;
  return box &&
    box !== body &&
    box.children.length === 1 &&
    collapsed(box.textContent) === collapsed(element.textContent)
    ? outermostOf(box, body)
    : element;
};

/** Whether a hidden field is named by words that are shown and are not those of an element. */
const isNamedApart = (field: Element, element: Element, drawn: Drawn) => {
  const own = shownWords(element, drawn) || attribute(element, "aria-label");
  return (
    own !== undefined &&
    labelsOf(field)
      .filter((label) => !label.contains(element) && drawn.shown(label))
      .map((label) => shownWords(label, drawn))
      .some((words) => words !== "" && words !== own)
  );
};

/**
 * The twin of each element whose role says it is a control: the only field of its kind in it, or
 * the one beside it, the first of several the first's. One that is not kept from screen readers
 * and has a drawing or a label of its own is another control.
 */
const twinsOf = (
  elements: readonly Element[],
  hidden: ReadonlyMap<Element, Element>,
  body: Element,
  drawn: Drawn
): Map<Element, Element> => {
  const byRole = new Set(elements);
  const typeByRole = (element: Element) => ROLES[roleOf(element)]?.type;
  const twins = new Map<Element, Element>();
  if (elements.length === 0) {
    return twins;
  }
  const holderOf = (field: Element) => {
    const around = field.parentElement?.closest(BY_ROLE);
    return around && byRole.has(around) ? around : undefined;
  };
  const inside = grouped(hidden.keys(), holderOf);
  const alone = elements.filter((element) => {
    const own = (inside.get(element) ?? []).filter(
      (field) => typeOf(field) === typeByRole(element)
    );
    if (own.length === 1 && own[0]) {
      twins.set(element, own[0]);
    }
    return own.length === 0;
  });
  const outside = new Map([...hidden].filter(([field]) => !holderOf(field)));
  const drawings = drawingsOf(outside, drawn);
  const beside = grouped(
    [...outside.keys()].filter(
      (field) => isUnread(field) || !drawings.has(field)
    ),
    (field) => hidden.get(field)?.parentElement
  );
  const holders = grouped(
    alone,
    (element) => outermostOf(element, body).parentElement
  );
  for (const [holder, ones] of holders) {
    for (const type of HIDEABLE) {
      const drawnOnes = ones.filter((one) => typeByRole(one) === type);
      const fields = (beside.get(holder) ?? []).filter(
        (field) => typeOf(field) === type
      );
      for (const [at, one] of drawnOnes.entries()) {
        const field = fields[at];
        if (
          field &&
          fields.length === drawnOnes.length &&
          (isUnread(field) || !isNamedApart(field, one, drawn))
        ) {
          twins.set(one, field);
        }
      }
    }
  }
  return twins;
};

/** The one line of words a control that is drawn shows; null for one that holds more than a control does. */
const drawnWords = (
  element: Element,
  twin: Element | undefined,
  drawn: Drawn
): string | null => {
  const lines = linesOf(
    shownNodes(element, drawn).filter((node) => node !== twin),
    drawn.apart(element),
    drawn
  ).filter((line) => !SIGN_RE.test(line));
  const inside = shownInside(element, drawn);
  const holdsMore =
    [...element.querySelectorAll(MORE_THAN_DRAWN)].some(
      (inner) => inner !== twin
    ) ||
    inside.filter(isSvg).length > 1 ||
    inside.some(drawn.pictured);
  return holdsMore || lines.length > 1 ? null : (lines[0] ?? "");
};

/**
 * The words of a box, a switch or a radio that is drawn by its role; null for one that shows more
 * beside them than one drawing of it, as an icon or a colour to choose is.
 */
export const wordsByRole = (
  element: Element,
  twin: Element | undefined,
  drawn: Drawn
): string | null => {
  const words = isInLink(element) ? null : drawnWords(element, twin, drawn);
  if (!words) {
    return words === "" && shownInside(element, drawn).every(isSmall(drawn))
      ? words
      : null;
  }
  const hidden = new Set(twin ? [twin] : []);
  const drawings = [...element.children].flatMap((child) =>
    boxesIn(child, hidden, drawn)
  );
  const isDrawnOnce =
    drawings.length <= 1 &&
    drawings.every((drawing) => isOfControl(drawing, drawn));
  const isIconIn = shownInside(element, drawn).some(
    (inner) =>
      isSvg(inner) && !drawings.some((drawing) => drawing.contains(inner))
  );
  return isDrawnOnce && !isIconIn ? words : null;
};

/** Whether an element or the control under it says something of its state. */
const says = (
  name: string,
  element: Element,
  twin: Element | undefined
): boolean => [element, twin].some((one) => one?.getAttribute(name) === "true");

/** Whether an element that is a control by its role is disabled, or the control under it is. */
export const isOffByRole = (element: Element, twin: Element | undefined) =>
  says("aria-disabled", element, twin) ||
  [element, twin].some((one) => one && isDisabled(one, "fieldset"));

/** Whether what is chosen is: as `aria-checked` says, else as the control under it is. */
export const isChosenByRole = (element: Element, twin: Element | undefined) =>
  element.hasAttribute("aria-checked")
    ? element.getAttribute("aria-checked") === "true"
    : (twin?.hasAttribute("checked") ?? false);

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
const stateOf = (element: Element, twin: Element | undefined) => ({
  disabled: isOffByRole(element, twin) || undefined,
  invalid: says("aria-invalid", element, twin) || undefined,
});

/** An element that says it opens a list, as a Select with the options of the select its form sends. */
const listByRole = (
  element: Element,
  twin: Element | undefined,
  drawn: Drawn
): Named | null => {
  const words = drawnWords(element, twin, drawn);
  const svg = shownInside(element, drawn).find(isSvg);
  if (
    !twin ||
    words === null ||
    isInLink(element) ||
    (svg && isIcon(svg, element))
  ) {
    return null;
  }
  const list = selectShowing(twin, words.replace(ARROW_RE, ""));
  return (
    list && {
      ...control(list.component, {
        ...list.props,
        ...stateOf(element, twin),
      }),
      left: list.left,
    }
  );
};

/** An element that says it is a checkbox or a switch, as that one, the words in it its label. */
const boxByRole = (
  component: string,
  element: Element,
  twin: Element | undefined,
  drawn: Drawn
): Named | null => {
  const words = wordsByRole(element, twin, drawn);
  return words === null
    ? null
    : {
        ...control(component, {
          checked: isChosenByRole(element, twin) || undefined,
          label: words || undefined,
          name: twin && written(twin, "name"),
          ...stateOf(element, twin),
        }),
        left: {
          inline: [...element.children]
            .flatMap((child) => shownInside(child, drawn))
            .filter(drawn.formats).length,
        },
        looks: element.getAttribute("aria-checked") === "mixed",
      };
};

/** What an element that is a control by its role is called for screen readers alone. */
const nameByRole = (
  element: Element,
  twin: Element | undefined,
  drawn: Drawn
): string | undefined => {
  const isList = roleOf(element) === "combobox";
  // The words a list shows are what is chosen in it, and a sign is no name.
  const isNamed =
    (!isList && Boolean(drawnWords(element, twin, drawn))) ||
    [element, twin].some((one) => one && isNamedInView(one, drawn));
  const unseenWords = isList
    ? ""
    : collapsed((element.textContent ?? "").replace(SIGNS_RE, " "));
  return isNamed
    ? undefined
    : (hiddenNameOf(element, drawn) ??
        (unseenWords || (twin && hiddenNameOf(twin, drawn))));
};

/** An element whose role says it is a control, as that one; null for one that holds more than it. */
const controlByRole = (
  element: Element,
  twin: Element | undefined,
  hidden: ReadonlyMap<Element, Element>,
  drawn: Drawn
): DrawnControl | null => {
  const component = ROLES[roleOf(element)]?.component ?? "";
  const named =
    component === "Select"
      ? listByRole(element, twin, drawn)
      : boxByRole(component, element, twin, drawn);
  return (
    named && {
      ...named,
      name: nameByRole(element, twin, drawn),
      stoodInFor: twin ? [twin, hidden.get(twin) ?? twin] : [],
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
  const add = (element: Element, one: DrawnControl | null) => {
    if (one && has(one.component)) {
      controls.set(element, one);
    }
  };
  const byRole = [...body.querySelectorAll(BY_ROLE)].filter(
    (element) =>
      !element.matches(NATIVE) &&
      isAroundShown(element, drawn) &&
      drawn.shown(element)
  );
  const twins = twinsOf(byRole, hidden, body, drawn);
  const drawings = new Map<Element, Drawing>();
  // All that is hidden for a drawing: what comes in is not counted as left out.
  const drawnFor: Element[] = [...twins.values()];
  for (const element of byRole) {
    if (roleOf(element) !== "radio") {
      add(element, controlByRole(element, twins.get(element), hidden, drawn));
    }
  }
  const twinned = new Set(twins.values());
  const found = drawingsOf(
    new Map([...hidden].filter(([field]) => !twinned.has(field))),
    drawn
  );
  for (const [field, drawing] of found) {
    drawnFor.push(field);
    if (drawing) {
      drawings.set(field, drawing);
    }
    const hider = hidden.get(field);
    if (drawing && hider && typeOf(field) === "checkbox") {
      add(drawing.base, checkboxOf(field, hider, drawing, drawn));
    }
  }
  return { controls, drawings, hidden: drawnFor, twins };
};
