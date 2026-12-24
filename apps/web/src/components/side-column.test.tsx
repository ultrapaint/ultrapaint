// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import {
  pressKey,
  settled,
} from "@ultrapaint/system-components/testing/controls";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { usePanels } from "../state/panels.ts";
import { useProject } from "../state/project.ts";
import { type Bounds, SideColumn, usePanelWidth } from "./side-column.tsx";
import { Resizable, ResizableHandle, ResizablePanel } from "./ui/resizable.tsx";

vi.mock(
  "../state/connection.ts",
  async () => (await import("../testing/fake-api.ts")).connectionModule
);

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const BOUNDS: Bounds = { defaultWidth: 300, max: 400, min: 200 };
const REPO = "/work/shop";
const SAVED = `ultrapaint:panel-width:left:${REPO}`;

const initialProject = useProject.getState();

/** How wide the window is. */
let space: number;
let mounted: Root;
let container: HTMLElement;

const Left = () => {
  const [width, setWidth] = usePanelWidth("left", BOUNDS);
  return (
    <SideColumn
      bounds={BOUNDS}
      fixed={48}
      onWidthChange={setWidth}
      side="left"
      width={width}
    >
      Layers
    </SideColumn>
  );
};

/** Draws the panel as a page opened now would, on what the browser keeps. */
const open = async () => {
  mounted = createRoot(container);
  act(() => mounted.render(<Left />));
  await settled();
};

const handle = () => container.querySelector("[role=separator]") as HTMLElement;

beforeEach(async () => {
  vi.useFakeTimers();
  localStorage.clear();
  space = 1000;
  // happy-dom lays nothing out: the panel and what is beside it share the space, and the handle is
  // where they meet.
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(() =>
    Math.round(space)
  );
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
    function rect(this: HTMLElement) {
      if (this.role === "separator") {
        return new DOMRect(344, 0, 8, 700);
      }
      const whole = this.dataset.slot === "resizable";
      return new DOMRect(0, 0, whole ? space : space / 2, 700);
    }
  );
  useProject.setState({
    info: {
      configured: true,
      repoPath: REPO,
      storage: { mode: "managed" },
    },
  });
  usePanels.getState().setHidden({ left: false, right: false });
  container = document.createElement("div");
  document.body.append(container);
  await open();
});

afterEach(() => {
  act(() => mounted.unmount());
  container.remove();
  usePanels.getState().setHidden({ left: false, right: false });
  localStorage.clear();
  useProject.setState(initialProject, true);
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("a side panel sized from its handle with the keyboard", () => {
  it("keeps the width an arrow gives it for the next time", async () => {
    handle().focus();
    await pressKey("ArrowRight");
    expect(localStorage.getItem(SAVED)).toBe("310");

    act(() => mounted.unmount());
    await open();
    expect(handle().getAttribute("aria-valuetext")).toBe("358 pixels");
  });

  it("is wider by a larger step with Shift", async () => {
    handle().focus();
    act(() => {
      handle().dispatchEvent(
        new KeyboardEvent("keydown", {
          bubbles: true,
          cancelable: true,
          key: "ArrowRight",
          shiftKey: true,
        })
      );
    });
    await settled();
    expect(localStorage.getItem(SAVED)).toBe("340");
  });

  it("goes no wider than it may", async () => {
    handle().focus();
    await pressKey("End");
    expect(localStorage.getItem(SAVED)).toBe("400");
    await pressKey("ArrowRight");
    expect(localStorage.getItem(SAVED)).toBe("400");
  });

  it("is put away with Enter, and comes back as wide as it was", async () => {
    handle().focus();
    await pressKey("ArrowLeft");
    await pressKey("Enter");
    expect(usePanels.getState().left).toBe(true);
    expect(handle().getAttribute("aria-valuetext")).toBe("Hidden");
    expect(document.activeElement).toBe(handle());

    await pressKey("Enter");
    expect(usePanels.getState().left).toBe(false);
    expect(handle().getAttribute("aria-valuetext")).toBe("338 pixels");
    expect(localStorage.getItem(SAVED)).toBe("290");
  });

  it("keeps the keys it takes from the window's, and leaves it the others", async () => {
    const told: string[] = [];
    const listen = (e: KeyboardEvent) => told.push(e.key);
    window.addEventListener("keydown", listen);
    handle().focus();
    await pressKey("ArrowLeft");
    await pressKey("Home");
    await pressKey("Enter");
    await pressKey("ArrowDown");
    await pressKey("v");
    window.removeEventListener("keydown", listen);
    expect(told).toEqual(["ArrowDown", "v"]);
  });

  it("comes back in a window whose width is no whole number of pixels, as a zoomed one's", async () => {
    act(() => mounted.unmount());
    space = 1730.37;
    await open();
    handle().focus();
    await pressKey("Enter");
    expect(usePanels.getState().left).toBe(true);
    await pressKey("Enter");
    expect(usePanels.getState().left).toBe(false);
  });
});

describe("a side panel sized in pixels", () => {
  it("never asks for the page's own font size", async () => {
    // Asked for while the page is being changed, it has every frame's styles worked out at once.
    const styles = vi.spyOn(window, "getComputedStyle");
    handle().focus();
    await pressKey("ArrowRight");
    act(() => mounted.unmount());
    await open();
    expect(
      styles.mock.calls.filter(([el]) => el === document.documentElement)
    ).toHaveLength(0);
  });
});

describe("a panel sized in rem", () => {
  afterEach(() => {
    document.documentElement.style.fontSize = "";
  });

  it("goes no narrower than its least width at the font size the page has now", async () => {
    act(() =>
      mounted.render(
        <Resizable>
          <ResizablePanel defaultSize={50} minSize="10rem" />
          <ResizableHandle aria-label="Width" />
          <ResizablePanel />
        </Resizable>
      )
    );
    await settled();
    const least = () => Number(handle().getAttribute("aria-valuenow"));
    handle().focus();
    await pressKey("Home");
    expect(least()).toBe(16);
    act(() => handle().blur());

    document.documentElement.style.fontSize = "20px";
    handle().focus();
    await pressKey("Home");
    expect(least()).toBe(20);
  });
});

describe("a side panel sized from its handle with the pointer", () => {
  const point = (type: string, clientX: number) =>
    act(() => {
      (type === "pointerdown" ? handle() : document).dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          buttons: type === "pointerup" ? 0 : 1,
          cancelable: true,
          clientX,
          clientY: 300,
          isPrimary: true,
          pointerId: 1,
        })
      );
    });

  it("is as wide as it is dragged", async () => {
    point("pointerdown", 348);
    point("pointermove", 378);
    point("pointerup", 378);
    await settled();
    expect(localStorage.getItem(SAVED)).toBe("330");
  });

  it("is put away dragged past half its least width, and comes back as wide as it was", async () => {
    point("pointerdown", 348);
    point("pointermove", 200);
    point("pointermove", 20);
    point("pointerup", 20);
    await settled();
    expect(usePanels.getState().left).toBe(true);
    handle().focus();
    await pressKey("Enter");
    expect(usePanels.getState().left).toBe(false);
    expect(localStorage.getItem(SAVED)).toBe("300");
  });

  it("has its first width again on a double click", async () => {
    handle().focus();
    await pressKey("End");
    act(() => {
      handle().dispatchEvent(
        new MouseEvent("dblclick", { bubbles: true, cancelable: true })
      );
    });
    await settled();
    expect(localStorage.getItem(SAVED)).toBe("300");
    expect(usePanels.getState().left).toBe(false);
  });
});
