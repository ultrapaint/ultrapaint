// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SYSTEM_COMPONENT_VIEWS } from "../../components.tsx";
import { press, pressKey, settled } from "../../testing/controls.ts";
import {
  clearFrames,
  draw,
  frame,
  type TestFrame,
} from "../../testing/frame.tsx";

const viewOf = (name: string) =>
  SYSTEM_COMPONENT_VIEWS[name] as (
    props: Record<string, unknown>
  ) => React.ReactNode;
const Carousel = viewOf("Carousel");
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
});
