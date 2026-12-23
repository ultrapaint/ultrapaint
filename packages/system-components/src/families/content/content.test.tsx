// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SYSTEM_COMPONENT_VIEWS } from "../../components.tsx";
import { press, settled } from "../../testing/controls.ts";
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
const Accordion = viewOf("Accordion");
const Collapsible = viewOf("Collapsible");
const Meter = viewOf("Meter");
const Progress = viewOf("Progress");

const all = (at: TestFrame, slot: string) => [
  ...at.shadow.querySelectorAll<HTMLElement>(`[data-slot="${slot}"]`),
];
const part = (at: TestFrame, slot: string) => all(at, slot)[0] ?? null;
/** What the parts called `slot` say. */
const words = (at: TestFrame, slot: string) =>
  all(at, slot).map((el) => el.textContent);
/** The one that says `text` of the parts called `slot`. */
const saying = (at: TestFrame, slot: string, text: string) =>
  all(at, slot).find((el) => el.textContent === text) ?? null;
const drawn = async (interactive: boolean, view: React.ReactNode) => {
  const at = frame();
  draw(at, interactive, view);
  await settled();
  return at;
};

// fake clock: ui-sdk moves the focus a frame after the event.
beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(async () => {
  clearFrames();
  await settled();
  vi.useRealTimers();
});

describe("an accordion", () => {
  const items = [
    { description: "Within two days.", label: "Shipping" },
    { description: "Within a month.", label: "Returns" },
    "Contact",
  ];
  /** The sections that are open. */
  const open = (at: TestFrame) =>
    all(at, "accordion-trigger")
      .filter((el) => el.getAttribute("aria-expanded") === "true")
      .map((el) => el.textContent);

  it("draws the section its value names open, what it says and the children in it", async () => {
    const at = await drawn(
      false,
      <Accordion items={items} value={["Returns"]}>
        <b>Ask us</b>
      </Accordion>
    );
    expect(words(at, "accordion-trigger")).toEqual([
      "Shipping",
      "Returns",
      "Contact",
    ]);
    expect(open(at)).toEqual(["Returns"]);
    expect(words(at, "accordion-panel")).toEqual(["Within a month.Ask us"]);
  });

  it("draws every section closed where its value names none", async () => {
    const at = await drawn(false, <Accordion items={items} value={["Gone"]} />);
    expect(open(at)).toEqual([]);
    expect(words(at, "accordion-panel")).toEqual([]);
  });

  it("opens one section at a time in a running frame, and closes the open one", async () => {
    const at = await drawn(
      true,
      <Accordion items={items} value={["Shipping"]} />
    );
    await press(saying(at, "accordion-trigger", "Returns"));
    expect(open(at)).toEqual(["Returns"]);
    await press(saying(at, "accordion-trigger", "Returns"));
    expect(open(at)).toEqual([]);
  });

  it("keeps several open at once when it is told to", async () => {
    const at = await drawn(
      true,
      <Accordion items={items} multiple value={["Shipping", "Contact"]} />
    );
    await press(saying(at, "accordion-trigger", "Returns"));
    expect(open(at)).toEqual(["Shipping", "Returns", "Contact"]);
  });

  it("marks each part of an open section as open, for a look's state to find", async () => {
    const at = await drawn(
      false,
      <Accordion items={items} value={["Returns"]} />
    );
    const marked = (slot: string) =>
      all(at, slot).map((el) => el.hasAttribute("data-open"));
    expect(marked("accordion-indicator")).toEqual([false, true, false]);
    expect(marked("accordion-panel")).toEqual([true]);
    expect(marked("accordion-description")).toEqual([true]);
  });

  it("holds the children in its first section while none is open", async () => {
    const at = await drawn(
      true,
      <Accordion items={items}>
        <b>Track it</b>
      </Accordion>
    );
    await press(saying(at, "accordion-trigger", "Shipping"));
    expect(words(at, "accordion-panel")).toEqual(["Within two days.Track it"]);
  });

  it("opens nothing when disabled", async () => {
    const at = await drawn(true, <Accordion disabled items={items} />);
    await press(saying(at, "accordion-trigger", "Returns"));
    expect(open(at)).toEqual([]);
  });
});

describe("a collapsible", () => {
  it("draws its children under its label when open", async () => {
    const at = await drawn(
      false,
      <Collapsible label="Details" open>
        More
      </Collapsible>
    );
    expect(words(at, "collapsible-trigger")).toEqual(["Details"]);
    expect(words(at, "collapsible-panel")).toEqual(["More"]);
  });

  it("draws its label alone when closed", async () => {
    const at = await drawn(
      false,
      <Collapsible label="Details">More</Collapsible>
    );
    expect(words(at, "collapsible-trigger")).toEqual(["Details"]);
    expect(words(at, "collapsible-panel")).toEqual([]);
  });

  it("opens and closes at a press in a running frame", async () => {
    const at = await drawn(
      true,
      <Collapsible label="Details">More</Collapsible>
    );
    await press(part(at, "collapsible-trigger"));
    expect(words(at, "collapsible-panel")).toEqual(["More"]);
    await press(part(at, "collapsible-trigger"));
    expect(words(at, "collapsible-panel")).toEqual([]);
  });

  it("opens at no press when disabled", async () => {
    const at = await drawn(
      true,
      <Collapsible disabled label="Details">
        More
      </Collapsible>
    );
    await press(part(at, "collapsible-trigger"));
    expect(words(at, "collapsible-panel")).toEqual([]);
  });
});

describe("a progress bar", () => {
  it("is filled as far as its value is of its max, and says so", async () => {
    const at = await drawn(
      false,
      <Progress label="Upload" max={8} showValue value={2} />
    );
    const root = part(at, "root");
    expect(root?.getAttribute("role")).toBe("progressbar");
    expect(root?.getAttribute("aria-valuenow")).toBe("2");
    expect(root?.getAttribute("aria-labelledby")).toBe(
      part(at, "progress-label")?.id
    );
    expect(words(at, "progress-value")).toEqual(["25%"]);
    expect(part(at, "progress-indicator")?.style.width).toBe("25%");
  });

  it("says no value while it does not know how far it is", async () => {
    const at = await drawn(
      false,
      <Progress indeterminate showValue value={2} />
    );
    const root = part(at, "root");
    expect(root?.hasAttribute("aria-valuenow")).toBe(false);
    expect(root?.getAttribute("aria-label")).toBe("Progress");
    expect(words(at, "progress-value")).toEqual([]);
    expect(
      part(at, "progress-indicator")?.hasAttribute("data-indeterminate")
    ).toBe(true);
  });
});

describe("a meter", () => {
  it("is filled as far as its value is between its min and its max", async () => {
    const at = await drawn(
      false,
      <Meter label="Storage" max={30} min={10} showValue value={15} />
    );
    const root = part(at, "root");
    expect(root?.getAttribute("role")).toBe("meter");
    expect(root?.getAttribute("aria-valuemin")).toBe("10");
    expect(words(at, "meter-value")).toEqual(["25%"]);
    expect(part(at, "meter-indicator")?.style.width).toBe("25%");
  });
});
