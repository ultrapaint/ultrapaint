// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import type { DesignNode } from "@ultrapaint/contracts/document";
import type { FrameLayout, Page } from "@ultrapaint/contracts/pages";
import type { HistoryPoint } from "@ultrapaint/contracts/snapshots";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useEditor } from "../state/editor.ts";
import { useProject } from "../state/project.ts";
import { fakeApi } from "../testing/fake-api.ts";
import { PointPreview } from "./point-preview.tsx";

vi.mock(
  "../state/connection.ts",
  async () => (await import("../testing/fake-api.ts")).connectionModule
);

/** The theme each side was asked for in, by its root's id. */
const asked = vi.hoisted(() => [] as [root: string, theme?: string][]);
vi.mock("../canvas/specimens.ts", () => ({
  drawSpecimen: (root: DesignNode, _: unknown, options: { theme?: string }) => {
    asked.push([root.id, options.theme]);
    return Promise.resolve(null);
  },
}));

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const HOME: Page = {
  canvas: "main",
  file: "designs/home.page.json",
  id: "home.page.json",
  name: "Home",
  path: "home.page.json",
};

const rootOf = (id: string) =>
  ({ children: [], id, type: "page" }) as DesignNode;

const initialEditor = useEditor.getState();
const initialProject = useProject.getState();
let mounted: Root;

beforeEach(() => {
  fakeApi.reset();
  asked.length = 0;
  fakeApi.respond("history.compare", () => [
    { after: rootOf("after"), before: rootOf("before"), file: HOME.file },
  ]);
  useProject.setState({ pages: [HOME] });
  mounted = createRoot(document.createElement("div"));
});

afterEach(() => {
  act(() => mounted.unmount());
  useEditor.setState(initialEditor, true);
  useProject.setState(initialProject, true);
});

/** The point `id` opened, with the page set to `theme`, or to none. The pictures are kept by point. */
const open = (id: string, theme?: string) => {
  const frame: FrameLayout = {
    height: 900,
    preset: "desktop",
    width: 1440,
    x: 0,
    y: 0,
    ...(theme !== undefined && { theme }),
  };
  useEditor.setState({ frames: { [HOME.id]: frame } });
  const point = { files: [HOME.file], id } as unknown as HistoryPoint;
  return act(async () =>
    mounted.render(
      <PointPreview key={theme} meta="" onRestore={vi.fn()} point={point} />
    )
  );
};

describe("a point of the history", () => {
  it("draws a page in the theme it is set to, as its frame is (ADR 0011)", async () => {
    await open("set", "light");
    expect(asked).toEqual([
      ["before", "light"],
      ["after", "light"],
    ]);
  });

  it("draws the page again once it is set to another theme, and not before", async () => {
    await open("changed", "light");
    await open("changed");
    await open("changed", "light");
    expect(asked.map(([, theme]) => theme)).toEqual([
      "light",
      "light",
      undefined,
      undefined,
    ]);
  });
});
