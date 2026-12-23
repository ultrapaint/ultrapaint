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
const Autocomplete = viewOf("Autocomplete");
const Combobox = viewOf("Combobox");
const Field = viewOf("Field");
const Listbox = viewOf("Listbox");

const part = (at: TestFrame, slot: string) =>
  at.shadow.querySelector<HTMLElement>(`[data-slot="${slot}"]`);
/** The items of a list that show, by their text. */
const shown = (at: TestFrame, slot: string) =>
  [...at.shadow.querySelectorAll<HTMLElement>(`[data-slot="${slot}"]`)].filter(
    (item) => !item.hidden
  );
const words = (items: readonly HTMLElement[]) =>
  items.map((item) => item.textContent);
/** What a control's accessible name is, by the element that labels it. */
const nameOf = (at: TestFrame, control: Element | null) =>
  at.shadow.getElementById(control?.getAttribute("aria-labelledby") ?? "")
    ?.textContent;

const COUNTRIES = ["Austria", "France", "Italy"];

// fake clock: ui-sdk places a popup and moves the highlight a frame after the event.
beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(async () => {
  clearFrames();
  await settled();
  vi.useRealTimers();
});

describe("a combobox", () => {
  const input = (at: TestFrame) =>
    part(at, "combobox-input") as HTMLInputElement;

  it("shows every item of a list the design opens, starting at the picked one", async () => {
    const at = frame();
    draw(at, false, <Combobox items={COUNTRIES} open value="France" />);
    await settled();
    const items = shown(at, "combobox-item");
    expect(words(items)).toEqual(COUNTRIES);
    expect(input(at).value).toBe("France");
    expect(items.map((item) => item.hasAttribute("data-highlighted"))).toEqual([
      false,
      true,
      false,
    ]);
  });

  it("finds an item as one types, and takes the one that is pressed", async () => {
    const at = frame();
    draw(at, true, <Combobox items={COUNTRIES} label="Country" />);
    await settled();
    await press(part(at, "combobox-trigger"));
    await typeIn(part(at, "combobox-input") as HTMLInputElement, "ita");
    const items = shown(at, "combobox-item");
    expect(words(items)).toEqual(["Italy"]);
    await press(items[0] ?? null);
    expect(input(at).value).toBe("Italy");
    expect(part(at, "combobox-popup")?.hasAttribute("data-open")).not.toBe(
      true
    );
  });

  it("says when nothing is found, and only then", async () => {
    const at = frame();
    draw(at, true, <Combobox empty="No country" items={COUNTRIES} />);
    await settled();
    await press(part(at, "combobox-trigger"));
    expect(part(at, "combobox-empty")?.textContent).toBe("");
    await typeIn(part(at, "combobox-input") as HTMLInputElement, "x");
    expect(shown(at, "combobox-item")).toEqual([]);
    expect(part(at, "combobox-empty")?.textContent).toBe("No country");
  });
});

describe("an autocomplete", () => {
  it("shows every suggestion of a list the design opens, whatever its text", async () => {
    const at = frame();
    draw(at, false, <Autocomplete items={COUNTRIES} open value="Spain" />);
    await settled();
    expect(words(shown(at, "autocomplete-item"))).toEqual(COUNTRIES);
    expect((part(at, "autocomplete-input") as HTMLInputElement).value).toBe(
      "Spain"
    );
  });

  it("takes any text in a running frame", async () => {
    const at = frame();
    draw(at, true, <Autocomplete items={COUNTRIES} label="Country" />);
    await settled();
    await typeIn(part(at, "autocomplete-input") as HTMLInputElement, "Spain");
    expect((part(at, "autocomplete-input") as HTMLInputElement).value).toBe(
      "Spain"
    );
  });
});

describe("a listbox", () => {
  const picked = (at: TestFrame) =>
    words(
      shown(at, "listbox-item").filter(
        (item) => item.getAttribute("aria-selected") === "true"
      )
    );

  it("starts on the design's item, and a press or the keys pick another", async () => {
    const at = frame();
    draw(
      at,
      true,
      <Listbox items={COUNTRIES} label="Country" value={["France"]} />
    );
    await settled();
    expect(nameOf(at, part(at, "listbox"))).toBe("Country");
    expect(picked(at)).toEqual(["France"]);
    await press(shown(at, "listbox-item")[2] ?? null);
    expect(picked(at)).toEqual(["Italy"]);
    act(() => part(at, "listbox")?.focus());
    await pressKey("Home", at.shadow);
    await pressKey("Enter", at.shadow);
    expect(picked(at)).toEqual(["Austria"]);
  });

  it("takes several when it may, each ticked and drawn as picked", async () => {
    const at = frame();
    draw(at, true, <Listbox items={COUNTRIES} multiple value={["France"]} />);
    await settled();
    await press(shown(at, "listbox-item")[0] ?? null);
    expect(picked(at)).toEqual(["Austria", "France"]);
    expect(
      shown(at, "listbox-item").map((item) => item.hasAttribute("data-checked"))
    ).toEqual([true, true, false]);
    expect(
      at.shadow.querySelectorAll('[data-slot="listbox-item-indicator"]')
    ).toHaveLength(2);
  });

  it("reads a single label as its value, and an item given twice once", async () => {
    const at = frame();
    draw(
      at,
      false,
      <Listbox items={["Austria", "Austria", "Italy"]} value="Italy" />
    );
    await settled();
    expect(words(shown(at, "listbox-item"))).toEqual(["Austria", "Italy"]);
    expect(picked(at)).toEqual(["Italy"]);
  });
});

const PICKERS = [
  { name: "Combobox", own: "Search", slot: "combobox-input" },
  { name: "Autocomplete", own: "Search", slot: "autocomplete-input" },
  { name: "Listbox", own: "Options", slot: "listbox" },
];
describe.each(PICKERS)("the control of a $name", ({ name, own, slot }) => {
  const View = viewOf(name);

  it("has a name of its own without a label", async () => {
    const at = frame();
    draw(at, false, <View items={COUNTRIES} />);
    await settled();
    expect(part(at, slot)?.getAttribute("aria-label")).toBe(own);
  });

  it("is named by its label", async () => {
    const at = frame();
    draw(at, false, <View items={COUNTRIES} label="Country" />);
    await settled();
    expect(nameOf(at, part(at, slot))).toBe("Country");
  });

  it("is named and disabled by the Field it is in", async () => {
    const at = frame();
    draw(
      at,
      true,
      <Field disabled label="Country">
        <View items={COUNTRIES} />
      </Field>
    );
    await settled();
    expect(nameOf(at, part(at, slot))).toBe("Country");
    expect(part(at, slot)?.matches(':disabled, [aria-disabled="true"]')).toBe(
      true
    );
  });
});
