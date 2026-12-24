// @vitest-environment happy-dom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SYSTEM_COMPONENT_VIEWS } from "../../components.tsx";
import { press, pressKey, settled } from "../../testing/controls.ts";
import {
  clearFrames,
  draw,
  frame,
  type TestFrame,
} from "../../testing/frame.tsx";

/** A picture written in the page, which loads nothing. */
const DRAWN_PICTURE_RE = /^data:image\/svg\+xml,/;

const viewOf = (name: string) =>
  SYSTEM_COMPONENT_VIEWS[name] as (
    props: Record<string, unknown>
  ) => React.ReactNode;
const Carousel = viewOf("Carousel");
const ImageCropper = viewOf("ImageCropper");
const Resizable = viewOf("Resizable");
const ScrollArea = viewOf("ScrollArea");

const all = (at: TestFrame, slot: string) => [
  ...at.shadow.querySelectorAll<HTMLElement>(`[data-slot="${slot}"]`),
];
const part = (at: TestFrame, slot: string) => all(at, slot)[0] ?? null;
const words = (at: TestFrame, slot: string) =>
  all(at, slot).map((el) => el.textContent);
const drawn = async (interactive: boolean, view: React.ReactNode) => {
  const at = frame();
  draw(at, interactive, view);
  await settled();
  return at;
};

// fake clock: ui-sdk moves the focus and measures a frame after the event.
beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(async () => {
  clearFrames();
  await settled();
  vi.useRealTimers();
});

describe("a carousel", () => {
  const slides = ["One", "Two", "Three"].map((s) => <b key={s}>{s}</b>);
  // happy-dom lays nothing out, where every slide measures nothing: with its viewport not drawn,
  // ui-sdk measures none and goes by the pages there are.
  beforeEach(() => {
    vi.spyOn(Element.prototype, "checkVisibility").mockReturnValue(false);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });
  /** Which of its dots is on, counted from 1. */
  const page = (at: TestFrame) =>
    all(at, "carousel-indicator").findIndex((el) =>
      el.hasAttribute("data-selected")
    ) + 1;

  it("puts each child in a slide of its own, and as many on a page as it is told", async () => {
    const at = await drawn(
      false,
      <Carousel slidesPerPage={2}>{slides}</Carousel>
    );
    expect(words(at, "carousel-item")).toEqual(["One", "Two", "Three"]);
    expect(words(at, "carousel-page")).toEqual(["OneTwo", "Three"]);
    expect(all(at, "carousel-indicator")).toHaveLength(2);
  });

  it("shows the page its design says, the last one where it says one past it", async () => {
    const second = await drawn(false, <Carousel page={2}>{slides}</Carousel>);
    const past = await drawn(false, <Carousel page={9}>{slides}</Carousel>);
    expect([page(second), page(past)]).toEqual([2, 3]);
  });

  it("shows where its slides go while it has none", async () => {
    const at = await drawn(false, <Carousel />);
    expect(words(at, "carousel-item")).toEqual(["", "", ""]);
  });

  it("draws no controls for a single page", async () => {
    const at = await drawn(false, <Carousel>{slides[0]}</Carousel>);
    expect(all(at, "carousel-controls")).toEqual([]);
  });

  it("moves by its arrows and its dots in a running frame", async () => {
    const at = await drawn(true, <Carousel>{slides}</Carousel>);
    await press(part(at, "carousel-next"));
    expect(page(at)).toBe(2);
    await press(all(at, "carousel-indicator")[2] ?? null);
    expect(page(at)).toBe(3);
  });

  it("stays on its page while it is designed", async () => {
    const at = await drawn(false, <Carousel>{slides}</Carousel>);
    await press(part(at, "carousel-next"));
    expect(page(at)).toBe(1);
  });
});

describe("a scroll area", () => {
  it.each([
    { bars: ["vertical"], orientation: undefined },
    { bars: ["horizontal"], orientation: "horizontal" },
    { bars: ["vertical", "horizontal"], orientation: "both" },
  ])(
    "has a bar for each way it scrolls: $bars",
    async ({ bars, orientation }) => {
      const at = await drawn(
        false,
        <ScrollArea orientation={orientation} type="always">
          Content
        </ScrollArea>
      );
      expect(
        all(at, "scroll-area-scrollbar").map((el) => el.dataset.orientation)
      ).toEqual(bars);
    }
  );
});

describe("resizable panels", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });
  /** The first panel's share, as the handle says it. */
  const share = (at: TestFrame) =>
    part(at, "resizable-handle")?.getAttribute("aria-valuenow");
  const panels = (props: Record<string, unknown>) => (
    <Resizable {...props} slots={{ "resizable-end": "Preview" }}>
      Files
    </Resizable>
  );

  it("draws the children in the first and what is marked for it in the second", async () => {
    const at = await drawn(false, panels({ split: 30 }));
    expect(words(at, "resizable-start")).toEqual(["Files"]);
    expect(words(at, "resizable-end")).toEqual(["Preview"]);
    expect(share(at)).toBe("30");
  });

  it("gives neither less than the least one gets", async () => {
    const at = await drawn(false, panels({ minSize: 20, split: 95 }));
    expect(share(at)).toBe("80");
  });

  it("shares the space out by the arrow keys in a running frame", async () => {
    const at = await drawn(true, panels({ split: 30 }));
    part(at, "resizable-handle")?.focus();
    await pressKey("ArrowRight", at.shadow);
    expect(share(at)).toBe("31");
  });

  it("moves nothing where it is disabled", async () => {
    const at = await drawn(true, panels({ disabled: true, split: 30 }));
    part(at, "resizable-handle")?.focus();
    await pressKey("ArrowRight", at.shadow);
    expect(share(at)).toBe("30");
  });

  it("looks for its handle under a pointer on the frame itself, which a browser gives for the document and for the frame alike", async () => {
    const at = await drawn(true, panels({ split: 30 }));
    const { host } = at.shadow;
    vi.spyOn(document, "elementFromPoint").mockReturnValue(host);
    const inFrame = vi.fn(() => host);
    at.shadow.elementFromPoint = inFrame;
    host.dispatchEvent(
      new PointerEvent("pointermove", { bubbles: true, pointerType: "mouse" })
    );
    await settled();
    expect(inFrame).toHaveBeenCalledTimes(1);
  });
});

describe("an image cropper", () => {
  const PICTURE = "https://example.com/hills.jpg";
  const SIZE = { height: 400, width: 600 };
  /** happy-dom loads no pictures: this one is, at a size of its own, in an area of 300 by 200. */
  beforeEach(() => {
    const picture = HTMLImageElement.prototype;
    vi.spyOn(picture, "complete", "get").mockReturnValue(true);
    vi.spyOn(picture, "naturalWidth", "get").mockReturnValue(SIZE.width);
    vi.spyOn(picture, "naturalHeight", "get").mockReturnValue(SIZE.height);
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(300);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(200);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });
  const picture = (at: TestFrame) => part(at, "image-cropper-image");
  /** Where the crop is, as it is drawn. */
  const crop = (at: TestFrame) =>
    part(at, "image-cropper-selection")?.getAttribute("style");

  it("is sized from its edges and corners in a box, and has no handles in a frame", async () => {
    const box = await drawn(false, <ImageCropper src={PICTURE} />);
    expect(all(box, "image-cropper-handle")).toHaveLength(8);
    const framed = await drawn(
      false,
      <ImageCropper mode="frame" src={PICTURE} />
    );
    expect(all(framed, "image-cropper-handle")).toHaveLength(0);
  });

  it("is named by what its picture is", async () => {
    const at = await drawn(false, <ImageCropper alt="Hills" src={PICTURE} />);
    expect(part(at, "root")?.getAttribute("aria-label")).toBe("Hills");
    expect(picture(at)?.getAttribute("alt")).toBe("Hills");
  });

  it("draws a picture of its own while it is given none", async () => {
    const at = await drawn(false, <ImageCropper />);
    expect(picture(at)?.getAttribute("src")).toMatch(DRAWN_PICTURE_RE);
  });

  it("moves the crop by the arrow keys in a running frame", async () => {
    const at = await drawn(
      true,
      <ImageCropper aspectRatio={1} src={PICTURE} />
    );
    const before = crop(at);
    part(at, "image-cropper-selection")?.focus();
    await pressKey("ArrowRight", at.shadow);
    expect(crop(at)).not.toBe(before);
  });

  it.each([
    { disabled: false, name: "turns its picture by a button", turns: true },
    { disabled: true, name: "keeps its picture as it is", turns: false },
  ])(
    "$name in a running frame, disabled being $disabled",
    async ({ disabled, turns }) => {
      const at = await drawn(
        true,
        <ImageCropper aspectRatio={1} disabled={disabled} src={PICTURE} />
      );
      const before = picture(at)?.getAttribute("style");
      await press(part(at, "image-cropper-rotate"));
      expect(picture(at)?.getAttribute("style") !== before).toBe(turns);
    }
  );

  it.each([
    { from: { mode: "frame" }, to: {} },
    { from: { aspectRatio: 1 }, to: { aspectRatio: 1.5 } },
  ])(
    "draws the crop its props give, whatever they were: $from to $to",
    async ({ from, to }) => {
      const at = await drawn(false, <ImageCropper {...from} src={PICTURE} />);
      draw(at, false, <ImageCropper {...to} src={PICTURE} />);
      await settled();
      const anew = await drawn(false, <ImageCropper {...to} src={PICTURE} />);
      expect(crop(at)).toBe(crop(anew));
    }
  );

  it("is cropped to a square for a circle that is given no ratio", async () => {
    const circle = await drawn(
      false,
      <ImageCropper shape="circle" src={PICTURE} />
    );
    const square = await drawn(
      false,
      <ImageCropper aspectRatio={1} src={PICTURE} />
    );
    expect(crop(circle)).toBe(crop(square));
  });

  it("has the design's crop again once it no longer runs", async () => {
    const view = <ImageCropper aspectRatio={1} src={PICTURE} />;
    const at = await drawn(false, view);
    const designed = crop(at);
    draw(at, true, view);
    await settled();
    part(at, "image-cropper-selection")?.focus();
    await pressKey("ArrowRight", at.shadow);
    draw(at, false, view);
    await settled();
    expect(crop(at)).toBe(designed);
  });

  it.each([{ zoom: 0.25 }, { zoom: 1 }, { zoom: 2 }])(
    "moves the crop as far as the pointer goes on the screen, at $zoom",
    async ({ zoom }) => {
      vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(
        300
      );
      vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(
        new DOMRect(0, 0, 300 * zoom, 200 * zoom)
      );
      const at = await drawn(
        true,
        <ImageCropper aspectRatio={1} src={PICTURE} />
      );
      const left = () =>
        Number.parseFloat(
          part(at, "image-cropper-selection")?.style.left ?? ""
        );
      const before = left();
      const send = (type: string, clientX: number) =>
        act(() => {
          part(at, "image-cropper-selection")?.dispatchEvent(
            new PointerEvent(type, {
              bubbles: true,
              button: 0,
              buttons: 1,
              cancelable: true,
              clientX,
              clientY: 0,
              composed: true,
              pointerId: 1,
              pointerType: "mouse",
            })
          );
        });
      send("pointerdown", 0);
      send("pointermove", 10 * zoom);
      send("pointermove", 20 * zoom);
      await settled();
      expect(left() - before).toBeCloseTo(20);
      send("pointerup", 20 * zoom);
    }
  );

  it.each([
    { ctrlKey: false, name: "a wheel zooms", zooms: true },
    {
      ctrlKey: true,
      name: "a pinch, the canvas's, does not zoom",
      zooms: false,
    },
  ])("$name the picture under a frame", async ({ ctrlKey, zooms }) => {
    const at = await drawn(true, <ImageCropper mode="frame" src={PICTURE} />);
    const before = picture(at)?.getAttribute("style");
    const wheel = new WheelEvent("wheel", {
      bubbles: true,
      cancelable: true,
      composed: true,
      deltaY: -40,
    });
    // happy-dom's has no place and no keys.
    Object.assign(wheel, { clientX: 150, clientY: 100, ctrlKey });
    act(() => {
      part(at, "image-cropper-viewport")?.dispatchEvent(wheel);
    });
    await settled();
    expect(picture(at)?.getAttribute("style") !== before).toBe(zooms);
  });
});
