// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import type { SystemComponentFile } from "@ultrapaint/contracts/components";
import {
  type DesignSystem,
  emptyDesignSystem,
} from "@ultrapaint/contracts/design-system";
import { defaultLookOf } from "@ultrapaint/system-components/defaults";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openBoard, useBoard } from "../state/board.ts";
import { useComponents } from "../state/components.ts";
import { useDesignSystem } from "../state/design-system.ts";
import { fakeApi } from "../testing/fake-api.ts";
import { LookInspector, variableLabel } from "./look-inspector.tsx";

vi.mock(
  "../state/connection.ts",
  async () => (await import("../testing/fake-api.ts")).connectionModule
);

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

/** A few roles, as the colour system makes them. */
const ds: DesignSystem = {
  ...emptyDesignSystem(),
  colors: [
    {
      name: "Roles",
      tokens: [
        { name: "color-primary", value: "#2563eb" },
        { name: "color-primary-foreground", value: "#ffffff" },
        { name: "color-accent", value: "var(--color-warning)" },
        { name: "color-warning", value: "#f59e0b" },
      ],
    },
  ],
};

/** The primary's colour and the warning's, as a swatch's style may write them. */
const PRIMARY = /#2563eb|rgb\(37, 99, 235\)/;
const WARNING = /#f59e0b|rgb\(245, 158, 11\)/;

/** The project's Button, its look taken over, its text pointed at the accent. */
const button = (): SystemComponentFile => {
  const look = defaultLookOf("Button");
  if (!look) {
    throw new Error("no Button");
  }
  return {
    ...look,
    colors: { ...look.colors, "button-text": "color-accent" },
  };
};

const initialBoard = useBoard.getState();
const initialComponents = useComponents.getState();
const initialDesignSystem = useDesignSystem.getState();

let mounted: Root;
let container: HTMLElement;

beforeEach(async () => {
  fakeApi.reset();
  fakeApi.respond("designSystem.get", () => ({
    designSystem: ds,
    document: null,
  }));
  fakeApi.respond("components.change", () => undefined as never);
  await useDesignSystem.getState().load();
  useBoard.setState(initialBoard, true);
  openBoard({ item: "Button", view: "library" });
  useComponents.setState({ components: [button()] });
  container = document.createElement("div");
  document.body.append(container);
  mounted = createRoot(container);
  act(() => mounted.render(<LookInspector meta={undefined} name="Button" />));
});

afterEach(() => {
  act(() => mounted.unmount());
  container.remove();
  useBoard.setState(initialBoard, true);
  useComponents.setState(initialComponents, true);
  useDesignSystem.setState(initialDesignSystem, true);
});

const section = () =>
  [...container.querySelectorAll("section")].find(
    (s) => s.querySelector("h3")?.textContent === "Colours"
  );

/** Each row of the Colours section as its label and the token its field shows. */
const rows = () =>
  [
    ...(section()?.querySelectorAll<HTMLInputElement>(
      'input[role="combobox"]'
    ) ?? []),
  ].map((input) => [
    input.closest(".grid")?.firstElementChild?.textContent ?? "",
    input.value,
  ]);

const field = (value: string) => {
  const found = [
    ...(section()?.querySelectorAll<HTMLInputElement>(
      'input[role="combobox"]'
    ) ?? []),
  ].find((input) => input.value === value);
  if (!found) {
    throw new Error(`no field shows ${value}`);
  }
  return found;
};

const pick = (label: string) => {
  const found = [
    ...document.querySelectorAll<HTMLElement>('[role="option"]'),
  ].find((o) => o.textContent?.startsWith(label));
  if (!found) {
    throw new Error(`no option ${label}`);
  }
  act(() => found.click());
};

/** The changes sent to the server, in their order. */
const sent = () =>
  fakeApi.calls
    .filter((c) => c.method === "components.change")
    .map((c) => (c.input as { change: unknown }).change);

const chooseVariant = (value: string) => {
  const select = container.querySelector<HTMLSelectElement>(
    'select[aria-label="Variant"]'
  );
  act(() => {
    if (select) {
      select.value = value;
      select.dispatchEvent(new Event("change", { bubbles: true }));
    }
  });
};

describe("a system component's colour variables, in its look (ADR 0013)", () => {
  it("lists every variable of the component, whichever variant is picked, each showing the role it points at", () => {
    const all = [
      ["Fill", "primary"],
      ["Text", "accent"],
      ["Fill hover", "color-primary-hover"],
      ["Destructive fill", "color-destructive"],
      ["Destructive text", "color-destructive-foreground"],
    ];
    expect(rows().slice(0, 5)).toEqual(all);
    expect(rows().map(([label]) => label)).toContain("Outline border");
    chooseVariant("variant=outline");
    expect(rows().slice(0, 5)).toEqual(all);
  });

  it("points a variable at the token picked, for every part that reads it", () => {
    act(() => {
      field("primary").dispatchEvent(
        new MouseEvent("pointerdown", { bubbles: true, button: 0 })
      );
    });
    pick("warning");
    expect(sent()).toEqual([
      { op: "setColor", role: "color-warning", variable: "button-fill" },
    ]);
  });

  it("puts a variable pointed elsewhere back to its default's role", () => {
    const back = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Text: back to color-primary-foreground"]'
    );
    expect(back).not.toBeNull();
    act(() => back?.click());
    expect(sent()).toEqual([
      { op: "setColor", role: null, variable: "button-text" },
    ]);
  });
});

describe("a colour field of a system component's look (ADR 0013)", () => {
  const appearance = () =>
    [...container.querySelectorAll<HTMLInputElement>('input[role="combobox"]')]
      .filter((input) => !section()?.contains(input))
      .map((input) => ({
        swatch:
          input.parentElement?.querySelector<HTMLElement>("span[style]")?.style
            .background ?? "",
        value: input.value,
      }));

  it("offers the component's colour variables by their names, each swatch the colour its role ends at", () => {
    const shown = appearance();
    expect(shown.find((f) => f.value === "Fill")?.swatch).toMatch(PRIMARY);
    expect(shown.find((f) => f.value === "Text")?.swatch).toMatch(WARNING);
  });
});

describe("a colour variable's label", () => {
  it("leaves out the component's name", () => {
    expect(variableLabel("radio-group-border-checked", "RadioGroup")).toBe(
      "Border checked"
    );
    expect(variableLabel("otp-input-border", "OTPInput")).toBe("Border");
    expect(variableLabel("button-outline-fill-hover", "Button")).toBe(
      "Outline fill hover"
    );
  });
});
