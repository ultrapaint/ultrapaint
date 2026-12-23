// @vitest-environment happy-dom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SYSTEM_COMPONENT_VIEWS } from "../../components.tsx";
import { press, pressKey, settled, typeIn } from "../../testing/controls.ts";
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
const Command = viewOf("Command");
const Field = viewOf("Field");
const Menubar = viewOf("Menubar");
const NavigationMenu = viewOf("NavigationMenu");
const TriggerMenu = viewOf("TriggerMenu");

const all = (at: TestFrame, slot: string) => [
  ...at.shadow.querySelectorAll<HTMLElement>(`[data-slot="${slot}"]`),
];
const part = (at: TestFrame, slot: string) => all(at, slot)[0] ?? null;
const words = (at: TestFrame, slot: string) =>
  all(at, slot)
    .filter((el) => !el.hidden)
    .map((el) => el.textContent);
/** The one that says `text` of the parts called `slot`. */
const saying = (at: TestFrame, slot: string, text: string) =>
  all(at, slot).find((el) => el.textContent === text) ?? null;
/** The popup that is open, not one that is closing. */
const isOpen = (at: TestFrame, slot: string) =>
  all(at, slot).some((el) => el.hasAttribute("data-open"));

// fake clock: ui-sdk places a popup and moves the highlight a frame after the event.
beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(async () => {
  clearFrames();
  await settled();
  vi.useRealTimers();
});

describe("a menubar", () => {
  const FILE = ["File:", { label: "New", shortcut: "⌘N" }, "-", "Print"];
  const items = [...FILE, "Edit:", "Undo", "-", "Cut", "-", "Paste"];
  const opened = async (props: Record<string, unknown> = {}) => {
    const at = frame();
    draw(at, false, <Menubar items={items} open {...props} />);
    await settled();
    return at;
  };

  it("has a menu for each heading of its items, the first open unless the design names another", async () => {
    const first = await opened();
    expect(words(first, "menubar-trigger")).toEqual(["File", "Edit"]);
    expect(words(first, "menubar-item")).toEqual(["New⌘N", "Print"]);
    expect(words(first, "menubar-shortcut")).toEqual(["⌘N"]);
    const edit = await opened({ value: "Edit" });
    expect(words(edit, "menubar-item")).toEqual(["Undo", "Cut", "Paste"]);
    expect(all(edit, "menubar-separator")).toHaveLength(2);
  });

  it("marks as open the menu that is, not its bar nor its other menus", async () => {
    const at = await opened();
    expect(part(at, "root")?.hasAttribute("data-open")).toBe(false);
    expect(
      all(at, "menubar-trigger").map((el) => el.hasAttribute("data-open"))
    ).toEqual([true, false]);
  });

  it("shows its first menu where the design names one with nothing in it", async () => {
    const at = await opened({ items: ["Help:", ...items], value: "Help" });
    expect(words(at, "menubar-item")).toEqual(["New⌘N", "Print"]);
  });

  it("draws an item under no heading as a menu with nothing in it", async () => {
    const at = await opened({ items: ["File", "-", "Edit"] });
    expect(words(at, "menubar-trigger")).toEqual(["File", "Edit"]);
    expect(part(at, "menubar-popup")).toBeNull();
  });

  it("opens one menu at a time in a running frame, and closes it as an item is picked", async () => {
    const at = frame();
    draw(at, true, <Menubar items={items} />);
    await settled();
    await press(saying(at, "menubar-trigger", "File"));
    expect(words(at, "menubar-item")).toEqual(["New⌘N", "Print"]);
    await press(saying(at, "menubar-trigger", "Edit"));
    expect(
      all(at, "menubar-trigger").map((el) => el.hasAttribute("data-open"))
    ).toEqual([false, true]);
    await press(saying(at, "menubar-item", "Undo"));
    expect(isOpen(at, "menubar-popup")).toBe(false);
  });

  it("moves between its menus with the arrow keys", async () => {
    const at = frame();
    draw(at, true, <Menubar items={items} />);
    await settled();
    act(() => part(at, "menubar-trigger")?.focus());
    await pressKey("ArrowRight", at.shadow);
    expect(at.shadow.activeElement?.textContent).toBe("Edit");
    await pressKey("ArrowDown", at.shadow);
    expect(isOpen(at, "menubar-popup")).toBe(true);
    expect(words(at, "menubar-item")).toEqual(["Undo", "Cut", "Paste"]);
  });
});

describe("a navigation menu", () => {
  const items = [
    "Products:",
    { href: "/analytics", label: "Analytics" },
    "Reports",
    "-",
    { href: "https://example.com/pricing", label: "Pricing" },
    "Docs",
  ];

  it("is a navigation of links, a heading's in a panel that a separator ends", async () => {
    const at = frame();
    draw(at, false, <NavigationMenu items={items} open />);
    await settled();
    expect(part(at, "root")?.localName).toBe("nav");
    expect(
      all(at, "navigation-menu-trigger").map((el) => [
        el.localName,
        el.textContent,
      ])
    ).toEqual([
      ["button", "Products"],
      ["a", "Pricing"],
      ["a", "Docs"],
    ]);
    expect(words(at, "navigation-menu-link")).toEqual(["Analytics", "Reports"]);
  });

  it.each([
    { current: "Pricing", marked: ["Pricing"], pages: ["Pricing"] },
    { current: "Reports", marked: ["Products", "Reports"], pages: ["Reports"] },
    { current: "", marked: [], pages: [] },
  ])(
    "marks the link to the page it is on, and what holds it: $current",
    async ({ current, marked, pages }) => {
      const at = frame();
      draw(at, false, <NavigationMenu current={current} items={items} open />);
      await settled();
      const saysOf = (selector: string) =>
        [...at.shadow.querySelectorAll(selector)].map((el) => el.textContent);
      expect(saysOf("[data-active]")).toEqual(marked);
      expect(saysOf('[aria-current="page"]')).toEqual(pages);
    }
  );

  it("follows a link of the design in the frame, and one to another site in a tab of its own", async () => {
    const at = frame();
    draw(at, false, <NavigationMenu items={items} open />);
    await settled();
    const inside = saying(at, "navigation-menu-link", "Analytics");
    expect(inside?.getAttribute("href")).toBe("/analytics");
    expect(inside?.hasAttribute("target")).toBe(false);
    const outside = saying(at, "navigation-menu-trigger", "Pricing");
    expect(outside?.getAttribute("target")).toBe("_blank");
  });

  it("opens one panel at a time in a running frame", async () => {
    const at = frame();
    draw(
      at,
      true,
      <NavigationMenu items={["Products:", "Analytics", "Company:", "Jobs"]} />
    );
    await settled();
    const opens = () =>
      all(at, "navigation-menu-trigger").map((el) =>
        el.hasAttribute("data-open")
      );
    await press(saying(at, "navigation-menu-trigger", "Products"));
    expect(opens()).toEqual([true, false]);
    await press(saying(at, "navigation-menu-trigger", "Company"));
    expect(opens()).toEqual([false, true]);
  });

  it("goes on into the panel that ArrowDown opens, and back to its trigger by Escape", async () => {
    const at = frame();
    draw(at, true, <NavigationMenu items={items} />);
    await settled();
    const trigger = part(at, "navigation-menu-trigger");
    act(() => trigger?.focus());
    await pressKey("ArrowDown", at.shadow);
    expect(at.shadow.activeElement?.textContent).toBe("Analytics");
    await pressKey("ArrowDown", at.shadow);
    expect(at.shadow.activeElement?.textContent).toBe("Reports");
    await pressKey("Escape", at.shadow);
    expect(trigger?.hasAttribute("data-open")).toBe(false);
    expect(at.shadow.activeElement).toBe(trigger);
  });
});

describe("a command", () => {
  const items = [
    "Open:",
    { label: "Calendar", shortcut: "⌘K" },
    "Search files",
    "-",
    "Settings:",
    "Profile",
  ];
  const input = (at: TestFrame) =>
    part(at, "command-input") as HTMLInputElement;

  it("groups its commands under their headings, on the page", async () => {
    const at = frame();
    draw(at, false, <Command items={items} placeholder="Do anything" />);
    await settled();
    expect(words(at, "command-group-label")).toEqual(["Open", "Settings"]);
    expect(words(at, "command-item")).toEqual([
      "Calendar⌘K",
      "Search files",
      "Profile",
    ]);
    expect(input(at).placeholder).toBe("Do anything");
    expect(input(at).getAttribute("aria-label")).toBe("Do anything");
    expect(part(at, "command-dialog")).toBeNull();
  });

  it("finds a command as one types in a running frame, and says when there is none", async () => {
    const at = frame();
    draw(at, true, <Command empty="Nothing here" items={items} />);
    await settled();
    await typeIn(input(at), "prof");
    expect(words(at, "command-item")).toEqual(["Profile"]);
    expect(part(at, "command-empty")?.textContent).toBe("");
    await typeIn(input(at), "zz");
    expect(words(at, "command-item")).toEqual([]);
    expect(part(at, "command-empty")?.textContent).toBe("Nothing here");
  });

  it("closes its dialog as a command runs, and opens it with an empty search", async () => {
    const at = frame();
    draw(
      at,
      true,
      <Command dialog items={items} slots={{ trigger: "Search" }} />
    );
    await settled();
    await press(part(at, "trigger"));
    expect(isOpen(at, "command-dialog")).toBe(true);
    expect(at.shadow.activeElement).toBe(input(at));
    await typeIn(input(at), "prof");
    await pressKey("Enter", at.shadow);
    expect(isOpen(at, "command-dialog")).toBe(false);
    await act(() => vi.advanceTimersByTimeAsync(1000));
    await press(part(at, "trigger"));
    expect(input(at).value).toBe("");
  });
});

describe("a trigger menu", () => {
  const PEOPLE = ["Ada", "Grace", "Linus"];
  const input = (at: TestFrame) =>
    part(at, "trigger-menu-input") as HTMLTextAreaElement;

  it("shows every item of a list the design opens, the first highlighted", async () => {
    const at = frame();
    draw(at, false, <TriggerMenu items={PEOPLE} open value="Thanks @" />);
    await settled();
    expect(input(at).value).toBe("Thanks @");
    expect(words(at, "trigger-menu-item")).toEqual(PEOPLE);
    expect(
      part(at, "trigger-menu-item")?.hasAttribute("data-highlighted")
    ).toBe(true);
  });

  it("starts a running frame with its list closed, whatever the design opens", async () => {
    const at = frame();
    draw(at, true, <TriggerMenu items={PEOPLE} open value="Thanks @" />);
    await settled();
    expect(isOpen(at, "trigger-menu-popup")).toBe(false);
  });

  it("is named, disabled and wrong as the Field it is in", async () => {
    const at = frame();
    draw(
      at,
      false,
      <Field disabled error="Too long" invalid label="Reply">
        <TriggerMenu items={PEOPLE} />
      </Field>
    );
    await settled();
    const names = input(at).getAttribute("aria-labelledby") ?? "";
    expect(at.shadow.getElementById(names)?.textContent).toContain("Reply");
    expect(input(at).disabled).toBe(true);
    expect(input(at).getAttribute("aria-invalid")).toBe("true");
  });

  it("is named by its placeholder without a label", async () => {
    const at = frame();
    draw(at, false, <TriggerMenu items={PEOPLE} placeholder="Say something" />);
    await settled();
    expect(input(at).getAttribute("aria-label")).toBe("Say something");
  });
});
