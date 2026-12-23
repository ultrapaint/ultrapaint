// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import type { JsonValue } from "@ultrapaint/contracts/base";
import { SYSTEM_FROM } from "@ultrapaint/contracts/component-names";
import type { InstanceNode } from "@ultrapaint/contracts/document";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { typed } from "../testing/typed.ts";
import { ComponentProps } from "./component-props.tsx";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let mounted: Root;
let container: HTMLElement;
let set: [string, JsonValue][];

const placed = (
  component: string,
  props: Record<string, JsonValue>
): InstanceNode => ({
  component,
  from: SYSTEM_FROM,
  id: "c",
  props,
  type: "instance",
});

const show = (node: InstanceNode) =>
  act(() =>
    mounted.render(
      <ComponentProps
        node={node}
        onSet={(name, value) => set.push([name, value])}
        title="Component"
      />
    )
  );

const field = (name: string) =>
  container.querySelector<HTMLInputElement>(`input[aria-label="${name}"]`);

/** Types into a field as React hears it, then leaves it. */
const typeAndLeave = (input: HTMLInputElement, value: string) =>
  act(() => {
    input.focus();
    typed(input, value);
    input.blur();
  });

beforeEach(() => {
  set = [];
  container = document.createElement("div");
  document.body.append(container);
  mounted = createRoot(container);
});

afterEach(() => {
  act(() => mounted.unmount());
  container.remove();
});

describe("a list prop in the inspector (UP-250)", () => {
  it("is edited as its labels between commas, a RadioGroup's options as a Select's", () => {
    show(placed("RadioGroup", { items: ["Starter", "Pro", "Enterprise"] }));
    const items = field("items");
    expect(items?.value).toBe("Starter, Pro, Enterprise");
    typeAndLeave(items as HTMLInputElement, "Starter, Pro , ,Team");
    expect(set).toEqual([["items", ["Starter", "Pro", "Team"]]]);
  });

  it("sits beside a RadioGroup's selected option, its orientation and disabled, each a field of its own", () => {
    show(placed("RadioGroup", { items: ["Starter", "Pro"], value: "Pro" }));
    expect(field("value")?.value).toBe("Pro");
    expect(container.querySelector('[aria-label="disabled"]')).not.toBeNull();
    expect(container.textContent).toContain("orientation");
  });

  it("goes back to the default when emptied", () => {
    show(placed("Select", { items: ["Active", "Paused"] }));
    typeAndLeave(field("items") as HTMLInputElement, " ");
    expect(set).toEqual([["items", null]]);
  });

  it("is shown as it is while a label has a comma, which typing would split", () => {
    show(placed("Select", { items: ["Pro, monthly", "Pro, yearly"] }));
    expect(field("items")).toBeNull();
    expect(container.textContent).toContain("Pro, monthly");
  });

  const COMMANDS: JsonValue = [
    "File:",
    { label: "New", shortcut: "⌘N" },
    "-",
    { href: "/print", label: "Print" },
  ];

  it.each([
    {
      does: "a label added among them",
      items: ["File:", { label: "New", shortcut: "⌘N" }, "Open", "-"],
      typing: "File:, New, Open, -",
    },
    {
      does: "another order",
      items: [{ href: "/print", label: "Print" }, "-", "File:"],
      typing: "Print, -, File:",
    },
    {
      does: "an item renamed in its place",
      items: [
        "File:",
        { label: "New file", shortcut: "⌘N" },
        "-",
        { href: "/print", label: "Print" },
      ],
      typing: "File:, New file, -, Print",
    },
  ])("keeps an item's link and its keys through $does", ({ items, typing }) => {
    show(placed("Menubar", { items: COMMANDS }));
    const list = field("items") as HTMLInputElement;
    expect(list.value).toBe("File:, New, -, Print");
    typeAndLeave(list, typing);
    expect(set).toEqual([["items", items]]);
  });

  it("keeps what a step is about as another is renamed", () => {
    const address = { description: "Where it goes", label: "Address" };
    show(placed("Stepper", { items: ["Account", address] }));
    typeAndLeave(field("items") as HTMLInputElement, "You, Address");
    expect(set).toEqual([["items", ["You", address]]]);
  });

  it("keeps when an event was as another is renamed", () => {
    const sent = { label: "Sent", time: "Tue 14:30" };
    show(placed("Timeline", { items: ["Ordered", sent] }));
    typeAndLeave(field("items") as HTMLInputElement, "Placed, Sent");
    expect(set).toEqual([["items", ["Placed", sent]]]);
  });

  it("keeps when a span starts and how long it lasts as it is renamed", () => {
    const span = { duration: 480, label: "Charge", start: 230 };
    show(placed("Waterfall", { items: [span] }));
    typeAndLeave(field("items") as HTMLInputElement, "Charge the card");
    expect(set).toEqual([["items", [{ ...span, label: "Charge the card" }]]]);
  });

  it.each([
    {
      does: "one renamed as a later one",
      items: ["Sent", "Sent"],
      typing: "Sent, Sent",
      was: ["Ordered", "Sent"],
    },
    {
      does: "the first of two of a title renamed",
      items: ["Queued", "Checked", "Deployed"],
      typing: "Queued, Checked, Deployed",
      was: ["Deployed", "Checked", "Deployed"],
    },
    {
      does: "the second of two of a title renamed",
      items: ["Deployed", "Checked"],
      typing: "Deployed, Checked",
      was: ["Deployed", "Deployed"],
    },
  ])("keeps each event's own time through $does", ({ items, typing, was }) => {
    const timed = (labels: string[]) =>
      labels.map((label, at) => ({ label, time: `Day ${at}` }));
    show(placed("Timeline", { items: timed(was) }));
    typeAndLeave(field("items") as HTMLInputElement, typing);
    expect(set).toEqual([["items", timed(items)]]);
  });

  it("is shown as it is while an item has a picture, which a label cannot say", () => {
    show(
      placed("Select", {
        items: [{ image: "ada.png", label: "Ada" }, "Grace"],
      })
    );
    expect(field("items")).toBeNull();
    expect(container.textContent).toContain("ada.png");
  });
});

describe("a number prop in the inspector", () => {
  it("keeps the decimals it is typed with", () => {
    show(placed("Textarea", { rows: 3 }));
    typeAndLeave(field("rows") as HTMLInputElement, "0.125");
    expect(set).toEqual([["rows", 0.125]]);
  });

  it("is unset when emptied", () => {
    show(placed("Textarea", { rows: 3 }));
    typeAndLeave(field("rows") as HTMLInputElement, "");
    expect(set).toEqual([["rows", null]]);
  });
});
