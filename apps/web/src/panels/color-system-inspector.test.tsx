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
import { afterEach, describe, expect, it, vi } from "vitest";
import { startPrompt } from "../lib/start-thread.ts";
import { usePendingColors } from "../state/color-system-draft.ts";
import { draftEdits, useDesignSystem } from "../state/design-system.ts";
import { fakeApi } from "../testing/fake-api.ts";
import {
  COMPONENTS_PROMPT,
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

/** A family's row, as it reads closed or open. */
const familyRow = (name: string) =>
  [...container.querySelectorAll("button[aria-expanded]")].find((b) =>
    b.textContent?.startsWith(name)
  );

/** Opens a family's row, as a click on its name does. */
const openFamily = (name: string) =>
  act(() =>
    familyRow(name)?.dispatchEvent(new MouseEvent("click", { bubbles: true }))
  );

const field = (label: string) =>
  container.querySelector<HTMLInputElement | HTMLTextAreaElement>(
    `[aria-label="${label}"]`
  );

/** Types into a field, and leaves it unless `stay`, as a person does. */
const typeAndLeave = (label: string, text: string, stay = false) =>
  act(() => {
    const el = field(label);
    if (!el) {
      throw new Error(`no field ${label}`);
    }
    const proto = Object.getPrototypeOf(el) as object;
    Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(el, text);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    if (!stay) {
      el.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    }
  });

/** Whether any design system edit was sent. */
const sentAny = () =>
  fakeApi.calls.some((c) => c.method === "designSystem.edit");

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

afterEach(() => {
  act(() => mounted.unmount());
  container.remove();
  draftEdits(null);
  usePendingColors.setState({ pending: null });
  useDesignSystem.setState(initialDesignSystem, true);
  fakeApi.reset();
  vi.mocked(startPrompt).mockClear();
});

/** The design system with the seeds' colour system, loaded and its panel shown. */
const showSeeds = async () => {
  const ds = { ...emptyDesignSystem(), colorSystem: SEEDS };
  await load(ds);
  show(ds);
  return ds;
};

describe("the colour system, before there is one", () => {
  it("makes the colours from the template chosen, the hand-made ones said to stay", async () => {
    await load(HAND);
    show(HAND);
    expect(container.textContent).toContain("Tokens you made by hand stay.");
    click("Make the colours");
    const chosen = colorTemplate("epicparty");
    // The whole system is drawn on the boards, and nothing is written before Apply.
    expect(useDesignSystem.getState().designSystem?.colorSystem).toEqual(
      chosen.system
    );
    expect(sentAny()).toBe(false);
    act(() => mounted.render(<ColorSystemInspector ds={HAND} />));
    click("Apply");
    expect(await sentOps()).toEqual([
      {
        op: "setColorSystem",
        system: chosen.system,
        tokenPreset: chosen.tokenPreset ?? "simple",
      },
    ]);
  });
});

describe("the colour system's choices", () => {
  it("asks for the scale from seeds, and for no background", async () => {
    await showSeeds();
    expect(button("Mixed")).toBeDefined();
    expect(field("Background")).toBeNull();
  });

  it("starts a background from a white page and the usual contrast", async () => {
    await showSeeds();
    click("Background");
    click("Apply");
    expect(await sentOps()).toEqual([
      {
        op: "setColorSystem",
        system: {
          ...SEEDS,
          background: "#ffffff",
          contrast: 30,
          method: "background",
        },
        tokenPreset: "simple",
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

  it("draws a colour while it is typed, and makes nothing until it is left", async () => {
    await showSeeds();
    openFamily("primary");
    typeAndLeave("primary's colour", "#ff0000", true);
    const drawn = useDesignSystem.getState().designSystem?.colorSystem;
    expect(drawn?.families.at(1)?.color).toBe("#ff0000");
    expect(sentAny()).toBe(false);
  });

  it("keeps every choice drawn until Apply makes them all, one undo step", async () => {
    await showSeeds();
    expect(button("Apply")).toBeUndefined();
    click("Even");
    click("Roles");
    const drawn = useDesignSystem.getState().designSystem?.colorSystem;
    expect(drawn).toEqual({ ...SEEDS, layout: "roles", scale: "even" });
    expect(sentAny()).toBe(false);
    click("Apply");
    expect(await sentOps()).toEqual([
      {
        op: "setColorSystem",
        system: { ...SEEDS, layout: "roles", scale: "even" },
        tokenPreset: "simple",
      },
    ]);
    expect(
      fakeApi.calls.filter((c) => c.method === "designSystem.edit")
    ).toHaveLength(1);
    expect(button("Apply")).toBeUndefined();
  });

  it("draws the saved colours again once the choices are discarded", async () => {
    await showSeeds();
    click("Even");
    click("Discard");
    expect(useDesignSystem.getState().designSystem?.colorSystem).toEqual(SEEDS);
    expect(button("Apply")).toBeUndefined();
    expect(sentAny()).toBe(false);
  });

  it("keeps nothing to apply once a choice is back to the saved one", async () => {
    await showSeeds();
    click("Roles");
    click("Steps and roles");
    expect(button("Apply")).toBeUndefined();
  });

  it("says before Apply how many values set by hand it replaces", async () => {
    const made = withColorSystem(emptyDesignSystem(), SEEDS) as DesignSystem;
    const ds: DesignSystem = {
      ...made,
      colors: made.colors.map((g) => ({
        ...g,
        tokens: g.tokens.map((t) =>
          t.name === "color-primary" ? { ...t, value: "#ff00ff" } : t
        ),
      })),
    };
    await load(ds);
    show(ds);
    click("Even");
    expect(container.textContent).toContain(
      "Apply replaces 1 value you set by hand."
    );
  });
});

describe("the colour system's families", () => {
  it("lists the statuses under their label, and no label for kinds it has none of", async () => {
    await showSeeds();
    const labels = [...container.querySelectorAll("h4")].map(
      (h) => h.textContent
    );
    expect(labels).toEqual(["Statuses"]);
  });

  it("shows a family's usage on one line under its name while it is closed", async () => {
    await showSeeds();
    expect(familyRow("danger")?.textContent).toBe(
      "dangerErrors and what destroys data."
    );
    openFamily("danger");
    expect(familyRow("danger")?.textContent).toBe("danger");
  });

  it("says a usage all the accents share once, under their label", async () => {
    const accent = (name: string) => ({
      color: "#0ea5e9",
      kind: "accent" as const,
      name,
      usage: "Tags and charts.",
    });
    const ds = {
      ...emptyDesignSystem(),
      colorSystem: {
        ...SEEDS,
        families: [...SEEDS.families, accent("blue"), accent("teal")],
      },
    };
    await load(ds);
    show(ds);
    expect(container.textContent?.split("Tags and charts.").length).toBe(2);
    expect(familyRow("blue")?.textContent).toBe("blue");
  });
});

describe("a family of the colour system", () => {
  it("forgets its usage emptied", async () => {
    await showSeeds();
    openFamily("danger");
    typeAndLeave("When to use danger", "  ");
    click("Apply");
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
        tokenPreset: "simple",
      },
    ]);
  });

  it("stays open once renamed", async () => {
    const ds = await showSeeds();
    openFamily("danger");
    typeAndLeave("danger's name", "error");
    const [neutral, primary, danger] = SEEDS.families;
    const renamed = {
      ...ds,
      colorSystem: {
        ...SEEDS,
        families: [
          neutral,
          primary,
          { ...danger, name: "error" },
        ] as ColorSystem["families"],
      },
    };
    act(() => mounted.render(<ColorSystemInspector ds={renamed} />));
    expect(field("error's name")?.value).toBe("error");
  });

  it("takes its dark colour from the light one until it has its own", async () => {
    await showSeeds();
    openFamily("danger");
    const dark = field("danger's colour in dark");
    expect(dark?.value).toBe("");
    expect(dark?.placeholder).toBe("As light");
  });

  it("removes a status", async () => {
    await showSeeds();
    openFamily("danger");
    click("Remove family");
    click("Apply");
    expect(await sentOps()).toEqual([
      {
        op: "setColorSystem",
        system: { ...SEEDS, families: SEEDS.families.slice(0, 2) },
        tokenPreset: "simple",
      },
    ]);
  });

  it("never removes the neutral or the primary", async () => {
    await showSeeds();
    openFamily("neutral");
    expect(button("Remove family")).toBeUndefined();
    openFamily("primary");
    expect(button("Remove family")).toBeUndefined();
  });

  it("drafts the usage for an agent in a new chat, never sending it", async () => {
    await showSeeds();
    act(() =>
      container
        .querySelector<HTMLButtonElement>(
          '[aria-label="Write the usage with an agent"]'
        )
        ?.click()
    );
    expect(startPrompt).toHaveBeenCalledWith(USAGE_PROMPT);
  });

  it("drafts the components' update for an agent in a new chat, never sending it", async () => {
    await showSeeds();
    act(() =>
      [...container.querySelectorAll("button")]
        .find((b) => b.textContent?.trim() === "Update components")
        ?.click()
    );
    expect(startPrompt).toHaveBeenCalledWith(COMPONENTS_PROMPT);
    expect(fakeApi.calls.some((c) => c.method.startsWith("threads."))).toBe(
      false
    );
  });
});

describe("a token the colour system made", () => {
  it("says a value set by hand is lost when the colours are made again", async () => {
    const ds = withColorSystem(HAND, SEEDS) as DesignSystem;
    await load(ds);
    container = document.createElement("div");
    mounted = createRoot(container);
    const says = (name: string) => {
      act(() => mounted.render(<TokenInspector ds={ds} name={name} />));
      return (container.textContent ?? "").includes(
        "The colour system made it"
      );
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
    const swatch = container.querySelector<HTMLElement>(
      '[aria-label="Pick color-primary in light"]'
    );
    expect(swatch?.style.background).toBe("#2563eb");
  });
});
