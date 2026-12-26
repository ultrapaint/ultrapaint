// @vitest-environment happy-dom
import type {
  FrameEvents,
  FrameRuntime,
  MountFrameOptions,
  Preview,
} from "@ultrapaint/preview-core/preview";
import { scriptedPreview } from "@ultrapaint/preview-core/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** A frame the fake preview drew: its runtime, which keeps what it is asked, and its events. */
interface Drawn {
  readonly events: FrameEvents;
  readonly host: HTMLElement;
  readonly options: MountFrameOptions;
  readonly runtime: {
    readonly [K in keyof FrameRuntime]: ReturnType<typeof vi.fn> &
      FrameRuntime[K];
  };
}

/**
 * A preview that draws nothing and never touches the host, for what the module decides itself:
 * the pool, what it draws, what it hears. What the host shows is the core's, tested with the
 * real one below.
 */
const fakePreview = () => {
  const drawn: Drawn[] = [];
  const preview: Preview = {
    fromFrame: () => false,
    mountFrame: (host, options) => {
      const runtime = {
        editText: vi.fn(),
        endTextEdit: vi.fn(),
        hitTest: vi.fn((x: number, y: number) => [`at ${x},${y}`]),
        measure: vi.fn((ids: readonly string[]) =>
          Object.fromEntries(
            ids.map((id) => [id, { height: 1, width: 2, x: 3, y: 4 }])
          )
        ),
        pageAt: vi.fn((x: number, y: number) => [`held at ${x},${y}`]),
        render: vi.fn(),
        screenshot: vi.fn(() =>
          Promise.resolve({ dataUrl: "data:image/png;base64,", undrawn: [] })
        ),
        scrollIntoView: vi.fn(),
        show: vi.fn(),
        skeleton: vi.fn(),
        unmount: vi.fn(),
        watchRects: vi.fn(),
      };
      drawn.push({ events: options.events, host, options, runtime });
      return runtime;
    },
    setLook: vi.fn(),
  };
  return { drawn, preview };
};

const root = { children: [], id: "root", type: "page" as const };
const page = { designSystem: null, mode: "page" as const, root };

/** The module afresh, with no frame opened or parked yet. */
const load = async () => {
  vi.resetModules();
  document.body.innerHTML = "";
  return await import("./editor-frame.ts");
};

const holder = () => {
  const el = document.createElement("div");
  document.body.append(el);
  return el;
};

const only = (drawn: readonly Drawn[]): Drawn => {
  const [first] = drawn;
  if (!first || drawn.length !== 1) {
    throw new Error(`expected one frame drawn, got ${drawn.length}`);
  }
  return first;
};

let m: Awaited<ReturnType<typeof load>>;
beforeEach(async () => {
  m = await load();
});

describe("a frame opened in the editor's page", () => {
  it("puts a host in the holder, and answers at once", () => {
    const { drawn, preview } = fakePreview();
    const frame = m.frameOf("p1");
    // Asked before it is open: nothing there, without waiting.
    expect(frame.ready).toBe(false);
    expect(frame.hitTest(1, 2)).toEqual([]);
    expect(frame.pageAt(1, 2)).toEqual([]);
    expect(frame.measure(["n"])).toEqual({});
    const into = holder();
    const opened = frame.open({ canvas: "c", holder: into, preview });
    expect(opened?.host.parentElement).toBe(into);
    expect(only(drawn).options).toMatchObject({ canvas: "c", frame: "p1" });
    expect(frame.ready).toBe(true);
    expect(frame.hitTest(1, 2)).toEqual(["at 1,2"]);
    expect(frame.pageAt(1, 2)).toEqual(["held at 1,2"]);
    expect(frame.measure(["n"])).toEqual({
      n: { height: 1, width: 2, x: 3, y: 4 },
    });
  });

  it("tells a frame opened later what it was asked before: rects, skeletons, how it is shown", () => {
    const { drawn, preview } = fakePreview();
    const frame = m.frameOf("p1");
    frame.watchRects(["a", "b"]);
    frame.skeleton(["s"]);
    frame.setInteractive(true);
    frame.setTitle("Home");
    frame.setAway(true);
    frame.open({ canvas: "c", className: "x", holder: holder(), preview });
    const { options, runtime } = only(drawn);
    expect(runtime.watchRects).toHaveBeenCalledWith(["a", "b"]);
    expect(runtime.skeleton).toHaveBeenCalledWith(["s"]);
    expect(options.shown).toEqual({
      away: true,
      className: "x",
      findable: false,
      interactive: true,
      still: false,
      style: "",
      title: "Home",
    });
    frame.setInteractive(false);
    expect(runtime.show).toHaveBeenLastCalledWith({
      interactive: false,
      still: false,
    });
  });
});

describe("the browser's find in page", () => {
  it("finds the text of every frame while it is let, one opened meanwhile too", () => {
    const { drawn, preview } = fakePreview();
    m.frameOf("p1").open({ canvas: "c", holder: holder(), preview });
    m.letFind(true);
    expect(drawn[0]?.runtime.show).toHaveBeenLastCalledWith({ findable: true });
    m.frameOf("p2").open({ canvas: "c", holder: holder(), preview });
    expect(drawn[1]?.options.shown).toMatchObject({ findable: true });
    m.letFind(false);
    for (const { runtime } of drawn) {
      expect(runtime.show).toHaveBeenLastCalledWith({ findable: false });
    }
  });
});

describe("the host, drawn by the preview core", () => {
  const core = scriptedPreview();
  afterEach(() => {
    for (const id of opened.splice(0)) {
      m.frameOf(id).drop();
    }
  });
  const opened: string[] = [];
  /** Frame `id` of the canvas, opened in the core, drawn with `code` as its page's. */
  const openReal = (id: string, className = "block h-full w-full") => {
    opened.push(id);
    const frame = m.frameOf(id);
    const open = () =>
      frame.open({
        canvas: "c",
        className,
        holder: holder(),
        keep: true,
        preview: core.preview,
        stillAsPicture: true,
      });
    return { frame, open };
  };

  it("is marked with the frame's id, and shows its title and input as asked", () => {
    const { frame, open } = openReal("p2");
    frame.setTitle("Home");
    frame.setInteractive(true);
    const host = open()?.host as HTMLElement;
    expect(host.dataset.edFrameHost).toBe("p2");
    expect(host.title).toBe("Home");
    expect(host.style.pointerEvents).toBe("auto");
    // A picture: the pointer goes past it.
    frame.setInteractive(false);
    expect(host.style.pointerEvents).toBe("none");
    frame.setAway(true);
    expect(host.style.contentVisibility).toBe("hidden");
  });

  it("is still while it is a picture on the canvas, and moves in interact mode (ADR 0008)", () => {
    const { frame, open } = openReal("p3");
    const host = open()?.host as HTMLElement;
    // Its animations at their end: an endless one would cost the editor at every change.
    expect(host.hasAttribute("data-ed-still")).toBe(true);
    frame.setInteractive(true);
    expect(host.hasAttribute("data-ed-still")).toBe(false);
    frame.setInteractive(false);
    expect(host.hasAttribute("data-ed-still")).toBe(true);
  });

  it("moves while it is a picture off the page canvas: the presentation's, a board's", () => {
    opened.push("p4");
    const frame = m.frameOf("p4");
    const { host } = frame.open({
      canvas: "c",
      holder: holder(),
      preview: core.preview,
    });
    frame.setInteractive(false);
    expect(host.hasAttribute("data-ed-still")).toBe(false);
  });

  it("is where the editor's keys leave an event alone: the core's frames, not a mark", async () => {
    const { previewLoaded } = await import("./from-frame.ts");
    const { isTyping } = await import("../lib/keys.ts");
    previewLoaded(core.preview);
    const { frame, open } = openReal("p4");
    // The presentation: its page takes input.
    frame.setInteractive(true);
    const host = open()?.host as HTMLElement;
    const inside = host.shadowRoot?.querySelector("#root") as HTMLElement;
    const stray = holder();
    stray.dataset.edFrameHost = "stray";
    const typing: boolean[] = [];
    const hear = (e: Event) => typing.push(isTyping(e));
    document.addEventListener("keydown", hear);
    try {
      for (const target of [inside, stray]) {
        target.dispatchEvent(
          new KeyboardEvent("keydown", { bubbles: true, composed: true })
        );
      }
    } finally {
      document.removeEventListener("keydown", hear);
    }
    expect(typing).toEqual([true, false]);
  });

  it("keeps its size while parked, and is placed as asked when opened again", () => {
    const { frame, open } = openReal("p3");
    const first = open();
    const host = first?.host as HTMLElement;
    frame.render(page);
    first?.close();
    expect(host.style.width).toBe(`${host.offsetWidth}px`);
    open();
    expect(host.style.width).toBe("");
    expect(host.classList.contains("block")).toBe(true);
  });
});

describe("drawing", () => {
  it("does not draw again what the frame shows already", () => {
    const { drawn, preview } = fakePreview();
    const frame = m.frameOf("p1");
    frame.open({ canvas: "c", holder: holder(), preview });
    const { runtime } = only(drawn);
    const first = frame.render(page);
    expect(frame.render({ ...page })).toBe(first);
    expect(runtime.render).toHaveBeenCalledTimes(1);
    expect(runtime.render).toHaveBeenCalledWith(
      expect.objectContaining({ mode: "page", renderId: first, root })
    );
    // Another document is drawn.
    expect(frame.render({ ...page, root: { ...root } })).toBeGreaterThan(first);
    expect(runtime.render).toHaveBeenCalledTimes(2);
  });

  it("draws what it is told once it is open, and again in a frame drawn anew", () => {
    const { drawn, preview } = fakePreview();
    const frame = m.frameOf("p1");
    // Not open: nothing to draw in, and nothing taken as shown.
    frame.render(page);
    frame.open({ canvas: "a", holder: holder(), preview });
    frame.render(page);
    frame.render(page);
    // Another canvas: the page is drawn anew, and so is what it shows.
    frame.open({ canvas: "b", holder: holder(), preview });
    frame.render(page);
    expect(drawn.map((d) => d.runtime.render.mock.calls.length)).toEqual([
      1, 1,
    ]);
    expect(drawn[0]?.runtime.unmount).toHaveBeenCalled();
  });
});

describe("what a frame says", () => {
  it("is heard by kind; ready as one listens to an open frame, and when it is opened anew", () => {
    const { drawn, preview } = fakePreview();
    const frame = m.frameOf("p1");
    const heard: string[] = [];
    const off = frame.listen({
      ready: () => heard.push("ready"),
      rects: (rects) => heard.push(`rects ${Object.keys(rects).join(",")}`),
      textCommit: (nodeId, text) => heard.push(`text ${nodeId} ${text}`),
    });
    expect(heard).toEqual([]);
    frame.open({ canvas: "c", holder: holder(), preview });
    expect(heard).toEqual(["ready"]);
    const { events } = only(drawn);
    events.rects?.({ a: { height: 1, width: 1, x: 0, y: 0 } });
    events.textCommit?.("t", "Hello");
    // A kind nobody listens for is let go of.
    events.size?.({ height: 1, width: 1 });
    expect(heard).toEqual(["ready", "rects a", "text t Hello"]);
    const late: string[] = [];
    frame.listen({ ready: () => late.push("ready") });
    expect(late).toEqual(["ready"]);
    off();
    events.textCommit?.("t", "Again");
    expect(heard).toHaveLength(3);
  });

  it("says which render it drew last, whoever listens", () => {
    const { drawn, preview } = fakePreview();
    const frame = m.frameOf("p1");
    frame.open({ canvas: "c", holder: holder(), preview });
    const id = frame.render(page);
    expect(frame.renderedId).toBeLessThan(id);
    only(drawn).events.rendered?.(id);
    expect(frame.renderedId).toBe(id);
  });
});

describe("what a frame is told", () => {
  it("is drawn again on its theme's paper and off it (ADR 0011), and not twice on it", () => {
    const { drawn, preview } = fakePreview();
    const frame = m.frameOf("p1");
    frame.open({ canvas: "c", holder: holder(), preview });
    const told = only(drawn).runtime.render;
    const onPaper = { ...page, mode: "fit" as const, onPaper: true };
    frame.render(onPaper);
    frame.render(onPaper);
    frame.render({ ...onPaper, onPaper: false });
    expect(told.mock.calls.map(([request]) => request.onPaper)).toEqual([
      true,
      undefined,
    ]);
  });
});

describe("the pool", () => {
  it("parks a kept frame that drew, and gives it back as it was", () => {
    const { drawn, preview } = fakePreview();
    const frame = m.frameOf("p1");
    const changes = vi.fn();
    m.onPoolChange(changes);
    const opened = frame.open({
      canvas: "c",
      holder: holder(),
      keep: true,
      preview,
    });
    const { events, host, runtime } = only(drawn);
    expect(m.isWarm("p1")).toBe(false);
    events.rendered?.(frame.render(page));
    expect(m.isWarm("p1")).toBe(true);
    expect(changes).toHaveBeenCalledTimes(1);
    frame.watchRects(["a"]);
    opened?.close();
    // Parked, out of sight, and still drawn.
    expect(host.parentElement?.dataset.previewParking).toBe("");
    expect(runtime.unmount).not.toHaveBeenCalled();
    expect(frame.parkedAt()).not.toBeNull();
    const back = holder();
    const again = frame.open({
      canvas: "c",
      holder: back,
      keep: true,
      preview,
    });
    expect(again?.host).toBe(host);
    expect(host.parentElement).toBe(back);
    expect(drawn).toHaveLength(1);
    // What it shows it is not told again.
    frame.render(page);
    expect(runtime.render).toHaveBeenCalledTimes(1);
  });

  it("throws away a frame closed before it drew, and one not kept", () => {
    const { drawn, preview } = fakePreview();
    m.frameOf("loading")
      .open({ canvas: "c", holder: holder(), keep: true, preview })
      ?.close();
    const surface = m.frameOf("surface");
    const opened = surface.open({ canvas: "c", holder: holder(), preview });
    drawn[1]?.events.rendered?.(surface.render(page));
    opened?.close();
    for (const d of drawn) {
      expect(d.runtime.unmount).toHaveBeenCalledTimes(1);
      expect(d.host.isConnected).toBe(false);
    }
    expect(m.frameOf("loading").ready).toBe(false);
    expect(surface.ready).toBe(false);
  });

  it("replays what a frame watches to the one drawn after it was thrown away", () => {
    const { drawn, preview } = fakePreview();
    const frame = m.frameOf("p1");
    frame.open({ canvas: "c", holder: holder(), preview })?.close();
    frame.watchRects(["a"]);
    frame.skeleton(["s"]);
    frame.open({ canvas: "c", holder: holder(), preview });
    expect(drawn).toHaveLength(2);
    expect(drawn[1]?.runtime.watchRects).toHaveBeenCalledWith(["a"]);
    expect(drawn[1]?.runtime.skeleton).toHaveBeenCalledWith(["s"]);
  });

  it("takes a frame from another preview or canvas as a new one, and an old close does nothing", () => {
    const { drawn, preview } = fakePreview();
    const other = fakePreview();
    const frame = m.frameOf("p1");
    const first = frame.open({
      canvas: "c",
      holder: holder(),
      keep: true,
      preview,
    });
    frame.open({
      canvas: "c",
      holder: holder(),
      keep: true,
      preview: other.preview,
    });
    expect(only(drawn).runtime.unmount).toHaveBeenCalled();
    first?.close();
    expect(frame.ready).toBe(true);
    expect(only(other.drawn).runtime.unmount).not.toHaveBeenCalled();
  });

  it("keeps 32 parked frames, the one not seen for longest going first", () => {
    const { drawn, preview } = fakePreview();
    expect(m.PARKED_MAX).toBe(32);
    for (let i = 0; i <= m.PARKED_MAX; i += 1) {
      const frame = m.frameOf(`f${i}`);
      const opened = frame.open({
        canvas: "c",
        holder: holder(),
        keep: true,
        preview,
      });
      drawn[i]?.events.rendered?.(frame.render(page));
      opened?.close();
    }
    expect(drawn[0]?.runtime.unmount).toHaveBeenCalled();
    expect(m.isWarm("f0")).toBe(false);
    expect(
      drawn.slice(1).every((d) => d.runtime.unmount.mock.calls.length === 0)
    ).toBe(true);
  });

  it("does not let a frame that never says it drew hold the queue", () => {
    vi.useFakeTimers();
    try {
      const { preview } = fakePreview();
      m.frameOf("p1").open({
        canvas: "c",
        holder: holder(),
        keep: true,
        preview,
      });
      vi.advanceTimersByTime(10_000);
      expect(m.isWarm("p1")).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("a frame's handle", () => {
  /** The turn is over: a handle with nothing left of it is forgotten. */
  const turnOver = () => Promise.resolve();

  it("is forgotten once its frame is thrown away and nothing is left of it", async () => {
    const { preview } = fakePreview();
    const frame = m.frameOf("p1");
    frame.open({ canvas: "c", holder: holder(), preview }).close();
    await turnOver();
    expect(m.frameOf("p1")).not.toBe(frame);
  });

  it("is forgotten with the turn when it was only asked what is where", async () => {
    const asked = m.frameOf("p1");
    expect(asked.hitTest(1, 2)).toEqual([]);
    // The same one for the turn: what one caller told it, the next finds.
    expect(m.frameOf("p1")).toBe(asked);
    await turnOver();
    expect(m.frameOf("p1")).not.toBe(asked);
  });

  it("is the same one while its frame is parked, someone listens or it has something to tell the next frame", async () => {
    const { drawn, preview } = fakePreview();
    const parked = m.frameOf("parked");
    const opened = parked.open({
      canvas: "c",
      holder: holder(),
      keep: true,
      preview,
    });
    only(drawn).events.rendered?.(parked.render(page));
    opened.close();
    const heard = m.frameOf("heard");
    const off = heard.listen({ ready: () => undefined });
    const failing = m.frameOf("failing");
    const offError = failing.onErrorChange(() => undefined);
    const watched = m.frameOf("watched");
    watched.watchRects(["a"]);
    const working = m.frameOf("working");
    working.skeleton(["s"]);
    await turnOver();
    expect(
      ["parked", "heard", "failing", "watched", "working"].map(m.frameOf)
    ).toEqual([parked, heard, failing, watched, working]);
    parked.drop();
    off();
    offError();
    watched.watchRects([]);
    working.skeleton([]);
    await turnOver();
    for (const frame of [parked, heard, failing, watched, working]) {
      expect(m.frameOf(frame.id)).not.toBe(frame);
    }
  });

  it("is the one it was for a frame closed and opened again in one turn, shown as it was", async () => {
    const { drawn, preview } = fakePreview();
    const frame = m.frameOf("p1");
    const opened = frame.open({ canvas: "c", holder: holder(), preview });
    frame.setTitle("Home");
    // As an effect does when what it opened the frame with changes.
    opened.close();
    m.frameOf("p1").open({ canvas: "c", holder: holder(), preview });
    await turnOver();
    expect(m.frameOf("p1")).toBe(frame);
    expect(drawn[1]?.options.shown).toMatchObject({ title: "Home" });
  });

  it("is found again by one who kept it, once it has something to it", async () => {
    const frame = m.frameOf("p1");
    frame.listen({ ready: () => undefined })();
    await turnOver();
    frame.watchRects(["a"]);
    expect(m.frameOf("p1")).toBe(frame);
  });
});

describe("a frame's error", () => {
  const thrown = { message: "boom" } as const;
  /** Another document each time: the frame draws it again. */
  const another = () => ({ ...page, root: { ...root } });

  it("is kept whoever listens: there when a listener comes, and after one leaves and comes back", () => {
    const { drawn, preview } = fakePreview();
    const frame = m.frameOf("p1");
    frame.open({ canvas: "c", holder: holder(), preview });
    const changes = vi.fn();
    frame.onErrorChange(changes);
    // Nobody listens to the frame.
    only(drawn).events.error?.(thrown);
    expect(changes).toHaveBeenCalledOnce();
    const off = frame.listen({ ready: () => undefined });
    expect(frame.error).toEqual(thrown);
    off();
    expect(frame.error).toEqual(thrown);
    frame.listen({ ready: () => undefined });
    expect(frame.error).toEqual(thrown);
  });

  it("is a page's until the frame draws again, not by the draw it was thrown in", () => {
    const { drawn, preview } = fakePreview();
    const frame = m.frameOf("p1");
    frame.open({ canvas: "c", holder: holder(), preview });
    const { events } = only(drawn);
    const first = frame.render(page);
    // A render error is told before its render says it reached the screen.
    events.error?.(thrown);
    events.rendered?.(first);
    expect(frame.error).toEqual(thrown);
    events.rendered?.(frame.render(another()));
    expect(frame.error).toBeNull();
  });

  it("is held by a parked frame, and goes with the frame dropped", () => {
    const { drawn, preview } = fakePreview();
    const frame = m.frameOf("p1");
    const opened = frame.open({
      canvas: "c",
      holder: holder(),
      keep: true,
      preview,
    });
    const { events } = only(drawn);
    events.rendered?.(frame.render(page));
    events.error?.(thrown);
    opened?.close();
    expect(frame.parkedAt()).not.toBeNull();
    expect(frame.error).toEqual(thrown);
    const changes = vi.fn();
    frame.onErrorChange(changes);
    frame.drop();
    expect(frame.error).toBeNull();
    expect(changes).toHaveBeenCalledOnce();
    // What the page it threw away says is no longer the frame's.
    frame.open({ canvas: "c", holder: holder(), preview });
    events.error?.(thrown);
    expect(frame.error).toBeNull();
  });
});

describe("a frame's events handed on", () => {
  it("are every kind a frame says", () => {
    type Handed = ReturnType<typeof m.forwardTo>;
    const calls: string[] = [];
    const every: Handed = {
      error: () => calls.push("error"),
      linkWords: () => calls.push("linkWords"),
      navigateTo: () => calls.push("navigateTo"),
      pressed: () => calls.push("pressed"),
      ready: () => calls.push("ready"),
      rects: () => calls.push("rects"),
      rendered: () => calls.push("rendered"),
      size: () => calls.push("size"),
      textCommit: () => calls.push("textCommit"),
      textEditing: () => calls.push("textEditing"),
    };
    const handed = m.forwardTo(() => every);
    handed.error({ message: "m" });
    handed.linkWords("n", {
      anchor: { height: 1, width: 1, x: 0, y: 0 },
      end: 1,
      start: 0,
    });
    handed.navigateTo("/", false);
    handed.pressed([]);
    handed.ready();
    handed.rects({});
    handed.rendered(1);
    handed.size({ height: 1, width: 1 });
    handed.textCommit("n", "t");
    handed.textEditing(null);
    expect(calls).toEqual(Object.keys(every));
    // @ts-expect-error: a kind left out does not compile.
    const partial: Handed = { ...every, size: undefined };
    expect(partial).toBeDefined();
  });
});
