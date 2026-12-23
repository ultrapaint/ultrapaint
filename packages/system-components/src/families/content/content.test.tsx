// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  onTestFinished,
  vi,
} from "vitest";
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
const Accordion = viewOf("Accordion");
const Collapsible = viewOf("Collapsible");
const Meter = viewOf("Meter");
const Progress = viewOf("Progress");
const Timeline = viewOf("Timeline");
const Tree = viewOf("Tree");
const Waterfall = viewOf("Waterfall");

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

describe("a timeline", () => {
  const items = [
    { label: "Ordered", time: "Monday" },
    { description: "It left our warehouse.", label: "Sent", time: "Tuesday" },
    "Delivered",
  ];
  /** The events a look draws in a state, by the mark it finds it by. */
  const marked = (at: TestFrame, mark: string) =>
    all(at, "timeline-item")
      .filter((el) => el.hasAttribute(mark))
      .map(
        (el) => el.querySelector('[data-slot="timeline-title"]')?.textContent
      );

  it("says of each event what it was, when, and what it was about", async () => {
    const at = await drawn(false, <Timeline items={items} />);
    expect(words(at, "timeline-title")).toEqual([
      "Ordered",
      "Sent",
      "Delivered",
    ]);
    expect(words(at, "timeline-time")).toEqual(["Monday", "Tuesday"]);
    expect(words(at, "timeline-description")).toEqual([
      "It left our warehouse.",
    ]);
  });

  it("has the events before the one it is at done", async () => {
    const at = await drawn(false, <Timeline items={items} value="Sent" />);
    expect(marked(at, "data-checked")).toEqual(["Ordered"]);
    expect(marked(at, "data-active")).toEqual(["Sent"]);
  });

  it("is marked where it is at on every part of the event, for a look to draw", async () => {
    const at = await drawn(false, <Timeline items={items} value="Sent" />);
    const parts = (mark: string) =>
      [...at.shadow.querySelectorAll(`[${mark}]`)].map((el) =>
        el.getAttribute("data-slot")
      );
    expect(parts("data-active")).toEqual([
      "timeline-item",
      "timeline-marker",
      "timeline-connector",
      "timeline-content",
      "timeline-title",
      "timeline-time",
      "timeline-description",
    ]);
    expect(parts("data-checked")).toEqual([
      "timeline-item",
      "timeline-marker",
      "timeline-connector",
      "timeline-content",
      "timeline-title",
      "timeline-time",
    ]);
  });

  it("is at no event without a value, whatever happened twice in it", async () => {
    const at = await drawn(
      false,
      <Timeline items={["Deployed", "Checked", "Deployed"]} />
    );
    expect(words(at, "timeline-title")).toEqual([
      "Deployed",
      "Checked",
      "Deployed",
    ]);
    expect(marked(at, "data-checked")).toEqual([]);
    expect(marked(at, "data-active")).toEqual([]);
  });

  it("has a line from each event to the next, none after the last", async () => {
    const at = await drawn(false, <Timeline items={items} />);
    expect(
      all(at, "timeline-item").map(
        (el) => el.querySelector('[data-slot="timeline-connector"]') !== null
      )
    ).toEqual([true, true, false]);
  });

  it("goes from an event to the next with the arrow keys", async () => {
    const at = await drawn(true, <Timeline items={items} />);
    all(at, "timeline-item")[0]?.focus();
    await pressKey("ArrowDown", at.shadow);
    expect(at.shadow.activeElement).toBe(all(at, "timeline-item")[1]);
  });
});

describe("a tree", () => {
  const items = [
    "Introduction",
    "Guides/Setup",
    "Guides/Themes/Colours",
    "Drafts/",
  ];
  /** The rows seen, each under the ones it is inside. */
  const rows = (at: TestFrame) =>
    all(at, "tree-label").map((el) => {
      const level = Number(el.parentElement?.getAttribute("aria-level"));
      return `${"  ".repeat(level - 1)}${el.textContent}`;
    });
  const selected = (at: TestFrame) =>
    all(at, "tree-label")
      .filter((el) => el.hasAttribute("data-selected"))
      .map((el) => el.textContent);

  it("draws the branches its items' paths go through, in the order they are named, each closed", async () => {
    const at = await drawn(false, <Tree items={items} />);
    expect(rows(at)).toEqual(["Introduction", "Guides", "Drafts"]);
  });

  it("draws what is in the branches that are open", async () => {
    const at = await drawn(
      false,
      <Tree expanded={["Guides", "Guides/Themes"]} items={items} />
    );
    expect(rows(at)).toEqual([
      "Introduction",
      "Guides",
      "  Setup",
      "  Themes",
      "    Colours",
      "Drafts",
    ]);
  });

  it("has one row for a branch named by itself and by what is in it", async () => {
    const at = await drawn(
      false,
      <Tree expanded={["src"]} items="src, src / index.ts, /src/" />
    );
    expect(rows(at)).toEqual(["src", "  index.ts"]);
  });

  it("selects the item its value is the path of", async () => {
    const at = await drawn(
      false,
      <Tree
        expanded={["a", "b"]}
        items={["a/index.ts", "b/index.ts"]}
        value="b/index.ts"
      />
    );
    const chosen = all(at, "tree-label").map((el) =>
      el.hasAttribute("data-selected")
    );
    expect(chosen).toEqual([false, false, false, true]);
  });

  it("opens a branch and selects it by a press on its row, and closes it by another", async () => {
    const at = await drawn(true, <Tree items={items} />);
    await press(saying(at, "tree-label", "Guides"));
    expect(rows(at)).toEqual([
      "Introduction",
      "Guides",
      "  Setup",
      "  Themes",
      "Drafts",
    ]);
    expect(selected(at)).toEqual(["Guides"]);
    await press(saying(at, "tree-label", "Guides"));
    expect(rows(at)).toEqual(["Introduction", "Guides", "Drafts"]);
  });

  it("goes along its rows, into a branch and out of it with the arrow keys", async () => {
    const at = await drawn(true, <Tree items={items} />);
    const focused = () =>
      at.shadow.activeElement?.querySelector('[data-slot="tree-label"]')
        ?.textContent;
    all(at, "tree-item")[0]?.focus();
    await pressKey("ArrowDown", at.shadow);
    await pressKey("ArrowRight", at.shadow);
    await pressKey("ArrowRight", at.shadow);
    expect(focused()).toBe("Setup");
    await pressKey("ArrowLeft", at.shadow);
    expect(focused()).toBe("Guides");
  });

  it("marks the row the keys are on, not the branch it is in", () => {
    // Drawn in the page: in a shadow root, happy-dom finds no element `:focus-visible`.
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    onTestFinished(() => {
      act(() => root.unmount());
      host.remove();
    });
    act(() => root.render(<Tree expanded={["Guides"]} items={items} />));
    const rowsOf = (selector: string) => [
      ...host.querySelectorAll<HTMLElement>(selector),
    ];
    const setup = rowsOf('[data-slot="tree-item"]').find(
      (el) => el.textContent === "Setup"
    );
    act(() => setup?.focus());
    expect(
      rowsOf('[data-slot="tree-label"][data-focus-visible]').map(
        (el) => el.textContent
      )
    ).toEqual(["Setup"]);
  });

  it("opens and selects nothing while it is disabled", async () => {
    const at = await drawn(true, <Tree disabled items={items} />);
    await press(saying(at, "tree-label", "Guides"));
    expect(rows(at)).toEqual(["Introduction", "Guides", "Drafts"]);
    expect(selected(at)).toEqual([]);
  });
});

describe("a waterfall", () => {
  const items = [
    { description: "920 ms", duration: 920, label: "Checkout", start: 0 },
    { duration: 180, label: "Checkout / Read", start: 40 },
    { duration: 480, label: "Checkout / Charge", start: 230 },
    { duration: 80, label: "Receipt", start: 920 },
  ];
  /** The rows seen, each under the ones it is inside. */
  const rows = (at: TestFrame) =>
    all(at, "waterfall-row")
      .filter((el) => !el.hidden)
      .map((el) => {
        const level = Number(el.getAttribute("aria-level"));
        const name = el.querySelector('[data-slot="waterfall-row-header"]');
        return `${"  ".repeat(level - 1)}${name?.textContent}`;
      });
  /** The row of the span called `name` inside the one it is in. */
  const row = (at: TestFrame, name: string) =>
    saying(at, "waterfall-row-header", name)?.closest<HTMLElement>(
      '[data-slot="waterfall-row"]'
    ) ?? null;
  const selected = (at: TestFrame) =>
    all(at, "waterfall-row")
      .filter((el) => el.hasAttribute("data-selected"))
      .map((el) => el.querySelector('[role="rowheader"]')?.textContent);
  /** Where a row's bar starts and how long it is, of the whole axis. */
  const bar = (el: HTMLElement | null) => [
    el?.style.getPropertyValue("--waterfall-start"),
    el?.style.getPropertyValue("--waterfall-size"),
  ];

  it("draws a span inside the one its name goes through while that one is open", async () => {
    const at = await drawn(
      false,
      <Waterfall expanded={["Checkout"]} items={items} />
    );
    expect(rows(at)).toEqual(["Checkout", "  Read", "  Charge", "Receipt"]);
  });

  it("leaves out what is inside a span that is closed", async () => {
    const at = await drawn(false, <Waterfall items={items} />);
    expect(rows(at)).toEqual(["Checkout", "Receipt"]);
  });

  it("has a span whose parent is not listed in the nearest one that is, with the rest of its name", async () => {
    const at = await drawn(
      false,
      <Waterfall
        expanded="Checkout"
        items={["Checkout", "Checkout / Charge / Retry", "Mail / Send"]}
      />
    );
    expect(rows(at)).toEqual(["Checkout", "  Charge / Retry", "Mail / Send"]);
  });

  it("keeps a slash with no spaces around it in the name", async () => {
    const at = await drawn(false, <Waterfall items="api, api/pages" />);
    expect(rows(at)).toEqual(["api", "api/pages"]);
  });

  it("draws every span of one name, and selects the first", async () => {
    const at = await drawn(
      false,
      <Waterfall items={["api/pages", "api/pages"]} value="api/pages" />
    );
    expect(
      all(at, "waterfall-row").map((el) => el.hasAttribute("data-selected"))
    ).toEqual([true, false]);
  });

  it("has each bar where its span is, from the first moment to the last", async () => {
    const at = await drawn(
      false,
      <Waterfall expanded={["Checkout"]} items={items} />
    );
    expect(bar(row(at, "Charge"))).toEqual(["23%", "48%"]);
  });

  it("draws its marks across the rows, and has room for one after the last span", async () => {
    const at = await drawn(
      false,
      <Waterfall
        items={[{ duration: 500, label: "Page", start: 0 }]}
        marks={[{ label: "Loaded", start: 1000 }]}
      />
    );
    expect(words(at, "waterfall-mark")).toEqual(["Loaded"]);
    expect(bar(row(at, "Page"))).toEqual(["0%", "50%"]);
  });

  it("has a column of details only where a span has one", async () => {
    const at = await drawn(false, <Waterfall items={items} />);
    expect(words(at, "waterfall-cell")).toEqual(["920 ms", "", "", ""]);
    const plain = await drawn(false, <Waterfall items="One, Two" />);
    expect(all(plain, "waterfall-cell")).toEqual([]);
  });

  it("writes its times in its language, not the page's", async () => {
    const long = [{ duration: 3000, label: "Page", start: 0 }];
    const at = await drawn(false, <Waterfall items={long} locale="de-DE" />);
    expect(part(at, "waterfall-track")?.getAttribute("aria-label")).toContain(
      "3 Sek."
    );
  });

  it("selects a span by a press on its row", async () => {
    const at = await drawn(true, <Waterfall items={items} />);
    await press(row(at, "Receipt"));
    expect(selected(at)).toEqual(["Receipt"]);
  });

  it("opens a span by a press on its arrow, and closes it by another", async () => {
    const at = await drawn(true, <Waterfall items={items} />);
    await press(part(at, "waterfall-indicator"));
    expect(rows(at)).toEqual(["Checkout", "  Read", "  Charge", "Receipt"]);
    await press(part(at, "waterfall-indicator"));
    expect(rows(at)).toEqual(["Checkout", "Receipt"]);
  });

  it("opens a span and goes along its rows with the arrow keys", async () => {
    const at = await drawn(true, <Waterfall items={items} />);
    all(at, "waterfall-row")[0]?.focus();
    await pressKey("ArrowRight", at.shadow);
    await pressKey("ArrowDown", at.shadow);
    expect(at.shadow.activeElement).toBe(row(at, "Read"));
  });

  it("numbers a name listed twice past the names the list has", async () => {
    const at = await drawn(
      false,
      <Waterfall
        expanded={["a (2)"]}
        items={["a", "a", "a (2)", "a (2) / b"]}
        value="a (2)"
      />
    );
    expect(rows(at)).toEqual(["a", "a", "a (2)", "  b"]);
    expect(selected(at)).toEqual(["a (2)"]);
  });

  it("has marks alone where they are, from the first to the last", async () => {
    const marks = [
      { label: "Opened", start: 100 },
      { label: "Loaded", start: 900 },
    ];
    const at = await drawn(false, <Waterfall marks={marks} />);
    expect(
      all(at, "waterfall-mark").map((el) =>
        el.style.getPropertyValue("--waterfall-mark")
      )
    ).toEqual(["0%", "100%"]);
  });

  it("marks each part of an open span as open, for a look's state to find", async () => {
    const at = await drawn(
      false,
      <Waterfall expanded={["Checkout"]} items={items} />
    );
    const slots = ["row-header", "indicator", "cell", "track", "bar"];
    expect(
      slots.filter(
        (slot) =>
          all(at, `waterfall-${slot}`).findIndex((el) =>
            el.hasAttribute("data-open")
          ) === 0
      )
    ).toEqual(slots);
  });

  it("marks the bar of the selected span alone, for a look to draw", async () => {
    const at = await drawn(false, <Waterfall items={items} value="Receipt" />);
    expect(
      all(at, "waterfall-bar").map((el) => el.hasAttribute("data-selected"))
    ).toEqual([false, false, false, true]);
  });
});
