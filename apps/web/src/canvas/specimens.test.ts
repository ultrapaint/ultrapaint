import { emptyDesignSystem } from "@ultrapaint/contracts/design-system";
import type { DesignNode } from "@ultrapaint/contracts/document";
import type {
  PictureLayers,
  RenderedFinding,
} from "@ultrapaint/contracts/screenshots";
import type {
  FrameEvents,
  FramePicture,
  FrameRuntime,
  Preview,
} from "@ultrapaint/preview-core/preview";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  drawPicture,
  drawSpecimen,
  pictureKey,
  provideCanvasDefaults,
} from "./specimens.ts";

/** The preview the specimens draw with, the one a test gives. */
let preview: Preview | null = null;
vi.mock("./preview-module.ts", () => ({
  thePreview: () => preview,
}));

/**
 * What the checks find on the frame, the test's: happy-dom lays nothing out, so the measuring
 * itself is the design checks' own tests'.
 */
let checks: () => readonly RenderedFinding[] = () => [];
vi.mock("./rendered-checks.ts", () => ({
  renderedChecks: () => checks(),
}));

/** Where the frame of a test's preview reads its layers, when asked (`layersIn`'s own tests). */
const LAYERS: PictureLayers = {
  height: 40,
  layers: [
    {
      box: { height: 40, width: 90, x: 0, y: 0 },
      id: "n",
      size: { height: 40, width: 90 },
    },
  ],
  width: 90,
};

/**
 * A preview whose frame draws on its own turn, as React does, and is captured as `picture`, every
 * image drawn but `undrawn`: each capture as `captures` says, in turn, once they run out as
 * `picture`. The first `silent` renders never say they drew.
 */
const fakePreview = (
  picture: string | null,
  captures: (() => Promise<FramePicture | null>)[] = [],
  silent = 0,
  undrawn: readonly string[] = []
) => {
  let unheard = silent;
  const drawn: unknown[] = [];
  /** The defaults each render drew in: the canvas's, in the theme asked for. */
  const defaults: unknown[] = [];
  /** Whether each was told to be on its theme's paper. */
  const onPaper: (boolean | undefined)[] = [];
  /** The scale each capture was asked at; undefined for the frame's own. */
  const scales: (number | undefined)[] = [];
  const mounted: string[] = [];
  const unmounted: string[] = [];
  const value = {
    mountFrame: (
      _host: HTMLElement,
      options: { canvas: string; events: FrameEvents }
    ) => {
      mounted.push(options.canvas);
      return {
        render: (request: {
          defaults?: unknown;
          onPaper?: boolean;
          renderId: number;
          root: unknown;
        }) => {
          drawn.push(request.root);
          defaults.push(request.defaults);
          onPaper.push(request.onPaper);
          if (unheard > 0) {
            unheard -= 1;
            return;
          }
          queueMicrotask(() => options.events.rendered?.(request.renderId));
        },
        screenshot: (_nodeId?: string, scale?: number, layers?: boolean) => {
          scales.push(scale);
          return (
            captures.shift()?.() ??
            Promise.resolve(
              picture === null
                ? null
                : {
                    dataUrl: picture,
                    undrawn,
                    ...(layers === true && { layers: LAYERS }),
                  }
            )
          );
        },
        show: () => undefined,
        skeleton: () => undefined,
        unmount: () => {
          unmounted.push(options.canvas);
        },
        watchRects: () => undefined,
      } as unknown as FrameRuntime;
    },
  } as unknown as Preview;
  return { defaults, drawn, mounted, onPaper, scales, unmounted, value };
};

/** A step of a picture that never settles. */
const never = <T>() => new Promise<T>(() => undefined);

const node: DesignNode = {
  id: "n",
  role: "paragraph",
  text: "Hi",
  type: "text",
};

beforeEach(() => {
  vi.useFakeTimers();
  preview = null;
  vi.stubGlobal("document", {
    body: { append: () => undefined },
    createElement: () => ({
      append: () => undefined,
      dataset: {},
      remove: () => undefined,
      setAttribute: () => undefined,
      // The frame's shadow root, which the checks measure.
      shadowRoot: {},
      style: {},
    }),
  });
  vi.stubGlobal("requestAnimationFrame", (cb: () => void) =>
    // fake clock: a frame is a timer of the fake clock set above.
    setTimeout(cb, 16)
  );
});

afterEach(() => {
  provideCanvasDefaults(() => Promise.resolve(undefined));
  vi.useRealTimers();
  vi.unstubAllGlobals();
  checks = () => [];
});

describe("drawSpecimen", () => {
  it("draws one picture after the other in the frame nobody sees", async () => {
    const fake = fakePreview("data:image/png;base64,AA");
    preview = fake.value;
    const first = drawSpecimen(node, null, { canvas: "a" });
    const second = drawSpecimen({ ...node, id: "m" }, null, { canvas: "a" });
    await vi.advanceTimersByTimeAsync(200);
    await expect(first).resolves.toBe("data:image/png;base64,AA");
    await expect(second).resolves.toBe("data:image/png;base64,AA");
    expect(fake.drawn).toHaveLength(2);
    // One frame for the canvas, kept for the next picture.
    expect(fake.mounted).toEqual(["a"]);
  });

  it("fails alone a picture whose capture never settles: the next is drawn in a frame opened anew", async () => {
    const fake = fakePreview("data:image/png;base64,AA", [never]);
    preview = fake.value;
    const stuck = drawSpecimen(node, null, { canvas: "s" });
    const next = drawSpecimen({ ...node, id: "m" }, null, { canvas: "s" });
    const stuckFails = expect(stuck).rejects.toThrow(
      "could not draw it in time"
    );
    await vi.advanceTimersByTimeAsync(16_000);
    await stuckFails;
    await expect(next).resolves.toBe("data:image/png;base64,AA");
    // The frame the stuck picture was taken in is not used again.
    expect(fake.unmounted).toEqual(["s"]);
    expect(fake.mounted).toEqual(["s", "s"]);
  });

  it("gives no picture of a frame that does not draw in time, and draws the next in a frame opened anew", async () => {
    const fake = fakePreview("data:image/png;base64,AA", [], 1);
    preview = fake.value;
    const late = drawSpecimen(node, null, { canvas: "r" });
    const next = drawSpecimen({ ...node, id: "m" }, null, { canvas: "r" });
    await vi.advanceTimersByTimeAsync(8200);
    await expect(late).resolves.toBeNull();
    await expect(next).resolves.toBe("data:image/png;base64,AA");
    expect(fake.mounted).toEqual(["r", "r"]);
  });

  it("draws in the stylesheet's own defaults a canvas whose defaults are not read in time", async () => {
    const fake = fakePreview("data:image/png;base64,AA");
    preview = fake.value;
    provideCanvasDefaults(never);
    const drawn = drawSpecimen(node, null, { canvas: "d" });
    await vi.advanceTimersByTimeAsync(5200);
    await expect(drawn).resolves.toBe("data:image/png;base64,AA");
  });

  it("takes a picture of what the frame shows already, without waiting for it to draw again", async () => {
    const fake = fakePreview("data:image/png;base64,AA");
    preview = fake.value;
    const first = drawSpecimen(node, null, { canvas: "c" });
    await vi.advanceTimersByTimeAsync(200);
    await first;
    const again = drawSpecimen(node, null, { canvas: "c" });
    await vi.advanceTimersByTimeAsync(200);
    await expect(again).resolves.toBe("data:image/png;base64,AA");
    expect(fake.drawn).toHaveLength(1);
  });
});

describe("drawPicture", () => {
  const touching: RenderedFinding = {
    box: { height: 84, width: 200, x: 0, y: 40 },
    kind: "touching-rows",
    list: "Files",
    rowHeight: 28,
  };

  it("gives what the checks found on the frame with its picture", async () => {
    preview = fakePreview("data:image/png;base64,AA").value;
    checks = () => [touching];
    const drawn = drawPicture(node, null, { canvas: "m", measure: true });
    await vi.advanceTimersByTimeAsync(200);
    await expect(drawn).resolves.toEqual({
      findings: [touching],
      picture: "data:image/png;base64,AA",
      undrawn: [],
    });
  });

  it("gives where each layer is in the picture, only when asked (ADR 0008)", async () => {
    preview = fakePreview("data:image/png;base64,AA").value;
    const drawn = drawPicture(node, null, { canvas: "l", layers: true });
    const plain = drawPicture(node, null, { canvas: "l" });
    await vi.runAllTimersAsync();
    expect((await drawn).layers).toEqual(LAYERS);
    expect(await plain).not.toHaveProperty("layers");
  });

  it("captures at the scale asked, a person's export at 2 (ADR 0008), and at the frame's own otherwise", async () => {
    const fake = fakePreview("data:image/png;base64,AA");
    preview = fake.value;
    const sharp = drawPicture(node, null, { canvas: "x", scale: 2 });
    const plain = drawPicture(node, null, { canvas: "x" });
    await vi.advanceTimersByTimeAsync(400);
    await Promise.all([sharp, plain]);
    expect(fake.scales).toEqual([2, undefined]);
  });

  it("draws in the theme asked for, over the canvas's (ADR 0011)", async () => {
    const fake = fakePreview("data:image/png;base64,AA");
    preview = fake.value;
    provideCanvasDefaults(() =>
      Promise.resolve({ fill: "$bg", theme: "light" })
    );
    const ds = { ...emptyDesignSystem(), themes: ["light", "dark"] };
    const drawn = drawPicture(node, ds, { canvas: "d", theme: "dark" });
    await vi.advanceTimersByTimeAsync(200);
    await drawn;
    expect(fake.defaults).toEqual([{ fill: "$bg", theme: "dark" }]);
  });

  it("tells the frame of an element laid on its theme's paper, and of no other (ADR 0011)", async () => {
    const fake = fakePreview("data:image/png;base64,AA");
    preview = fake.value;
    for (const onPaper of [true, false]) {
      const drawn = drawPicture(node, null, { canvas: "paper", onPaper });
      // biome-ignore lint/performance/noAwaitInLoops: the frame draws one picture at a time.
      await vi.advanceTimersByTimeAsync(200);
      await drawn;
    }
    expect(fake.onPaper).toEqual([true, undefined]);
  });

  it("draws a theme the design system does not have in its default", async () => {
    const fake = fakePreview("data:image/png;base64,AA");
    preview = fake.value;
    provideCanvasDefaults(() => Promise.resolve({ theme: "dark" }));
    const ds = { ...emptyDesignSystem(), themes: ["light", "dark"] };
    const drawn = drawPicture(node, ds, { canvas: "e", theme: "sepia" });
    await vi.advanceTimersByTimeAsync(200);
    await drawn;
    expect(fake.defaults).toEqual([{ theme: "light" }]);
  });

  it("gives its picture alone when the checks throw", async () => {
    preview = fakePreview("data:image/png;base64,AA").value;
    checks = () => {
      throw new Error("no layout");
    };
    const drawn = drawPicture(node, null, { canvas: "t", measure: true });
    await vi.advanceTimersByTimeAsync(200);
    await expect(drawn).resolves.toEqual({
      picture: "data:image/png;base64,AA",
      undrawn: [],
    });
  });

  it("names the images its picture could not draw, and measures nothing unasked (ADR 0008)", async () => {
    const icon = "https://cdn.example/icons/heart.svg";
    preview = fakePreview("data:image/png;base64,AA", [], 0, [icon]).value;
    checks = () => [touching];
    const drawn = drawPicture(node, null, { canvas: "u" });
    await vi.advanceTimersByTimeAsync(200);
    await expect(drawn).resolves.toEqual({
      picture: "data:image/png;base64,AA",
      undrawn: [icon],
    });
  });
});

describe("pictureKey", () => {
  const drawnIn = { canvas: "c_1", components: [], designSystem: null };
  const look = {
    base: { root: { radius: 4 } },
    name: "Button",
    origin: "system",
    states: {},
    variants: {},
    version: 1,
  } as const;
  const ds = { colors: [{ name: "Brand", tokens: [] }] } as never;

  it("is the same for the same node drawn in the same design system, code and canvas", () => {
    expect(pictureKey(["Button", "primary"], drawnIn)).toBe(
      pictureKey(["Button", "primary"], { ...drawnIn })
    );
  });

  it("changes with the design system, the components and the canvas", () => {
    const key = pictureKey(["Button", "primary"], drawnIn);
    expect(
      pictureKey(["Button", "primary"], { ...drawnIn, designSystem: ds })
    ).not.toBe(key);
    expect(
      pictureKey(["Button", "primary"], { ...drawnIn, components: [look] })
    ).not.toBe(key);
    expect(
      pictureKey(["Button", "primary"], { ...drawnIn, canvas: "c_2" })
    ).not.toBe(key);
  });

  it("writes a design system out once for every option of a menu", () => {
    let written = 0;
    const counted = {
      toJSON: () => {
        written += 1;
        return ds;
      },
    } as never;
    const keys = ["sm", "md", "lg"].map((size) =>
      pictureKey(["Button", size], { ...drawnIn, designSystem: counted })
    );
    expect(new Set(keys).size).toBe(3);
    expect(keys[0]).toBe(
      pictureKey(["Button", "sm"], { ...drawnIn, designSystem: ds })
    );
    expect(written).toBe(1);
  });
});
