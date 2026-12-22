// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import {
  type DesignSystem,
  emptyDesignSystem,
} from "@ultrapaint/contracts/design-system";
import { settled } from "@ultrapaint/system-components/testing/controls";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { draftEdits, useDesignSystem } from "../state/design-system.ts";
import { fakeApi } from "../testing/fake-api.ts";
import { TokenInspector } from "./token-inspector.tsx";

vi.mock(
  "../state/connection.ts",
  async () => (await import("../testing/fake-api.ts")).connectionModule
);

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const initialDesignSystem = useDesignSystem.getState();

const P3_RE = /^color\(display-p3 /;

/** Greener than sRGB shows. */
const WIDE = "color(display-p3 0.2 0.9 0.3)";

const SYSTEM: DesignSystem = {
  ...emptyDesignSystem(),
  colors: [
    {
      name: "Brand",
      tokens: [
        { name: "color-lime", value: WIDE },
        { name: "color-link", value: "var(--color-lime)" },
      ],
    },
  ],
};

let root: Root;
let host: HTMLElement;

/** The inspector as a board has it: over the design system as it is drawn. */
const Inspector = ({ name }: { name: string }) => {
  const ds = useDesignSystem((s) => s.designSystem);
  return ds ? <TokenInspector ds={ds} name={name} /> : null;
};

beforeEach(async () => {
  vi.useFakeTimers();
  fakeApi.respond("designSystem.get", () => ({
    designSystem: SYSTEM,
    document: null,
  }));
  fakeApi.respond("designSystem.edit", () => ({ changes: [], files: [] }));
  await useDesignSystem.getState().load();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  act(() => root.unmount());
  await settled();
  host.remove();
  draftEdits(null);
  useDesignSystem.setState(initialDesignSystem, true);
  fakeApi.reset();
  vi.useRealTimers();
});

const swatchOf = (name: string) => {
  const swatch = host.querySelector<HTMLElement>(
    `[aria-label="Pick ${name} in light"]`
  );
  if (!swatch) {
    throw new Error(`no swatch for ${name}`);
  }
  return swatch;
};

const openPicker = async (name: string) => {
  act(() => root.render(<Inspector name={name} />));
  act(() => swatchOf(name).click());
  await settled();
};

const hueKey = async (type: "keydown" | "keyup", key: string) => {
  act(() => {
    document
      .querySelector(
        '[data-slot=popover-content] [role=slider][aria-label="Hue"]'
      )
      ?.dispatchEvent(
        new KeyboardEvent(type, { bubbles: true, cancelable: true, key })
      );
  });
  await settled();
};

const edits = () =>
  fakeApi.calls
    .filter(({ method }) => method === "designSystem.edit")
    .map(({ input }) => (input as { ops: unknown[] }).ops);

const valueDrawn = (name: string) =>
  useDesignSystem
    .getState()
    .designSystem?.colors[0]?.tokens.find((t) => t.name === name)?.value;

it.each(["color-lime", "color-link"])(
  "leaves %s as it is written when its picker is opened and closed",
  async (name) => {
    await openPicker(name);
    act(() => swatchOf(name).click());
    await settled();
    expect(edits()).toEqual([]);
    expect(useDesignSystem.getState().designSystem).toEqual(SYSTEM);
  }
);

it("draws a colour picked as the key is held, and writes it once in the token's own notation", async () => {
  await openPicker("color-lime");
  await hueKey("keydown", "ArrowRight");
  await hueKey("keydown", "ArrowRight");
  expect(valueDrawn("color-lime")).toMatch(P3_RE);
  expect(valueDrawn("color-lime")).not.toBe(WIDE);
  expect(edits()).toEqual([]);
  const picked = valueDrawn("color-lime");
  await hueKey("keyup", "ArrowRight");
  expect(edits()).toEqual([
    [expect.objectContaining({ name: "color-lime", value: picked })],
  ]);
});

it("gives a token that pointed at another a colour of its own once one is picked", async () => {
  await openPicker("color-link");
  await hueKey("keydown", "ArrowRight");
  await hueKey("keyup", "ArrowRight");
  expect(edits()).toEqual([
    [
      expect.objectContaining({
        name: "color-link",
        value: expect.stringMatching(P3_RE),
      }),
    ],
  ]);
});
