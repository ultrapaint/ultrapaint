// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import {
  type DesignSystem,
  emptyDesignSystem,
} from "@ultrapaint/contracts/design-system";
import { parseColor } from "@ultrapaint/contracts/token-value";
import { settled } from "@ultrapaint/system-components/testing/controls";
import { act, type ComponentProps, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useDesignSystem } from "../state/design-system.ts";
import { typed } from "../testing/typed.ts";
import { ColorPick } from "./color-pick.tsx";

vi.mock(
  "../state/connection.ts",
  async () => (await import("../testing/fake-api.ts")).connectionModule
);

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const host = document.createElement("div");
document.body.append(host);
const root = createRoot(host);
const initialDesignSystem = useDesignSystem.getState();

const OKLCH_CHROMA_RE = /^oklch\([\d.]+ 0\.3 [\d.]+\)$/;

/** Greener than sRGB shows. */
const WIDE = "oklch(0.8 0.28 145)";

const SYSTEM: DesignSystem = {
  ...emptyDesignSystem(),
  colors: [
    {
      name: "Brand",
      tokens: [
        { name: "color-lime", value: WIDE },
        { name: "color-link", value: "var(--color-blue-500)" },
        { name: "color-mixed", value: "color-mix(in srgb, red, blue)" },
      ],
    },
    {
      name: "blue",
      tokens: [
        {
          name: "color-blue-100",
          value: "#dbeafe",
          values: { dark: "#172554" },
        },
        { name: "color-blue-500", value: "#3b82f6" },
        { name: "color-blue-900", value: "#1e3a8a" },
      ],
    },
  ],
  themes: ["light", "dark"],
};

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(async () => {
  act(() => root.render(null));
  await settled();
  useDesignSystem.setState(initialDesignSystem, true);
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const inPicker = (name: string) => {
  const found = document.querySelector<HTMLElement>(
    `[data-slot=popover-content] [aria-label="${name}"]`
  );
  if (!found) {
    throw new Error(`nothing in the picker is called ${name}`);
  }
  return found;
};

/** A channel's number, whose slider goes by the same name. */
const channel = (name: string) => {
  const found = document.querySelector<HTMLInputElement>(
    `[data-slot=popover-content] input[aria-label="${name}"]`
  );
  if (!found) {
    throw new Error(`no channel ${name}`);
  }
  return found;
};

const press = async (el: HTMLElement) => {
  act(() => el.click());
  await settled();
};

const key = async (
  el: HTMLElement,
  type: "keydown" | "keyup",
  name: string
) => {
  act(() => {
    el.dispatchEvent(
      new KeyboardEvent(type, { bubbles: true, cancelable: true, key: name })
    );
  });
  await settled();
};

const thumbs = () => [
  ...document.querySelectorAll<HTMLElement>(
    "[data-slot=popover-content] [role=slider]"
  ),
];

/** The pointer on the hue's slider, 200 pixels long, or let go of it. */
const drag = async (type: string, x: number) => {
  const slider = thumbs()[1]?.closest<HTMLElement>(
    "[data-slot=color-picker-slider]"
  );
  if (!slider) {
    throw new Error("no hue to drag");
  }
  slider.getBoundingClientRect = () => new DOMRect(0, 0, 200, 12);
  act(() => {
    (type === "pointerdown" ? slider : document).dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        buttons: type === "pointerup" ? 0 : 1,
        cancelable: true,
        clientX: x,
        isPrimary: true,
        pointerId: 1,
        pointerType: "mouse",
      })
    );
  });
  await settled();
};

const eyeDropper = () => {
  const button = document.querySelector<HTMLElement>(
    "[data-slot=color-picker-eye-dropper]"
  );
  if (!button) {
    throw new Error("no eyedropper");
  }
  return button;
};

/** The picker open over a value of its own, and all it said of it. */
const open = async (
  value: string | undefined,
  props: Partial<ComponentProps<typeof ColorPick>> = {}
) => {
  const said: [what: string, color: string | undefined][] = [];
  let given: (value: string) => void = () => undefined;
  const Held = () => {
    const [now, setNow] = useState(value);
    given = setNow;
    return (
      <ColorPick
        label="the fill"
        onCancel={(from) => said.push(["cancel", from])}
        onPreview={(color) => said.push(["preview", color])}
        onSet={(color) => {
          said.push(["set", color]);
          setNow(color);
        }}
        {...props}
        value={now}
      />
    );
  };
  act(() => root.render(<Held />));
  await settled();
  const trigger = host.querySelector<HTMLElement>(
    'button[aria-label="Pick the fill"]'
  );
  if (!trigger) {
    throw new Error("no swatch to open the picker from");
  }
  await press(trigger);
  return {
    become: async (next: string) => {
      act(() => given(next));
      await settled();
    },
    said,
    set: () => said.filter(([what]) => what === "set").map(([, c]) => c),
    trigger,
  };
};

describe("the picker of a colour field", () => {
  it("says nothing of the colour when it is opened and closed", async () => {
    const { said, trigger } = await open(WIDE);
    expect(channel("Chroma").value).toBe("0.28");
    await press(trigger);
    expect(document.querySelector("[data-slot=popover-content]")).toBeNull();
    expect(said).toEqual([]);
  });

  it("shows a wide colour's own channels, whatever screen it is on", async () => {
    await open(WIDE);
    expect(channel("Lightness").value).toBe("80");
    expect(channel("Chroma").value).toBe("0.28");
    expect(channel("Hue").value).toBe("145");
  });

  it("draws each step of a held key, and sets the colour once, when it is let go", async () => {
    const { said, set } = await open("oklch(0.6 0.1 30)");
    const [, hue] = thumbs();
    if (!hue) {
      throw new Error("no hue to step");
    }
    await key(hue, "keydown", "ArrowRight");
    await key(hue, "keydown", "ArrowRight");
    expect(said).toEqual([
      ["preview", "oklch(0.6 0.1 31)"],
      ["preview", "oklch(0.6 0.1 32)"],
    ]);
    await key(hue, "keyup", "ArrowRight");
    expect(set()).toEqual(["oklch(0.6 0.1 32)"]);
  });

  it("puts the colour back when a held key ends where it began", async () => {
    const { said } = await open("oklch(0.6 0.1 30)");
    const [, hue] = thumbs();
    if (!hue) {
      throw new Error("no hue to step");
    }
    await key(hue, "keydown", "ArrowRight");
    await key(hue, "keydown", "ArrowLeft");
    await key(hue, "keyup", "ArrowLeft");
    expect(said.at(-1)).toEqual(["cancel", "oklch(0.6 0.1 30)"]);
    expect(said.some(([what]) => what === "set")).toBe(false);
  });

  it("draws a slider dragged, and sets the colour once, when it is let go", async () => {
    const { said, set } = await open("oklch(0.6 0.1 30)");
    await drag("pointerdown", 50);
    await drag("pointermove", 100);
    expect(said.map(([what]) => what)).toEqual(["preview", "preview"]);
    expect(set()).toEqual([]);
    await drag("pointerup", 100);
    expect(set()).toEqual([said[1]?.[1]]);
  });

  it("puts the colour back when a drag is interrupted", async () => {
    const { said, set } = await open("oklch(0.6 0.1 30)");
    await drag("pointerdown", 50);
    await drag("pointercancel", 50);
    expect(said.at(-1)).toEqual(["cancel", "oklch(0.6 0.1 30)"]);
    expect(set()).toEqual([]);
  });

  it("puts the colour back when the picker closes in the middle of a drag", async () => {
    const { said, set } = await open("oklch(0.6 0.1 30)");
    await drag("pointerdown", 50);
    act(() => root.render(null));
    expect(said.at(-1)).toEqual(["cancel", "oklch(0.6 0.1 30)"]);
    expect(set()).toEqual([]);
  });

  it("takes a colour of the screen, where the browser can", async () => {
    vi.stubGlobal(
      "EyeDropper",
      class {
        open = () => Promise.resolve({ sRGBHex: "#ff0000" });
      }
    );
    const { set } = await open("#3b82f6");
    await press(eyeDropper());
    expect(set()).toEqual(["#ff0000"]);
  });

  it("takes none of the screen where the browser cannot", async () => {
    await open("#3b82f6");
    expect(eyeDropper().hasAttribute("disabled")).toBe(true);
  });

  it("writes the colour as the value was", async () => {
    const { set } = await open("#3B82F6");
    const opacity = thumbs().at(-1);
    if (!opacity) {
      throw new Error("no opacity to step");
    }
    await key(opacity, "keydown", "PageDown");
    await key(opacity, "keyup", "PageDown");
    expect(set()).toEqual(["#3B82F6E6"]);
  });

  it("takes a channel typed whole, past what sRGB shows", async () => {
    const { set } = await open("#3b82f6");
    const chroma = channel("Chroma");
    await act(() => {
      chroma.focus();
      typed(chroma, "0.3");
      chroma.blur();
      return Promise.resolve();
    });
    await settled();
    // A hex has no room for it, so it is no longer one.
    expect(set()).toEqual([expect.stringMatching(OKLCH_CHROMA_RE)]);
  });

  it("offers the design system's colours, a palette in a row of its own", async () => {
    useDesignSystem.setState({ saved: SYSTEM });
    await open("#ffffff");
    const list = inPicker("The design system's colours");
    const names = (el: Element) =>
      [...el.querySelectorAll("[role=option]")].map((o) =>
        o.getAttribute("aria-label")
      );
    // A mix is no plain colour to take.
    expect(names(list)).toEqual([
      "lime",
      "link",
      "blue-100",
      "blue-500",
      "blue-900",
    ]);
    expect(names(inPicker("blue"))).toEqual([
      "blue-100",
      "blue-500",
      "blue-900",
    ]);
  });

  it("offers them as they are in the theme the colour is of", async () => {
    useDesignSystem.setState({ saved: SYSTEM });
    const { set } = await open("#ffffff", { theme: "dark" });
    await press(inPicker("blue-100"));
    expect(set()).toEqual(["#172554"]);
  });

  it("takes a swatch in the value's notation, and a wide one whole", async () => {
    useDesignSystem.setState({ saved: SYSTEM });
    const { set } = await open("rgb(255 255 255)");
    await press(inPicker("link"));
    await press(inPicker("lime"));
    const [link, lime] = set();
    expect(link).toBe("rgb(59 130 246)");
    // An rgb() has no room for it.
    expect(parseColor(lime ?? "")?.space).toBe("oklch");
    expect(lime).toBe(WIDE);
  });

  it("shows a value that changes while it is open", async () => {
    const { become } = await open("oklch(0.6 0.1 30)");
    const [, hue] = thumbs();
    if (!hue) {
      throw new Error("no hue to step");
    }
    await key(hue, "keydown", "ArrowRight");
    await key(hue, "keyup", "ArrowRight");
    await become("oklch(0.6 0.1 30)");
    expect(channel("Hue").value).toBe("30");
  });

  it("has no opacity for a colour that takes none", async () => {
    useDesignSystem.setState({
      saved: {
        ...emptyDesignSystem(),
        colors: [
          {
            name: "Brand",
            tokens: [{ name: "color-veil", value: "#00000080" }],
          },
        ],
      },
    });
    const { set } = await open("#ffffff", { opaque: true });
    expect(() => inPicker("Opacity")).toThrow();
    await press(inPicker("veil"));
    expect(set()).toEqual(["#000000"]);
  });
});
