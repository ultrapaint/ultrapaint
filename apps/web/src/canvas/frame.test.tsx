// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useCanvasPicks } from "../state/canvas-picks.ts";
import { useContextMenu } from "../state/context-menu.ts";
import { useDocuments } from "../state/documents.ts";
import { useEditor } from "../state/editor.ts";
import { useProject } from "../state/project.ts";
import { fakeApi } from "../testing/fake-api.ts";
import { pageDoc } from "../testing/page-docs.ts";
import { useSkeletons } from "./agent-work.tsx";
import { frameOf } from "./editor-frame.ts";
import { FrameChrome, ResizeHandles, useWatchedRects } from "./frame.tsx";

vi.mock(
  "../state/connection.ts",
  async () => (await import("../testing/fake-api.ts")).connectionModule
);

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

/** The turn is over: a handle with nothing left of it is forgotten. */
const turnOver = () => Promise.resolve();

/** What a frame with a selection in it tells its handle, drawn and taken away again. */
const drawnAndGone = async (id: string, Told: () => null) => {
  const handle = frameOf(id);
  const root = createRoot(document.createElement("div"));
  act(() => root.render(<Told />));
  await turnOver();
  const held = frameOf(id) === handle;
  act(() => root.unmount());
  await turnOver();
  return { forgotten: frameOf(id) !== handle, held };
};

describe("a frame taken off the canvas", () => {
  it("leaves no node watched on its handle, which is forgotten", async () => {
    const Watching = () => {
      useWatchedRects("watched", ["selected", null, "hovered"]);
      return null;
    };
    expect(await drawnAndGone("watched", Watching)).toEqual({
      forgotten: true,
      held: true,
    });
  });

  it("leaves no skeleton on its handle, which is forgotten", async () => {
    const Working = () => {
      useSkeletons("working", ["title"]);
      return null;
    };
    expect(await drawnAndGone("working", Working)).toEqual({
      forgotten: true,
      held: true,
    });
  });
});

describe("a page's name over its frame", () => {
  const HOME = "home.page.json";
  const { root } = pageDoc(HOME);
  const box = { height: 900, width: 1440, x: 0, y: 0 };
  const host = document.createElement("div");
  const onDragStart = vi.fn();
  let mounted: Root;
  // What the tests change, put back after each.
  const initial = {
    documents: useDocuments.getState(),
    editor: useEditor.getState(),
    menu: useContextMenu.getState(),
    picks: useCanvasPicks.getState(),
    project: useProject.getState(),
  };

  beforeEach(() => {
    fakeApi.reset();
    useProject.setState({
      canvases: [{ home: "/", id: "main", name: "Main" }],
      pages: [
        {
          canvas: "main",
          file: `designs/${HOME}`,
          id: HOME,
          name: "Home",
          path: HOME,
        },
      ],
    });
    useDocuments.setState({ docs: { [HOME]: pageDoc(HOME) } });
    useEditor.setState({
      also: [],
      canvas: "main",
      frames: { [HOME]: { ...box, preset: "desktop" } },
      hover: null,
      mode: "select",
      selection: null,
      spacePan: false,
    });
    document.body.append(host);
    mounted = createRoot(host);
    act(() =>
      mounted.render(
        <div data-frame={HOME}>
          <FrameChrome
            frame={box}
            frameId={HOME}
            holdsSelection={false}
            isNode={false}
            name="Home"
            onDragStart={onDragStart}
            root={root}
          />
        </div>
      )
    );
  });

  afterEach(() => {
    act(() => mounted.render(null));
    host.remove();
    onDragStart.mockReset();
    useCanvasPicks.setState(initial.picks, true);
    useContextMenu.setState(initial.menu, true);
    useDocuments.setState(initial.documents, true);
    useEditor.setState(initial.editor, true);
    useProject.setState(initial.project, true);
  });

  const name = () => {
    const found = host.querySelector<HTMLButtonElement>("button");
    if (!found) {
      throw new Error("no name over the page");
    }
    return found;
  };

  /**
   * The frame's outline, drawn while the page is selected: the layer over the whole frame (its
   * width, `calc` of `var(--inv)`, is more than happy-dom keeps of an inline `outline`).
   */
  const outlined = () =>
    host.querySelector("[data-frame] > .pointer-events-none.inset-0") !== null;

  /** The pointer moved onto the name, as the browser sends it. */
  const hover = () =>
    act(() => {
      name().dispatchEvent(
        new PointerEvent("pointerover", { bubbles: true, pointerId: 1 })
      );
    });

  it("hovered, keeps its colour and its arrow, and outlines nothing", () => {
    hover();
    // A button takes the pointer from styles.css unless it says otherwise.
    expect({
      arrow: name().className.includes("cursor-default"),
      muted: name().className.includes("text-muted-foreground"),
      outlined: outlined(),
    }).toEqual({ arrow: true, muted: true, outlined: false });
  });

  it("clicked, selects the page, and stays lit and outlined while it is", () => {
    act(() => name().click());
    hover();
    expect({
      lit: name().className.includes("text-selection"),
      outlined: outlined(),
      selected: useEditor.getState().selection?.frame,
    }).toEqual({ lit: true, outlined: true, selected: HOME });
  });

  it("picked with others, is lit and outlined, hovered or not", () => {
    act(() => useCanvasPicks.setState({ ids: [HOME, "about.page.json"] }));
    hover();
    expect({
      lit: name().className.includes("text-selection"),
      outlined: outlined(),
    }).toEqual({ lit: true, outlined: true });
  });

  it("pressed, starts moving the page", () => {
    act(() => {
      name().dispatchEvent(
        new PointerEvent("pointerdown", { bubbles: true, button: 0 })
      );
    });
    expect(onDragStart).toHaveBeenCalledWith(expect.anything(), HOME, "move");
  });

  it("right-clicked, opens the page's menu", () => {
    act(() => {
      name().dispatchEvent(
        new MouseEvent("contextmenu", { bubbles: true, cancelable: true })
      );
    });
    expect(useContextMenu.getState().request?.target).toEqual({
      kind: "page",
      pageId: HOME,
    });
  });

  it("its ⋯ opens the same menu, the page selected", () => {
    const more = host.querySelector<HTMLButtonElement>(
      'button[aria-label="Actions for Home"]'
    );
    act(() => more?.click());
    expect({
      selected: useEditor.getState().selection,
      target: useContextMenu.getState().request?.target,
    }).toEqual({
      selected: { frame: HOME, nodeId: root?.id },
      target: { kind: "page", pageId: HOME },
    });
  });

  // As the browser tells it while the canvas has the pointer: two presses, and no double click.
  const pressTwice = (on: HTMLElement) => {
    for (const _ of [1, 2]) {
      on.dispatchEvent(
        new PointerEvent("pointerdown", { bubbles: true, button: 0 })
      );
    }
  };

  it("double-clicked, is typed over in place, and Escape leaves it", () => {
    const field = () => host.querySelector<HTMLInputElement>("input");
    act(() => {
      pressTwice(name());
    });
    expect(field()?.value).toBe("Home");
    act(() => {
      field()?.dispatchEvent(
        new KeyboardEvent("keydown", { bubbles: true, key: "Escape" })
      );
    });
    expect({ field: field(), name: name().textContent }).toEqual({
      field: null,
      name: "Home",
    });
  });

  it("of a page in a state is not typed over: it follows its page's", () => {
    act(() =>
      useProject.setState((s) => ({
        pages: s.pages.map((p) => ({ ...p, state: "empty" })),
      }))
    );
    act(() => {
      pressTwice(name());
    });
    expect(host.querySelector("input")).toBeNull();
  });

  it("a corner's handle, right-clicked, selects the page and opens its menu", () => {
    act(() =>
      mounted.render(
        <div data-frame={HOME}>
          <ResizeHandles
            frameId={HOME}
            isNode={false}
            onDragStart={onDragStart}
            root={root}
          />
        </div>
      )
    );
    const corner = host.querySelector(".cursor-nwse-resize");
    act(() => {
      corner?.dispatchEvent(
        new MouseEvent("contextmenu", { bubbles: true, cancelable: true })
      );
    });
    expect({
      menu: useContextMenu.getState().request?.target,
      selected: useEditor.getState().selection?.frame,
    }).toEqual({ menu: { kind: "page", pageId: HOME }, selected: HOME });
  });
});
