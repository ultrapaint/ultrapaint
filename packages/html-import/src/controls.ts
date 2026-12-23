/**
 * The form controls HTML names for a system component, each as that component and its props
 * (ADR 0010): what a control is and holds comes in, a password's value never does. A control with
 * no row here is left to the rules, which leave it out and say so. Pure, and reads the DOM it is
 * given.
 */
import type { JsonValue } from "@ultrapaint/contracts/base";

type Props = Readonly<Record<string, JsonValue | undefined>>;

/** A system component that stands for a control, and what the control sets of it. */
export interface Control {
  readonly component: string;
  readonly props: Readonly<Record<string, JsonValue>>;
}

const SPACE_RE = /\s+/g;
/** The inputs a list of suggestions belongs to: those that take words. */
const TYPED = new Set(["", "email", "search", "tel", "text", "url"]);
/** What a browser shows of a colour input that says no colour. */
const NO_COLOR = "#000000";
/** The steps a range of any value is given, so that a person can set about any. */
const ANY_STEPS = 100;
const PRECISION = 12;

/** A date and a time as HTML writes them; one written any other way is none, as a browser reads it. */
const DATE_RE = /^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const TIME_RE = /^((?:[01]\d|2[0-3]):[0-5]\d)(:[0-5]\d)?(?:\.\d{1,3})?$/;
const SECONDS_OF_A_MINUTE = 60;

const attribute = (element: Element, name: string): string | undefined =>
  element.getAttribute(name)?.trim() || undefined;

const flag = (element: Element, name: string): true | undefined =>
  element.hasAttribute(name) || undefined;

/** Rids a computed number of what floating point adds to it. */
const exact = (value: number) => Number(value.toPrecision(PRECISION));

/** A number an attribute holds; undefined for none, and for `step="any"`. */
const numberIn = (element: Element, name: string): number | undefined => {
  const written = attribute(element, name);
  const value = Number(written);
  return written === undefined || !Number.isFinite(value) ? undefined : value;
};

/** Whether a control or an option is disabled: itself, or with the group it is in. */
const isDisabled = (element: Element, group: "fieldset" | "optgroup") =>
  element.hasAttribute("disabled") ||
  element.closest(`${group}[disabled]`) !== null;

const stepIn = (element: Element): number | undefined => {
  const step = numberIn(element, "step");
  return step !== undefined && step > 0 ? step : undefined;
};

/** What an option shows: its label, else its words. */
const shownBy = (option: Element) =>
  attribute(option, "label") ??
  (option.textContent ?? "").replace(SPACE_RE, " ").trim();

/** The words of a list's options, each once, the disabled and the empty left out. */
const wordsOf = (
  options: Iterable<Element>,
  read: (option: Element) => string
): string[] => [
  ...new Set(
    [...options]
      .filter((option) => !isDisabled(option, "optgroup"))
      .map(read)
      .filter((words) => words !== "")
  ),
];

/** What an input's datalist suggests; undefined when it names none the markup has. */
const suggestionsOf = (input: Element): string[] | undefined => {
  const id = attribute(input, "list");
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
      (option) => attribute(option, "value") ?? shownBy(option)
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
  if (attribute(input, "step")?.toLowerCase() === "any") {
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
  const [date, year, month, day] = attribute(input, name)?.match(DATE_RE) ?? [];
  // The last day of its month: the one before the first of the next.
  const last = new Date(Date.UTC(Number(year), Number(month), 0)).getUTCDate();
  return Number(day) <= last ? date : undefined;
};

/** A time in its minutes and its seconds, without the parts of one, which no field shows. */
const timePartsIn = (input: Element, name: string) => {
  const [, minutes, seconds] = attribute(input, name)?.match(TIME_RE) ?? [];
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

const INPUTS: Readonly<
  Record<string, (input: Element) => readonly [component: string, props: Props]>
> = {
  color: (input) => [
    "ColorPicker",
    {
      swatches: suggestionsOf(input),
      value: attribute(input, "value") ?? NO_COLOR,
    },
  ],
  date: (input) => [
    "DatePicker",
    {
      max: dateIn(input, "max"),
      min: dateIn(input, "min"),
      name: attribute(input, "name"),
      value: dateIn(input, "value"),
    },
  ],
  file: (input) => [
    "FileInput",
    { accept: attribute(input, "accept"), multiple: flag(input, "multiple") },
  ],
  number: (input) => [
    "NumberInput",
    {
      max: numberIn(input, "max"),
      min: numberIn(input, "min"),
      placeholder: attribute(input, "placeholder"),
      step: stepIn(input),
      value: numberIn(input, "value"),
    },
  ],
  // Its value is a secret, and stays out of the design.
  password: (input) => [
    "PasswordInput",
    { placeholder: attribute(input, "placeholder") },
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
      name: attribute(input, "name"),
      seconds: showsSeconds(input),
      value: timeIn(input, "value"),
    },
  ],
};

/** What shows a value and is never used: it has no state. */
const MEASURES = new Set(["Meter", "Progress"]);
/** The components without an invalid state. */
const NEVER_INVALID = new Set([...MEASURES, "Listbox", "Slider"]);
/** What a meter's value means, by how many of its ranges are between it and the best one. */
const JUDGED = ["success", "warning", "destructive"] as const;

const within = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

const progressOf = (progress: Element) => {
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
const meterOf = (meter: Element) => {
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

const inputOf = (input: Element) => {
  const type = attribute(input, "type")?.toLowerCase() ?? "";
  if (Object.hasOwn(INPUTS, type)) {
    return INPUTS[type]?.(input);
  }
  const items = TYPED.has(type) ? suggestionsOf(input) : undefined;
  return (
    items &&
    ([
      "Autocomplete",
      {
        items,
        placeholder: attribute(input, "placeholder"),
        value: attribute(input, "value"),
      },
    ] as const)
  );
};

const listboxOf = (select: Element) => {
  const chosen = wordsOf(select.querySelectorAll("option[selected]"), shownBy);
  return [
    "Listbox",
    {
      items: wordsOf(select.querySelectorAll("option"), shownBy),
      multiple: true,
      value: chosen.length > 0 ? chosen : undefined,
    },
  ] as const;
};

/** The system component a control comes in as; null for one with no row here, or no control. */
export const controlOf = (element: Element): Control | null => {
  const tag = element.tagName.toLowerCase();
  let found: readonly [string, Props] | undefined;
  if (tag === "input") {
    found = inputOf(element);
  } else if (tag === "select" && element.hasAttribute("multiple")) {
    found = listboxOf(element);
  } else if (tag === "progress") {
    found = progressOf(element);
  } else if (tag === "meter") {
    found = meterOf(element);
  }
  if (!found) {
    return null;
  }
  const [component, own] = found;
  const props: Props = {
    ...own,
    disabled:
      (isDisabled(element, "fieldset") && !MEASURES.has(component)) ||
      undefined,
    invalid:
      (element.getAttribute("aria-invalid") === "true" &&
        !NEVER_INVALID.has(component)) ||
      undefined,
  };
  return {
    component,
    props: Object.fromEntries(
      Object.entries(props).filter(
        (entry): entry is [string, JsonValue] => entry[1] !== undefined
      )
    ),
  };
};
