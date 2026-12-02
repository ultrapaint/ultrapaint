// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { useDrag } from "./drag.ts";
import { DragOverlay } from "./drag-overlay.tsx";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let mounted: Root;

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  mounted = createRoot(host);
});

afterEach(() => {
  act(() => mounted.unmount());
  host.remove();
  useDrag.setState({ dragged: null, drop: null, picture: null });
});

describe("a Library drag over an instance with Alt held (ADR 0192)", () => {
  it("outlines the instance, labelled with the swap, and draws no insertion line", () => {
    useDrag.setState({
      dragged: { kind: "new", name: "Badge" },
      drop: {
        frame: "home.page.json",
        kind: "swap",
        nodeId: "save",
        rect: { height: 40, width: 100, x: 20, y: 30 },
      },
      picture: { height: 20, src: "data:image/png;base64,", width: 60 },
    });
    act(() => mounted.render(<DragOverlay />));
    const box = host.querySelector<HTMLElement>("[data-drop-box]");
    expect(box?.style).toMatchObject({
      height: "40px",
      left: "20px",
      top: "30px",
      width: "100px",
    });
    expect(box?.textContent).toBe("Swap for Badge");
    // The component is not drawn where it would land: it lands in the instance's place.
    expect(host.querySelector("[data-drag-picture]")).toBeNull();
  });
});
