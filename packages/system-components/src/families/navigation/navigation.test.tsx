// @vitest-environment happy-dom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SYSTEM_COMPONENT_VIEWS } from "../../components.tsx";
import { press, pressKey, settled } from "../../testing/controls.ts";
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
const Pagination = viewOf("Pagination");
const Stepper = viewOf("Stepper");
const ToggleGroup = viewOf("ToggleGroup");
const Toolbar = viewOf("Toolbar");

const all = (at: TestFrame, slot: string) => [
  ...at.shadow.querySelectorAll<HTMLElement>(`[data-slot="${slot}"]`),
];
const part = (at: TestFrame, slot: string) => all(at, slot)[0] ?? null;
const words = (at: TestFrame, slot: string) =>
  all(at, slot).map((el) => el.textContent);
/** The one that says `text` of the parts called `slot`. */
const saying = (at: TestFrame, slot: string, text: string) =>
  all(at, slot).find((el) => el.textContent === text) ?? null;
/** What the parts called `slot` that carry `mark` say. */
const marked = (at: TestFrame, slot: string, mark: string) =>
  all(at, slot)
    .filter((el) => el.hasAttribute(mark))
    .map((el) => el.textContent);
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

describe("a pagination", () => {
  /** The pages and the gaps, in order. */
  const shown = (at: TestFrame) =>
    [
      ...at.shadow.querySelectorAll(
        '[data-slot="pagination-link"], [data-slot="pagination-ellipsis"]'
      ),
    ].map((el) => el.textContent);

  it("is a navigation of the pages around its own, the first and the last", async () => {
    const at = await drawn(false, <Pagination page={6} pageCount={12} />);
    expect(part(at, "root")?.localName).toBe("nav");
    expect(shown(at)).toEqual(["1", "…", "5", "6", "7", "…", "12"]);
    const wide = await drawn(
      false,
      <Pagination page={6} pageCount={12} siblings={2} />
    );
    expect(shown(wide)).toEqual(["1", "…", "4", "5", "6", "7", "8", "…", "12"]);
  });

  it("marks the page it is on as the active one", async () => {
    const at = await drawn(false, <Pagination page={3} pageCount={5} />);
    expect(marked(at, "pagination-link", "data-active")).toEqual(["3"]);
    expect(marked(at, "pagination-link", "aria-current")).toEqual(["3"]);
  });

  it("stays within the pages there are", async () => {
    const at = await drawn(false, <Pagination page={9} pageCount={4} />);
    expect(marked(at, "pagination-link", "data-active")).toEqual(["4"]);
    expect(part(at, "pagination-next")?.hasAttribute("data-disabled")).toBe(
      true
    );
    expect(part(at, "pagination-previous")?.hasAttribute("data-disabled")).toBe(
      false
    );
  });

  it("leaves a step the arrow alone where it has no words, still named", async () => {
    const at = await drawn(
      false,
      <Pagination next="" page={2} pageCount={4} previous="" />
    );
    for (const [slot, name] of [
      ["pagination-previous", "Previous"],
      ["pagination-next", "Next"],
    ] as const) {
      expect(part(at, slot)?.textContent).toBe("");
      expect(part(at, slot)?.querySelector("svg")).not.toBeNull();
      expect(part(at, slot)?.getAttribute("aria-label")).toBe(name);
    }
  });

  it("goes to a page, and a page on or back, in a running frame", async () => {
    const at = await drawn(true, <Pagination page={2} pageCount={5} />);
    await press(saying(at, "pagination-link", "4"));
    expect(marked(at, "pagination-link", "data-active")).toEqual(["4"]);
    await press(part(at, "pagination-next"));
    expect(marked(at, "pagination-link", "data-active")).toEqual(["5"]);
    await press(part(at, "pagination-previous"));
    expect(marked(at, "pagination-link", "data-active")).toEqual(["4"]);
  });

  it("goes nowhere when disabled", async () => {
    const at = await drawn(
      true,
      <Pagination disabled page={2} pageCount={5} />
    );
    await press(saying(at, "pagination-link", "4"));
    await press(part(at, "pagination-next"));
    expect(marked(at, "pagination-link", "data-active")).toEqual(["2"]);
  });
});

describe("a stepper", () => {
  const items = [
    "Account",
    { description: "Where it goes", label: "Address" },
    "Payment",
    "Review",
  ];
  const current = (at: TestFrame) => marked(at, "stepper-title", "data-active");

  it("marks the steps before its own done, with a check for their number", async () => {
    const at = await drawn(false, <Stepper items={items} value="Payment" />);
    expect(marked(at, "stepper-title", "data-checked")).toEqual([
      "Account",
      "Address",
    ]);
    expect(current(at)).toEqual(["Payment"]);
    expect(words(at, "stepper-indicator")).toEqual(["", "", "3", "4"]);
    expect(
      all(at, "stepper-indicator").map((el) => el.querySelector("svg") !== null)
    ).toEqual([true, true, false, false]);
    expect(words(at, "stepper-description")).toEqual(["Where it goes"]);
  });

  it("has a line between its steps, those behind it marked done", async () => {
    const at = await drawn(false, <Stepper items={items} value="Address" />);
    expect(
      all(at, "stepper-separator").map((el) => el.hasAttribute("data-checked"))
    ).toEqual([true, false, false]);
  });

  it("starts on its first step where its value names none", async () => {
    const at = await drawn(false, <Stepper items={items} value="Gone" />);
    expect(current(at)).toEqual(["Account"]);
  });

  it("goes on and back with its buttons in a running frame, and to a step pressed", async () => {
    const at = await drawn(true, <Stepper items={items} value="Address" />);
    await press(part(at, "stepper-next"));
    expect(current(at)).toEqual(["Payment"]);
    await press(part(at, "stepper-previous"));
    await press(part(at, "stepper-previous"));
    expect(current(at)).toEqual(["Account"]);
    await press(saying(at, "stepper-trigger", "4Review"));
    expect(current(at)).toEqual(["Review"]);
  });

  it("goes on only to the step after its own when linear", async () => {
    const at = await drawn(
      true,
      <Stepper items={items} linear value="Account" />
    );
    await press(saying(at, "stepper-trigger", "4Review"));
    expect(current(at)).toEqual(["Account"]);
    await press(saying(at, "stepper-trigger", "2AddressWhere it goes"));
    expect(current(at)).toEqual(["Address"]);
  });

  it("leaves out a button with no words, and holds its children in its panel", async () => {
    const at = await drawn(
      false,
      <Stepper items={items} next="Pay" previous="">
        <p>Card number</p>
      </Stepper>
    );
    expect(part(at, "stepper-previous")).toBeNull();
    expect(words(at, "stepper-next")).toEqual(["Pay"]);
    expect(words(at, "stepper-panel")).toEqual(["Card number"]);
  });
});

describe("a toolbar", () => {
  const items = ["Undo", { href: "/help", label: "Help" }, "-", "Share"];

  it("is buttons, links and separators in the order of its items", async () => {
    const at = await drawn(false, <Toolbar items={items} />);
    const root = part(at, "root");
    expect(root?.getAttribute("role")).toBe("toolbar");
    expect(
      [...(root?.children ?? [])].map((el) => [
        el.getAttribute("data-slot"),
        el.localName,
        el.textContent,
      ])
    ).toEqual([
      ["toolbar-button", "button", "Undo"],
      ["toolbar-button", "a", "Help"],
      ["toolbar-separator", "div", ""],
      ["toolbar-button", "button", "Share"],
    ]);
  });

  it("is one stop of the Tab key, its arrows going through the tools and the toggles inside it", async () => {
    const at = await drawn(
      true,
      <Toolbar items={["Undo", { href: "/help", label: "Help" }]}>
        <ToggleGroup items={["Bold", "Italic"]} />
      </Toolbar>
    );
    expect(at.shadow.querySelectorAll('[tabindex="0"]')).toHaveLength(1);
    act(() => part(at, "toolbar-button")?.focus());
    const passed: (string | null | undefined)[] = [];
    for (let i = 0; i < 3; i += 1) {
      // biome-ignore lint/performance/noAwaitInLoops: each arrow starts where the one before it left the focus.
      await pressKey("ArrowRight", at.shadow);
      passed.push(at.shadow.activeElement?.textContent);
    }
    expect(passed).toEqual(["Help", "Bold", "Italic"]);
  });

  it("goes up and down where it is vertical", async () => {
    const at = await drawn(
      true,
      <Toolbar items={items} orientation="vertical" />
    );
    expect(part(at, "root")?.getAttribute("aria-orientation")).toBe("vertical");
    act(() => part(at, "toolbar-button")?.focus());
    await pressKey("ArrowDown", at.shadow);
    expect(at.shadow.activeElement?.textContent).toBe("Help");
  });

  it("has every button disabled when it is", async () => {
    const at = await drawn(
      false,
      <Toolbar disabled items={["Undo", "Redo"]} />
    );
    expect(marked(at, "toolbar-button", "data-disabled")).toEqual([
      "Undo",
      "Redo",
    ]);
  });
});
