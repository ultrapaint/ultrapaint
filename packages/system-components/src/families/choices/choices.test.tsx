// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  onTestFinished,
  vi,
} from "vitest";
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
const Field = viewOf("Field");
const Toggle = viewOf("Toggle");
const ToggleGroup = viewOf("ToggleGroup");
const SegmentedControl = viewOf("SegmentedControl");
const Slider = viewOf("Slider");
const Rating = viewOf("Rating");
const RadioGroup = viewOf("RadioGroup");

const part = (at: TestFrame, slot: string) =>
  at.shadow.querySelector<HTMLElement>(`[data-slot="${slot}"]`);
const parts = (at: TestFrame, slot: string) => [
  ...at.shadow.querySelectorAll<HTMLElement>(`[data-slot="${slot}"]`),
];
/** What a control's accessible name is, by the element that labels it. */
const nameOf = (at: TestFrame, control: Element | null | undefined) =>
  at.shadow.getElementById(control?.getAttribute("aria-labelledby") ?? "")
    ?.textContent;

// fake clock: ui-sdk moves the focus and settles a drag a frame after the event.
beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(async () => {
  clearFrames();
  await settled();
  vi.useRealTimers();
});

describe("a toggle", () => {
  const isOn = (at: TestFrame) =>
    part(at, "root")?.getAttribute("aria-pressed");

  it("is on as the design says, and a press turns it off and on in a running frame", async () => {
    const at = frame();
    draw(at, true, <Toggle pressed>Bold</Toggle>);
    expect(isOn(at)).toBe("true");
    await press(part(at, "root"));
    expect(isOn(at)).toBe("false");
    await press(part(at, "root"));
    expect(isOn(at)).toBe("true");
  });

  it("takes no press while it is disabled", async () => {
    const at = frame();
    draw(at, true, <Toggle disabled>Bold</Toggle>);
    await press(part(at, "root"));
    expect(isOn(at)).toBe("false");
  });
});

describe("a toggle group", () => {
  const STYLES = ["Bold", "Italic", "Underline"];
  const on = (at: TestFrame) =>
    parts(at, "toggle-group-item")
      .filter((toggle) => toggle.getAttribute("aria-pressed") === "true")
      .map((toggle) => toggle.textContent);
  const item = (at: TestFrame, label: string) =>
    parts(at, "toggle-group-item").find((i) => i.textContent === label) ?? null;

  it("is named by its label, and turns its items on and off one by one when several may be on", async () => {
    const at = frame();
    draw(
      at,
      true,
      <ToggleGroup
        items={STYLES}
        label="Style"
        multiple
        value={["Bold", "Italic"]}
      />
    );
    expect(nameOf(at, part(at, "toggle-group"))).toBe("Style");
    expect(on(at)).toEqual(["Bold", "Italic"]);
    await press(item(at, "Underline"));
    await press(item(at, "Bold"));
    expect(on(at)).toEqual(["Italic", "Underline"]);
  });

  it("keeps one item on when only one may be, the design's first of several", async () => {
    const at = frame();
    draw(at, true, <ToggleGroup items={STYLES} value={["Italic", "Bold"]} />);
    expect(on(at)).toEqual(["Italic"]);
    await press(item(at, "Underline"));
    expect(on(at)).toEqual(["Underline"]);
  });

  it("reads a single label as its value, as a list's string is", () => {
    const at = frame();
    draw(at, false, <ToggleGroup items="Bold, Italic" value="Italic" />);
    expect(on(at)).toEqual(["Italic"]);
  });

  it("leaves out of its value what is none of its items", () => {
    const at = frame();
    draw(at, false, <ToggleGroup items={STYLES} value={["Strike", "Bold"]} />);
    expect(on(at)).toEqual(["Bold"]);
  });

  it("moves the focus between its items with the arrow keys", async () => {
    const at = frame();
    draw(at, true, <ToggleGroup items={STYLES} />);
    item(at, "Bold")?.focus();
    await pressKey("ArrowRight", at.shadow);
    expect(at.shadow.activeElement?.textContent).toBe("Italic");
  });
});

describe("a segmented control", () => {
  const VIEWS = ["Day", "Week", "Month"];
  const picked = (at: TestFrame) =>
    parts(at, "segmented-control-item")
      .filter((s) => s.getAttribute("aria-checked") === "true")
      .map((s) => s.textContent);

  it("starts on the design's segment, and a press or an arrow key picks another", async () => {
    const at = frame();
    draw(
      at,
      true,
      <SegmentedControl items={VIEWS} label="Range" value="Week" />
    );
    expect(nameOf(at, part(at, "segmented-control"))).toBe("Range");
    expect(picked(at)).toEqual(["Week"]);
    await press(parts(at, "segmented-control-item")[2] ?? null);
    expect(picked(at)).toEqual(["Month"]);
    parts(at, "segmented-control-item")[2]?.focus();
    await pressKey("ArrowLeft", at.shadow);
    expect(picked(at)).toEqual(["Week"]);
  });

  it.each([undefined, "Year"])(
    "starts on its first segment when the design picks none of them (%s)",
    (value) => {
      const at = frame();
      draw(at, false, <SegmentedControl items={VIEWS} value={value} />);
      expect(picked(at)).toEqual(["Day"]);
    }
  );
});

describe("a slider", () => {
  const input = (at: TestFrame) =>
    at.shadow.querySelector<HTMLInputElement>('input[type="range"]');

  it("stands at the design's value, named by its label, its value written when asked", () => {
    const at = frame();
    draw(at, false, <Slider label="Volume" showValue value={40} />);
    expect(input(at)?.value).toBe("40");
    expect(nameOf(at, input(at))).toBe("Volume");
    expect(part(at, "slider-value")?.textContent).toBe("40");
    expect(part(at, "slider-indicator")?.style.width).toBe("40%");
    draw(at, false, <Slider label="Volume" value={40} />);
    expect(part(at, "slider-value")).toBeNull();
  });

  it("moves by its step with the arrow keys in a running frame, and stops at its ends", async () => {
    const at = frame();
    draw(at, true, <Slider max={10} min={0} showValue step={5} value={5} />);
    input(at)?.focus();
    await pressKey("ArrowRight", at.shadow);
    expect(part(at, "slider-value")?.textContent).toBe("10");
    await pressKey("ArrowRight", at.shadow);
    expect(part(at, "slider-value")?.textContent).toBe("10");
  });

  it("shows on its thumb that the keys have the focus, where its look draws it", () => {
    // Drawn in the page: in a shadow root, happy-dom finds no element `:focus-visible`.
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    onTestFinished(() => {
      act(() => root.unmount());
      host.remove();
    });
    act(() => root.render(<Slider value={5} />));
    const marked = () =>
      host
        .querySelector('[data-slot="slider-thumb"]')
        ?.hasAttribute("data-focus-visible");
    expect(marked()).toBe(false);
    act(() => host.querySelector("input")?.focus());
    expect(marked()).toBe(true);
  });
});

describe("a radio group", () => {
  const ALERTS = ["Sound", "Vibrate", "Silent"];
  const words = (at: TestFrame, label: string) =>
    parts(at, "radio-label").find((one) => one.textContent === label) ?? null;
  const labelOf = (radio: Element | null | undefined) =>
    radio?.closest("label")?.textContent;
  const chosen = (at: TestFrame) =>
    labelOf(at.shadow.querySelector('[role="radio"][aria-checked="true"]'));
  const focused = (at: TestFrame) => labelOf(at.shadow.activeElement);

  it("focuses the option whose words are pressed, so the arrow keys go on from it", async () => {
    const at = frame();
    draw(at, true, <RadioGroup items={ALERTS} value="Sound" />);
    await settled();
    await press(words(at, "Silent"));
    expect(chosen(at)).toBe("Silent");
    expect(focused(at)).toBe("Silent");
    await pressKey("ArrowLeft", at.shadow);
    expect(chosen(at)).toBe("Vibrate");
    expect(focused(at)).toBe("Vibrate");
  });

  it("takes no focus from its words when it is disabled", async () => {
    const at = frame();
    draw(at, true, <RadioGroup disabled items={ALERTS} value="Sound" />);
    await settled();
    await press(words(at, "Silent"));
    expect(chosen(at)).toBe("Sound");
    expect(at.shadow.activeElement).toBeNull();
  });
});

describe("a rating", () => {
  /** How full each star is, from 0 to 1. */
  const stars = (at: TestFrame) =>
    parts(at, "rating-item").map((star) =>
      Number(star.style.getPropertyValue("--rating-fill"))
    );
  const score = (at: TestFrame, name: string) =>
    at.shadow.querySelector(`[role="radio"][aria-label="${name}"]`);

  it("fills as many stars as the design says, half a star by halves", () => {
    const at = frame();
    draw(at, false, <Rating label="Quality" value={3} />);
    expect(stars(at)).toEqual([1, 1, 1, 0, 0]);
    expect(nameOf(at, part(at, "rating"))).toBe("Quality");
    draw(at, false, <Rating halves max={3} value={1.5} />);
    expect(stars(at)).toEqual([1, 0.5, 0]);
  });

  it("takes the star pressed in a running frame", async () => {
    const at = frame();
    draw(at, true, <Rating value={2} />);
    await press(score(at, "4 stars"));
    expect(stars(at)).toEqual([1, 1, 1, 1, 0]);
  });

  it("gives a score its step can give, a whole star without halves", () => {
    const at = frame();
    draw(at, false, <Rating max={3} value={1.6} />);
    expect(stars(at)).toEqual([1, 1, 0]);
    expect(score(at, "2 stars")?.getAttribute("aria-checked")).toBe("true");
  });

  it("is a picture named by its score when it is read-only, an average as it is", () => {
    const at = frame();
    draw(at, true, <Rating label="Quality" max={3} readOnly value={2.5} />);
    const rating = part(at, "rating");
    expect(rating?.getAttribute("role")).toBe("img");
    expect(rating?.getAttribute("aria-label")).toBe("2.5 stars");
    expect(stars(at)).toEqual([1, 1, 0.5]);
  });
});

describe("a control in a field", () => {
  /** ui-sdk finds a field's control once its handlers are bound, in a microtask. */
  const inField = async (
    control: React.ReactNode,
    disabled = false,
    label = "Range"
  ) => {
    const at = frame();
    draw(
      at,
      true,
      <Field disabled={disabled} label={label}>
        {control}
      </Field>
    );
    await settled();
    return at;
  };
  const OPTIONS = ["Day", "Week"];

  it.each([
    { control: <ToggleGroup items={OPTIONS} />, slot: "toggle-group" },
    {
      control: <SegmentedControl items={OPTIONS} />,
      slot: "segmented-control",
    },
    { control: <Rating />, slot: "rating" },
  ])("is named by the field's label ($slot)", async ({ control, slot }) => {
    const at = await inField(control);
    expect(nameOf(at, part(at, slot))).toBe("Range");
    expect(part(at, slot)?.hasAttribute("aria-label")).toBe(false);
  });

  it.each([
    { control: <ToggleGroup items={OPTIONS} />, name: "Options" },
    { control: <SegmentedControl items={OPTIONS} />, name: "Options" },
    { control: <Rating />, name: "Rating" },
  ])(
    "keeps a name of its own where the field has no label ($name)",
    async ({ control, name }) => {
      const at = await inField(control, false, "");
      expect(at.body.querySelector(`[aria-label="${name}"]`)).not.toBeNull();
      expect(at.body.querySelector("[aria-labelledby]")).toBeNull();
    }
  );

  it("is named by the field's label and its score, for a rating that is shown", async () => {
    const at = await inField(<Rating readOnly value={2.5} />);
    const rating = part(at, "rating");
    const [label, own] = (rating?.getAttribute("aria-labelledby") ?? "").split(
      " "
    );
    expect(at.shadow.getElementById(label ?? "")?.textContent).toBe("Range");
    expect(own).toBe(rating?.id);
    expect(rating?.getAttribute("aria-label")).toBe("2.5 stars");
  });

  it.each([
    { control: <ToggleGroup items={OPTIONS} />, slot: "toggle-group-item" },
    {
      control: <SegmentedControl items={OPTIONS} />,
      slot: "segmented-control-item",
    },
    { control: <Toggle>Bold</Toggle>, slot: "root" },
  ])("is disabled with the field ($slot)", async ({ control, slot }) => {
    const at = await inField(control, true);
    expect(parts(at, slot).at(-1)?.hasAttribute("data-disabled")).toBe(true);
  });
});
