// @vitest-environment happy-dom
import { Popover, PopoverContent, PopoverTrigger } from "@ui-sdk/react/popover";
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
import { SYSTEM_COMPONENTS } from "./catalogue.ts";
import { SYSTEM_COMPONENT_VIEWS } from "./components.tsx";
import { press, pressKey, settled } from "./testing/controls.ts";
import { clearFrames, draw, frame, type TestFrame } from "./testing/frame.tsx";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(async () => {
  clearFrames();
  await settled();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** What some need to have a popup at all: a menu with something in it, a Command that is a dialog. */
const NEEDS: Readonly<Record<string, Record<string, unknown>>> = {
  Command: { dialog: true },
  Menubar: { items: ["File:", "New", "Open"] },
  NavigationMenu: { items: ["Products:", "Analytics", "Reports"] },
};
/** A component with what it needs to be drawn, and `props` over that. */
const drawn = (name: string, props: Record<string, unknown> = {}) => {
  const View = SYSTEM_COMPONENT_VIEWS[name];
  if (!View) {
    throw new Error(`no system component is called ${name}`);
  }
  if (name === "Tooltip") {
    // Strict, ui-sdk throws at a trigger without a name. A tooltip's is only the box around what the
    // design puts in it, which has its own.
    vi.stubGlobal("__UI_SDK_STRICT__", false);
    vi.spyOn(console, "warn").mockReturnValue();
  }
  return (
    <View
      data-ed-c={name}
      data-ed-node="n1"
      items={["Edit", "Duplicate"]}
      label="Label"
      slots={{ trigger: "Open" }}
      title="Title"
      {...NEEDS[name]}
      {...props}
    >
      Content
    </View>
  );
};

/** The parts ui-sdk needs that no look styles. */
const UNSTYLED = new Set([
  "accordion-body",
  "accordion-header",
  "autocomplete-list",
  // The picker's month: its popup is the box around it.
  "calendar",
  "calendar-grid",
  "calendar-week",
  "calendar-weekdays",
  "carousel-page",
  "collapsible-body",
  "color-picker-hidden-input",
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
  "select-list",
  "slider-input",
  "slider-thumb-input",
  "stepper-item",
  "time-input-hidden-input",
  "tree-item",
  "trigger-menu-list",
]);

/** What each popup opens from and is, by the names of its parts in the catalogue. */
const POPUPS = [
  { name: "Select", popup: "select-popup", trigger: "select-trigger" },
  { name: "Menu", popup: "menu-popup", trigger: "root" },
  { name: "Popover", popup: "popover", trigger: "trigger" },
  { name: "Tooltip", popup: "tooltip", trigger: "root" },
  { name: "Dialog", popup: "dialog", trigger: "trigger" },
  { name: "Combobox", popup: "combobox-popup", trigger: "combobox-trigger" },
  {
    name: "ColorPicker",
    popup: "color-picker-popup",
    trigger: "color-picker-trigger",
  },
  {
    name: "DatePicker",
    popup: "date-picker-popup",
    trigger: "date-picker-trigger",
  },
  {
    name: "Autocomplete",
    popup: "autocomplete-popup",
    trigger: "autocomplete-input",
  },
  { name: "AlertDialog", popup: "alert-dialog", trigger: "trigger" },
  { name: "Drawer", popup: "drawer", trigger: "trigger" },
  { name: "HoverCard", popup: "hover-card", trigger: "trigger" },
  { name: "Command", popup: "command-dialog", trigger: "trigger" },
  { name: "Menubar", popup: "menubar-popup", trigger: "menubar-trigger" },
  {
    name: "NavigationMenu",
    popup: "navigation-menu-popup",
    trigger: "navigation-menu-trigger",
  },
  {
    name: "TriggerMenu",
    popup: "trigger-menu-popup",
    trigger: "trigger-menu-input",
  },
] as const;
/** What a pointer that rests on its trigger opens. */
const HOVERED = ["Tooltip", "HoverCard"];
/** What lies over its frame, not beside its trigger. */
const OVER_FRAME = ["AlertDialog", "Command", "Dialog", "Drawer"];
/** What typing opens. */
const TYPED = ["Autocomplete", "TriggerMenu"];
/** The popups a click opens: not one for a pointer that rests on it, nor what typing opens. */
const PRESSED = POPUPS.filter(
  (p) => !(HOVERED.includes(p.name) || TYPED.includes(p.name))
);

const part = (at: TestFrame, slot: string) =>
  at.shadow.querySelector<HTMLElement>(`[data-slot="${slot}"]`);
const isOpen = (at: TestFrame, slot: string) =>
  part(at, slot)?.hasAttribute("data-open") === true;

/** Opens a popup in a running frame, by a press on its trigger. */
const opened = async (
  at: TestFrame,
  { name, popup, trigger }: (typeof POPUPS)[number]
) => {
  draw(at, true, drawn(name));
  await settled();
  const from = part(at, trigger);
  if (!from) {
    throw new Error(`${name} has no trigger`);
  }
  await press(from);
  if (!isOpen(at, popup)) {
    throw new Error(`${name} did not open`);
  }
};

describe("every system component", () => {
  it.each(SYSTEM_COMPONENTS.map((c) => c.name))(
    "%s is drawn in its frame, marked as its instance",
    async (name) => {
      const at = frame();
      draw(at, false, drawn(name, { open: true }));
      await settled();
      expect(
        at.shadow.querySelector('[data-ed-node="n1"][data-slot]')
      ).not.toBeNull();
    }
  );

  it.each(SYSTEM_COMPONENTS.map((c) => c.name))(
    "%s keeps the catalogue's names on its parts, open as at rest",
    async (name) => {
      const at = frame();
      draw(at, false, drawn(name, { checked: true, open: true }));
      await settled();
      const named = new Set(
        SYSTEM_COMPONENTS.find((c) => c.name === name)?.slots.map((s) => s.name)
      );
      const found = [...at.shadow.querySelectorAll("[data-slot]")]
        .filter((el) => el.getAttribute("aria-hidden") !== "true")
        .map((el) => el.getAttribute("data-slot") ?? "");
      expect(
        found.filter((slot) => !(named.has(slot) || UNSTYLED.has(slot)))
      ).toEqual([]);
    }
  );
});

describe("a popup the design opens", () => {
  it.each(POPUPS)(
    "$name is drawn open, in its frame and not over the editor",
    async ({ name, popup }) => {
      const at = frame();
      draw(at, false, drawn(name, { open: true }));
      await settled();
      expect(isOpen(at, popup)).toBe(true);
      expect(part(at, popup)?.getAttribute("data-ed-p")).toBe(name);
      expect(document.querySelector(`[data-slot="${popup}"]`)).toBeNull();
      expect(part(at, popup)?.matches(":popover-open")).toBe(false);
    }
  );

  it.each(POPUPS)(
    "$name stays open whatever is pressed",
    async ({ name, popup }) => {
      const at = frame();
      draw(at, false, drawn(name, { open: true }));
      await settled();
      await press(at.canvas);
      await press(document.body);
      await pressKey("Escape");
      expect(isOpen(at, popup)).toBe(true);
    }
  );

  it.each(POPUPS)("$name leaves the editor the focus", async ({ name }) => {
    const field = document.createElement("input");
    document.body.append(field);
    field.focus();
    draw(frame(), false, drawn(name, { open: true }));
    await settled();
    expect(document.activeElement).toBe(field);
  });

  it.each(POPUPS)(
    "$name closes when the design closes it",
    async ({ name, popup }) => {
      const at = frame();
      draw(at, false, drawn(name, { open: true }));
      await settled();
      draw(at, false, drawn(name, { open: false }));
      await settled();
      expect(isOpen(at, popup)).toBe(false);
    }
  );

  it("marks the picked option of a select the design opens", async () => {
    const at = frame();
    draw(at, false, drawn("Select", { open: true, value: "Duplicate" }));
    await settled();
    const marked = at.shadow.querySelectorAll(
      '[data-slot="select-item"][data-highlighted]'
    );
    expect([...marked].map((item) => item.textContent)).toEqual(["Duplicate"]);
  });
});

describe("a popup in a running frame", () => {
  it.each(PRESSED)(
    "$name opens from its trigger, in its frame and not over the editor",
    async (which) => {
      const at = frame();
      await opened(at, which);
      expect(part(at, which.popup)?.matches(":popover-open")).toBe(false);
    }
  );

  it.each(PRESSED.filter((p) => p.name !== "AlertDialog"))(
    "$name closes at a press outside it in its frame",
    async (which) => {
      const at = frame();
      await opened(at, which);
      await press(at.canvas);
      expect(isOpen(at, which.popup)).toBe(false);
    }
  );

  it.each(PRESSED)(
    "$name stays open at a press in another frame or in the editor",
    async (which) => {
      const at = frame();
      const other = frame();
      await opened(at, which);
      await press(other.canvas);
      await press(document.body);
      expect(isOpen(at, which.popup)).toBe(true);
    }
  );

  it.each(PRESSED)(
    "$name closes at Escape while its frame has the focus",
    async (which) => {
      const at = frame();
      await opened(at, which);
      await pressKey("Escape");
      expect(isOpen(at, which.popup)).toBe(false);
    }
  );

  it.each(PRESSED)(
    "$name stays open at Escape once the editor has the focus",
    async (which) => {
      const at = frame();
      await opened(at, which);
      const field = document.createElement("input");
      document.body.append(field);
      act(() => field.focus());
      await settled();
      await pressKey("Escape");
      expect(isOpen(at, which.popup)).toBe(true);
    }
  );

  it("closes alone at Escape, another frame's popup staying open", async () => {
    const [, menu, popover] = POPUPS;
    const first = frame();
    const second = frame();
    await opened(first, popover);
    await opened(second, menu);
    await press(part(first, popover.popup) as HTMLElement);
    await pressKey("Escape");
    expect(isOpen(first, popover.popup)).toBe(false);
    expect(isOpen(second, menu.popup)).toBe(true);
  });

  it.each(POPUPS.filter((p) => HOVERED.includes(p.name)))(
    "$name is open while a pointer rests on what it is of",
    async ({ name, popup, trigger }) => {
      const at = frame();
      draw(at, true, drawn(name));
      await settled();
      const point = async (type: string, clientX: number) => {
        act(() => {
          part(at, trigger)?.dispatchEvent(
            new PointerEvent(type, { clientX, pointerType: "mouse" })
          );
        });
        await act(() => vi.advanceTimersByTimeAsync(1000));
      };
      await point("pointerenter", 0);
      expect(isOpen(at, popup)).toBe(true);
      await point("pointerleave", 500);
      expect(isOpen(at, popup)).toBe(false);
    }
  );

  it.each([
    { answer: "alert-dialog-cancel" },
    { answer: "alert-dialog-action" },
  ])(
    "AlertDialog waits for an answer: a press outside leaves it, $answer closes it",
    async ({ answer }) => {
      const at = frame();
      await opened(at, {
        name: "AlertDialog",
        popup: "alert-dialog",
        trigger: "trigger",
      });
      await press(at.canvas);
      expect(isOpen(at, "alert-dialog")).toBe(true);
      await press(part(at, answer));
      expect(isOpen(at, "alert-dialog")).toBe(false);
    }
  );

  it.each([
    { cancel: "Cancel", first: "alert-dialog-cancel" },
    { cancel: "", first: "alert-dialog-action" },
  ])(
    "AlertDialog starts the focus on its first answer, $first",
    async ({ cancel, first }) => {
      const at = frame();
      draw(at, true, drawn("AlertDialog", { cancel, open: true }));
      await settled();
      expect(at.shadow.activeElement).toBe(part(at, first));
    }
  );

  it("HoverCard opens when the focus reaches its link", async () => {
    const at = frame();
    draw(at, true, drawn("HoverCard"));
    await settled();
    await pressKey("Tab");
    act(() => part(at, "trigger")?.focus());
    await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(isOpen(at, "hover-card")).toBe(true);
  });

  it.each([
    { href: "/people/ada", target: null },
    { href: "https://example.com/ada", target: "_blank" },
  ])(
    "HoverCard is a link to $href, one out of the design in a tab of its own",
    async ({ href, target }) => {
      const at = frame();
      draw(at, true, drawn("HoverCard", { href }));
      await settled();
      expect(part(at, "trigger")?.getAttribute("href")).toBe(href);
      expect(part(at, "trigger")?.getAttribute("target")).toBe(target);
    }
  );

  it("starts from what the design opens, and is the user's from then on", async () => {
    const at = frame();
    draw(at, true, drawn("Popover", { open: true }));
    await settled();
    expect(isOpen(at, "popover")).toBe(true);
    await press(at.canvas);
    expect(isOpen(at, "popover")).toBe(false);
  });

  it("picks an option of a select, whose value the trigger shows", async () => {
    const at = frame();
    await opened(at, POPUPS[0]);
    const [, second] = at.shadow.querySelectorAll('[data-slot="select-item"]');
    await press(second as Element);
    expect(part(at, "select-value")?.textContent).toBe("Duplicate");
    expect(isOpen(at, "select-popup")).toBe(false);
  });
});

describe("a popup of the editor beneath one a design opens", () => {
  /** The editor's popup, open, then a frame whose design opens its own over the list of them. */
  const both = async () => {
    const editor = document.createElement("div");
    document.body.append(editor);
    const root = createRoot(editor);
    act(() =>
      root.render(
        <Popover defaultOpen>
          <PopoverTrigger>Zoom</PopoverTrigger>
          <PopoverContent aria-label="Zoom" id="editors">
            100%
          </PopoverContent>
        </Popover>
      )
    );
    await settled();
    const at = frame();
    draw(at, false, drawn("Menu", { open: true }));
    await settled();
    onTestFinished(() => act(() => root.unmount()));
    return at;
  };
  const editorsIsOpen = () =>
    document.getElementById("editors")?.matches(":popover-open") === true;

  it("closes at Escape", async () => {
    const at = await both();
    expect(editorsIsOpen()).toBe(true);
    await pressKey("Escape");
    expect(editorsIsOpen()).toBe(false);
    expect(isOpen(at, "menu-popup")).toBe(true);
  });

  it("closes at a press outside it", async () => {
    const at = await both();
    await press(document.body);
    expect(editorsIsOpen()).toBe(false);
    expect(isOpen(at, "menu-popup")).toBe(true);
  });
});

/** What lies under a field, whose button is only what opens it. */
const BESIDE_FIELD: Readonly<Record<string, string>> = {
  Combobox: "combobox-input",
  DatePicker: "date-picker-input",
};
describe("what a popup stays inside", () => {
  /** An element laid out as the browser would: its box on the screen, its size in the frame. */
  const laidOut = (
    el: Element | null,
    box: () => DOMRect,
    [width, height]: readonly [number, number]
  ) => {
    if (!el) {
      throw new Error("nothing to lay out");
    }
    el.getBoundingClientRect = box;
    Object.defineProperties(el, {
      offsetHeight: { value: height },
      offsetWidth: { value: width },
    });
  };

  /**
   * An open popup of 200 by 100 in a frame of 400 by 800 drawn at `zoom`, its left half off the
   * screen, beside a trigger of 40 by 20 at the frame's left edge, 40 down.
   */
  const placed = async (
    zoom: number,
    { name, popup, trigger }: (typeof POPUPS)[number],
    props: Record<string, unknown> = {}
  ) => {
    const at = frame();
    const x = -200 * zoom;
    const boxOf = (left: number, top: number, width: number, height: number) =>
      new DOMRect(
        x + left * zoom,
        40 + top * zoom,
        width * zoom,
        height * zoom
      );
    laidOut(at.host, () => boxOf(0, 0, 400, 800), [400, 800]);
    draw(at, false, drawn(name, { ...props, open: true }));
    laidOut(
      part(at, BESIDE_FIELD[name] ?? trigger),
      () => boxOf(0, 200, 40, 20),
      [40, 20]
    );
    const el = part(at, popup);
    const px = (side: "left" | "top") =>
      Number.parseFloat(el?.style[side] ?? "") || 0;
    laidOut(el, () => boxOf(px("left"), px("top"), 200, 100), [200, 100]);
    await settled();
    return { at, px };
  };

  it.each(
    [0.25, 1, 4].flatMap((zoom) =>
      POPUPS.filter((p) => !OVER_FRAME.includes(p.name)).map((p) => ({
        ...p,
        zoom,
      }))
    )
  )(
    "is its frame, 6 of the frame's pixels in from the edge: $name at $zoom",
    async ({ zoom, ...which }) => {
      const { px } = await placed(zoom, which);
      expect(px("left")).toBe(6);
    }
  );

  it("is beside its trigger, at the distance the frame's pixels give", async () => {
    const { px } = await placed(0.5, POPUPS[2]);
    expect(px("top")).toBe(200 + 20 + 8);
  });

  it("moves an open popup to the side the design asks for next", async () => {
    const { at, px } = await placed(1, POPUPS[2], { side: "bottom" });
    draw(at, false, drawn("Popover", { open: true, side: "top" }));
    await settled();
    expect(px("top")).toBe(200 - 100 - 8);
  });
});
