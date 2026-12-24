// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import {
  pressKey,
  settled,
} from "@ultrapaint/system-components/testing/controls";
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Segmented } from "./segmented.tsx";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const host = document.createElement("div");
document.body.append(host);
const root = createRoot(host);

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  act(() => root.render(null));
  vi.useRealTimers();
});

const OPTIONS = [
  { label: "|=", title: "Align left", value: "left" },
  { label: "=|=", title: "Center", value: "center" },
  { label: "=|", title: "Align right", value: "right" },
];

/** The control over a value of its own, and every value it gave. */
const align = async (value: string | null, disabled = false) => {
  const given: string[] = [];
  const Held = () => {
    const [held, setHeld] = useState(value);
    return (
      <Segmented
        aria-label="Align"
        disabled={disabled}
        onChange={(next) => {
          given.push(next);
          setHeld(next);
        }}
        options={OPTIONS}
        value={held}
      />
    );
  };
  act(() => root.render(<Held />));
  await settled();
  const group = host.querySelector('[role="radiogroup"][aria-label="Align"]');
  const option = (name: string) =>
    group?.querySelector(`[role="radio"][aria-label="${name}"]`) as HTMLElement;
  return {
    checked: () =>
      group?.querySelector('[aria-checked="true"]')?.getAttribute("aria-label"),
    click: async (name: string) => {
      act(() => option(name).click());
      await settled();
    },
    given,
    option,
  };
};

it("gives the option pressed, once", async () => {
  const { checked, click, given } = await align("left");
  await click("Center");
  await click("Center");
  expect(given).toEqual(["center"]);
  expect(checked()).toBe("Center");
});

it("is one stop of Tab, whose arrows choose the option beside, round the ends", async () => {
  const { checked, given, option } = await align("center");
  expect(option("Align left").tabIndex).toBe(-1);
  expect(option("Center").tabIndex).toBe(0);

  act(() => option("Center").focus());
  await pressKey("ArrowRight");
  expect(document.activeElement).toBe(option("Align right"));
  await pressKey("ArrowRight");
  expect(given).toEqual(["right", "left"]);
  expect(checked()).toBe("Align left");
});

it("shows none chosen where the value is mixed, until one is", async () => {
  const { checked, click, given } = await align(null);
  expect(checked()).toBeUndefined();
  await click("Align left");
  expect(given).toEqual(["left"]);
});

it("chooses nothing while it is disabled", async () => {
  const { click, given } = await align("left", true);
  await click("Center");
  expect(given).toEqual([]);
});

it("shows a cut label whole while the keyboard's focus is on its option", async () => {
  act(() =>
    root.render(
      <Segmented
        aria-label="Type"
        onChange={() => undefined}
        options={[
          { label: "Group", value: "group" },
          { label: "Column", value: "column" },
        ]}
        value="column"
      />
    )
  );
  await settled();
  const option = host.querySelector<HTMLElement>('[aria-checked="true"]');
  const text = option?.querySelector("span") as HTMLElement;
  // happy-dom lays nothing out, so the sizes are given.
  Object.defineProperty(text, "scrollWidth", { value: 60 });
  Object.defineProperty(text, "clientWidth", { value: 40 });
  const tooltip = () =>
    document.querySelector('[data-slot="tooltip-content"]')?.textContent;
  act(() => option?.focus());
  await settled();
  expect(tooltip()).toBe("Column");
  act(() => option?.blur());
  await settled();
  expect(tooltip()).toBeUndefined();
});
