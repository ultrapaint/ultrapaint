// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import { settled } from "@ultrapaint/system-components/testing/controls";
import { act, type ComponentProps, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { typed } from "../testing/typed.ts";
import { NumberField, settle } from "./number-field.tsx";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const host = document.createElement("div");
document.body.append(host);
const root = createRoot(host);

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  act(() => root.render(null));
  vi.useRealTimers();
});

type Props = Partial<ComponentProps<typeof NumberField>>;

/** The field over a value of its own, and every value it committed. */
const field = async (props: Props = {}) => {
  const committed: (number | undefined)[] = [];
  const Held = () => {
    const [value, setValue] = useState(props.value);
    return (
      <NumberField
        label="W"
        title="Width"
        {...props}
        onCommit={(next) => {
          committed.push(next);
          setValue(next);
        }}
        value={value}
      />
    );
  };
  act(() => root.render(<Held />));
  await settled();
  const input = host.querySelector(
    'input[aria-label="Width"]'
  ) as HTMLInputElement;
  const handle = host.querySelector(
    "[data-slot=number-input-scrub-area]"
  ) as HTMLElement;

  const key = async (
    type: "keydown" | "keyup",
    name: string,
    keys: KeyboardEventInit = {}
  ) => {
    act(() => {
      input.dispatchEvent(
        new KeyboardEvent(type, {
          bubbles: true,
          cancelable: true,
          key: name,
          ...keys,
        })
      );
    });
    await settled();
  };

  const point = (type: string, x: number, keys: PointerEventInit = {}) =>
    act(() => {
      (type === "pointerdown" ? handle : document).dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          buttons: type === "pointerup" ? 0 : 1,
          cancelable: true,
          clientX: x,
          isPrimary: true,
          pointerId: 1,
          pointerType: "mouse",
          ...keys,
        })
      );
    });

  return {
    committed,
    input,
    key,
    /** Leaves the field, as a press elsewhere does. */
    leave: async () => {
      act(() => input.blur());
      await settled();
    },
    point,
    press: async (name: string, keys?: KeyboardEventInit) => {
      await key("keydown", name, keys);
      await key("keyup", name, keys);
    },
    type: async (text: string) => {
      act(() => input.focus());
      act(() => typed(input, text));
      await settled();
    },
  };
};

describe("a number typed", () => {
  it("is committed with Enter, which leaves the field", async () => {
    const { committed, input, press, type } = await field({ value: 5 });
    await type("12");
    expect(committed).toEqual([]);
    await press("Enter");
    expect(committed).toEqual([12]);
    expect(document.activeElement).not.toBe(input);
  });

  it("is committed on leaving the field", async () => {
    const { committed, leave, type } = await field({ value: 5 });
    await type("12");
    await leave();
    expect(committed).toEqual([12]);
  });

  it("is kept as typed in a field that steps by more", async () => {
    const { committed, input, press, type } = await field({
      step: 10,
      value: 20,
    });
    await type("13");
    await press("Enter");
    expect(committed).toEqual([13]);
    expect(input.value).toBe("13");
  });

  it("takes a comma for the decimal point", async () => {
    const { committed, press, type } = await field({ value: 1 });
    await type("2,5");
    await press("Enter");
    expect(committed).toEqual([2.5]);
  });

  it("is held between the bounds", async () => {
    const { committed, input, press, type } = await field({
      max: 100,
      min: 0,
      value: 50,
    });
    await type("500");
    await press("Enter");
    expect(committed).toEqual([100]);
    expect(input.value).toBe("100");
  });

  it("is let go with Escape, whatever was typed", async () => {
    const { committed, input, press, type } = await field({
      max: 100,
      value: 50,
    });
    await type("30");
    await press("Escape");
    await type("500");
    await press("Escape");
    expect(committed).toEqual([]);
    expect(input.value).toBe("50");
    expect(document.activeElement).not.toBe(input);
  });

  it("shows thousands with no separator", async () => {
    const { input } = await field({ value: 1200.5 });
    expect(input.value).toBe("1200.5");
  });
});

describe("an emptied number field", () => {
  it("unsets an optional value and shows what it is when unset", async () => {
    const { committed, input, leave, type } = await field({
      optional: true,
      placeholder: "8",
      value: 5,
    });
    await type("");
    await leave();
    expect(committed).toEqual([undefined]);
    expect(input.value).toBe("");
    expect(input.placeholder).toBe("8");
  });

  it("goes back to the value of a field that always has one", async () => {
    const { committed, input, leave, type } = await field({ value: 5 });
    await type("");
    await leave();
    expect(committed).toEqual([]);
    expect(input.value).toBe("5");
  });
});

it("shows its unit after the value, which is typed without it", async () => {
  const { committed, input, leave, type } = await field({
    suffix: "ms",
    value: 200,
  });
  expect(input.value).toBe("200");
  expect(input.closest("[title=Width]")?.textContent).toContain("ms");
  await type("250");
  await leave();
  expect(committed).toEqual([250]);
});

describe("a number field's keys", () => {
  it("step it by a step, ten with Shift and the fine one with Alt", async () => {
    const { committed, press } = await field({ fine: 1, step: 10, value: 3 });
    await press("ArrowUp");
    await press("ArrowUp", { shiftKey: true });
    await press("ArrowDown", { altKey: true });
    expect(committed).toEqual([13, 113, 112]);
  });

  it("commit once for a key held, when it is let go", async () => {
    const { committed, input, key } = await field({ value: 1 });
    await key("keydown", "ArrowUp");
    await key("keydown", "ArrowUp", { repeat: true });
    await key("keydown", "ArrowUp", { repeat: true });
    expect(input.value).toBe("4");
    expect(committed).toEqual([]);
    await key("keyup", "ArrowUp");
    expect(committed).toEqual([4]);
  });

  it("step from what is typed", async () => {
    const { committed, press, type } = await field({ step: 10, value: 1 });
    await type("23");
    await press("ArrowUp");
    expect(committed).toEqual([33]);
  });

  it("step an unset value from what it is when unset, within its bounds", async () => {
    const { committed, press } = await field({
      max: 60,
      min: 3,
      optional: true,
      placeholder: "5",
      value: undefined,
    });
    await press("ArrowUp");
    expect(committed).toEqual([6]);
  });

  it("move the caret with Home and End, and leave the value", async () => {
    const { committed, input, press } = await field({
      max: 100,
      min: 0,
      value: 50,
    });
    act(() => input.focus());
    await press("End");
    expect([input.selectionStart, input.selectionEnd]).toEqual([2, 2]);
    await press("Home", { shiftKey: true });
    expect([input.selectionStart, input.selectionEnd]).toEqual([0, 2]);
    await press("Home");
    expect([input.selectionStart, input.selectionEnd]).toEqual([0, 0]);
    expect(input.value).toBe("50");
    expect(committed).toEqual([]);
  });

  it("stop at the bounds", async () => {
    const { committed, press } = await field({ max: 1, step: 0.2, value: 0.9 });
    await press("ArrowUp");
    await press("ArrowUp");
    expect(committed).toEqual([1]);
  });
});

describe("a number field's label", () => {
  it("scrubs a step a pixel and commits once when let go", async () => {
    const { committed, input, point } = await field({ step: 10, value: 5 });
    point("pointerdown", 100);
    point("pointermove", 104);
    await settled();
    expect(input.value).toBe("45");
    point("pointermove", 98);
    await settled();
    expect(input.value).toBe("-15");
    expect(committed).toEqual([]);
    point("pointerup", 98);
    expect(committed).toEqual([-15]);
  });

  it("takes a move and its release that come in one frame", async () => {
    const { committed, point } = await field({ value: 5 });
    point("pointerdown", 100);
    point("pointermove", 107);
    point("pointerup", 107);
    expect(committed).toEqual([12]);
  });

  it("scrubs by ten with Shift from there on, and finely with Alt", async () => {
    const { committed, point } = await field({ value: 0 });
    point("pointerdown", 100);
    point("pointermove", 105);
    await settled();
    point("pointermove", 107, { shiftKey: true });
    await settled();
    point("pointermove", 110, { altKey: true });
    point("pointerup", 110);
    expect(committed).toEqual([25.3]);
  });

  it("scrubs an unset value from what it is when unset", async () => {
    const { committed, point } = await field({
      max: 60,
      min: 3,
      optional: true,
      placeholder: "20",
      value: undefined,
    });
    point("pointerdown", 100);
    point("pointermove", 104);
    await settled();
    point("pointermove", 105);
    point("pointerup", 105);
    expect(committed).toEqual([25]);
  });

  it("leaves the value as it was when the scrub is interrupted", async () => {
    const { committed, input, point } = await field({ value: 5 });
    point("pointerdown", 100);
    point("pointermove", 120);
    await settled();
    point("pointercancel", 120);
    await settled();
    expect(committed).toEqual([]);
    expect(input.value).toBe("5");
  });
});

describe("a disabled number field", () => {
  it("is neither typed nor scrubbed, and its title says why", async () => {
    const { committed, input, point } = await field({
      disabled: true,
      title: "Width",
      value: 5,
    });
    expect(input.disabled).toBe(true);
    expect(input.closest("[title]")?.getAttribute("title")).toBe("Width");
    point("pointerdown", 100);
    point("pointermove", 120);
    point("pointerup", 120);
    expect(committed).toEqual([]);
  });
});

describe("a number field's value", () => {
  it("settles on the fine step, within the bounds", () => {
    expect(settle(0.1 + 0.2, { fine: 0.01 })).toBe(0.3);
    expect(settle(1.4, { fine: 0.01, max: 1, min: 0 })).toBe(1);
    expect(settle(-3, { fine: 1, min: 0 })).toBe(0);
  });
});
