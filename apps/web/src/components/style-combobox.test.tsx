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
