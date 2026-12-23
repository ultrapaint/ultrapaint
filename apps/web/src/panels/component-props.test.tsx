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
/** Each prop set, in order, and by how many changes. */
let set: [string, JsonValue][];
let changes: number;
/** What a change waits for before the documents have it. */
let landing: Promise<unknown>;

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

/** The inspector on a node, which has what is set on it once that has landed. */
const show = (node: InstanceNode, mixed?: ReadonlySet<string>) => {
  let props = node.props ?? {};
  const draw = () =>
    mounted.render(
      <ComponentProps
        mixed={mixed}
        node={{ ...node, props }}
        onSet={(change) => {
          landing = landing.then(() => {
            const now = change(props);
            props = { ...props, ...now };
            changes += 1;
            set.push(...Object.entries(now));
            draw();
          });
          return landing;
        }}
        title="Component"
      />
    );
  act(draw);
};

const labelled = (name: string) =>
  document.querySelector<HTMLElement>(`[aria-label="${name}"]`);

const field = (name: string) =>
  container.querySelector<HTMLInputElement>(
    `input[aria-label="${name}"]`
  ) as HTMLInputElement;

/** The field of an item, by its place in the list. */
const row = (place: number) => field(`items ${place}`);

/** What the items' fields say, separators and the one being added left out. */
const rows = () =>
  [
    ...container.querySelectorAll<HTMLInputElement>(
      'input[data-item-field]:not([aria-label^="New "])'
    ),
  ].map(({ value }) => value);

/** Does something, and lets what it sets land. */
const settle = (does: () => void) =>
  act(async () => {
    does();
    await Promise.resolve();
  });

/** Types into a field as React hears it, then leaves it. */
const typeAndLeave = (input: HTMLInputElement, value: string) =>
  settle(() => {
    input.focus();
    typed(input, value);
    input.blur();
  });

const there = (el: Element | null): HTMLElement => {
  if (!(el instanceof HTMLElement)) {
    throw new Error("There is no such field or button");
  }
  return el;
};

const press = (el: Element | null, key: string, mods: KeyboardEventInit = {}) =>
  settle(() =>
    there(el).dispatchEvent(
      new KeyboardEvent("keydown", {
        bubbles: true,
        cancelable: true,
        key,
        ...mods,
      })
    )
  );

const click = (name: string) => settle(() => there(labelled(name)).click());

/** Chooses an item of the menu that is open. */
const choose = (name: string) =>
  settle(() =>
    [...document.querySelectorAll<HTMLElement>("[role=menuitem]")]
      .find(({ textContent }) => textContent === name)
      ?.click()
  );

const paste = (input: HTMLInputElement, text: string) =>
  settle(() => {
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/plain", text);
    input.dispatchEvent(
      new ClipboardEvent("paste", {
        bubbles: true,
        cancelable: true,
        clipboardData,
      })
    );
  });

beforeEach(() => {
  set = [];
  changes = 0;
  landing = Promise.resolve();
  container = document.createElement("div");
  document.body.append(container);
  mounted = createRoot(container);
});

afterEach(() => {
  act(() => mounted.unmount());
  container.remove();
});

describe("a list prop in the inspector (UP-250)", () => {
  it("is a field for each item, a RadioGroup's options as a Select's", async () => {
    show(placed("RadioGroup", { items: ["Starter", "Pro"] }));
    expect(rows()).toEqual(["Starter", "Pro"]);
    await typeAndLeave(row(2), "Team");
    expect(set).toEqual([["items", ["Starter", "Team"]]]);
  });

  it("reads one stored as text between commas", () => {
    show(placed("Select", { items: "Active, Paused" }));
    expect(rows()).toEqual(["Active", "Paused"]);
  });

  it("sits beside a RadioGroup's selected option, its orientation and disabled, each a field of its own", () => {
    show(placed("RadioGroup", { items: ["Starter", "Pro"], value: "Pro" }));
    expect(field("value")?.value).toBe("Pro");
    expect(container.querySelector('[aria-label="disabled"]')).not.toBeNull();
    expect(container.textContent).toContain("orientation");
  });

  it("is empty once its last item is removed", async () => {
    show(placed("Select", { items: ["Active"] }));
    act(() => row(1).focus());
    await click("Remove item");
    expect(set).toEqual([["items", []]]);
  });

  it("is edited when a label has a comma, and keeps it", async () => {
    show(placed("Select", { items: ["Pro, monthly", "Pro, yearly"] }));
    await typeAndLeave(row(2), "Pro, each year");
    expect(set).toEqual([["items", ["Pro, monthly", "Pro, each year"]]]);
  });

  it("is edited when an item has a picture, and keeps it", async () => {
    const ada = { image: "ada.png", label: "Ada" };
    show(placed("Select", { items: [ada, "Grace"] }));
    await typeAndLeave(row(1), "Ada L.");
    expect(set).toEqual([["items", [{ ...ada, label: "Ada L." }, "Grace"]]]);
  });

  const COMMANDS: JsonValue = [
    "File:",
    { label: "New", shortcut: "⌘N" },
    "-",
    { href: "/print", label: "Print" },
  ];

  it("shows a heading and a separator as what they are", () => {
    show(placed("Menubar", { items: COMMANDS }));
    expect(field("Heading, items 1")?.value).toBe("File");
    expect(labelled("Separator, items 3")).not.toBeNull();
  });

  it("keeps a heading one as it is renamed", async () => {
    show(placed("Command", { items: ["Pages:", "Home"] }));
    await typeAndLeave(field("Heading, items 1"), "Screens");
    expect(set).toEqual([["items", ["Screens:", "Home"]]]);
  });

  it("keeps an item's link and its keys as they are renamed and moved", async () => {
    show(placed("Menubar", { items: COMMANDS }));
    await typeAndLeave(field("items 2"), "New file");
    await press(field("items 4"), "ArrowUp", { altKey: true });
    expect(set.at(-1)).toEqual([
      "items",
      [
        "File:",
        { label: "New file", shortcut: "⌘N" },
        { href: "/print", label: "Print" },
        "-",
      ],
    ]);
  });

  it.each([
    {
      component: "Stepper",
      item: { description: "Where it goes", label: "Address" },
      what: "what a step is about",
    },
    {
      component: "Timeline",
      item: { label: "Address", time: "Tue 14:30" },
      what: "when an event was",
    },
    {
      component: "Waterfall",
      item: { duration: 480, label: "Address", start: 230 },
      what: "when a span starts and how long it lasts",
    },
  ])(
    "keeps $what as it and another are renamed",
    async ({ component, item }) => {
      show(placed(component, { items: ["Account", item] as JsonValue[] }));
      await typeAndLeave(row(1), "You");
      await typeAndLeave(row(2), "Home");
      expect(set.at(-1)).toEqual([
        "items",
        ["You", { ...item, label: "Home" }],
      ]);
    }
  );

  it.each([
    {
      at: 1,
      does: "one renamed as a later one",
      items: ["Sent", "Sent"],
      to: "Sent",
      was: ["Ordered", "Sent"],
    },
    {
      at: 1,
      does: "the first of two of a title renamed",
      items: ["Queued", "Checked", "Deployed"],
      to: "Queued",
      was: ["Deployed", "Checked", "Deployed"],
    },
    {
      at: 2,
      does: "the second of two of a title renamed",
      items: ["Deployed", "Checked"],
      to: "Checked",
      was: ["Deployed", "Deployed"],
    },
  ])(
    "keeps each event's own time through $does",
    async ({ at, items, to, was }) => {
      const timed = (labels: string[]) =>
        labels.map((label, i) => ({ label, time: `Day ${i}` }));
      show(placed("Timeline", { items: timed(was) }));
      await typeAndLeave(row(at), to);
      expect(set).toEqual([["items", timed(items)]]);
    }
  );

  it("changes nothing when an item is left as it was, or emptied", async () => {
    show(placed("Select", { items: ["Active", "Paused"] }));
    await typeAndLeave(row(1), "Active ");
    await typeAndLeave(row(2), " ");
    expect(set).toEqual([]);
    expect(rows()).toEqual(["Active", "Paused"]);
  });

  it("takes what was typed back on Escape", async () => {
    show(placed("Select", { items: ["Active"] }));
    act(() => typed(row(1), "Act"));
    await press(row(1), "Escape");
    act(() => row(1).blur());
    expect(set).toEqual([]);
    expect(rows()).toEqual(["Active"]);
  });

  it("takes along the value that names an item, in the same change", async () => {
    show(placed("Tabs", { items: ["Plan", "Team"], value: "Team" }));
    await typeAndLeave(row(2), "People");
    expect(set).toEqual([
      ["items", ["Plan", "People"]],
      ["value", "People"],
    ]);
    expect(changes).toBe(1);
  });

  it("adds an item at the end, and another after each Enter until one is left blank", async () => {
    show(placed("Stepper", { items: ["Account"] }));
    await click("Add to items");
    expect(document.activeElement).toBe(field("New item, items"));
    act(() => typed(field("New item, items"), "Address"));
    await press(field("New item, items"), "Enter");
    act(() => typed(field("New item, items"), "Payment"));
    await press(field("New item, items"), "Enter");
    await press(field("New item, items"), "Enter");
    expect(rows()).toEqual(["Account", "Address", "Payment"]);
    expect(changes).toBe(2);
    expect(document.activeElement).toBe(row(3));
  });

  it("adds one below the item Enter is pressed in", async () => {
    show(placed("Stepper", { items: ["Account", "Payment"] }));
    await press(row(1), "Enter");
    await typeAndLeave(field("New item, items"), "Address");
    expect(rows()).toEqual(["Account", "Address", "Payment"]);
  });

  it("adds a heading and a separator where the component has them", async () => {
    show(placed("Command", { items: ["Home"] }));
    await click("Add to items");
    await choose("Heading");
    await typeAndLeave(field("New heading, items"), "Settings");
    await click("Add to items");
    await choose("Separator");
    expect(set.at(-1)).toEqual(["items", ["Home", "Settings:", "-"]]);
  });

  it("makes an item of each label pasted, a line or a comma apart", async () => {
    show(placed("Select", { items: ["Active"] }));
    await click("Add to items");
    await paste(field("New item, items"), "Paused\nOn hold, for now\n");
    await paste(field("New item, items"), "Closed, Lost");
    expect(rows()).toEqual([
      "Active",
      "Paused",
      "On hold, for now",
      "Closed",
      "Lost",
    ]);
    expect(changes).toBe(2);
  });

  it("moves an item by keys, which keeps the focus", async () => {
    show(placed("Stepper", { items: ["Account", "Address", "Payment"] }));
    act(() => row(1).focus());
    await press(row(1), "ArrowDown", { altKey: true });
    await press(row(2), "ArrowDown", { altKey: true });
    expect(rows()).toEqual(["Address", "Payment", "Account"]);
    expect(document.activeElement).toBe(row(3));
  });

  it("keeps what is being typed in an item that is moved", async () => {
    show(placed("Stepper", { items: ["Account", "Address"] }));
    act(() => typed(row(1), "You"));
    await press(row(1), "ArrowDown", { altKey: true });
    expect(rows()).toEqual(["Address", "You"]);
  });

  it("shows what is edited before it has landed, and makes the next edit on it", async () => {
    show(placed("Stepper", { items: ["Account"] }));
    let land: () => void = () => undefined;
    landing = new Promise<void>((resolve) => {
      land = resolve;
    });
    await typeAndLeave(row(1), "You");
    await press(row(1), "Enter");
    await typeAndLeave(field("New item, items"), "Address");
    expect(rows()).toEqual(["You", "Address"]);
    expect(set).toEqual([]);
    await settle(() => land());
    expect(set).toEqual([
      ["items", ["You"]],
      ["items", ["You", "Address"]],
    ]);
    expect(rows()).toEqual(["You", "Address"]);
  });

  it("goes to the item pressed as one typed above it is added", async () => {
    show(placed("Stepper", { items: ["Account", "Payment"] }));
    await press(row(1), "Enter");
    act(() => typed(field("New item, items"), "Address"));
    const payment = row(2);
    await settle(() => payment.focus());
    expect(rows()).toEqual(["Account", "Address", "Payment"]);
    expect(document.activeElement).toBe(row(3));
  });

  it("leaves the arrows, Enter and Escape to a label being composed", async () => {
    show(placed("Stepper", { items: ["Account", "Address"] }));
    act(() => {
      row(1).focus();
      typed(row(1), "住所");
    });
    for (const key of ["ArrowDown", "Enter", "Escape"]) {
      // biome-ignore lint/performance/noAwaitInLoops: keys come one after another
      await press(row(1), key, { isComposing: true });
    }
    expect(document.activeElement).toBe(row(1));
    expect(row(1).value).toBe("住所");
  });

  it("takes a heading typed with its colon as one without", async () => {
    show(placed("Command", { items: ["Pages:", "Home"] }));
    await typeAndLeave(field("Heading, items 1"), "Screens:");
    expect(set).toEqual([["items", ["Screens:", "Home"]]]);
  });

  it("splits lines pasted in the middle of a label, and keeps what is around them", async () => {
    show(placed("Select", { items: ["Plan, yearly"] }));
    act(() => {
      row(1).focus();
      row(1).setSelectionRange(5, 5);
    });
    await paste(row(1), " monthly\nPlan,");
    expect(rows()).toEqual(["Plan, monthly", "Plan, yearly"]);
  });

  it("walks its items by the arrows, and is one stop for Tab", async () => {
    show(placed("Menubar", { items: COMMANDS }));
    await press(field("Heading, items 1"), "ArrowDown");
    await press(field("items 2"), "ArrowDown");
    expect(document.activeElement).toBe(labelled("Separator, items 3"));
    expect(
      [...container.querySelectorAll<HTMLElement>("[data-item-field]")].filter(
        ({ tabIndex }) => tabIndex === 0
      )
    ).toEqual([labelled("Separator, items 3")]);
  });

  it("removes a separator by Backspace, and the focus goes to the next item", async () => {
    show(placed("Menubar", { items: COMMANDS }));
    act(() => labelled("Separator, items 3")?.focus());
    await press(labelled("Separator, items 3"), "Backspace");
    expect(rows()).toEqual(["File", "New", "Print"]);
    expect(document.activeElement).toBe(field("items 3"));
  });

  it("keeps the keys it takes from the canvas", async () => {
    show(placed("Menubar", { items: COMMANDS }));
    const heard: string[] = [];
    const hear = (e: KeyboardEvent) => heard.push(e.key);
    window.addEventListener("keydown", hear);
    await press(labelled("Separator, items 3"), "Backspace");
    await press(field("items 2"), "ArrowDown", { altKey: true });
    await press(field("items 2"), "Enter");
    window.removeEventListener("keydown", hear);
    expect(heard).toEqual([]);
  });

  it("offers no way over lists that differ between the instances selected", () => {
    show(placed("Select", {}), new Set(["items"]));
    expect(container.textContent).toContain("Mixed");
    expect(labelled("Add to items")).toBeNull();
  });
});

describe("a number prop in the inspector", () => {
  it("keeps the decimals it is typed with", async () => {
    show(placed("Textarea", { rows: 3 }));
    await typeAndLeave(field("rows") as HTMLInputElement, "0.125");
    expect(set).toEqual([["rows", 0.125]]);
  });

  it("is unset when emptied", async () => {
    show(placed("Textarea", { rows: 3 }));
    await typeAndLeave(field("rows") as HTMLInputElement, "");
    expect(set).toEqual([["rows", null]]);
  });
});
