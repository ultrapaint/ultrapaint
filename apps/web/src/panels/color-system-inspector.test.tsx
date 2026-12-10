// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import type { ColorSystem } from "@ultrapaint/contracts/color-system";
import {
  type DesignSystem,
  emptyDesignSystem,
} from "@ultrapaint/contracts/design-system";
import {
  colorTemplate,
  withColorSystem,
} from "@ultrapaint/design-document/color-system";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startPrompt } from "../lib/start-thread.ts";
import { draftEdits, useDesignSystem } from "../state/design-system.ts";
import { fakeApi } from "../testing/fake-api.ts";
import {
  ColorSystemInspector,
  USAGE_PROMPT,
} from "./color-system-inspector.tsx";
import { TokenInspector } from "./token-inspector.tsx";

vi.mock(
  "../state/connection.ts",
  async () => (await import("../testing/fake-api.ts")).connectionModule
);
vi.mock("../lib/start-thread.ts", () => ({ startPrompt: vi.fn() }));

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

/** A neutral, a primary and one status, stepped from their seeds. */
const SEEDS: ColorSystem = {
  families: [
    { color: "#737373", kind: "neutral", name: "neutral" },
    { color: "#2563eb", kind: "primary", name: "primary" },
    {
      color: "#dc2626",
      kind: "status",
      name: "danger",
      usage: "Errors and what destroys data.",
    },
  ],
  layout: "steps",
  method: "seeds",
  template: "custom",
};

/** One colour made by hand. */
const HAND: DesignSystem = {
  ...emptyDesignSystem(),
  colors: [{ name: "Brand", tokens: [{ name: "color-brand", value: "#ff0" }] }],
};

const initialDesignSystem = useDesignSystem.getState();

let mounted: Root;
let container: HTMLElement;

const show = (ds: DesignSystem) => {
  container = document.createElement("div");
  document.body.append(container);
  mounted = createRoot(container);
  act(() => mounted.render(<ColorSystemInspector ds={ds} />));
};

const button = (name: string) =>
  [...container.querySelectorAll("button")].find(
    (b) => b.textContent?.trim() === name
  );

const click = (name: string) =>
  act(() => {
    const found = button(name);
    if (!found) {
      throw new Error(`no button ${name}`);
    }
    found.click();
  });

/** Opens a family's row, as a click on its name does. */
const openFamily = (name: string) =>
  act(() =>
    [...container.querySelectorAll("button[aria-expanded]")]
      .find((b) => b.textContent?.startsWith(name))
      ?.dispatchEvent(new MouseEvent("click", { bubbles: true }))
  );

const field = (label: string) =>
  container.querySelector<HTMLInputElement | HTMLTextAreaElement>(
    `[aria-label="${label}"]`
  );

/** Types into a field, then leaves it, as a person does. */
const typeAndLeave = (label: string, text: string) =>
  act(() => {
    const el = field(label);
    if (!el) {
      throw new Error(`no field ${label}`);
    }
    const proto = Object.getPrototypeOf(el) as object;
    Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(el, text);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
  });

/** The ops of the last edit sent, once it has been. */
const sentOps = async () => {
  await act(() => fakeApi.requested("designSystem.edit"));
  const sent = fakeApi.calls.findLast((c) => c.method === "designSystem.edit");
  return (sent?.input as { ops: unknown } | undefined)?.ops;
};

const load = async (ds: DesignSystem) => {
  fakeApi.respond("designSystem.get", () => ({
    designSystem: ds,
    document: null,
  }));
  fakeApi.respond("designSystem.edit", () => ({ changes: [], files: [] }));
  await useDesignSystem.getState().load();
};

beforeEach(() => {
  fakeApi.reset();
  vi.mocked(startPrompt).mockClear();
});

afterEach(() => {
  act(() => mounted.unmount());
  container.remove();
  draftEdits(null);
  useDesignSystem.setState(initialDesignSystem, true);
});

describe("the colour system, before there is one", () => {
  it("makes the colours from the template chosen, the hand-made ones said to stay", async () => {
    await load(HAND);
    show(HAND);
    expect(container.textContent).toContain("Tokens you made by hand stay.");
    click("Make the colours");
    const chosen = colorTemplate("epicparty");
    expect(await sentOps()).toEqual([
      {
        op: "setColorSystem",
        system: chosen.system,
        ...(chosen.tokenPreset ? { tokenPreset: chosen.tokenPreset } : {}),
      },
    ]);
  });
});

describe("the colour system's choices", () => {
  it("asks for the scale from seeds, and for a background and a contrast from one", async () => {
    const ds = { ...emptyDesignSystem(), colorSystem: SEEDS };
    await load(ds);
    show(ds);
    expect(button("Mixed")).toBeDefined();
    expect(field("Background")).toBeNull();
    click("Background");
    expect(await sentOps()).toEqual([
      {
        op: "setColorSystem",
        system: {
          ...SEEDS,
          background: "#ffffff",
          contrast: 30,
          method: "background",
        },
      },
    ]);
  });

  it("hides the neutral's colour when the page's background makes it", async () => {
    const system: ColorSystem = {
      ...SEEDS,
      background: "#101010",
      contrast: 40,
      method: "background",
    };
    const ds = { ...emptyDesignSystem(), colorSystem: system };
    await load(ds);
    show(ds);
    expect(field("Background")?.value).toBe("#101010");
    expect(button("Mixed")).toBeUndefined();
    openFamily("neutral");
    expect(field("neutral's colour")).toBeNull();
    openFamily("primary");
    expect(field("primary's colour")?.value).toBe("#2563eb");
    // A dark colour of its own is a seed's alone.
    expect(field("primary's colour in dark")).toBeNull();
  });

  it("names a family's kind only where its name does not say it", async () => {
    const ds = { ...emptyDesignSystem(), colorSystem: SEEDS };
    await load(ds);
    show(ds);
    const row = (name: string) =>
      [...container.querySelectorAll("button[aria-expanded]")].find((b) =>
        b.textContent?.startsWith(name)
      )?.textContent;
    expect(row("neutral")).toBe("neutral");
    expect(row("danger")).toBe("dangerStatus");
  });
});

describe("a family of the colour system", () => {
  it("keeps its usage written, and forgets it emptied", async () => {
    const ds = { ...emptyDesignSystem(), colorSystem: SEEDS };
    await load(ds);
    show(ds);
    openFamily("danger");
    expect(field("When to use danger")?.value).toBe(
      "Errors and what destroys data."
    );
    typeAndLeave("When to use danger", "  ");
    const [danger] = SEEDS.families.slice(2);
    expect(await sentOps()).toEqual([
      {
        op: "setColorSystem",
        system: {
          ...SEEDS,
          families: [
            ...SEEDS.families.slice(0, 2),
            { color: danger?.color, kind: "status", name: "danger" },
          ],
        },
      },
    ]);
  });

  it("removes a status, never the neutral or the primary", async () => {
    const ds = { ...emptyDesignSystem(), colorSystem: SEEDS };
    await load(ds);
    show(ds);
    openFamily("neutral");
    openFamily("primary");
    expect(button("Remove neutral")).toBeUndefined();
    expect(button("Remove primary")).toBeUndefined();
    openFamily("danger");
    click("Remove danger");
    expect(await sentOps()).toEqual([
      {
        op: "setColorSystem",
        system: { ...SEEDS, families: SEEDS.families.slice(0, 2) },
      },
    ]);
  });

  it("drafts the usage for an agent in a new chat, never sending it", async () => {
    const ds = { ...emptyDesignSystem(), colorSystem: SEEDS };
    await load(ds);
    show(ds);
    click("Write the usage with an agent");
    expect(startPrompt).toHaveBeenCalledWith(USAGE_PROMPT);
  });
});

describe("a token the colour system made", () => {
  it("says a value set by hand is lost when the colours are made again", async () => {
    const ds = withColorSystem(HAND, SEEDS) as DesignSystem;
    await load(ds);
    const says = (name: string) => {
      container = document.createElement("div");
      mounted = createRoot(container);
      act(() => mounted.render(<TokenInspector ds={ds} name={name} />));
      const text = container.textContent ?? "";
      act(() => mounted.unmount());
      return text.includes("The colour system made it");
    };
    expect(says("color-primary-700")).toBe(true);
    expect(says("color-brand")).toBe(false);
  });

  it("draws a role that points at a step as the step's colour", async () => {
    const ds: DesignSystem = {
      ...emptyDesignSystem(),
      colors: [
        {
          name: "Blue",
          tokens: [
            { name: "color-blue-600", value: "#2563eb" },
            { name: "color-primary", value: "var(--color-blue-600)" },
          ],
        },
      ],
    };
    await load(ds);
    container = document.createElement("div");
    mounted = createRoot(container);
    act(() => mounted.render(<TokenInspector ds={ds} name="color-primary" />));
    expect(field("color-primary in light")?.value).toBe("#2563eb");
  });
});
