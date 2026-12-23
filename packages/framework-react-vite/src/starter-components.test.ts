// @vitest-environment happy-dom
/**
 * The starter's components as the application runs them: `vitest.config.ts` serves the sources the
 * scaffold writes under `./.starter/`. What each imports and marks is read in `scaffold.test.ts`.
 */
import { applicationFileOf } from "@ultrapaint/contracts/catalogue";
import { SYSTEM_COMPONENTS } from "@ultrapaint/system-components/catalogue";
import {
  press,
  pressKey,
  settled,
  typeIn,
} from "@ultrapaint/system-components/testing/controls";
import {
  act,
  type ComponentType,
  createElement,
  type ReactNode,
  StrictMode,
} from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Parts = Readonly<
  Record<
    string,
    ComponentType<Record<string, unknown> & { children?: ReactNode }>
  >
>;

let root: Root;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.useFakeTimers();
  root = createRoot(document.body.appendChild(document.createElement("div")));
});
afterEach(async () => {
  act(() => root.unmount());
  await settled();
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** A starter component and its parts, from the source the scaffold writes. */
const partsOf = (name: string): Promise<Parts> =>
  import(
    /* @vite-ignore */ `./.starter/components/ui/${applicationFileOf(name)}`
  );

/** Draws a starter component with `props`; `parts` puts its parts among its children. */
const draw = async (
  name: string,
  props: Record<string, unknown> = {},
  children: (parts: Parts) => ReactNode = () => "Content"
) => {
  const parts = await partsOf(name);
  const View = parts[name];
  if (!View) {
    throw new Error(`the starter has no ${name}`);
  }
  act(() => {
    root.render(
      createElement(
        StrictMode,
        null,
        createElement(View, props, children(parts))
      )
    );
  });
  await settled();
};

const part = (slot: string) =>
  document.querySelector<HTMLElement>(`[data-slot="${slot}"]`);
const isOpen = (slot: string) => part(slot)?.hasAttribute("data-open") === true;

/** Children whose first is the part called `name`, to press. */
const withTrigger = (name: string) => (parts: Parts) => [
  createElement(parts[name] ?? "i", { key: "trigger" }, "Open"),
  "Content",
];

/** The items of a command list and of a bar of menus, and of a site's navigation. */
const COMMANDS = [
  "File:",
  { label: "New", shortcut: "⌘N" },
  "-",
  "Print",
  "Edit:",
  "Undo",
  "-",
  "Cut",
  "-",
  "Print",
];
const PAGES = [
  "Products:",
  { href: "/analytics", label: "Analytics" },
  "Reports",
  "-",
  { href: "/pricing", label: "Pricing" },
  "Docs",
];

/** The text of a TokenInput once its one token is taken out. */
const WITHOUT_TOKEN_RE = /^Ask +now$/;

/** What a press opens: where it is pressed, what opens, and what it is drawn with. */
const PRESSED: readonly {
  readonly children: (parts: Parts) => ReactNode;
  /** The part that has the focus while it is open and after; the one pressed when not given. */
  readonly focused?: string;
  readonly name: string;
  readonly popup: string;
  readonly pressed: string;
  readonly props: Record<string, unknown>;
}[] = [
  {
    children: () => "Open",
    name: "Menu",
    popup: "menu-popup",
    pressed: "root",
    props: { items: ["Edit", "-", { label: "Delete", shortcut: "⌫" }] },
  },
  {
    children: withTrigger("PopoverTrigger"),
    name: "Popover",
    popup: "popover",
    pressed: "trigger",
    props: { title: "Title" },
  },
  {
    children: () => null,
    name: "Select",
    popup: "select-popup",
    pressed: "select-trigger",
    props: { items: ["One", "Two"], label: "Label" },
  },
  {
    children: () => null,
    name: "ColorPicker",
    popup: "color-picker-popup",
    pressed: "color-picker-trigger",
    props: { alpha: true, label: "Label", swatches: ["#ff0000", "#0000ff"] },
  },
  {
    children: () => null,
    name: "DatePicker",
    popup: "date-picker-popup",
    pressed: "date-picker-trigger",
    props: { label: "Label", value: "2027-01-14" },
  },
  {
    children: () => null,
    focused: "combobox-input",
    name: "Combobox",
    popup: "combobox-popup",
    pressed: "combobox-trigger",
    props: { items: ["One", "Two"], label: "Label" },
  },
  {
    children: withTrigger("DialogTrigger"),
    name: "Dialog",
    popup: "dialog",
    pressed: "trigger",
    props: { description: "Description", title: "Title" },
  },
  {
    children: withTrigger("AlertDialogTrigger"),
    name: "AlertDialog",
    popup: "alert-dialog",
    pressed: "trigger",
    props: { description: "Description", title: "Title" },
  },
  {
    children: withTrigger("DrawerTrigger"),
    name: "Drawer",
    popup: "drawer",
    pressed: "trigger",
    props: { description: "Description", title: "Title" },
  },
  {
    children: () => null,
    name: "Menubar",
    popup: "menubar-popup",
    pressed: "menubar-trigger",
    props: { items: COMMANDS },
  },
  {
    children: () => null,
    name: "NavigationMenu",
    popup: "navigation-menu-popup",
    pressed: "navigation-menu-trigger",
    props: { items: PAGES },
  },
] as const;

/** What a component is drawn with where a label, two items and one of them picked draw too little. */
const DRAWN_WITH: Readonly<Record<string, Record<string, unknown>>> = {
  Accordion: {
    items: [{ description: "Description", label: "One" }, "Two"],
  },
  Calendar: { value: ["2027-01-14"] },
  Checkbox: { checked: true },
  Command: { items: COMMANDS },
  DateInput: { value: "2027-01-14" },
  Field: {
    description: "Description",
    error: "Error",
    invalid: true,
    required: true,
  },
  Label: { required: true },
  Meter: { showValue: true, value: 40 },
  OTPInput: { grouped: true },
  Pagination: { page: 5, pageCount: 10 },
  Progress: { showValue: true, value: 40 },
  Rating: { value: 3 },
  Slider: { showValue: true, value: 40 },
  Stepper: { items: [{ description: "Description", label: "One" }, "Two"] },
  Switch: { checked: true },
  TimeInput: { value: "09:30" },
  Timeline: {
    items: [{ description: "Description", label: "One", time: "Now" }, "Two"],
  },
  TokenInput: { value: "[@Ada](person:ada)" },
  Toolbar: { items: ["One", "-", "Two"] },
  Tooltip: { content: "Content" },
  Tree: { expanded: ["One"], items: ["One/Two"] },
  Waterfall: {
    items: [
      { description: "Description", duration: 90, label: "One" },
      { duration: 40, label: "One / Two", start: 20 },
    ],
    marks: [{ label: "Mark", start: 60 }],
  },
};
/** The children of what draws a part from them, and is opened by no press. */
const DRAWN_CHILDREN: Readonly<Record<string, (parts: Parts) => ReactNode>> = {
  Carousel: () => ["One", "Two"],
  HoverCard: withTrigger("HoverCardTrigger"),
  TriggerMenu: () => null,
};
/** The parts ui-sdk needs that no look styles. */
const UNSTYLED = new Set([
  "accordion-body",
  "accordion-header",
  "autocomplete-item-text",
  "autocomplete-list",
  "calendar-grid",
  "calendar-week",
  "calendar-weekdays",
  "carousel-page",
  "collapsible-body",
  "color-picker-hidden-input",
  "combobox-item-text",
  "combobox-list",
  "command-group",
  "date-input-hidden-input",
  "drawer-viewport",
  "navigation-menu-item",
  "number-input",
  "number-input-hidden-input",
  "otp-input",
  "otp-input-control",
  "pagination-item",
  "password-input",
  "rating-radio",
  "select-item-text",
  "select-list",
  "slider-input",
  "slider-thumb-input",
  "stepper-item",
  "time-input-hidden-input",
  "token-input-host",
  "token-input-token-label",
  "tree-item",
]);
/**
 * The parts a component draws only for props the test below does not give it. `Command/trigger` is
 * Command's `trigger` alone: every other component's is always drawn.
 */
const OPTIONAL = new Set([
  "Command/trigger",
  "avatar-image",
  "button-spinner",
  "card-description",
  "card-footer",
  "card-header",
  "card-title",
  "command-backdrop",
  "command-dialog",
  "dialog-footer",
  "drawer-footer",
  "input-icon",
  "toast-description",
  "trigger-menu-empty",
  "trigger-menu-item",
  "trigger-menu-popup",
]);

describe("the starter's components", () => {
  it.each(
    SYSTEM_COMPONENTS.map((c) => [c.name, c.slots.map((s) => s.name)] as const)
  )(
    "%s is drawn with its parts named as the system component's, open as at rest",
    async (name, slots) => {
      const popup = PRESSED.find((p) => p.name === name);
      await draw(
        name,
        {
          items: ["One", "Two"],
          label: "Label",
          open: true,
          value: "One",
          ...DRAWN_WITH[name],
          ...popup?.props,
        },
        popup?.children ?? DRAWN_CHILDREN[name]
      );
      const drawn = [...document.querySelectorAll("[data-slot]")];
      const named = drawn.map((el) => el.getAttribute("data-slot") ?? "");
      expect(
        slots.filter(
          (slot) =>
            !(
              named.includes(slot) ||
              OPTIONAL.has(slot) ||
              OPTIONAL.has(`${name}/${slot}`)
            )
        )
      ).toEqual([]);
      // ui-sdk adds the form's own fields, hidden, under names of its own.
      const seen = drawn
        .filter((el) => el.getAttribute("aria-hidden") !== "true")
        .map((el) => el.getAttribute("data-slot") ?? "");
      expect(
        seen.filter((slot) => !(slots.includes(slot) || UNSTYLED.has(slot)))
      ).toEqual([]);
    }
  );

  it.each(PRESSED)(
    "$name opens by a press on its trigger and closes by Escape, the focus back on it",
    async ({ children, focused, name, popup, pressed, props }) => {
      await draw(name, props, children);
      expect(isOpen(popup)).toBe(false);
      await press(part(pressed));
      expect(isOpen(popup)).toBe(true);
      // On the page itself, out of whatever holds the trigger.
      expect(
        part(popup)?.closest("body > div")?.contains(part(pressed))
      ).not.toBe(true);
      await pressKey("Escape");
      expect(isOpen(popup)).toBe(false);
      expect(document.activeElement).toBe(part(focused ?? pressed));
    }
  );

  it("Accordion opens a section by a press on its title, one at a time, and says which", async () => {
    const onValueChange = vi.fn<(value: string[]) => void>();
    await draw("Accordion", {
      items: ["One", "Two"],
      onValueChange,
      value: ["One"],
    });
    const open = () =>
      [...document.querySelectorAll('[data-slot="accordion-trigger"]')].flatMap(
        (el) =>
          el.getAttribute("aria-expanded") === "true" ? [el.textContent] : []
      );
    expect(open()).toEqual(["One"]);
    await press(
      document.querySelectorAll('[data-slot="accordion-trigger"]')[1] ?? null
    );
    expect(open()).toEqual(["Two"]);
    expect(onValueChange).toHaveBeenCalledExactlyOnceWith(["Two"]);
  });

  it("Tree opens a branch by a press on its row and says its whole path", async () => {
    const onValueChange = vi.fn<(value: string) => void>();
    await draw("Tree", {
      expanded: ["src"],
      items: ["src/lib/format.ts", "package.json"],
      onValueChange,
    });
    const rows = () =>
      [...document.querySelectorAll('[data-slot="tree-label"]')].map(
        (el) => el.textContent
      );
    expect(rows()).toEqual(["src", "lib", "package.json"]);
    await press(
      document.querySelectorAll('[data-slot="tree-label"]')[1] ?? null
    );
    expect(rows()).toEqual(["src", "lib", "format.ts", "package.json"]);
    expect(onValueChange).toHaveBeenCalledExactlyOnceWith("src/lib");
  });

  const SPANS = [
    { description: "14 kB", duration: 900, label: "Checkout" },
    { duration: 480, label: "Checkout / Charge", start: 230 },
    { duration: 40, label: "api/pages", start: 900 },
    { duration: 60, label: "api/pages", start: 940 },
  ];
  /** The names of the spans that show, in order. */
  const spanNames = () =>
    [...document.querySelectorAll('[data-slot="waterfall-row"]')]
      .filter((row) => !row.hasAttribute("hidden"))
      .map(
        (row) =>
          row.querySelector('[data-slot="waterfall-row-header"]')?.textContent
      );

  it("Waterfall has a span inside the one its name goes through, seen while that one is open", async () => {
    await draw("Waterfall", { items: SPANS });
    expect(spanNames()).toEqual(["Checkout", "api/pages", "api/pages"]);
    await press(part("waterfall-indicator"));
    expect(spanNames()).toEqual([
      "Checkout",
      "Charge",
      "api/pages",
      "api/pages",
    ]);
  });

  it("Waterfall says the whole name of the span a press selects", async () => {
    const onValueChange = vi.fn<(value: string) => void>();
    await draw("Waterfall", {
      expanded: ["Checkout"],
      items: SPANS,
      onValueChange,
    });
    await press(
      document.querySelectorAll('[data-slot="waterfall-row"]')[1] ?? null
    );
    expect(onValueChange).toHaveBeenCalledExactlyOnceWith("Checkout / Charge");
  });

  it("Waterfall has each bar and mark where its time is, from the first moment to the last", async () => {
    await draw("Waterfall", {
      items: SPANS,
      marks: [{ label: "Paid", start: 500 }],
    });
    const [, row] = document.querySelectorAll<HTMLElement>(
      '[data-slot="waterfall-row"]'
    );
    expect([
      row?.style.getPropertyValue("--waterfall-start"),
      row?.style.getPropertyValue("--waterfall-size"),
      part("waterfall-mark")?.style.getPropertyValue("--waterfall-mark"),
    ]).toEqual(["23%", "48%", "50%"]);
  });

  it("Timeline has the events before the one it is at done", async () => {
    await draw("Timeline", {
      items: ["Ordered", "Sent", "Delivered"],
      value: "Sent",
    });
    const items = [...document.querySelectorAll('[data-slot="timeline-item"]')];
    expect(items.map((el) => el.hasAttribute("data-complete"))).toEqual([
      true,
      false,
      false,
    ]);
    expect(items[1]?.getAttribute("aria-current")).toBe("step");
  });

  /** A Carousel of three slides, two on a page. */
  const drawCarousel = (props: Record<string, unknown> = {}) => {
    // happy-dom lays nothing out: a viewport not drawn has ui-sdk go by the pages there are.
    vi.spyOn(Element.prototype, "checkVisibility").mockReturnValue(false);
    return draw("Carousel", { slidesPerPage: 2, ...props }, () => [
      "One",
      "Two",
      "Three",
    ]);
  };

  it("Carousel shows its slides by the page", async () => {
    await drawCarousel();
    expect(
      [...document.querySelectorAll('[data-slot="carousel-page"]')].map(
        (el) => el.textContent
      )
    ).toEqual(["OneTwo", "Three"]);
  });

  it("Carousel says which page an arrow or a dot moves it to", async () => {
    const onPageChange = vi.fn<(page: number) => void>();
    await drawCarousel({ onPageChange });
    await press(part("carousel-next"));
    await press(part("carousel-indicator"));
    expect(onPageChange.mock.calls).toEqual([[2], [1]]);
  });

  const drawResizable = (props: Record<string, unknown> = {}) =>
    draw("Resizable", props, (parts) => [
      "Files",
      createElement(parts.ResizableEnd ?? "i", { key: "end" }, "Preview"),
    ]);

  it("Resizable has what its ResizableEnd holds in the second panel and the rest in the first", async () => {
    await drawResizable();
    expect(part("resizable-start")?.textContent).toBe("Files");
    expect(part("resizable-end")?.textContent).toBe("Preview");
  });

  it("Resizable says the first panel's share as the arrow keys move it, up to the least the second gets", async () => {
    const onSplitChange = vi.fn<(split: number) => void>();
    await drawResizable({ minSize: 20, onSplitChange, split: 79 });
    part("resizable-handle")?.focus();
    await pressKey("ArrowRight");
    await pressKey("ArrowRight");
    expect(onSplitChange.mock.calls).toEqual([[80]]);
  });

  it("Collapsible shows its children by a press on its label, and hides them by another", async () => {
    await draw("Collapsible", { label: "Label" });
    expect(part("collapsible-panel")).toBeNull();
    await press(part("collapsible-trigger"));
    expect(part("collapsible-panel")?.textContent).toBe("Content");
    await press(part("collapsible-trigger"));
    expect(part("collapsible-panel")).toBeNull();
  });

  it("Tooltip opens when the focus reaches what it is on, and names it", async () => {
    await draw("Tooltip", { content: "Saves the file" }, () =>
      createElement("button", { type: "button" }, "Save")
    );
    expect(isOpen("tooltip")).toBe(false);
    await pressKey("Tab");
    act(() => document.querySelector("button")?.focus());
    await settled();
    expect(isOpen("tooltip")).toBe(true);
    expect(part("root")?.getAttribute("aria-labelledby")).toBe(
      part("tooltip")?.id
    );
    await pressKey("Escape");
    expect(isOpen("tooltip")).toBe(false);
  });

  it("HoverCard is a link, whose card opens when the focus reaches it and closes by Escape", async () => {
    await draw(
      "HoverCard",
      { href: "/people/ada" },
      withTrigger("HoverCardTrigger")
    );
    expect(part("trigger")?.getAttribute("href")).toBe("/people/ada");
    expect(isOpen("hover-card")).toBe(false);
    await pressKey("Tab");
    act(() => part("trigger")?.focus());
    await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(isOpen("hover-card")).toBe(true);
    await pressKey("Escape");
    expect(isOpen("hover-card")).toBe(false);
  });

  it("AlertDialog starts the focus on Cancel", async () => {
    await draw("AlertDialog", { open: true, title: "Title" });
    expect(document.activeElement).toBe(part("alert-dialog-cancel"));
  });

  it("AlertDialog waits for its action, and closes once it is done", async () => {
    let done: (() => void) | undefined;
    const onAction = () =>
      new Promise<void>((resolve) => {
        done = resolve;
      });
    await draw("AlertDialog", { onAction, open: true, title: "Title" });
    await press(part("alert-dialog-action"));
    expect(isOpen("alert-dialog")).toBe(true);
    done?.();
    await settled();
    expect(isOpen("alert-dialog")).toBe(false);
  });

  it.each([
    { name: "Checkbox", of: "checkbox", props: { label: "Label" } },
    { name: "Switch", of: "switch", props: { label: "Label" } },
    {
      name: "RadioGroup",
      of: "radio",
      props: { items: ["One", "Two"], label: "Label" },
    },
  ])(
    "$name is ticked once by a press on its label",
    async ({ name, of, props }) => {
      const onValueChange = vi.fn<() => void>();
      await draw(
        name,
        name === "RadioGroup"
          ? { ...props, onValueChange }
          : { ...props, onCheckedChange: onValueChange },
        () => null
      );
      expect(part(of)?.hasAttribute("data-checked")).toBe(false);
      await press(part(name === "RadioGroup" ? "radio-label" : "field-label"));
      expect(part(of)?.hasAttribute("data-checked")).toBe(true);
      expect(onValueChange).toHaveBeenCalledOnce();
    }
  );

  it("Tabs shows a tab's panel by a press on the tab, not when the arrows reach it", async () => {
    const onValueChange = vi.fn<(value: string) => void>();
    await draw("Tabs", { items: ["One", "Two"], onValueChange });
    const selected = () =>
      document.querySelector('[data-slot="tab"][data-selected]')?.textContent;
    const [one, two] =
      document.querySelectorAll<HTMLElement>('[data-slot="tab"]');
    act(() => one?.focus());
    await pressKey("ArrowRight");
    expect(document.activeElement).toBe(two);
    expect(selected()).toBe("One");
    await press(two ?? null);
    expect(selected()).toBe("Two");
    // The children are whichever tab's panel is picked: the application changes them as it is told.
    expect(onValueChange).toHaveBeenCalledExactlyOnceWith("Two");
    expect(part("tab-panel")?.hidden).toBe(false);
    expect(part("tab-panel")?.textContent).toBe("Content");
    expect(part("tab-panel")?.getAttribute("aria-labelledby")).toBe(two?.id);
  });

  it.each([
    {
      callback: "onPressedChange",
      name: "Toggle",
      slot: "root",
      state: "pressed",
    },
    { name: "ToggleGroup", slot: "toggle-group-item", state: "pressed" },
    {
      name: "SegmentedControl",
      slot: "segmented-control-item",
      state: "checked",
    },
  ])(
    "$name is turned on by a press, and says so once",
    async ({ callback = "onValueChange", name, slot, state }) => {
      const changed = vi.fn<() => void>();
      await draw(
        name,
        {
          [callback]: changed,
          ...(slot !== "root" && { items: ["One", "Two"] }),
        },
        () => "Bold"
      );
      const last = () =>
        [...document.querySelectorAll(`[data-slot="${slot}"]`)].at(-1) ?? null;
      expect(last()?.hasAttribute(`data-${state}`)).toBe(false);
      await press(last());
      expect(last()?.hasAttribute(`data-${state}`)).toBe(true);
      expect(changed).toHaveBeenCalledOnce();
    }
  );

  it("Slider moves by its step with the arrow keys, and says the number", async () => {
    const onValueChange = vi.fn<(value: number) => void>();
    await draw("Slider", {
      label: "Volume",
      onValueChange,
      showValue: true,
      step: 5,
      value: 40,
    });
    act(() =>
      document.querySelector<HTMLElement>('input[type="range"]')?.focus()
    );
    await pressKey("ArrowRight");
    expect(onValueChange).toHaveBeenCalledExactlyOnceWith(45);
    expect(part("slider-value")?.textContent).toBe("45");
  });

  it("Rating takes the star pressed, by halves when it is asked to", async () => {
    const onValueChange = vi.fn<(value: number | null) => void>();
    await draw("Rating", { halves: true, onValueChange, value: 1 });
    await press(document.querySelector('[aria-label="2.5 stars"]'));
    expect(onValueChange).toHaveBeenCalledExactlyOnceWith(2.5);
  });

  it("Field names, describes and disables the control placed in it", async () => {
    await draw(
      "Field",
      { description: "Where we write.", disabled: true, label: "Email" },
      () => createElement("input")
    );
    const input = document.querySelector("input");
    expect(input?.labels?.[0]?.textContent).toBe("Email");
    expect(
      document.getElementById(input?.getAttribute("aria-describedby") ?? "")
        ?.textContent
    ).toBe("Where we write.");
    expect(input?.disabled).toBe(true);
  });

  it.each([
    { item: "toggle-group-item", name: "ToggleGroup", slot: "toggle-group" },
    {
      item: "segmented-control-item",
      name: "SegmentedControl",
      slot: "segmented-control",
    },
  ])(
    "$name in a disabled Field is named by it, and disabled",
    async ({ item, name, slot }) => {
      const View = (await partsOf(name))[name] ?? "i";
      await draw("Field", { disabled: true, label: "Range" }, () =>
        createElement(View, { items: ["Day", "Week"] })
      );
      expect(
        document.getElementById(
          part(slot)?.getAttribute("aria-labelledby") ?? ""
        )?.textContent
      ).toBe("Range");
      expect(part(item)?.hasAttribute("data-disabled")).toBe(true);
    }
  );

  it.each([
    { label: "Range", name: "Range" },
    { label: undefined, name: "Choose…" },
  ])(
    "Select in a Field labelled $label is named $name",
    async ({ label, name }) => {
      const Select = (await partsOf("Select")).Select ?? "i";
      await draw("Field", { label }, () =>
        createElement(Select, { items: ["One", "Two"] })
      );
      const trigger = part("select-trigger");
      const by = trigger?.getAttribute("aria-labelledby");
      expect(
        by
          ? document.getElementById(by)?.textContent
          : trigger?.getAttribute("aria-label")
      ).toBe(name);
    }
  );

  it.each([
    { name: "NumberInput", slot: "number-input-control" },
    { name: "PasswordInput", slot: "password-input-control" },
    { name: "OTPInput", slot: "otp-input-control" },
    { name: "Combobox", slot: "combobox-input" },
    { name: "Autocomplete", slot: "autocomplete-input" },
    { name: "TriggerMenu", slot: "trigger-menu-input" },
  ])(
    "$name in a Field is named by its own label, or by the Field's",
    async ({ name, slot }) => {
      const View = (await partsOf(name))[name] ?? "i";
      const names = () =>
        part(slot)
          ?.getAttribute("aria-labelledby")
          ?.split(" ")
          .map((id) => document.getElementById(id)?.textContent);
      await draw("Field", { label: "Account" }, () => createElement(View, {}));
      expect(names()).toEqual(["Account"]);
      await draw("Field", { label: "Account" }, () =>
        createElement(View, { label: "Own" })
      );
      expect(names()).toEqual(["Own"]);
    }
  );

  it.each([
    { name: "ColorPicker", says: "#000000", slot: "color-picker-trigger" },
    { name: "FileInput", says: "Choose files", slot: "file-input-trigger" },
  ])(
    "$name is named by its own label, or by its Field's, with what its button says",
    async ({ name, says, slot }) => {
      const View = (await partsOf(name))[name] ?? "i";
      const names = () =>
        part(slot)
          ?.getAttribute("aria-labelledby")
          ?.split(" ")
          .map((id) => document.getElementById(id)?.textContent);
      await draw(name, { label: "Own" }, () => null);
      expect(names()).toEqual(["Own", says]);
      await draw("Field", { label: "Account" }, () => createElement(View, {}));
      expect(names()).toEqual(["Account", says]);
      await draw("Field", { label: "Account" }, () =>
        createElement(View, { label: "Own" })
      );
      expect(names()).toEqual(["Own", says]);
    }
  );

  it("ColorPicker's button says its own name and its color, and what its Field says of it", async () => {
    await draw("ColorPicker", { "aria-label": "Accent" }, () => null);
    expect(part("color-picker-trigger")?.getAttribute("aria-label")).toBe(
      "Accent #000000"
    );
    const View = (await partsOf("ColorPicker")).ColorPicker ?? "i";
    await draw(
      "Field",
      { description: "Of your links.", label: "Accent" },
      () => createElement(View, {})
    );
    expect(
      document.getElementById(
        part("color-picker-trigger")?.getAttribute("aria-describedby") ?? ""
      )?.textContent
    ).toBe("Of your links.");
  });

  it("ColorPicker shows and says the swatch picked in it", async () => {
    const onValueChange = vi.fn<(value: string) => void>();
    await draw(
      "ColorPicker",
      { onValueChange, swatches: ["#ff0000", "#0000ff"] },
      () => null
    );
    await press(part("color-picker-trigger"));
    await press(
      document.querySelectorAll('[data-slot="color-picker-swatch-item"]')[1] ??
        null
    );
    expect(onValueChange).toHaveBeenCalledExactlyOnceWith("#0000ff");
    expect(part("color-picker-value")?.textContent).toBe("#0000ff");
  });

  it("FileInput lists the files it starts with, given or named, and says what is left when one is removed", async () => {
    const onValueChange = vi.fn<(value: File[]) => void>();
    const plan = new File(["x"], "plan.pdf");
    await draw(
      "FileInput",
      { multiple: true, onValueChange, value: ["photo.png", plan] },
      () => null
    );
    const names = () =>
      [...document.querySelectorAll('[data-slot="file-input-item"]')].map(
        (item) => item.textContent
      );
    expect(names()).toEqual(["photo.png", "plan.pdf"]);
    await press(document.querySelector('[aria-label="Remove photo.png"]'));
    expect(names()).toEqual(["plan.pdf"]);
    expect(onValueChange).toHaveBeenCalledOnce();
    expect(onValueChange.mock.calls[0]?.[0]).toEqual([plan]);
  });

  it.each([
    { field: undefined, name: "Own", props: { label: "Own" } },
    { field: "Account", name: "Own", props: { label: "Own" } },
    { field: "Account", name: "Account", props: { placeholder: "Write" } },
    { field: undefined, name: "Write", props: { placeholder: "Write" } },
  ])(
    "TokenInput with $props in a Field that says $field is named $name",
    async ({ field, name, props }) => {
      const View = (await partsOf("TokenInput")).TokenInput ?? "i";
      await (field
        ? draw("Field", { label: field }, () => createElement(View, props))
        : draw("TokenInput", props, () => null));
      const text = part("token-input-editor");
      const by = text?.getAttribute("aria-labelledby");
      expect(
        by
          ? document.getElementById(by)?.textContent
          : text?.getAttribute("aria-label")
      ).toBe(name);
    }
  );

  it("TokenInput holds the tokens of the text it starts with", async () => {
    await draw(
      "TokenInput",
      { value: "Ask [@Ada](person:ada) now" },
      () => null
    );
    expect(part("token-input-token")?.textContent).toBe("Ada");
  });

  it("TokenInput says the text without a token taken out", async () => {
    const onValueChange = vi.fn<(value: string) => void>();
    await draw(
      "TokenInput",
      { onValueChange, value: "Ask [@Ada](person:ada) now" },
      () => null
    );
    await press(part("token-input-token-remove"));
    expect(onValueChange.mock.lastCall?.[0]).toMatch(WITHOUT_TOKEN_RE);
  });

  it.each([
    { ctrlKey: false, key: "Enter", sent: 0 },
    { ctrlKey: true, key: "Ctrl+Enter", sent: 1 },
  ])(
    "TokenInput sends the form it is in $sent times on $key",
    async ({ ctrlKey, sent }) => {
      const View = (await partsOf("TokenInput")).TokenInput ?? "i";
      const onSubmit = vi.fn<(event: { preventDefault: () => void }) => void>(
        (event) => event.preventDefault()
      );
      await draw("Field", { label: "To" }, () =>
        createElement("form", { onSubmit }, createElement(View))
      );
      act(() => {
        part("token-input-editor")?.dispatchEvent(
          new KeyboardEvent("keydown", {
            bubbles: true,
            cancelable: true,
            ctrlKey,
            key: "Enter",
          })
        );
      });
      expect(onSubmit).toHaveBeenCalledTimes(sent);
    }
  );

  it.each([
    { handles: 8, mode: "box" },
    { handles: 0, mode: "frame" },
  ])(
    "ImageCropper sizes its crop from $handles handles in a $mode",
    async ({ handles, mode }) => {
      await draw("ImageCropper", { mode }, () => null);
      expect(
        document.querySelectorAll('[data-slot="image-cropper-handle"]')
      ).toHaveLength(handles);
    }
  );

  it("Rating that is shown is named by its label and its score", async () => {
    await draw("Rating", { label: "Quality", readOnly: true, value: 2.5 });
    const rating = part("rating");
    expect(rating?.getAttribute("aria-label")).toBe("2.5 stars");
    expect(rating?.getAttribute("aria-labelledby")).toBe(
      `${part("field-label")?.id} ${rating?.id}`
    );
  });

  it("Rating to be given starts at a score a person can give", async () => {
    await draw("Rating", { value: 1.6 });
    expect(
      document
        .querySelector('[aria-label="2 stars"]')
        ?.getAttribute("aria-checked")
    ).toBe("true");
  });

  it.each([
    { name: "Checkbox", props: { checked: true }, sent: "on" },
    { name: "Switch", props: { checked: true }, sent: "on" },
    { name: "RadioGroup", props: { value: "Two" }, sent: "Two" },
    { name: "Select", props: { value: "Two" }, sent: "Two" },
    { name: "Input", props: { defaultValue: "Two" }, sent: "Two" },
    { name: "Textarea", props: { defaultValue: "Two" }, sent: "Two" },
  ])(
    "$name is sent in its form under its name",
    async ({ name, props, sent }) => {
      const View = (await partsOf(name))[name] ?? "i";
      const items =
        name === "RadioGroup" || name === "Select" ? ["One", "Two"] : undefined;
      await draw("Field", {}, () =>
        createElement(
          "form",
          null,
          createElement(View, { ...props, ...(items && { items }), name: "f" })
        )
      );
      const form = document.querySelector("form");
      expect(form && new FormData(form).getAll("f")).toEqual([sent]);
    }
  );

  it.each([
    { name: "Checkbox", slot: "checkbox" },
    { name: "Switch", slot: "switch" },
    { name: "RadioGroup", slot: "radio" },
    { name: "Select", slot: "select-trigger" },
  ])(
    "$name is drawn wrong when it is invalid, and says so",
    async ({ name, slot }) => {
      const items = ["One", "Two"];
      const isRed = () => part(slot)?.className.includes("destructive");
      await draw(name, { items, label: "Terms" }, () => null);
      expect(isRed()).toBe(false);
      expect(document.querySelector("[aria-invalid]")).toBeNull();
      await draw(name, { invalid: true, items, label: "Terms" }, () => null);
      expect(isRed()).toBe(true);
      expect(document.querySelector('[aria-invalid="true"]')).not.toBeNull();
    }
  );

  it("Select is named by its placeholder where it has no label", async () => {
    await draw("Select", { items: ["One", "Two"] }, () => null);
    expect(part("select-trigger")?.getAttribute("aria-label")).toBe("Choose…");
  });

  it("Select shows and says what was picked in it, and closes", async () => {
    const onValueChange = vi.fn<(value: string | null) => void>();
    await draw("Select", { items: ["One", "Two"], onValueChange }, () => null);
    await press(part("select-trigger"));
    await press(
      document.querySelectorAll('[data-slot="select-item"]')[1] ?? null
    );
    expect(onValueChange).toHaveBeenCalledExactlyOnceWith("Two");
    expect(part("select-value")?.textContent).toBe("Two");
    expect(isOpen("select-popup")).toBe(false);
  });

  it("Menu says what was picked in it, and closes", async () => {
    const onSelect = vi.fn<(item: string) => void>();
    await draw(
      "Menu",
      {
        items: ["Edit", "-", { label: "Delete", shortcut: "⌫" }, "-", "Share"],
        onSelect,
      },
      () => "Open"
    );
    await press(part("root"));
    expect(part("menu-shortcut")?.textContent).toBe("⌫");
    expect(
      document.querySelectorAll('[data-slot="menu-separator"]')
    ).toHaveLength(2);
    await press(
      document.querySelectorAll('[data-slot="menu-item"]')[1] ?? null
    );
    expect(onSelect).toHaveBeenCalledExactlyOnceWith("Delete");
    expect(isOpen("menu-popup")).toBe(false);
  });

  /** What each element of a part says, in the order drawn. */
  const words = (slot: string) =>
    [...document.querySelectorAll<HTMLElement>(`[data-slot="${slot}"]`)]
      .filter((el) => !el.hidden)
      .map((el) => el.textContent);

  it("Menubar has a menu for each heading, and says what was picked in which", async () => {
    const onSelect = vi.fn<(item: string, menu: string) => void>();
    await draw("Menubar", { items: COMMANDS, onSelect }, () => null);
    expect(words("menubar-trigger")).toEqual(["File", "Edit"]);
    await press(
      document.querySelectorAll('[data-slot="menubar-trigger"]')[1] ?? null
    );
    expect(words("menubar-item")).toEqual(["Undo", "Cut", "Print"]);
    expect(words("menubar-separator")).toHaveLength(2);
    await press(
      document.querySelectorAll('[data-slot="menubar-item"]')[2] ?? null
    );
    expect(onSelect).toHaveBeenCalledExactlyOnceWith("Print", "Edit");
    expect(isOpen("menubar-popup")).toBe(false);
  });

  it("Menubar starts with the menu its value names open", async () => {
    await draw("Menubar", { items: COMMANDS, open: true, value: "Edit" });
    expect(words("menubar-item")).toEqual(["Undo", "Cut", "Print"]);
  });

  it.each([
    { items: COMMANDS, name: "Menubar", popup: "menubar-popup" },
    { items: PAGES, name: "NavigationMenu", popup: "navigation-menu-popup" },
  ])(
    "$name starts with its first menu where the one its value names has nothing in it",
    async ({ items, name, popup }) => {
      await draw(name, {
        items: ["Help:", ...items],
        open: true,
        value: "Help",
      });
      expect(isOpen(popup)).toBe(true);
    }
  );

  it("NavigationMenu is links to pages and panels of them, the one it is on marked", async () => {
    await draw("NavigationMenu", {
      current: "Reports",
      items: PAGES,
      open: true,
    });
    expect(words("navigation-menu-trigger")).toEqual([
      "Products",
      "Pricing",
      "Docs",
    ]);
    expect(words("navigation-menu-link")).toEqual(["Analytics", "Reports"]);
    expect(
      [...document.querySelectorAll("a")].map((a) => a.getAttribute("href"))
    ).toEqual(expect.arrayContaining(["/analytics", "/pricing"]));
    expect(
      [...document.querySelectorAll("[data-active]")].map((el) => [
        el.textContent,
        el.getAttribute("aria-current"),
      ])
    ).toEqual([
      ["Products", null],
      ["Reports", "page"],
    ]);
  });

  /** What the elements of a part that carry `mark` say. */
  const marked = (slot: string, mark: string) =>
    [...document.querySelectorAll(`[data-slot="${slot}"][${mark}]`)].map(
      (el) => el.textContent
    );
  /** The one that says `text` of the elements of a part. */
  const saying = (slot: string, text: string) =>
    [...document.querySelectorAll(`[data-slot="${slot}"]`)].find(
      (el) => el.textContent === text
    ) ?? null;

  it("Pagination goes to a page, and a page on or back, and says which", async () => {
    const onPageChange = vi.fn<(page: number) => void>();
    await draw("Pagination", { onPageChange, page: 2, pageCount: 5 });
    expect(marked("pagination-link", "data-current")).toEqual(["2"]);
    await press(saying("pagination-link", "4"));
    await press(part("pagination-next"));
    expect(marked("pagination-link", "aria-current")).toEqual(["5"]);
    expect(part("pagination-next")?.hasAttribute("data-disabled")).toBe(true);
    await press(part("pagination-previous"));
    expect(onPageChange.mock.calls).toEqual([[4], [5], [4]]);
  });

  it("Stepper goes on and back, shows its children in each step's panel, and says which it is", async () => {
    const onValueChange = vi.fn<(value: string) => void>();
    await draw("Stepper", {
      items: ["Account", "Address", "Payment"],
      onValueChange,
      value: "Address",
    });
    expect(marked("stepper-title", "data-complete")).toEqual(["Account"]);
    expect(marked("stepper-title", "data-current")).toEqual(["Address"]);
    await press(part("stepper-next"));
    expect(marked("stepper-title", "data-current")).toEqual(["Payment"]);
    expect(part("stepper-panel")?.textContent).toBe("Content");
    await press(saying("stepper-title", "Account"));
    expect(part("stepper-previous")?.hasAttribute("data-disabled")).toBe(true);
    expect(onValueChange.mock.calls).toEqual([["Payment"], ["Account"]]);
  });

  it("Stepper goes on only to the step after its own when linear", async () => {
    const onValueChange = vi.fn<(value: string) => void>();
    await draw("Stepper", {
      items: ["Account", "Address", "Payment"],
      linear: true,
      onValueChange,
    });
    await press(saying("stepper-title", "Payment"));
    await press(saying("stepper-title", "Address"));
    expect(onValueChange.mock.calls).toEqual([["Address"]]);
  });

  it("Toolbar is buttons and links with the arrow keys between them, and says what was pressed", async () => {
    const onSelect = vi.fn<(item: string) => void>();
    await draw(
      "Toolbar",
      {
        items: ["Undo", { href: "/help", label: "Help" }, "-", "Share"],
        onSelect,
      },
      () => null
    );
    expect(part("root")?.getAttribute("role")).toBe("toolbar");
    expect(saying("toolbar-button", "Help")?.getAttribute("href")).toBe(
      "/help"
    );
    act(() => part("toolbar-button")?.focus());
    await pressKey("ArrowRight");
    await pressKey("ArrowRight");
    expect(document.activeElement?.textContent).toBe("Share");
    await press(document.activeElement);
    expect(onSelect).toHaveBeenCalledExactlyOnceWith("Share");
  });

  it("Command finds a command as one types, runs it, and says when there is none", async () => {
    const onSelect = vi.fn<(item: string) => void>();
    await draw("Command", { items: COMMANDS, onSelect });
    const input = part("command-input") as HTMLInputElement;
    await typeIn(input, "und");
    expect(words("command-item")).toEqual(["Undo"]);
    await pressKey("Enter");
    expect(onSelect).toHaveBeenCalledExactlyOnceWith("Undo");
    await typeIn(input, "zz");
    expect(words("command-item")).toEqual([]);
    expect(words("command-empty")).toEqual(["No results"]);
  });

  it("Command in a dialog opens by a press on its trigger, and a command closes it as it runs", async () => {
    const onSelect = vi.fn<(item: string) => void>();
    await draw(
      "Command",
      { dialog: true, items: COMMANDS, onSelect },
      withTrigger("CommandTrigger")
    );
    expect(isOpen("command-dialog")).toBe(false);
    await press(part("trigger"));
    expect(isOpen("command-dialog")).toBe(true);
    expect(part("command-backdrop")).not.toBeNull();
    expect(document.activeElement).toBe(part("command-input"));
    await press(document.querySelector('[data-slot="command-item"]'));
    expect(onSelect).toHaveBeenCalledExactlyOnceWith("New");
    expect(isOpen("command-dialog")).toBe(false);
    expect(document.activeElement).toBe(part("trigger"));
  });

  // Its list opens only for an input event the browser itself makes, not for a test's.
  it("TriggerMenu is a text field that says what it holds", async () => {
    const onValueChange = vi.fn<(value: string) => void>();
    await draw(
      "TriggerMenu",
      { items: ["Ada", "Grace"], onValueChange, open: true, value: "Hi" },
      () => null
    );
    const input = part("trigger-menu-input") as HTMLTextAreaElement;
    expect(input.value).toBe("Hi");
    await typeIn(input, "!");
    expect(onValueChange).toHaveBeenCalledExactlyOnceWith("Hi!");
    expect(part("trigger-menu-popup")).toBeNull();
  });

  it("TriggerMenu in a Field is described and disabled by it", async () => {
    const View = (await partsOf("TriggerMenu")).TriggerMenu ?? "i";
    await draw(
      "Field",
      { description: "Seen by all.", disabled: true, label: "Comment" },
      () => createElement(View, {})
    );
    const input = part("trigger-menu-input") as HTMLTextAreaElement;
    expect(
      document.getElementById(input.getAttribute("aria-describedby") ?? "")
        ?.textContent
    ).toBe("Seen by all.");
    expect(input.disabled).toBe(true);
  });
});
