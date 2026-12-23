// The server renders the views, so these run in Node, with no document (ADR 0010).
import type { JsonValue } from "@ultrapaint/contracts/base";
import { SYSTEM_FROM } from "@ultrapaint/contracts/component-names";
import type { DesignNode } from "@ultrapaint/contracts/document";
import type { ClassWriter } from "@ultrapaint/contracts/node-style";
import {
  INSTANCE_MARK,
  type Markup,
  SLOT_PLACEHOLDER,
  toHtml,
} from "@ultrapaint/design-document/code";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { catalogueOf } from "./catalogue.ts";
import { defaultLookOf } from "./defaults.ts";
import { restingMarkupOf, systemDrawingOf } from "./resting-markup.tsx";

/** The elements of markup, depth first, each with its attributes as a record. */
const elementsOf = (markup: readonly Markup[]) => {
  const out: { attributes: Record<string, string>; tag: string }[] = [];
  const visit = (m: Markup) => {
    if (m.kind === "element") {
      out.push({ attributes: Object.fromEntries(m.attributes), tag: m.tag });
      m.children.forEach(visit);
    }
  };
  markup.forEach(visit);
  return out;
};

/** What a slide's paragraph says. */
const LINES_RE = /one[\s\S]*two/;
const SLIDE_RE = /<p[^>]*>\s*(\w+)/;

/** A style system that writes each declaration as a class, to see what it is given. */
const writer: ClassWriter = {
  classes: (styles) =>
    styles.flatMap(({ declarations }) =>
      Object.entries(declarations).map(([p, v]) => `${p}:${v}`)
    ),
};

/** What a bar, a field or a search is drawn with, and what opens from it. */
const OPENERS_RE = /-(?:dialog|input|popup|trigger)$|^command-item$/;

describe("a date at rest", () => {
  // fake clock: a day far from any the design names
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date("2031-08-20T12:00:00Z") });
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  const drawn = (
    component: string,
    props: Record<string, JsonValue>,
    slot: string
  ) =>
    elementsOf(restingMarkupOf(component, props, [])).filter(
      (e) => e.attributes["data-slot"] === slot
    );

  it("is in the month of the day picked, with no day marked as today", () => {
    const days = drawn("Calendar", { value: ["2027-02-14"] }, "calendar-day");
    expect(days[0]?.attributes["data-value"]).toBe("2027-01-31");
    expect(
      days
        .filter((e) => "data-checked" in e.attributes)
        .map((e) => e.attributes["data-value"])
    ).toEqual(["2027-02-14"]);
    expect(days.some((e) => "data-active" in e.attributes)).toBe(false);
  });

  it("is written in its picker's field in its language, its month left closed", () => {
    const picker = { locale: "de-DE", open: true, value: "2027-02-14" };
    const [input] = drawn("DatePicker", picker, "date-picker-input");
    expect(input?.attributes.value).toBe("14.02.2027");
    expect(drawn("DatePicker", picker, "calendar-day")).toEqual([]);
  });

  it("is named by its label", () => {
    const picker = { label: "Due", value: "2027-02-14" };
    const [input] = drawn("DatePicker", picker, "date-picker-input");
    const [label] = drawn("DatePicker", picker, "field-label");
    expect(label?.attributes.for).toBe(input?.attributes.id);
  });

  it("has each part of its time in its segment", () => {
    expect(
      drawn(
        "TimeInput",
        { hourCycle: "24", value: "21:30" },
        "time-input-segment"
      ).map((e) => e.attributes.value)
    ).toEqual(["21", "30"]);
  });
});

describe("restingMarkupOf", () => {
  it("renders a view at rest in the instance's variant, its element marked and its slots held", () => {
    const [button] = restingMarkupOf("Button", { variant: "outline" }, [
      "root",
    ]);
    expect(button).toEqual({
      attributes: [
        ["type", "button"],
        [INSTANCE_MARK, ""],
        ["data-size", "md"],
        ["data-slot", "root"],
        ["data-system", "button"],
        ["data-variant", "outline"],
      ],
      children: [
        {
          attributes: [["name", "root"]],
          children: [],
          kind: "element",
          tag: SLOT_PLACEHOLDER,
        },
      ],
      kind: "element",
      tag: "button",
    });
  });

  it("draws an overlay closed: its trigger and none of its popup, whatever the design opens", () => {
    const select = elementsOf(
      restingMarkupOf("Select", { label: "Plan", open: true }, [])
    ).map((e) => e.attributes["data-slot"]);
    expect(select).toContain("select-trigger");
    expect(select).not.toContain("select-popup");
  });

  it("lets the keyboard reach a trigger and a control, and says what each is", () => {
    const reachable = (
      component: string,
      props: Parameters<typeof restingMarkupOf>[1] = {}
    ) =>
      elementsOf(restingMarkupOf(component, props, ["trigger"]))
        .filter((e) => e.attributes.role)
        .map((e) => [e.attributes.role, e.attributes.tabindex]);
    for (const overlay of [
      "AlertDialog",
      "Dialog",
      "Drawer",
      "Menu",
      "Popover",
    ]) {
      expect(reachable(overlay)).toEqual([["button", "0"]]);
    }
    expect(reachable("HoverCard")).toEqual([["link", "0"]]);
    expect(reachable("Checkbox")).toEqual([["checkbox", "0"]]);
    expect(reachable("Switch")).toEqual([["switch", "0"]]);
    expect(reachable("Switch", { disabled: true })).toEqual([["switch", "-1"]]);
  });

  it("draws a bar of menus as what opens them, a list at the caret as its field, and a Command on the page whole", () => {
    const partsOf = (
      component: string,
      props: Record<string, JsonValue>,
      slots: string[] = []
    ) =>
      elementsOf(restingMarkupOf(component, { open: true, ...props }, slots))
        .map((e) => e.attributes["data-slot"])
        .filter((slot) => slot?.match(OPENERS_RE));
    const items = ["File:", "New"];
    expect(partsOf("Menubar", { items })).toEqual(["menubar-trigger"]);
    expect(
      partsOf("NavigationMenu", { items: [...items, "-", "Docs"] })
    ).toEqual(["navigation-menu-trigger", "navigation-menu-trigger"]);
    expect(partsOf("TriggerMenu", { items })).toEqual(["trigger-menu-input"]);
    expect(partsOf("Command", { items })).toEqual([
      "command-input",
      "command-item",
    ]);
    expect(partsOf("Command", { dialog: true, items }, ["trigger"])).toEqual(
      []
    );
  });

  it.each<[string, string, Record<string, JsonValue>, string, string]>([
    [
      "a Pagination on its page",
      "Pagination",
      { page: 2, pageCount: 3 },
      "aria-current",
      "pagination-link",
    ],
    [
      "a Stepper on its step",
      "Stepper",
      { items: ["One", "Two"] },
      "aria-current",
      "stepper-trigger",
    ],
    [
      "a Toolbar the way it lies",
      "Toolbar",
      { items: ["Undo", "Redo"], orientation: "vertical" },
      "aria-orientation",
      "root",
    ],
  ])("draws %s", (_, component, props, mark, slot) => {
    expect(
      elementsOf(restingMarkupOf(component, props, []))
        .filter((e) => mark in e.attributes)
        .map((e) => e.attributes["data-slot"])
    ).toEqual([slot]);
  });

  it.each<[string, string, Record<string, JsonValue>, boolean[]]>([
    [
      "every section of an Accordion, the closed ones hidden",
      "Accordion",
      { items: ["One", "Two", "Three"], value: ["Two"] },
      [true, false, true],
    ],
    [
      "what a closed Collapsible holds, hidden",
      "Collapsible",
      { label: "Label" },
      [true],
    ],
    [
      "what an open Collapsible holds",
      "Collapsible",
      { label: "Label", open: true },
      [false],
    ],
  ])("keeps %s", (_, component, props, hidden) => {
    const bodies = elementsOf(restingMarkupOf(component, props, [])).filter(
      (e) => e.attributes["data-slot"]?.endsWith("-body")
    );
    expect(bodies.map((e) => "hidden" in e.attributes)).toEqual(hidden);
  });

  it("is a list of a Timeline's events, each with its time and its line under it", () => {
    const parts = elementsOf(
      restingMarkupOf(
        "Timeline",
        {
          items: [
            { description: "On its way", label: "Sent", time: "Tue" },
            "Delivered",
          ],
          value: "Sent",
        },
        []
      )
    );
    expect(parts[0]?.tag).toBe("ol");
    expect(
      parts.flatMap((e) => {
        const slot = e.attributes["data-slot"] ?? "";
        return slot.startsWith("timeline-") ? [slot.slice(9)] : [];
      })
    ).toEqual([
      "item",
      "marker",
      "connector",
      "content",
      "title",
      "time",
      "description",
      "item",
      "marker",
      "content",
      "title",
    ]);
  });

  it("keeps every item of a Tree, those of a closed branch hidden", () => {
    const parts = elementsOf(
      restingMarkupOf(
        "Tree",
        { expanded: ["a"], items: ["a/one", "b/two"] },
        []
      )
    );
    const of = (slot: string) =>
      parts.filter((e) => e.attributes["data-slot"] === slot);
    expect(of("tree-label")).toHaveLength(4);
    expect(of("tree-group").map((e) => "hidden" in e.attributes)).toEqual([
      false,
      true,
    ]);
  });

  it("keeps every span of a Waterfall, those of a closed one hidden, and its bars in their places", () => {
    const parts = elementsOf(
      restingMarkupOf(
        "Waterfall",
        {
          items: [
            { duration: 100, label: "Checkout", start: 0 },
            { duration: 50, label: "Checkout / Charge", start: 25 },
          ],
        },
        []
      )
    );
    const rows = parts.filter(
      (e) => e.attributes["data-slot"] === "waterfall-row"
    );
    expect(rows.map((e) => "hidden" in e.attributes)).toEqual([false, true]);
    expect(rows[1]?.attributes.style).toContain("--waterfall-start:25%");
  });

  it("draws nothing for an overlay with no trigger, a dialog without one or a toast", () => {
    for (const overlay of ["AlertDialog", "Dialog", "Drawer"]) {
      expect(
        restingMarkupOf(overlay, { open: true, title: "Sure?" }, [])
      ).toEqual([]);
    }
    expect(
      restingMarkupOf("Toast", { open: true, title: "Saved" }, [])
    ).toEqual([]);
  });

  it("keeps an attribute's and a text's characters as they are", () => {
    const [field] = restingMarkupOf(
      "Input",
      { label: 'Say "hi" & <wave>', placeholder: "a < b" },
      []
    );
    const all = elementsOf(field ? [field] : []);
    expect(all.find((e) => e.tag === "input")?.attributes.placeholder).toBe(
      "a < b"
    );
    expect(JSON.stringify(field)).toContain('Say \\"hi\\" & <wave>');
  });

  it("draws a radio group's selected option checked, with its dot, in a frame that does not run (UP-250)", () => {
    const parts = elementsOf(
      restingMarkupOf(
        "RadioGroup",
        {
          items: ["Starter", "Pro", "Enterprise"],
          label: "Plan",
          value: "Pro",
        },
        []
      )
    );
    const radios = parts.filter((e) => e.attributes["data-slot"] === "radio");
    expect(radios.map((r) => r.attributes["aria-checked"])).toEqual([
      "false",
      "true",
      "false",
    ]);
    expect(radios[1]?.attributes).toHaveProperty("data-checked");
    expect(
      parts.filter((e) => e.attributes["data-slot"] === "radio-indicator")
    ).toHaveLength(1);
  });

  it("draws a control where the design's value has it: the segment picked, the slider's track filled, the stars", () => {
    const drawn = (component: string, props: Record<string, JsonValue>) =>
      elementsOf(restingMarkupOf(component, props, [])).map(
        (e) => e.attributes
      );
    expect(
      drawn("SegmentedControl", { items: ["Day", "Week"], value: "Week" })
        .filter((a) => a["data-slot"] === "segmented-control-item")
        .map((a) => a["aria-checked"])
    ).toEqual(["false", "true"]);
    expect(
      drawn("ToggleGroup", { items: ["Bold", "Italic"], value: ["Bold"] })
        .filter((a) => a["data-slot"] === "toggle-group-item")
        .map((a) => a["aria-pressed"])
    ).toEqual(["true", "false"]);
    expect(
      drawn("Slider", { label: "Volume", value: 40 }).find(
        (a) => a["data-slot"] === "slider-indicator"
      )?.style
    ).toContain("width:40%");
    expect(
      drawn("Rating", { halves: true, max: 3, value: 1.5 })
        .filter((a) => a["data-slot"] === "rating-item")
        .map((a) => a.style)
    ).toEqual([
      expect.stringContaining("--rating-fill:1"),
      expect.stringContaining("--rating-fill:0.5"),
      expect.stringContaining("--rating-fill:0"),
    ]);
  });

  it("draws a field as it stands: its value, its label pointing at it, an open list closed", () => {
    const drawn = (component: string, props: Record<string, JsonValue>) =>
      elementsOf(restingMarkupOf(component, props, []));
    const partIn = (elements: ReturnType<typeof drawn>, slot: string) =>
      elements.find((e) => e.attributes["data-slot"] === slot)?.attributes;
    for (const { component, slot, value } of [
      { component: "NumberInput", slot: "number-input-control", value: 3 },
      {
        component: "PasswordInput",
        slot: "password-input-control",
        value: "a",
      },
      { component: "Combobox", slot: "combobox-input", value: "Italy" },
      { component: "Autocomplete", slot: "autocomplete-input", value: "Italy" },
    ]) {
      const elements = drawn(component, {
        items: ["France", "Italy"],
        label: "Label",
        open: true,
        value,
      });
      const control = partIn(elements, slot);
      expect(control?.value).toBe(String(value));
      expect(control?.id).toBeTruthy();
      expect(partIn(elements, "field-label")?.for).toBe(control?.id);
      expect(
        elements.some((e) => e.attributes["data-slot"]?.endsWith("-item"))
      ).toBe(false);
    }
    expect(
      drawn("Listbox", { items: ["Name", "Date"], value: ["Date"] })
        .filter((e) => e.attributes["data-slot"] === "listbox-item")
        .map((e) => e.attributes["aria-selected"])
    ).toEqual(["false", "true"]);
    const color = drawn("ColorPicker", {
      label: "Accent",
      open: true,
      value: "#3b82f6",
    });
    expect(partIn(color, "color-picker-value")).toBeDefined();
    expect(partIn(color, "color-picker-popup")).toBeUndefined();
    const files = drawn("FileInput", {
      label: "Contract",
      value: ["plan.pdf", "terms.pdf"],
    });
    expect(partIn(files, "field-label")?.for).toBe(
      partIn(files, "file-input-trigger")?.id
    );
    expect(
      files.filter((e) => e.attributes["data-slot"] === "file-input-item")
    ).toHaveLength(2);
    const code = drawn("OTPInput", { grouped: true, length: 4, value: "12" });
    expect(partIn(code, "otp-input-control")?.value).toBe("12");
    expect(
      code.filter((e) => e.attributes["data-slot"] === "otp-input-slot")
    ).toHaveLength(4);
    expect(partIn(code, "otp-input-separator")).toBeDefined();
  });

  it("writes the tokens of a TokenInput among its text", () => {
    const to = elementsOf(
      restingMarkupOf(
        "TokenInput",
        { label: "To", value: "[@Ada](person:ada), and Grace" },
        []
      )
    );
    const slots = to.map((e) => e.attributes["data-slot"]);
    expect(slots).toContain("token-input-editor");
    expect(slots).toContain("token-input-token");
  });

  it.each([
    { props: { src: "me.jpg" }, src: "me.jpg" },
    { props: {}, src: undefined },
  ])(
    "writes $src as the picture of an ImageCropper given $props",
    ({ props, src }) => {
      const picture = elementsOf(
        restingMarkupOf("ImageCropper", props as Record<string, JsonValue>, [])
      ).find((e) => e.attributes["data-slot"] === "image-cropper-image");
      expect(picture?.attributes.src).toBe(src);
    }
  );

  it("knows no component that is not a system component", () => {
    expect(restingMarkupOf("Nope", {}, [])).toEqual([]);
  });
});

describe("systemDrawingOf", () => {
  const catalogue = catalogueOf([]);

  it("writes a system component's instance as HTML with its default look's classes", () => {
    const go: DesignNode = {
      component: "Button",
      from: SYSTEM_FROM,
      id: "b",
      text: "Go",
      type: "instance",
    };
    const html = toHtml(go, writer, {
      catalogue,
      systemDrawing: systemDrawingOf([]),
    });
    expect(html).toContain("<button");
    expect(html).toContain("background:$color-primary");
    expect(html).toContain('data-variant="primary"');
    expect(html).toContain("  Go\n</button>");
    expect(html).not.toContain("data-system");
    expect(html).not.toContain(INSTANCE_MARK);
  });

  it("writes a value a textarea holds with no line break of its own", () => {
    const plan: DesignNode = {
      component: "Select",
      from: SYSTEM_FROM,
      id: "s",
      props: { items: ["Pro"], value: "Pro" },
      type: "instance",
    };
    const html = toHtml(plan, writer, {
      catalogue,
      systemDrawing: systemDrawingOf([]),
    });
    expect(html).toContain(">Pro</textarea>");
  });

  const line = (id: string, more?: Partial<DesignNode>) =>
    ({ id, role: "paragraph", text: id, type: "text", ...more }) as DesignNode;
  const htmlOf = (
    component: string,
    children: readonly DesignNode[],
    props: Record<string, unknown> = {}
  ) =>
    toHtml(
      {
        children,
        component,
        from: SYSTEM_FROM,
        id: "c",
        props,
        type: "instance",
      } as DesignNode,
      writer,
      { catalogue, systemDrawing: systemDrawingOf([]) }
    );
  /** What each part of a name holds, up to the next one. */
  const held = (html: string, slot: string) =>
    html.split(`data-slot="${slot}"`).slice(1);

  it("writes each child of a Carousel in a slide of its own, on its page", () => {
    const html = htmlOf(
      "Carousel",
      [line("one"), line("off", { hidden: true }), line("two"), line("three")],
      { slidesPerPage: 2 }
    );
    const pages = html.split('data-slot="carousel-page"').slice(1);
    expect(
      pages.map((page) =>
        page
          .split('data-slot="carousel-item"')
          .slice(1)
          .map((slide) => slide.match(SLIDE_RE)?.[1])
      )
    ).toEqual([["one", "two"], ["three"]]);
    expect(held(html, "carousel-indicator")).toHaveLength(2);
  });

  it("says which slide of a Carousel is hidden", () => {
    const html = htmlOf("Carousel", [
      line("one"),
      line("off", { hidden: true }),
    ]);
    expect(html).toContain("Hidden:");
  });

  it("writes what a ScrollArea scrolls inside its viewport", () => {
    const html = htmlOf("ScrollArea", [line("one"), line("two")]);
    const [viewport = ""] = held(html, "scroll-area-viewport");
    expect(viewport).toMatch(LINES_RE);
  });

  it("writes each child of a Resizable in the panel it names", () => {
    const html = htmlOf("Resizable", [
      line("files"),
      line("preview", { slot: "resizable-end" }),
    ]);
    const [start = ""] = held(html, "resizable-start");
    const [first, second] = start.split('data-slot="resizable-end"');
    expect(first).toContain("files");
    expect(second).toContain("preview");
  });

  it("draws the project's look over the default one", () => {
    const own = defaultLookOf("Button");
    if (!own) {
      throw new Error("Button has a default look");
    }
    const drawing = systemDrawingOf([
      { ...own, base: { root: { fill: "$color-accent" } } },
    ])("Button");
    expect(drawing?.looks).toHaveLength(2);
    expect(drawing?.looks[1]?.base.root?.fill).toBe("$color-accent");
  });

  it("writes an instance that sets no member in the one the project's look starts in (ADR 0015)", () => {
    // A look that sets nothing but its members: the default look draws the member it starts in.
    const look = {
      base: {},
      members: { variant: { remove: ["primary"] } },
      name: "Button",
      origin: "system" as const,
      states: {},
      variants: {},
      version: 1 as const,
    };
    const go: DesignNode = {
      component: "Button",
      from: SYSTEM_FROM,
      id: "b",
      text: "Go",
      type: "instance",
    };
    const html = toHtml(go, writer, {
      catalogue: catalogueOf([look]),
      systemDrawing: systemDrawingOf([look]),
    });
    expect(html).toContain("background:$color-secondary");
    expect(html).not.toContain("background:$color-primary");
  });

  it("knows no drawing for a name that is no system component", () => {
    expect(systemDrawingOf([])("Nope")).toBeUndefined();
  });
});

describe("two instances written together", () => {
  it("keep the ids their parts make up apart, each starting with its instance's", () => {
    const drawing = systemDrawingOf([])("Select");
    const ids = ["a", "b"].map((id) =>
      elementsOf(drawing?.markup({ id, props: { label: "Plan" } }, [], 0) ?? [])
        .map((e) => e.attributes.id)
        .filter((v): v is string => v !== undefined)
    );
    expect(ids[0]?.length).toBeGreaterThan(0);
    expect(ids[0]?.every((id) => id.includes("a-"))).toBe(true);
    expect(ids[1]?.some((id) => ids[0]?.includes(id))).toBe(false);
  });
});
