// @vitest-environment happy-dom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SYSTEM_COMPONENT_VIEWS } from "../../components.tsx";
import { press, pressKey, settled, typeIn } from "../../testing/controls.ts";
import {
  clearFrames,
  draw,
  frame,
  type TestFrame,
} from "../../testing/frame.tsx";

const viewOf = (name: string) =>
  SYSTEM_COMPONENT_VIEWS[name] as (
    props: Record<string, unknown>
  ) => React.ReactNode;
const Calendar = viewOf("Calendar");
const DateInput = viewOf("DateInput");
const DatePicker = viewOf("DatePicker");
const Field = viewOf("Field");
const TimeInput = viewOf("TimeInput");

const part = (at: TestFrame, slot: string) =>
  at.shadow.querySelector<HTMLElement>(`[data-slot="${slot}"]`);
const parts = (at: TestFrame, slot: string) => [
  ...at.shadow.querySelectorAll<HTMLElement>(`[data-slot="${slot}"]`),
];
const words = (at: TestFrame, slot: string) =>
  parts(at, slot).map((el) => el.textContent);
/** The days of the month drawn that a look draws in a state, by their number. */
const daysIn = (at: TestFrame, state: string) =>
  parts(at, "calendar-day")
    .filter((el) => el.matches(`[data-${state}]:not([data-outside])`))
    .map((el) => el.textContent);
const day = (at: TestFrame, number: string) =>
  parts(at, "calendar-day").find(
    (el) => el.textContent === number && !el.hasAttribute("data-outside")
  ) ?? null;
const texts = (at: TestFrame, el: Element | null, attribute: string) =>
  (el?.getAttribute(attribute) ?? "")
    .split(" ")
    .filter(Boolean)
    .map((id) => at.shadow.getElementById(id)?.textContent);

// fake clock: a day no design here names, which a month must not follow; ui-sdk settles in frames.
beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2031-08-20T12:00:00Z") });
});
afterEach(async () => {
  clearFrames();
  await settled();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("a month", () => {
  it.each([false, true])(
    "is what the design says, whatever the day, designed or running (%s)",
    async (running) => {
      const at = frame();
      const drawn = async (props: Record<string, unknown>) => {
        draw(at, running, <Calendar {...props} />);
        await settled();
        return part(at, "calendar-heading")?.textContent;
      };
      expect(await drawn({})).toBe("January 2027");
      expect(daysIn(at, "active")).toEqual([]);
      expect(await drawn({ value: ["2026-03-09"] })).toBe("March 2026");
      expect(daysIn(at, "checked")).toEqual(["9"]);
      expect(
        await drawn({ month: "2026-05", today: "2026-05-04", value: [] })
      ).toBe("May 2026");
      expect(daysIn(at, "active")).toEqual(["4"]);
    }
  );

  it("is written in its language, from the first day of its week", async () => {
    const at = frame();
    draw(at, false, <Calendar month="2027-01" />);
    await settled();
    expect(words(at, "calendar-day")[0]).toBe("27");
    draw(at, false, <Calendar locale="de-DE" month="2027-01" />);
    await settled();
    expect(part(at, "calendar-heading")?.textContent).toBe("Januar 2027");
    expect(words(at, "calendar-day")[0]).toBe("28");
  });

  it.each(["english", "xx"])(
    "is in English when Intl has no words of its language (%s)",
    async (locale) => {
      const at = frame();
      // Asked for one it does not have, `Intl` answers in the machine's own, which may be English.
      const asked = vi.spyOn(Intl, "DateTimeFormat");
      draw(at, false, <Calendar locale={locale} month="2027-01" />);
      await settled();
      expect(asked.mock.calls.map(([of]) => of)).not.toContain(locale);
      expect(part(at, "calendar-heading")?.textContent).toBe("January 2027");
    }
  );

  it("stays drawn while its month, its language and its days are half typed", async () => {
    const at = frame();
    draw(at, false, <Calendar locale="d" month="2027-1" value={["2027-"]} />);
    await settled();
    expect(part(at, "calendar-heading")?.textContent).toBe("January 2027");
    expect(daysIn(at, "checked")).toEqual([]);
  });

  it("draws the ends of a range as picked and the days between them in a band", async () => {
    const at = frame();
    draw(
      at,
      false,
      <Calendar
        mode="range"
        value={["2027-01-15", "2027-01-13", "2027-01-12"]}
      />
    );
    await settled();
    expect(daysIn(at, "checked")).toEqual(["12", "15"]);
    expect(daysIn(at, "highlighted")).toEqual(["13", "14"]);
  });

  it.each([
    { mode: "single", picked: ["20"] },
    { mode: "multiple", picked: ["14", "20"] },
  ])("picks a day by its mode in a running frame ($mode)", async (of) => {
    const at = frame();
    draw(at, true, <Calendar mode={of.mode} value={["2027-01-14"]} />);
    await settled();
    await press(day(at, "20"));
    expect(daysIn(at, "checked")).toEqual(of.picked);
  });

  it("picks a range by its two ends in a running frame", async () => {
    const at = frame();
    draw(at, true, <Calendar mode="range" />);
    await settled();
    await press(day(at, "5"));
    await press(day(at, "8"));
    expect(daysIn(at, "checked")).toEqual(["5", "8"]);
    expect(daysIn(at, "highlighted")).toEqual(["6", "7"]);
  });

  it("is walked with the arrow keys, and Enter picks", async () => {
    const at = frame();
    draw(at, true, <Calendar value={["2027-01-14"]} />);
    await settled();
    act(() => day(at, "14")?.focus());
    await pressKey("ArrowRight", at.shadow);
    await pressKey("Enter", at.shadow);
    expect(daysIn(at, "checked")).toEqual(["15"]);
  });

  it("turns with its buttons and as the arrow keys leave it", async () => {
    const at = frame();
    draw(at, true, <Calendar value={["2027-01-31"]} />);
    await settled();
    act(() => day(at, "31")?.focus());
    await pressKey("ArrowRight", at.shadow);
    expect(part(at, "calendar-heading")?.textContent).toBe("February 2027");
    await press(part(at, "calendar-previous"));
    expect(part(at, "calendar-heading")?.textContent).toBe("January 2027");
  });

  it("takes no day outside its ends", async () => {
    const at = frame();
    draw(
      at,
      true,
      <Calendar max="2027-01-20" min="2027-01-10" value={["2027-01-14"]} />
    );
    await settled();
    expect(day(at, "9")?.hasAttribute("data-disabled")).toBe(true);
    await press(day(at, "21"));
    expect(daysIn(at, "checked")).toEqual(["14"]);
  });

  it("takes no day while it is designed", async () => {
    const at = frame();
    draw(at, false, <Calendar value={["2027-01-14"]} />);
    await settled();
    await press(day(at, "15"));
    expect(daysIn(at, "checked")).toEqual(["14"]);
  });
});

describe("a date typed in parts", () => {
  const typed = (at: TestFrame) =>
    parts(at, "date-input-segment").map((el) => (el as HTMLInputElement).value);

  it("has its parts in the order of its language", async () => {
    const at = frame();
    draw(at, false, <DateInput value="1990-04-23" />);
    await settled();
    expect(typed(at)).toEqual(["04", "23", "1990"]);
    draw(at, false, <DateInput locale="de-DE" value="1990-04-23" />);
    await settled();
    expect(typed(at)).toEqual(["23", "04", "1990"]);
    expect(words(at, "date-input-separator")).toEqual([".", "."]);
  });

  it("is wrong while its date is outside its ends", async () => {
    const at = frame();
    draw(at, false, <DateInput max="1990-04-01" value="1990-04-23" />);
    await settled();
    expect(part(at, "date-input")?.hasAttribute("data-invalid")).toBe(true);
    draw(at, false, <DateInput max="1990-04-30" value="1990-04-23" />);
    await settled();
    expect(part(at, "date-input")?.hasAttribute("data-invalid")).toBe(false);
  });

  it("steps the part that is focused in a running frame", async () => {
    const at = frame();
    draw(at, true, <DateInput value="1990-04-23" />);
    await settled();
    act(() => parts(at, "date-input-segment")[1]?.focus());
    await pressKey("ArrowUp", at.shadow);
    expect(typed(at)).toEqual(["04", "24", "1990"]);
  });
});

describe("a time typed in parts", () => {
  const typed = (at: TestFrame) =>
    parts(at, "time-input-segment").map((el) => (el as HTMLInputElement).value);

  it("is of 12 hours or of 24, with seconds when the design has them", async () => {
    const at = frame();
    draw(at, false, <TimeInput value="14:05" />);
    await settled();
    expect(typed(at)).toEqual(["02", "05", "PM"]);
    draw(at, false, <TimeInput hourCycle="24" seconds value="14:05:09" />);
    await settled();
    expect(typed(at)).toEqual(["14", "05", "09"]);
  });

  it("is empty while its time is half typed", async () => {
    const at = frame();
    draw(at, false, <TimeInput hourCycle="24" value="14:" />);
    await settled();
    expect(typed(at)).toEqual(["", ""]);
  });
});

describe("a date picker", () => {
  const typed = (at: TestFrame) =>
    (part(at, "date-picker-input") as HTMLInputElement | null)?.value;

  it("puts the day picked in its field and closes", async () => {
    const at = frame();
    draw(at, true, <DatePicker label="Start date" value="2027-01-14" />);
    await settled();
    expect(typed(at)).toBe("01/14/2027");
    await press(part(at, "date-picker-trigger"));
    expect(daysIn(at, "checked")).toEqual(["14"]);
    await press(day(at, "20"));
    expect(typed(at)).toBe("01/20/2027");
    expect(part(at, "date-picker-popup")).toBeNull();
  });

  it("closes on the day already picked, and keeps it", async () => {
    const at = frame();
    draw(at, true, <DatePicker label="Start date" value="2027-01-14" />);
    await settled();
    await press(part(at, "date-picker-trigger"));
    await press(day(at, "14"));
    expect(typed(at)).toBe("01/14/2027");
    expect(part(at, "date-picker-popup")).toBeNull();
  });

  it("starts on the month the design names, then opens on the date picked", async () => {
    const at = frame();
    draw(at, true, <DatePicker label="Start date" month="2026-05" />);
    await settled();
    await press(part(at, "date-picker-trigger"));
    expect(part(at, "calendar-heading")?.textContent).toBe("May 2026");
    // A browser's press takes the focus with it, from a day that goes with its month.
    act(() => part(at, "calendar-next")?.focus());
    await press(part(at, "calendar-next"));
    await press(day(at, "20"));
    await press(part(at, "date-picker-trigger"));
    expect(part(at, "calendar-heading")?.textContent).toBe("June 2026");
  });

  it("follows the month the design names while it is open in a running frame", async () => {
    const at = frame();
    draw(at, true, <DatePicker month="2026-05" open />);
    await settled();
    draw(at, true, <DatePicker month="2026-09" open />);
    await settled();
    expect(part(at, "calendar-heading")?.textContent).toBe("September 2026");
  });

  it("has every day of its month disabled when it is", async () => {
    const at = frame();
    draw(at, true, <DatePicker disabled open value="2027-01-14" />);
    await settled();
    expect(day(at, "20")?.hasAttribute("data-disabled")).toBe(true);
    await press(day(at, "20"));
    expect(typed(at)).toBe("01/14/2027");
  });

  it("opens on the month of the date typed, from the button", async () => {
    const at = frame();
    draw(at, true, <DatePicker label="Start date" />);
    await settled();
    await typeIn(
      part(at, "date-picker-input") as HTMLInputElement,
      "03/09/2026"
    );
    await pressKey("Enter", at.shadow);
    await press(part(at, "date-picker-trigger"));
    expect(part(at, "calendar-heading")?.textContent).toBe("March 2026");
    expect(daysIn(at, "checked")).toEqual(["9"]);
  });

  it("opens on the month of the date typed, from the field's keys", async () => {
    const at = frame();
    draw(at, true, <DatePicker label="Start date" value="2027-01-14" />);
    await settled();
    const input = part(at, "date-picker-input") as HTMLInputElement;
    act(() => {
      input.focus();
      input.value = "";
    });
    await typeIn(input, "05/04/2026");
    act(() => {
      input.dispatchEvent(
        new KeyboardEvent("keydown", {
          altKey: true,
          bubbles: true,
          cancelable: true,
          composed: true,
          key: "ArrowDown",
        })
      );
    });
    await settled();
    expect(part(at, "calendar-heading")?.textContent).toBe("May 2026");
  });

  it("follows the design's date while it is designed", async () => {
    const at = frame();
    draw(at, false, <DatePicker open value="2027-01-14" />);
    await settled();
    draw(at, false, <DatePicker open value="2026-03-09" />);
    await settled();
    expect(typed(at)).toBe("03/09/2026");
    expect(part(at, "calendar-heading")?.textContent).toBe("March 2026");
  });

  it("says how a date is written while it has none", async () => {
    const at = frame();
    draw(at, false, <DatePicker value="2026-0" />);
    await settled();
    expect(typed(at)).toBe("");
    expect(part(at, "date-picker-input")?.getAttribute("placeholder")).toBe(
      "MM/DD/YYYY"
    );
  });
});

describe("a Calendar in a Field", () => {
  it("is disabled as its Field is", async () => {
    const at = frame();
    draw(
      at,
      true,
      <Field disabled label="Due">
        <Calendar value={["2027-01-14"]} />
      </Field>
    );
    await settled();
    expect(part(at, "calendar")?.hasAttribute("data-disabled")).toBe(true);
    await press(day(at, "20"));
    expect(daysIn(at, "checked")).toEqual(["14"]);
  });
});

/** What a label names of each, and what each is called without one. */
const NAMED = [
  { name: "Calendar", own: "Calendar", slot: "calendar" },
  { name: "DateInput", own: "Date", slot: "date-input" },
  { name: "DatePicker", own: "Date", slot: "date-picker-input" },
  { name: "TimeInput", own: "Time", slot: "time-input" },
];
describe.each(NAMED)("the name of a $name", ({ name, own, slot }) => {
  const View = viewOf(name);

  it("is its label's, or its Field's, or its own", async () => {
    const at = frame();
    draw(at, false, <View label="Due" />);
    await settled();
    expect(texts(at, part(at, slot), "aria-labelledby")).toEqual(["Due"]);
    draw(
      at,
      false,
      <Field label="Delivery">
        <View />
      </Field>
    );
    await settled();
    expect(texts(at, part(at, slot), "aria-labelledby")).toEqual(["Delivery"]);
    draw(at, false, <View />);
    await settled();
    expect(part(at, slot)?.getAttribute("aria-label")).toBe(own);
  });
});

describe.each(NAMED.filter(({ name }) => name !== "Calendar"))(
  "a $name in a Field",
  ({ name, slot }) => {
    const View = viewOf(name);

    it("is disabled and wrong as its Field is", async () => {
      const at = frame();
      draw(
        at,
        true,
        <Field disabled invalid label="Due">
          <View />
        </Field>
      );
      await settled();
      const box = part(at, slot);
      expect(box?.matches("[data-disabled], :disabled")).toBe(true);
      expect(box?.hasAttribute("data-invalid")).toBe(true);
    });
  }
);
