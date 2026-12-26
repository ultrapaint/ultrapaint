// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import { emptyDesignSystem } from "@ultrapaint/contracts/design-system";
import type { DesignNode } from "@ultrapaint/contracts/document";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useDesignSystem } from "../state/design-system.ts";
import { useEditor } from "../state/editor.ts";
import { loadImagesAtOnce } from "../testing/loaded-image.ts";
import { useDrag } from "./drag.ts";
import { DragChip, drawDragPicture } from "./library-drag.tsx";

const { drawSpecimen } = vi.hoisted(() => ({
  drawSpecimen: vi.fn<(..._: unknown[]) => Promise<string | null>>(),
}));

vi.mock("./specimens.ts", () => ({ drawSpecimen }));

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const initialEditor = useEditor.getState();
const initialDrag = useDrag.getState();
const initialDesignSystem = useDesignSystem.getState();
const node: DesignNode = { children: [], id: "box", type: "row" };

let root: Root;

/** The canvas's pages in this theme, or in none of its own. */
const canvasIn = (theme?: string) =>
  useEditor.setState({
    canvas: "main",
    layout: {
      frames: {},
      version: 1,
      ...(theme !== undefined && { defaults: { theme } }),
    },
  });

beforeEach(() => {
  drawSpecimen.mockReset();
  drawSpecimen.mockResolvedValue("data:image/png;base64,AA==");
  loadImagesAtOnce();
  useDesignSystem.setState({
    designSystem: { ...emptyDesignSystem(), themes: ["dark", "light"] },
  });
  root = createRoot(document.createElement("div"));
});

afterEach(() => {
  act(() => root.unmount());
  useEditor.setState(initialEditor, true);
  useDrag.setState(initialDrag, true);
  useDesignSystem.setState(initialDesignSystem, true);
  vi.unstubAllGlobals();
});

describe("a drag from the Library (ADR 0016)", () => {
  it("draws a component again once the canvas is in another theme", async () => {
    const drag = () => drawDragPicture(() => node, "Button");
    canvasIn();
    await drag();
    await drag();
    expect(drawSpecimen).toHaveBeenCalledTimes(1);
    canvasIn("light");
    await drag();
    expect(drawSpecimen).toHaveBeenCalledTimes(2);
  });

  it("draws a text that names no colour in the theme's, as its paper is", async () => {
    canvasIn("dark");
    await drawDragPicture(() => node, "Spinner");
    expect(drawSpecimen).toHaveBeenCalledWith(
      node,
      expect.anything(),
      expect.objectContaining({ color: "$color-foreground" })
    );
  });

  it.each([
    { canvas: undefined, paper: "bg-specimen-dark" },
    { canvas: "light", paper: "bg-specimen" },
  ])(
    "lays its picture on $paper on a canvas in $canvas, the design's default being dark",
    ({ canvas, paper }) => {
      canvasIn(canvas);
      useDrag.setState({
        dragged: { kind: "new", name: "Button" },
        picture: { height: 40, src: "data:image/png;base64,AA==", width: 80 },
      });
      act(() => root.render(<DragChip />));
      act(() => {
        document.dispatchEvent(new MouseEvent("dragover", { clientX: 5 }));
      });
      const picture = document.querySelector("[data-drag-chip] img");
      expect(picture?.parentElement?.classList).toContain(paper);
    }
  );
});
