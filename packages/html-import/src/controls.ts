/**
 * The form controls HTML names for a system component, each as that component and its props
 * (ADR 0010): what a control is and holds comes in, a secret's value never does. A control with
 * no row here is left to the rules, which leave it out and say so. Pure, and reads the DOM it is
 * given.
 */
import {
  collapsed,
  control,
  type Named,
  type Props,
  tagOf,
  written,
} from "./markup.ts";

/** The types of an input for words that say more of it than text does. */
const WORDED = new Set(["email", "search", "tel", "url"]);
/**
 * The types of an input no component says whole, that is pressed or never shown, or that
 * `radios.ts` reads; any other word is text.
 */
const NOT_WORDS = new Set([
  "button",
  "datetime-local",
  "hidden",
  "image",
  "month",
  "radio",
  "reset",
  "submit",
  "week",
]);
/** What a field for words asks a browser to fill in with a secret. */
const SECRETS = new Set([
  "cc-csc",
  "cc-number",
  "current-password",
  "new-password",
  "one-time-code",
]);
const SPACES_RE = /\s+/;
/** What a browser shows of a colour input that says no colour. */
const NO_COLOR = "#000000";
/** The steps a range of any value is given, so that a person can set about any. */
const ANY_STEPS = 100;
const PRECISION = 12;

/** A date and a time as HTML writes them; one written any other way is none, as a browser reads it. */
const DATE_RE = /^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const TIME_RE = /^((?:[01]\d|2[0-3]):[0-5]\d)(:[0-5]\d)?(?:\.\d{1,3})?$/;
const SECONDS_OF_A_MINUTE = 60;

/** A component, what a control sets of it, and what of the control it has no place for. */
type Row = readonly [component: string, props: Props, left?: Named["left"]];

const flag = (element: Element, name: string): true | undefined =>
  element.hasAttribute(name) || undefined;

/** Rids a computed number of what floating point adds to it. */
const exact = (value: number) => Number(value.toPrecision(PRECISION));

/** A number an attribute holds; undefined for none, and for `step="any"`. */
const numberIn = (element: Element, name: string): number | undefined => {
  const text = written(element, name);
  const value = Number(text);
  return text === undefined || !Number.isFinite(value) ? undefined : value;
};

/** Whether a control or an option is disabled: itself, or with the group it is in. */
export const isDisabled = (element: Element, group: "fieldset" | "optgroup") =>
  element.hasAttribute("disabled") ||
  element.closest(`${group}[disabled]`) !== null;

/** Whether a control is kept from screen readers, as the mirror of one that is drawn is. */
export const isUnread = (element: Element) =>
  element.getAttribute("aria-hidden") === "true";

const stepIn = (element: Element): number | undefined => {
  const step = numberIn(element, "step");
  return step !== undefined && step > 0 ? step : undefined;
};

/** Whether what a field for words holds may be a secret, which stays out of the design. */
const isSecret = (field: Element): boolean =>
  written(field, "autocomplete")
    ?.toLowerCase()
    .split(SPACES_RE)
    .some((word) => SECRETS.has(word)) ?? false;

/** What an option shows: its label, else its words. */
const shownBy = (option: Element) =>
  written(option, "label") ?? collapsed(option.textContent);

const isOff = (option: Element) => isDisabled(option, "optgroup");

/** The words of a list's options, each once, the empty and those that cannot be chosen left out. */
const wordsOf = (
  options: Iterable<Element>,
  read: (option: Element) => string = shownBy,
  /** The one a browser shows, which stays whether it can be chosen or not. */
  chosen?: Element
): string[] => [
  ...new Set(
    [...options]
      .filter((option) => option === chosen || !isOff(option))
      .map(read)
      .filter((words) => words !== "")
  ),
];

/** What an input's datalist suggests; undefined when it names none the markup has. */
const suggestionsOf = (input: Element): string[] | undefined => {
  const id = written(input, "list");
  const list =
    id === undefined
      ? undefined
      : [...input.ownerDocument.querySelectorAll("datalist")].find(
          (datalist) => datalist.id === id
        );
  return (
    list &&
    wordsOf(
      list.querySelectorAll("option"),
      // What a suggestion fills in is its value, which its words only explain.
      (option) => written(option, "value") ?? shownBy(option)
    )
  );
};

/**
 * A range's step and its value as a browser shows it: within its ends, on a step, half way where
 * it has none. One of any value keeps the value it says.
 */
const rangeOf = (input: Element) => {
  const min = numberIn(input, "min") ?? 0;
  const max = Math.max(min, numberIn(input, "max") ?? 100);
  const value = Math.min(
    max,
    Math.max(min, numberIn(input, "value") ?? (min + max) / 2)
  );
  if (written(input, "step")?.toLowerCase() === "any") {
    const step = exact((max - min) / ANY_STEPS);
    return { step: step || undefined, value: exact(value) };
  }
  const step = stepIn(input);
  const by = step ?? 1;
  const steps = Math.min(
    Math.round(exact((value - min) / by)),
    // The last step the range has room for.
    Math.floor(exact((max - min) / by))
  );
  return { step, value: exact(min + steps * by) };
};

const dateIn = (input: Element, name: string): string | undefined => {
  const [date, year, month, day] = written(input, name)?.match(DATE_RE) ?? [];
  // The last day of its month: the one before the first of the next.
  const last = new Date(Date.UTC(Number(year), Number(month), 0)).getUTCDate();
  return Number(day) <= last ? date : undefined;
};

/** A time in its minutes and its seconds, without the parts of one, which no field shows. */
const timePartsIn = (input: Element, name: string) => {
  const [, minutes, seconds] = written(input, name)?.match(TIME_RE) ?? [];
  return { minutes, seconds };
};

const timeIn = (input: Element, name: string): string | undefined => {
  const { minutes, seconds = "" } = timePartsIn(input, name);
  return minutes && minutes + seconds;
};

/** Whether a browser shows a time's seconds: it has some, or steps by other than whole minutes. */
const showsSeconds = (input: Element) =>
  ["value", "min"].some(
    (name) => (timePartsIn(input, name).seconds ?? ":00") !== ":00"
  ) ||
  (stepIn(input) ?? 0) % SECONDS_OF_A_MINUTE !== 0 ||
  undefined;

const INPUTS: Readonly<Record<string, (input: Element) => Row>> = {
  // Its role says it is a switch: a class that is called one is only a name.
  checkbox: (input) => [
    written(input, "role")?.toLowerCase() === "switch" ? "Switch" : "Checkbox",
    { checked: flag(input, "checked"), name: written(input, "name") },
  ],
  color: (input) => [
    "ColorPicker",
    {
      swatches: suggestionsOf(input),
      value: written(input, "value") ?? NO_COLOR,
    },
  ],
  date: (input) => [
    "DatePicker",
    {
      max: dateIn(input, "max"),
      min: dateIn(input, "min"),
      name: written(input, "name"),
      value: dateIn(input, "value"),
    },
  ],
  file: (input) => [
    "FileInput",
    { accept: written(input, "accept"), multiple: flag(input, "multiple") },
  ],
  number: (input) => [
    "NumberInput",
    {
      max: numberIn(input, "max"),
      min: numberIn(input, "min"),
      placeholder: written(input, "placeholder"),
      step: stepIn(input),
      value: numberIn(input, "value"),
    },
  ],
  // Its value is a secret, and stays out of the design.
  password: (input) => [
    "PasswordInput",
    { placeholder: written(input, "placeholder") },
  ],
  range: (input) => [
    "Slider",
    {
      max: numberIn(input, "max"),
      min: numberIn(input, "min"),
      ...rangeOf(input),
    },
  ],
  time: (input) => [
    "TimeInput",
    {
      max: timeIn(input, "max"),
      min: timeIn(input, "min"),
      name: written(input, "name"),
      seconds: showsSeconds(input),
      value: timeIn(input, "value"),
    },
  ],
};

/** What shows a value and is never used: it has no state. */
const MEASURES = new Set(["Meter", "Progress"]);
/** What a page may hold as a mirror, for its form to send, of a control it draws itself. */
const MIRRORED = new Set(["Checkbox", "Input", "Select", "Switch", "Textarea"]);
/** The components without an invalid state. */
const NEVER_INVALID = new Set([...MEASURES, "Listbox", "Slider"]);
/** What a meter's value means, by how many of its ranges are between it and the best one. */
const JUDGED = ["success", "warning", "destructive"] as const;

const within = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

const progressOf = (progress: Element): Row => {
  const asked = numberIn(progress, "max") ?? 1;
  const max = asked > 0 ? asked : 1;
  return [
    "Progress",
    progress.hasAttribute("value")
      ? { max, value: within(numberIn(progress, "value") ?? 0, 0, max) }
      : { indeterminate: true },
  ] as const;
};

/** A meter, what its value means read as a browser colours it; one with a single range means nothing. */
const meterOf = (meter: Element): Row => {
  const min = numberIn(meter, "min") ?? 0;
  const max = Math.max(min, numberIn(meter, "max") ?? 1);
  const value = within(numberIn(meter, "value") ?? 0, min, max);
  const low = within(numberIn(meter, "low") ?? min, min, max);
  const high = within(numberIn(meter, "high") ?? max, low, max);
  const best = within(numberIn(meter, "optimum") ?? (min + max) / 2, min, max);
  /** How many ranges the value is from the best one, `low` and `high` themselves in the better of their two. */
  const away = () => {
    if (best < low) {
      return [low, high].filter((edge) => value > edge).length;
    }
    if (best > high) {
      return [low, high].filter((edge) => value < edge).length;
    }
    return value < low || value > high ? 1 : 0;
  };
  const variant = low > min || high < max ? JUDGED[away()] : undefined;
  return ["Meter", { max, min: min || undefined, value, variant }] as const;
};

const inputOf = (input: Element): Row | undefined => {
  const type = written(input, "type")?.toLowerCase() ?? "";
  if (Object.hasOwn(INPUTS, type)) {
    return INPUTS[type]?.(input);
  }
  if (NOT_WORDS.has(type)) {
    return;
  }
  const typed = {
    placeholder: written(input, "placeholder"),
    value: isSecret(input) ? undefined : written(input, "value"),
  };
  const items = suggestionsOf(input);
  return items
    ? ["Autocomplete", { items, ...typed }]
    : [
        "Input",
        {
          name: written(input, "name"),
          ...typed,
          type: WORDED.has(type) ? type : undefined,
        },
      ];
};

const textareaOf = (textarea: Element): Row => {
  const rows = numberIn(textarea, "rows") ?? 0;
  return [
    "Textarea",
    {
      name: written(textarea, "name"),
      placeholder: written(textarea, "placeholder"),
      rows: rows > 0 ? rows : undefined,
      value: isSecret(textarea)
        ? undefined
        : textarea.textContent?.trim() || undefined,
    },
  ];
};

/** What a list of options has no place for: its groups' names, and the options that cannot be chosen. */
const leftOfList = (select: Element, options: readonly Element[]) => ({
  option:
    [...select.querySelectorAll("optgroup")].filter((group) =>
      written(group, "label")
    ).length +
    options.filter((option) => isOff(option) && shownBy(option) !== "").length,
});

const listboxOf = (select: Element): Row => {
  const options = [...select.querySelectorAll("option")];
  const chosen = wordsOf(select.querySelectorAll("option[selected]"));
  return [
    "Listbox",
    {
      items: wordsOf(options),
      multiple: true,
      value: chosen.length > 0 ? chosen : undefined,
    },
    leftOfList(select, options),
  ];
};

/**
 * A select, its value what a browser shows of it: the last option chosen, else the first that can
 * be. Its first option is its placeholder when it has no value, or is shown and cannot be chosen.
 */
const selectOf = (select: Element): Row => {
  const options = [...select.querySelectorAll("option")];
  const isHidden = (option: Element) => option.hasAttribute("hidden");
  const chosen =
    options.findLast((option) => option.hasAttribute("selected")) ??
    options.find((option) => !isOff(option));
  const [first] = options;
  const asks =
    first?.parentElement === select &&
    ((first.getAttribute("value") ?? shownBy(first)) === "" ||
      (first === chosen && (isOff(first) || isHidden(first))));
  const asking = asks ? first : undefined;
  const listed = options.filter(
    (option) => option !== asking && (option === chosen || !isHidden(option))
  );
  const value = chosen && chosen !== asking ? shownBy(chosen) : "";
  // Without a placeholder, the component would ask in words of its own.
  const asked = asking ? shownBy(asking) : "";
  return [
    "Select",
    {
      items: wordsOf(listed, shownBy, chosen),
      name: written(select, "name"),
      placeholder: asking || value === "" ? asked : undefined,
      value: value || undefined,
    },
    leftOfList(select, listed),
  ];
};

const CONTROLS: Readonly<
  Record<string, (element: Element) => Row | undefined>
> = {
  input: inputOf,
  meter: meterOf,
  progress: progressOf,
  select: (select) =>
    select.hasAttribute("multiple") ? listboxOf(select) : selectOf(select),
  textarea: textareaOf,
};

/** What a control is, whoever it is kept from: a component and its props; null for one with no row here. */
export const fieldOf = (element: Element): Named | null => {
  const tag = tagOf(element);
  const found = Object.hasOwn(CONTROLS, tag)
    ? CONTROLS[tag]?.(element)
    : undefined;
  if (!found) {
    return null;
  }
  const [component, own, left] = found;
  return {
    ...control(component, {
      ...own,
      disabled:
        (isDisabled(element, "fieldset") && !MEASURES.has(component)) ||
        undefined,
      invalid:
        (element.getAttribute("aria-invalid") === "true" &&
          !NEVER_INVALID.has(component)) ||
        undefined,
    }),
    left,
  };
};

/** The system component a control comes in as; null for one with no row here, or no control. */
export const controlOf = (element: Element): Named | null => {
  const found = fieldOf(element);
  return found && MIRRORED.has(found.component) && isUnread(element)
    ? null
    : found;
};
