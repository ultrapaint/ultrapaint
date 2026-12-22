// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import type { DocumentState } from "@ultrapaint/contracts/document";
import type { Page, SavedAnimation } from "@ultrapaint/contracts/pages";
import {
  pressKey,
  settled,
} from "@ultrapaint/system-components/testing/controls";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useSpacePan } from "../canvas/camera.ts";
import { useAnimations } from "../state/animations.ts";
import { useBoard } from "../state/board.ts";
import { useDocuments } from "../state/documents.ts";
import { useEditor } from "../state/editor.ts";
import { useProject } from "../state/project.ts";
import { select, selectMany } from "../state/selection.ts";
import { fakeApi } from "../testing/fake-api.ts";
import { StageTimeline } from "./timeline.tsx";

vi.mock(
  "../state/connection.ts",
  async () => (await import("../testing/fake-api.ts")).connectionModule
);

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const HOME = "main/home.page.json";
const ABOUT = "main/about.page.json";

/** As wide as its first second, so a pixel is a millisecond and the ruler has a mark each 100. */
const LANE = 1000;

/** The hero fades in for 300 ms, 120 ms after the page enters; Buy leads to About, a cut. */
const homeDoc = {
  doc: HOME,
  hash: `${HOME}@0`,
  root: {
    children: [
      {
        animation: {
          delay: 120,
          from: { opacity: 0 },
          transition: { duration: 300, type: "ease" },
        },
        id: "hero",
        role: "heading",
        text: "Hi",
        type: "text",
      },
      {
        id: "buy",
        link: "about.page.json",
        role: "paragraph",
        text: "Buy",
        type: "text",
      },
    ],
    id: "root",
    type: "page",
  },
} as unknown as DocumentState;

const aboutDoc = {
  doc: ABOUT,
  hash: `${ABOUT}@0`,
  root: { children: [], id: "root", type: "page" },
} as unknown as DocumentState;

/** Home's entrance (420 ms), Buy pressed 100 ms after it, About. */
const checkout: SavedAnimation = {
  id: "a_1",
  name: "Checkout",
  presses: [{ after: 100, node: "buy" }],
  start: "home.page.json",
};

let root: Root | null = null;
const initialBoard = useBoard.getState();
const initialEditor = useEditor.getState();
const initialDocuments = useDocuments.getState();
const initialProject = useProject.getState();
const initialClock = useAnimations.getState();

const open = (item: string) => {
  // Its pages' frames, which the Stage places and a selection can be made in.
  const frames = { [HOME]: { height: 900, width: 1440, x: 0, y: 0 } };
  useBoard.setState({ frames, open: { item, view: "stage" } });
  const container = document.createElement("div");
  document.body.append(container);
  const made = createRoot(container);
  root = made;
  act(() => made.render(<OnCanvas />));
};

/** The timeline as the canvas has it, Space held panning beside it. */
const OnCanvas = () => {
  useSpacePan();
  return <StageTimeline />;
};

/** A bar, its end or a press mark, by its name. */
const slider = (name: string) => {
  const found = document.querySelector<HTMLElement>(
    `[role=slider][aria-label="${name}"]`
  );
  if (!found) {
    throw new Error(`No slider ${name}`);
  }
  return found;
};
const said = (name: string) => slider(name).getAttribute("aria-valuetext");

const pointer = async (
  target: EventTarget,
  type: string,
  clientX: number,
  init: PointerEventInit = {}
) => {
  act(() => {
    target.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        button: 0,
        buttons: type === "pointerup" ? 0 : 1,
        cancelable: true,
        clientX,
        isPrimary: true,
        pointerId: 1,
        pointerType: "mouse",
        ...init,
      })
    );
  });
  await settled();
};

/** Drags `name` from one place along the lane to another, and lets it go there. */
const drag = async (
  name: string,
  from: number,
  to: number,
  init: PointerEventInit = {}
) => {
  await pointer(slider(name), "pointerdown", from, init);
  await pointer(slider(name), "pointermove", to, init);
  await pointer(slider(name), "pointerup", to, init);
};

const press = (type: "keydown" | "keyup", key: string, init = {}) => {
  const event = new KeyboardEvent(type, {
    bubbles: true,
    cancelable: true,
    key,
    ...init,
  });
  act(() => {
    document.activeElement?.dispatchEvent(event);
  });
  return event;
};

/** A button of the timeline's bar, by how its name starts. */
const button = (name: string) =>
  document.querySelector<HTMLElement>(
    `button[aria-label^="${name}"]`
  ) as HTMLElement;

/** A key pressed and let go on `name`. */
const tap = async (name: string, key: string, init = {}) => {
  act(() => slider(name).focus());
  press("keydown", key, init);
  press("keyup", key, init);
  await settled();
};

/** The nodes each edit of the page set. */
const edited = () =>
  fakeApi.calls
    .filter((c) => c.method === "documents.apply")
    .map((c) =>
      (c.input as Written).edits.flatMap((e) => e.ops.map((op) => op.id))
    );
interface Written {
  edits: { ops: { id: string; set: object }[] }[];
}

/** The server's answer to an edit: the page with the hero as it was set. */
const written = (input: unknown) => {
  const [op] = (input as Written).edits[0]?.ops ?? [];
  const now = useDocuments.getState().docs[HOME] ?? homeDoc;
  const page = now.root as unknown as { children: { id: string }[] };
  const change = {
    ...now,
    hash: `${now.hash}+`,
    root: {
      ...now.root,
      children: page.children.map((n) =>
        n.id === op?.id ? { ...n, ...op.set } : n
      ),
    },
  };
  return { changes: [change], created: [] } as never;
};

/** What each edit of the page wrote: its undo step's name, the delay and the duration. */
const edits = () =>
  fakeApi.calls
    .filter((c) => c.method === "documents.apply")
    .map((c) => {
      const { edits: made, label } = c.input as {
        edits: { ops: { set: { animation: HeroAnimation } }[] }[];
        label: string;
      };
      const animation = made[0]?.ops[0]?.set.animation;
      return [label, animation?.delay, animation?.transition.duration];
    });
interface HeroAnimation {
  delay: number;
  transition: { duration: number };
}

/** What each write of the saved animations sent: its undo step's name, and the animations. */
const pressWrites = () =>
  fakeApi.calls
    .filter((c) => c.method === "canvas.setAnimations")
    .map((c) => {
      const { animations, label } = c.input as {
        animations: readonly SavedAnimation[];
        label: string;
      };
      return [label, animations];
    });

/** Checkout with Buy pressed `after` ms after the entrance; straight after it when left out. */
const pressedAfter = (after?: number) => [
  "Change press time",
  [
    {
      ...checkout,
      presses: [after === undefined ? { node: "buy" } : { after, node: "buy" }],
    },
  ],
];

/** What a screen reader was told last. */
const heard = () =>
  [...document.querySelectorAll("[aria-live]")]
    .map((el) => el.textContent)
    .join("");

beforeEach(() => {
  vi.useFakeTimers();
  fakeApi.reset();
  useAnimations.setState({ time: 0 });
  // An element is as wide as its style says, and the lane otherwise, each from the left edge.
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(LANE);
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
    function rect(this: HTMLElement) {
      return new DOMRect(0, 0, Number.parseFloat(this.style.width) || LANE, 20);
    }
  );
  fakeApi.respond("canvas.setAnimations", () => undefined);
  fakeApi.respond("documents.apply", written);
  useEditor.setState({
    canvas: "main",
    frames: {
      [HOME]: { height: 900, preset: "desktop", width: 1440, x: 0, y: 0 },
    },
    layout: { ...initialEditor.layout, animations: [checkout] },
    leftTab: "animations",
    workspace: "design",
  });
  useDocuments.setState({
    canvas: "main",
    docs: { [ABOUT]: aboutDoc, [HOME]: homeDoc },
  });
  useProject.setState({
    info: { configured: true, storage: { mode: "managed" } },
    pages: [HOME, ABOUT].map(
      (id) =>
        ({
          canvas: "main",
          file: `docs/designs/${id}`,
          id,
          name: id === HOME ? "Home" : "About",
          path: id.slice("main/".length),
        }) as Page
    ),
  });
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.replaceChildren();
  useBoard.setState(initialBoard, true);
  useEditor.setState(initialEditor, true);
  useDocuments.setState(initialDocuments, true);
  useProject.setState(initialProject, true);
  useAnimations.setState(initialClock, true);
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("a bar of the timeline", () => {
  beforeEach(() => open(`entrance:${HOME}`));

  it("dragged sets its delay on the ruler's nearest mark, one undo step", async () => {
    await pointer(slider("Hi, delay"), "pointerdown", 200);
    await pointer(slider("Hi, delay"), "pointermove", 300);
    await pointer(slider("Hi, delay"), "pointermove", 370);
    expect(said("Hi, delay")).toBe("300 ms");
    expect(edits()).toEqual([]);
    await pointer(slider("Hi, delay"), "pointerup", 370);

    expect(edits()).toEqual([["Change delay", 300, 300]]);
    expect(said("Hi, delay")).toBe("300 ms");
  });

  it("dragged by its end sets its duration, shorter than a mark's step too", async () => {
    await drag("Hi, duration", 418, 210);
    expect(edits()).toEqual([["Change duration", 120, 80]]);
  });

  it("dragged with Alt goes to any millisecond", async () => {
    await drag("Hi, delay", 200, 233, { altKey: true });
    expect(edits()).toEqual([["Change delay", 153, 300]]);
  });

  it("dragged past the end of the ruler goes on", async () => {
    await drag("Hi, duration", 418, 1420);
    expect(edits()).toEqual([["Change duration", 120, 1280]]);
  });

  it("keeps its end where it was held, wherever on the handle that was", async () => {
    await drag("Hi, duration", 413, 417, { altKey: true });
    expect(edits()).toEqual([["Change duration", 120, 304]]);
  });

  it("writes nothing when it is pressed and not moved", async () => {
    await drag("Hi, delay", 200, 201);
    expect(edits()).toEqual([]);
  });

  it("sets its own element alone, others selected with it", async () => {
    act(() =>
      selectMany([
        { frame: HOME, nodeId: "buy" },
        { frame: HOME, nodeId: "hero" },
      ])
    );
    await tap("Hi, delay", "ArrowRight");
    await drag("Hi, delay", 200, 370);
    expect(edited()).toEqual([["hero"], ["hero"]]);
  });

  it("does not select its element later, when a press of the other button is let go unheard", async () => {
    await pointer(slider("Hi, delay"), "pointerdown", 200, {
      button: 2,
      buttons: 2,
    });
    act(() => select({ frame: HOME, nodeId: "buy" }));
    await pointer(document.body, "pointerup", 0);
    expect(useEditor.getState().selection).toMatchObject({ nodeId: "buy" });
  });

  it("is said where it is dropped, and when it is put back", async () => {
    await drag("Hi, delay", 200, 370);
    act(() => vi.advanceTimersByTime(200));
    expect(heard()).toContain("Hi, delay 300 ms");

    await pointer(slider("Hi, duration"), "pointerdown", 595);
    await pointer(slider("Hi, duration"), "pointermove", 800);
    await pressKey("Escape");
    act(() => vi.advanceTimersByTime(200));
    expect(heard()).toContain("Put back Hi, duration 300 ms");
  });

  it("selects its element when it is let go: the panel that opens would move the lane under a drag", async () => {
    await pointer(slider("Hi, delay"), "pointerdown", 200);
    await pointer(slider("Hi, delay"), "pointermove", 370);
    expect(useEditor.getState().selection).toBeNull();
    await pointer(slider("Hi, delay"), "pointerup", 370);
    expect(useEditor.getState().selection).toMatchObject({ nodeId: "hero" });
    expect(edits()).toEqual([["Change delay", 300, 300]]);
  });

  it("is put back by Escape in the middle of a drag, which goes no further", async () => {
    const reached = vi.fn();
    window.addEventListener("keydown", reached);
    await pointer(slider("Hi, delay"), "pointerdown", 200);
    await pointer(slider("Hi, delay"), "pointermove", 400);
    expect(said("Hi, delay")).toBe("300 ms");
    act(() => slider("Hi, delay").focus());
    await pressKey("Escape");
    await pointer(slider("Hi, delay"), "pointerup", 400);
    window.removeEventListener("keydown", reached);

    expect(said("Hi, delay")).toBe("120 ms");
    expect(edits()).toEqual([]);
    expect(reached).not.toHaveBeenCalled();
  });

  it("moves its delay by the arrows, 10 ms, 100 with Shift and 1 with Alt, the clock left where it is", async () => {
    await tap("Hi, delay", "ArrowRight");
    expect(said("Hi, delay")).toBe("130 ms");
    await tap("Hi, delay", "ArrowRight", { shiftKey: true });
    await tap("Hi, delay", "ArrowLeft", { altKey: true });

    expect(edits()).toEqual([
      ["Change delay", 130, 300],
      ["Change delay", 230, 300],
      ["Change delay", 229, 300],
    ]);
    expect(useAnimations.getState().time).toBe(0);
  });

  it("is resized by the arrows from its end, down to nothing", async () => {
    await tap("Hi, duration", "ArrowRight");
    for (const repeat of [false, true, true, true]) {
      press("keydown", "ArrowLeft", { repeat, shiftKey: true });
    }
    press("keyup", "ArrowLeft", { shiftKey: true });
    await settled();
    expect(edits()).toEqual([
      ["Change duration", 120, 310],
      ["Change duration", 120, 0],
    ]);
    expect(said("Hi, duration")).toBe("0 ms");
  });

  it("moves while a key is held as one undo step, made when it is let go", async () => {
    act(() => slider("Hi, delay").focus());
    press("keydown", "ArrowRight");
    press("keydown", "ArrowRight", { repeat: true });
    press("keydown", "ArrowRight", { repeat: true });
    expect(said("Hi, delay")).toBe("150 ms");
    expect(edits()).toEqual([]);
    press("keyup", "ArrowRight");
    await settled();

    expect(edits()).toEqual([["Change delay", 150, 300]]);
  });

  it("saves what a held key moved when the focus leaves it", async () => {
    act(() => slider("Hi, delay").focus());
    press("keydown", "ArrowRight");
    act(() => slider("Hi, delay").blur());
    await settled();
    expect(edits()).toEqual([["Change delay", 130, 300]]);
  });

  it("is one undo step when Shift is let go before the arrow", async () => {
    act(() => slider("Hi, delay").focus());
    press("keydown", "ArrowRight", { shiftKey: true });
    press("keyup", "Shift");
    press("keydown", "ArrowRight", { repeat: true });
    press("keyup", "ArrowRight");
    await settled();
    expect(edits()).toEqual([["Change delay", 230, 300]]);
  });

  describe("while the last step is being saved", () => {
    /** Answers the writes waiting, as the server does. */
    let answer: () => Promise<void>;
    beforeEach(() => {
      const waiting: (() => void)[] = [];
      fakeApi.respond(
        "documents.apply",
        (input) =>
          new Promise((resolve) => {
            waiting.push(() => resolve(written(input)));
          })
      );
      answer = async () => {
        act(() => waiting.shift()?.());
        await settled();
      };
    });

    it("goes on from where it is", async () => {
      await tap("Hi, delay", "ArrowRight");
      await tap("Hi, delay", "ArrowRight");
      expect(said("Hi, delay")).toBe("140 ms");
      await answer();
      expect(said("Hi, delay")).toBe("140 ms");
      await answer();
      expect(edits().map(([, delay]) => delay)).toEqual([130, 140]);
    });

    it("keeps that step in the next one's write", async () => {
      await tap("Hi, delay", "ArrowRight");
      await tap("Hi, duration", "ArrowRight");
      await answer();
      await answer();
      expect(edits()).toEqual([
        ["Change delay", 130, 300],
        ["Change duration", 130, 310],
      ]);
    });

    it("stays there on a key that moves it no further", async () => {
      await tap("Hi, delay", "ArrowLeft", { shiftKey: true });
      await tap("Hi, delay", "ArrowLeft", { shiftKey: true });
      await tap("Hi, delay", "ArrowLeft", { shiftKey: true });
      expect(said("Hi, delay")).toBe("0 ms");
    });
  });

  it("is where the design has it when the step cannot be saved", async () => {
    fakeApi.respond("documents.apply", () => ({ changes: [], created: [] }));
    await tap("Hi, delay", "ArrowRight");
    expect(said("Hi, delay")).toBe("120 ms");
  });

  it("leaves the clock's other keys to the clock", async () => {
    act(() => slider("Hi, delay").focus());
    await pressKey("End");
    expect(useAnimations.getState().time).toBe(420);
    expect(edits()).toEqual([]);
  });
});

describe("the timeline's clock", () => {
  beforeEach(() => open(`entrance:${HOME}`));

  it("is scrubbed by a press and a drag on the lane", async () => {
    await pointer(slider("Time"), "pointerdown", 100);
    expect(useAnimations.getState().time).toBe(100);
    await pointer(slider("Time"), "pointermove", 250);
    await pointer(slider("Time"), "pointerup", 250);
    expect(useAnimations.getState().time).toBe(250);
  });

  it("is stepped by the arrows with no bar focused, which moves none", async () => {
    await tap("Time", "ArrowRight", { shiftKey: true });
    expect(useAnimations.getState().time).toBe(100);
    expect(edits()).toEqual([]);
  });

  it.each(["Time", "Hi, delay"])(
    "plays and pauses by Space with the focus on %s, and nothing pans",
    async (name) => {
      await tap(name, " ", { code: "Space" });
      expect(useAnimations.getState().playing).toBe(true);
      expect(useEditor.getState().spacePan).toBe(false);
      await tap(name, " ", { code: "Space" });
      expect(useAnimations.getState().playing).toBe(false);
    }
  );

  it("plays once by a Space held down", () => {
    act(() => slider("Time").focus());
    press("keydown", " ", { code: "Space" });
    press("keydown", " ", { code: "Space", repeat: true });
    expect(useAnimations.getState().playing).toBe(true);
  });

  it("plays by Space on Play, which the key let go does not press again", () => {
    act(() => button("Play").focus());
    press("keydown", " ", { code: "Space" });
    expect(press("keyup", " ", { code: "Space" }).defaultPrevented).toBe(true);
    expect(useAnimations.getState().playing).toBe(true);
  });

  it("leaves a key pressed in the speed's list to the list", async () => {
    act(() => useAnimations.getState().seek(100, { end: 400, start: 0 }));
    const speed = button("Speed");
    act(() => {
      speed.focus();
      speed.click();
    });
    await settled();
    expect(document.activeElement?.closest('[role="listbox"]')).not.toBeNull();
    press("keydown", "End");
    expect(useAnimations.getState().time).toBe(100);
  });

  it("leaves Space to the pan while the focus is elsewhere", () => {
    press("keydown", " ", { code: "Space" });
    expect(useEditor.getState().spacePan).toBe(true);
    expect(useAnimations.getState().playing).toBe(false);
  });
});

describe("a press mark of a saved animation", () => {
  beforeEach(() => open("saved:a_1"));

  it("dragged sets how long after the part before it the press happens, on a mark of the ruler", async () => {
    await drag("Press Buy", 520, 690);
    expect(pressWrites()).toEqual([pressedAfter(280)]);
    expect(said("Press Buy")).toBe("280 ms after the part before");
  });

  it("is moved by the arrows, never before the part before it", async () => {
    await tap("Press Buy", "ArrowRight");
    await tap("Press Buy", "ArrowLeft", { shiftKey: true });
    await tap("Press Buy", "ArrowLeft", { shiftKey: true });

    expect(pressWrites()).toEqual([
      pressedAfter(110),
      pressedAfter(10),
      pressedAfter(),
    ]);
    expect(useAnimations.getState().time).toBe(0);
  });
});
