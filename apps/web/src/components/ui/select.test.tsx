// @vitest-environment happy-dom
import "../../testing/fake-browser.ts";
import {
  pressKey,
  settled,
} from "@ultrapaint/system-components/testing/controls";
import { act, type ComponentProps, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { overlayOpen } from "../../lib/keys.ts";
import { OptionSelect } from "./select.tsx";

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

const MODELS = [
  { group: "Claude", label: "Opus", value: "opus" },
  { group: "Claude", label: "Sonnet", value: "sonnet" },
  { group: "Codex", label: "Codex", value: "codex" },
];

/** The select over a value of its own beside a text field, and every value it gave. */
const model = async (
  props: Partial<ComponentProps<typeof OptionSelect>> = {}
) => {
  const given: string[] = [];
  const Held = () => {
    const [value, setValue] = useState("opus");
    const field = useRef<HTMLTextAreaElement>(null);
    return (
      <>
        <textarea ref={field} />
        <OptionSelect
          finalFocus={() => field.current}
          look="tray"
          name="Model"
          options={MODELS}
          {...props}
          onChange={(next) => {
            given.push(next);
            setValue(next);
          }}
          value={value}
        />
      </>
    );
  };
  act(() => root.render(<Held />));
  await settled();
  const trigger = host.querySelector("button") as HTMLButtonElement;
  const options = () => [
    ...document.querySelectorAll<HTMLElement>('[role="option"]'),
  ];
  return {
    given,
    open: async () => {
      act(() => {
        trigger.focus();
        trigger.click();
      });
      await settled();
    },
    options,
    pick: async (name: string) => {
      act(() =>
        options()
          .find((o) => o.textContent === name)
          ?.click()
      );
      await settled();
    },
    trigger,
  };
};

it("says what it chooses before the value chosen", async () => {
  const { open, pick, trigger } = await model();
  expect(trigger.getAttribute("aria-label")).toBe("Model: Opus");
  await open();
  await pick("Sonnet");
  expect(trigger.getAttribute("aria-label")).toBe("Model: Sonnet");
});

it("is not drawn without a name for a screen reader", () => {
  // Compiled, never run: a type error the compiler is asked to find.
  const wrong = () => (
    // @ts-expect-error neither a name, an aria-label nor a label's id
    <OptionSelect onChange={() => undefined} options={MODELS} value={null} />
  );
  expect(wrong).toBeTypeOf("function");
});

it("gives the focus back to the composer's field, chosen or not", async () => {
  const { open, options, pick } = await model();
  await open();
  await pick("Sonnet");
  expect(document.activeElement?.tagName).toBe("TEXTAREA");

  await open();
  expect(options()).toHaveLength(3);
  await pressKey("Escape");
  expect(document.activeElement?.tagName).toBe("TEXTAREA");
});

it("takes the editor's keys while it is open, and gives them back once closed", async () => {
  const { open } = await model();
  await open();
  expect(overlayOpen()).toBe(true);
  await pressKey("Escape");
  await act(() => vi.advanceTimersByTimeAsync(1000));
  expect(overlayOpen()).toBe(false);
});

it("runs an action in its list, and keeps the value", async () => {
  const run = vi.fn();
  const { given, open, pick, trigger } = await model({
    actions: [{ label: "Add a model…", run }],
  });
  await open();
  await pick("Add a model…");
  expect(run).toHaveBeenCalledOnce();
  expect(given).toEqual([]);
  expect(trigger.getAttribute("aria-label")).toBe("Model: Opus");
});

it("names a group once, where its one option has its name", async () => {
  const { open } = await model();
  await open();
  const labels = [
    ...document.querySelectorAll('[data-slot="select-group-label"]'),
  ].map((el) => el.textContent);
  expect(labels).toEqual(["Claude"]);
});

it("picks by a letter typed on it closed", async () => {
  const { given, trigger } = await model();
  act(() => trigger.focus());
  await pressKey("s");
  expect(given).toEqual(["sonnet"]);
});
