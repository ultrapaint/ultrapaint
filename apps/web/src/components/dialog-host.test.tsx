// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import {
  pressKey,
  settled,
} from "@ultrapaint/system-components/testing/controls";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { labelOf } from "../testing/buttons.ts";
import { pressEnter } from "../testing/press-enter.ts";
import { typed } from "../testing/typed.ts";
import { confirmDialog, DialogHost, promptDialog } from "./dialogs.tsx";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
/** What had the focus when the question was put. */
let opener: HTMLButtonElement;

beforeEach(async () => {
  vi.useFakeTimers();
  opener = document.createElement("button");
  const host = document.createElement("div");
  document.body.append(opener, host);
  root = createRoot(host);
  act(() => root.render(<DialogHost />));
  opener.focus();
  await settled();
});

afterEach(async () => {
  // Whatever a test leaves open is answered, as the store outlives the host.
  await pressKey("Escape");
  act(() => root.unmount());
  document.body.innerHTML = "";
  vi.useRealTimers();
});

/** Puts a question; its answer is there once it is given. */
const ask = async <T,>(question: () => Promise<T>) => {
  const asked: { answer?: T } = {};
  act(() => {
    question().then((answer) => {
      asked.answer = answer;
    });
  });
  await settled();
  return asked;
};

const remove = () =>
  confirmDialog({
    confirmLabel: "Delete page",
    destructive: true,
    title: "Delete the page?",
  });

const button = (label: string) => {
  const found = [
    ...document.querySelectorAll<HTMLButtonElement>(
      ":is([role=alertdialog],[role=dialog]) button"
    ),
  ].find((b) => labelOf(b) === label);
  if (!found) {
    throw new Error(`no ${label} button`);
  }
  return found;
};

describe("a destructive question", () => {
  it.each([
    [
      "Enter on its button",
      true,
      () => {
        button("Delete page").focus();
        return pressEnter();
      },
    ],
    [
      "a press on its button",
      true,
      async () => {
        act(() => button("Delete page").click());
        await settled();
      },
    ],
    ["Escape", false, () => pressKey("Escape")],
    [
      "a press on Cancel",
      false,
      async () => {
        act(() => button("Cancel").click());
        await settled();
      },
    ],
  ])(
    "is answered by %s with %s, the focus back where it was",
    async (_how, answer, act_) => {
      const asked = await ask(remove);
      await act_();
      expect(asked.answer).toBe(answer);
      expect(document.activeElement).toBe(opener);
    }
  );

  it("starts on Cancel, and marks its button as the person's to press", async () => {
    await ask(remove);
    expect(document.activeElement).toBe(button("Cancel"));
    expect(button("Delete page").getAttribute("data-agent-confirm")).toBe(
      "Delete the page?"
    );
  });
});

describe("a prompt", () => {
  const name = () =>
    promptDialog({ defaultValue: "Home", title: "Name the page" });

  const type = (text: string) =>
    act(() => typed(document.activeElement as HTMLInputElement, text));

  it.each([
    ["one line", false],
    ["several lines", true],
  ])("names its field of %s by its title", async (_what, multiline) => {
    await ask(() => promptDialog({ multiline, title: "Name the page" }));
    expect(document.activeElement?.getAttribute("aria-label")).toBe(
      "Name the page"
    );
  });

  it.each([
    ["Enter submits", "Pricing", () => pressEnter()],
    ["Escape cancels", null, () => pressKey("Escape")],
  ])("is typed over at once: %s it", async (_how, answer, act_) => {
    const asked = await ask(name);
    type("Pricing");
    await act_();
    expect(asked.answer).toBe(answer);
  });
});
