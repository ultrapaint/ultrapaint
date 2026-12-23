import type { JsonValue } from "@ultrapaint/contracts/base";
import { systemComponentOf } from "@ultrapaint/system-components/catalogue";
import { describe, expect, it } from "vitest";
import {
  added,
  choicesOf,
  detailed,
  labelsIn,
  listChange,
  moved,
  type Props,
  picked,
  removed,
  renamed,
  stepFrom,
} from "./list-edits.ts";

/** What an edit of a component's `items` sets on an instance with these props. */
const edited = (
  component: string,
  edit: Parameters<typeof listChange>[2],
  props: Props
) =>
  listChange(systemComponentOf(component)?.props ?? [], "items", edit)(props);

const metaOf = (component: string) =>
  systemComponentOf(component)?.props.find(({ name }) => name === "items")
    ?.form;

describe("an item renamed", () => {
  it.each([
    {
      component: "RadioGroup",
      does: "the option picked",
      props: { items: ["Starter", "Pro"], value: "Pro" },
      sets: { items: ["Starter", "Team"], value: "Team" },
    },
    {
      component: "ToggleGroup",
      does: "each of the options picked",
      props: { items: ["Bold", "Pro"], value: ["Pro", "Bold"] },
      sets: { items: ["Bold", "Team"], value: ["Team", "Bold"] },
    },
    {
      component: "Timeline",
      does: "the event it is at",
      props: {
        items: ["Sent", { label: "Pro", time: "Tue" }],
        value: "Pro",
      },
      sets: { items: ["Sent", { label: "Team", time: "Tue" }], value: "Team" },
    },
    {
      component: "NavigationMenu",
      does: "the link to the page it is on, and not the panel that has its name",
      props: { current: "Pro", items: ["Pro:", "Pro"], value: "Pro" },
      sets: { current: "Team", items: ["Pro:", "Team"] },
    },
  ])("takes along $does", ({ component, props, sets }) => {
    expect(edited(component, renamed(1, "Team"), props as Props)).toEqual(sets);
  });

  it("takes along the menu a Menubar shows, by its title", () => {
    expect(
      edited("Menubar", renamed(0, "Document"), {
        items: ["File:", "New"],
        value: "File",
      })
    ).toEqual({ items: ["Document:", "New"], value: "Document" });
  });

  it("leaves a value that names the first of two with its label as the second is renamed", () => {
    expect(
      edited("Timeline", renamed(1, "Again"), {
        items: ["Deployed", "Deployed"],
        value: "Deployed",
      })
    ).toEqual({ items: ["Deployed", "Again"] });
  });

  it("changes nothing when its label is what it was", () => {
    expect(edited("RadioGroup", renamed(0, "Pro"), { items: ["Pro"] })).toEqual(
      {}
    );
  });
});

const SPANS: JsonValue = [
  { duration: 9, label: "Checkout", start: 0 },
  { duration: 4, label: "Checkout / Charge", start: 1 },
  { duration: 2, label: "Checkout / Charge / Bank", start: 2 },
  { duration: 1, label: "Checkouts", start: 0 },
];

describe("an item others are inside", () => {
  it("takes them along when renamed, a Waterfall's spans with what is open and picked", () => {
    expect(
      edited("Waterfall", renamed(0, "Order"), {
        expanded: ["Checkout", "Checkout / Charge"],
        items: SPANS,
        value: "Checkout / Charge / Bank",
      })
    ).toEqual({
      expanded: ["Order", "Order / Charge"],
      items: [
        { duration: 9, label: "Order", start: 0 },
        { duration: 4, label: "Order / Charge", start: 1 },
        { duration: 2, label: "Order / Charge / Bank", start: 2 },
        { duration: 1, label: "Checkouts", start: 0 },
      ],
      value: "Order / Charge / Bank",
    });
  });

  it("takes them along when renamed, a Tree's branch with the empty ones and those no item names", () => {
    expect(
      edited("Tree", renamed(0, "source"), {
        expanded: ["src", "src/lib"],
        items: ["src", "src/lib/format.ts", "src/drafts/", "readme.md"],
        value: "src/lib/format.ts",
      })
    ).toEqual({
      expanded: ["source", "source/lib"],
      items: ["source", "source/lib/format.ts", "source/drafts/", "readme.md"],
      value: "source/lib/format.ts",
    });
  });

  it("takes along a branch only those inside it name, as they are renamed out of it", () => {
    const props = {
      expanded: ["src", "src/lib"],
      items: ["src/lib/a.ts", "src/b.ts"],
    };
    expect(edited("Tree", renamed(0, "src/core/a.ts"), props)).toEqual({
      expanded: ["src", "src/core"],
      items: ["src/core/a.ts", "src/b.ts"],
    });
    expect(edited("Tree", renamed(1, "src/c.ts"), props)).toEqual({
      items: ["src/lib/a.ts", "src/c.ts"],
    });
    expect(edited("Tree", removed(0), props)).toEqual({
      expanded: ["src"],
      items: ["src/b.ts"],
    });
  });

  it("takes them out when removed, and what named them", () => {
    expect(
      edited("Tree", removed(0), {
        expanded: ["src", "docs"],
        items: ["src", "docs/a.md", "src/lib/format.ts"],
        value: "src/lib/format.ts",
      })
    ).toEqual({ expanded: ["docs"], items: ["docs/a.md"], value: "" });
  });

  it("takes them along when moved", () => {
    expect(edited("Waterfall", moved(0, 4), { items: SPANS })).toEqual({
      items: [SPANS[3], SPANS[0], SPANS[1], SPANS[2]],
    });
  });

  it("steps past the next one that is not inside it", () => {
    expect(stepFrom(SPANS, 0, 1, metaOf("Waterfall"))).toBe(4);
  });

  it("moves with those listed before it, in the order they are in", () => {
    const form = metaOf("Tree");
    const items = ["readme.md", "src/a.ts", "src"];
    expect(stepFrom(items, 2, -1, form)).toBe(0);
    expect(edited("Tree", moved(2, 0), { items })).toEqual({
      items: ["src/a.ts", "src", "readme.md"],
    });
  });

  it("leaves those inside the first of two of its name as the second is renamed", () => {
    expect(
      edited("Waterfall", renamed(1, "Retry"), {
        items: ["Charge", "Charge", "Charge / Bank"],
        value: "Charge (2)",
      })
    ).toEqual({ items: ["Charge", "Retry", "Charge / Bank"], value: "Retry" });
  });
});

describe("an item removed", () => {
  it("takes out the value that named it, the rest as they were", () => {
    expect(
      edited("Listbox", removed(0), {
        items: ["Ada", "Grace"],
        value: ["Ada", "Grace"],
      })
    ).toEqual({ items: ["Grace"], value: ["Grace"] });
  });

  it("leaves the value when another has its label", () => {
    expect(
      edited("Timeline", removed(0), {
        items: ["Deployed", "Checked", "Deployed"],
        value: "Deployed",
      })
    ).toEqual({ items: ["Checked", "Deployed"] });
  });

  it("leaves the list empty once none is left", () => {
    expect(edited("Select", removed(0), { items: ["Active"] })).toEqual({
      items: [],
    });
  });
});

describe("an item moved", () => {
  it("changes nothing when dropped where it is", () => {
    expect(edited("Select", moved(1, 1), { items: ["A", "B"] })).toEqual({});
    expect(edited("Select", moved(1, 2), { items: ["A", "B"] })).toEqual({});
  });
});

describe("a list typed as one text", () => {
  it("is the items between its commas, stored as items once one changes", () => {
    expect(
      edited("Select", added(2, ["Team"]), { items: "Free, Pro" })
    ).toEqual({ items: ["Free", "Pro", "Team"] });
  });
});

describe("the labels of a text", () => {
  it.each([
    { labels: ["Free", "Pro"], text: " Free ,Pro,, " },
    {
      labels: ["Pro, monthly", "Pro, yearly"],
      text: "Pro, monthly\n\nPro, yearly\n",
    },
    { labels: ["Pro"], text: "Pro" },
  ])("are $labels", ({ labels, text }) => {
    expect(labelsIn(text)).toEqual(labels);
  });
});

describe("what an item says besides its label", () => {
  it.each<{
    does: string;
    gives: JsonValue;
    item: JsonValue;
    said: string | null;
  }>([
    {
      does: "is set beside a label that was all it had",
      gives: { href: "/docs", label: "Docs" },
      item: "Docs",
      said: "/docs",
    },
    {
      does: "changes with the rest as it was",
      gives: { href: "/docs", image: "book.png", label: "Docs" },
      item: { href: "/old", image: "book.png", label: "Docs" },
      said: "/docs",
    },
    {
      does: "leaves the label alone when it was all there was",
      gives: "Docs",
      item: { href: "/docs", label: "Docs" },
      said: null,
    },
    {
      does: "leaves what else there is",
      gives: { image: "book.png", label: "Docs" },
      item: { href: "/docs", image: "book.png", label: "Docs" },
      said: null,
    },
  ])("$does", ({ gives, item, said }) => {
    expect(
      edited("NavigationMenu", detailed(1, "href", said), {
        items: ["Home", item],
      })
    ).toEqual({ items: ["Home", gives] });
  });

  it("changes nothing when it is what it was", () => {
    const items = [{ href: "/docs", label: "Docs" }, "Blog"];
    expect(
      edited("NavigationMenu", detailed(0, "href", "/docs"), { items })
    ).toEqual({});
    expect(
      edited("NavigationMenu", detailed(1, "href", null), { items })
    ).toEqual({});
  });
});

describe("what a value may name", () => {
  it("is each item once, no heading or separator", () => {
    expect(
      choicesOf(
        ["File:", "Open", "-", "Close", "Open"],
        metaOf("Command"),
        "items"
      )
    ).toEqual(["Open", "Close"]);
  });

  it("is what holds others, a branch no item names too, for what is open", () => {
    expect(
      choicesOf(
        ["src/lib/format.ts", "src/index.ts", "package.json"],
        metaOf("Tree"),
        "branches"
      )
    ).toEqual(["src", "src/lib"]);
  });
});

describe("a name picked for a value", () => {
  it("is added to the others, or taken out when it was there", () => {
    expect(picked(["Bold"], "Italic", { alone: false })).toEqual([
      "Bold",
      "Italic",
    ]);
    expect(picked(["Bold", "Italic"], "Bold", { alone: false })).toEqual([
      "Italic",
    ]);
  });

  it("takes the place of the other where one is chosen at a time", () => {
    expect(picked(["Bold"], "Italic", { alone: true })).toEqual(["Italic"]);
  });

  it("is a branch however its path is written", () => {
    expect(
      picked(["src/lib/"], "src/lib", { alone: false, inside: "/" })
    ).toEqual([]);
  });
});
