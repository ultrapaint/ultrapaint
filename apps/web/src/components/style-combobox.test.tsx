// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import {
  pressKey,
  settled,
} from "@ultrapaint/system-components/testing/controls";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { typed } from "../testing/typed.ts";
import { StyleCombobox } from "./style-combobox.tsx";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const host = document.createElement("div");
document.body.append(host);
const root = createRoot(host);

afterEach(() => {
  act(() => root.render(null));
  vi.useRealTimers();
});

const field = () => {
  const input = host.querySelector<HTMLInputElement>("input");
  if (!input) {
    throw new Error("no field");
  }
  return input;
};

it("walks the values under the field with the arrows, and Enter picks one", async () => {
  // fake clock: ui-sdk places its list and moves in it a frame after a key.
  vi.useFakeTimers();
  const onPick = vi.fn();
  act(() =>
    root.render(
      <StyleCombobox
        current=""
        display=""
        onPick={onPick}
        options={[
          { label: "gutter", value: "$spacing-gutter" },
          { label: "gap", value: "$spacing-gap" },
          { label: "auto", value: "auto" },
        ]}
        title="Padding"
      />
    )
  );
  act(() => field().focus());
  await settled();
  act(() => typed(field(), "g"));
  await settled();
  await pressKey("ArrowDown");
  await pressKey("Enter");
  expect(onPick).toHaveBeenCalledExactlyOnceWith("$spacing-gap");
});

it("names the button that opens the list by its field, before the list loads and after", async () => {
  // fake clock: ui-sdk places its list a frame after it opens.
  vi.useFakeTimers();
  act(() =>
    root.render(
      <StyleCombobox
        current=""
        display=""
        onPick={vi.fn()}
        options={[{ label: "gutter", value: "$spacing-gutter" }]}
        title="Padding"
      />
    )
  );
  const names = () =>
    [...host.querySelectorAll("button")].map((b) =>
      b.getAttribute("aria-label")
    );
  expect(names()).toEqual(["Open Padding"]);
  act(() => field().focus());
  await settled();
  expect(names()).toEqual(["Open Padding"]);
});

const opacity = (onPick: (value: string) => void, current = "50") =>
  act(() =>
    root.render(
      <StyleCombobox
        current={current}
        custom={(q) => (Number.isFinite(Number(q)) ? q : null)}
        display={current}
        onPick={onPick}
        options={[{ label: "All of it", value: "100" }]}
        title="Opacity"
      />
    )
  );

/** The field once a press has opened it. */
const opened = async () => {
  vi.useFakeTimers();
  act(() =>
    field().dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }))
  );
  await settled();
};

it("holds its value, to type over or edit, once a press opens it", async () => {
  opacity(vi.fn());
  await opened();
  expect(field().value).toBe("50");
});

it("leaves the field on Enter, with the value as it was when nothing is typed", async () => {
  const onPick = vi.fn();
  opacity(onPick);
  await opened();
  await pressKey("Enter");
  await settled();
  expect(onPick).not.toHaveBeenCalled();
  expect(document.activeElement).toBe(document.body);
});

it.each([
  ["a value", "42", ["42"]],
  ["a name of the list", "all of it", ["100"]],
  ["a word half typed", "all o", []],
])("sets %s when Tab leaves the field", async (_, text, picked) => {
  const onPick = vi.fn();
  opacity(onPick);
  await opened();
  act(() => typed(field(), text));
  await settled();
  await pressKey("Tab");
  await settled();
  expect(onPick.mock.calls.flat()).toEqual(picked);
});

it("drops what was typed on Escape", async () => {
  const onPick = vi.fn();
  opacity(onPick);
  await opened();
  act(() => typed(field(), "42"));
  await settled();
  await pressKey("Escape");
  await settled();
  expect(onPick).not.toHaveBeenCalled();
  expect(field().value).toBe("50");
});
