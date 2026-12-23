// @vitest-environment happy-dom
import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { SYSTEM_COMPONENTS } from "./catalogue.ts";
import { SYSTEM_COMPONENT_VIEWS } from "./components.tsx";
import { clearFrames, draw, frame, type TestFrame } from "./testing/frame.tsx";

afterEach(clearFrames);

describe("the catalogue", () => {
  it("names a component for every system component, and a system component for every component", () => {
    expect(SYSTEM_COMPONENTS.map((p) => p.name).sort()).toEqual(
      Object.keys(SYSTEM_COMPONENT_VIEWS).sort()
    );
  });

  it("gives every system component one root and at most one default slot", () => {
    for (const meta of SYSTEM_COMPONENTS) {
      expect(
        meta.slots.filter((s) => s.holds === "default").length
      ).toBeLessThanOrEqual(1);
      expect(new Set(meta.slots.map((s) => s.name)).size).toBe(
        meta.slots.length
      );
    }
  });
});

/** The props that draw a part its example leaves out: a spinner while loading, a picked item. */
const DRAWN_WITH: Readonly<Record<string, Record<string, unknown>>> = {
  Button: { loading: true },
  Checkbox: { checked: true },
  ColorPicker: { alpha: true },
  Combobox: { value: "Italy" },
  Field: { invalid: true, required: true },
  FileInput: { value: ["plan.pdf"] },
  Label: { required: true },
  OTPInput: { grouped: true },
  Select: { value: "Active" },
  Toast: { description: "They are live now." },
};
/** The parts only a browser draws: a picture once it is loaded. */
const LOADED = new Set(["avatar-image"]);

/** What a component is also given, with its slots filled, to draw the parts it has only then. */
const DRAWN_ALSO_WITH: Readonly<Record<string, Record<string, unknown>>> = {
  Command: { dialog: true },
};

describe("every system component", () => {
  it.each(SYSTEM_COMPONENTS)("draws each of $name's parts", (meta) => {
    const View = SYSTEM_COMPONENT_VIEWS[meta.name] as (
      props: Record<string, unknown>
    ) => React.ReactNode;
    const drawn = new Set<string | null>();
    // A filled header stands in for the title and the description, so both are drawn.
    for (const filled of [true, false]) {
      const slots = meta.slots.filter((s) => filled && s.holds === "nodes");
      const at = frame();
      draw(
        at,
        false,
        <View
          {...meta.example}
          {...DRAWN_WITH[meta.name]}
          {...(filled && DRAWN_ALSO_WITH[meta.name])}
          open
          slots={Object.fromEntries(slots.map((s) => [s.name, s.label]))}
        >
          {["Content", "More"]}
        </View>
      );
      for (const part of at.shadow.querySelectorAll("[data-slot]")) {
        drawn.add(part.getAttribute("data-slot"));
      }
    }
    expect(
      meta.slots
        .map((s) => s.name)
        .filter((name) => !(drawn.has(name) || LOADED.has(name)))
    ).toEqual([]);
  });
});

const Dialog = SYSTEM_COMPONENT_VIEWS.Dialog as (
  props: Record<string, unknown>
) => React.ReactNode;

describe("an overlay", () => {
  it("is drawn open in its frame when the design says so, with the node's marks", () => {
    const at = frame();
    draw(
      at,
      false,
      <Dialog data-ed-c="Dialog" data-ed-node="d1" open title="Delete?" />
    );
    const popup = at.shadow.querySelector('[data-slot="dialog"]');
    expect(popup?.getAttribute("data-ed-node")).toBe("d1");
    // A portal is not the component's root: the looks find its parts as a portal's.
    expect(popup?.getAttribute("data-ed-p")).toBe("Dialog");
    expect(popup?.hasAttribute("data-ed-c")).toBe(false);
    expect(
      at.shadow.querySelector('[data-slot="dialog-title"]')?.textContent
    ).toBe("Delete?");
    // Nothing of it reaches the editor's document.
    expect(document.body.querySelector('[data-slot="dialog"]')).toBeNull();
  });

  it("is closed when the design says nothing", () => {
    const at = frame();
    draw(at, false, <Dialog data-ed-node="d1" title="Delete?" />);
    expect(at.shadow.querySelector('[data-slot="dialog"]')).toBeNull();
  });

  it("fills its slots: the footer's nodes in the footer, the children in the content", () => {
    const at = frame();
    draw(
      at,
      false,
      <Dialog
        open
        slots={{ "dialog-footer": <button type="button">Cancel</button> }}
        title="Delete?"
      >
        <p>Why?</p>
      </Dialog>
    );
    expect(
      at.shadow.querySelector('[data-slot="dialog-footer"]')?.textContent
    ).toBe("Cancel");
    expect(
      at.shadow.querySelector('[data-slot="dialog-content"]')?.textContent
    ).toBe("Why?");
  });

  it("starts from the design when the frame runs, and follows it while designed", () => {
    const at = frame();
    draw(at, false, <Dialog open title="Delete?" />);
    expect(at.shadow.querySelector('[data-slot="dialog"]')).not.toBeNull();
    draw(at, true, <Dialog open title="Delete?" />);
    expect(at.shadow.querySelector('[data-slot="dialog"]')).not.toBeNull();
    draw(at, false, <Dialog open={false} title="Delete?" />);
    expect(
      at.shadow.querySelector('[data-slot="dialog"][data-open]')
    ).toBeNull();
  });
});

const Input = SYSTEM_COMPONENT_VIEWS.Input as (
  props: Record<string, unknown>
) => React.ReactNode;

describe("an input", () => {
  it("draws its icon inside its box, before the input that keeps its part", () => {
    const at = frame();
    draw(
      at,
      false,
      <Input
        disabled
        placeholder="you@example.com"
        slots={{ "input-icon": <svg aria-label="Mail" /> }}
      />
    );
    const box = at.shadow.querySelector('[data-system="input-box"]');
    expect(
      [...(box?.children ?? [])].map((c) => c.getAttribute("data-slot"))
    ).toEqual(["input-icon", "input"]);
    const icon = box?.querySelector('[data-slot="input-icon"]');
    expect(icon?.querySelector('[aria-label="Mail"]')).not.toBeNull();
    // Dimmed with the field: its disabled state is a look's, on the part.
    expect(icon?.hasAttribute("data-disabled")).toBe(true);
  });

  it("is drawn as before without an icon: the input straight in its field", () => {
    const at = frame();
    draw(at, false, <Input label="Email" />);
    expect(at.shadow.querySelector('[data-system="input-box"]')).toBeNull();
    expect(
      at.shadow.querySelector('[data-system="field"] > [data-slot="input"]')
    ).not.toBeNull();
  });
});

const RadioGroup = SYSTEM_COMPONENT_VIEWS.RadioGroup as (
  props: Record<string, unknown>
) => React.ReactNode;

describe("a radio group (UP-250)", () => {
  const PLANS = ["Starter", "Pro", "Enterprise"];
  const radios = (at: TestFrame) => [
    ...at.shadow.querySelectorAll<HTMLElement>('[data-slot="radio"]'),
  ];
  const checked = (at: TestFrame) =>
    at.shadow
      .querySelector('[data-slot="radio-item"]:has([data-checked])')
      ?.querySelector('[data-slot="radio-label"]')?.textContent;

  it("draws its label and an option per item, the design's selected with its dot", () => {
    const at = frame();
    draw(at, false, <RadioGroup items={PLANS} label="Plan" value="Pro" />);
    expect(
      at.shadow.querySelector('[data-slot="field-label"]')?.textContent
    ).toBe("Plan");
    expect(
      [...at.shadow.querySelectorAll('[data-slot="radio-label"]')].map(
        (l) => l.textContent
      )
    ).toEqual(PLANS);
    expect(checked(at)).toBe("Pro");
    expect(
      at.shadow.querySelectorAll('[data-slot="radio-indicator"]')
    ).toHaveLength(1);
    // The group is named by its label.
    const group = at.shadow.querySelector('[role="radiogroup"]');
    const named = group?.getAttribute("aria-labelledby") ?? "";
    expect(at.shadow.getElementById(named)?.textContent).toBe("Plan");
  });

  it("selects the option clicked in a running frame, and the arrow keys move between them", async () => {
    const at = frame();
    draw(at, true, <RadioGroup items={PLANS} value="Starter" />);
    act(() => radios(at)[2]?.click());
    expect(checked(at)).toBe("Enterprise");
    act(() => radios(at)[2]?.focus());
    act(() => {
      radios(at)[2]?.dispatchEvent(
        new KeyboardEvent("keydown", { bubbles: true, key: "ArrowUp" })
      );
    });
    // ui-sdk moves the focus, which selects, once the key's handlers are done.
    await act(() => Promise.resolve());
    expect(checked(at)).toBe("Pro");
  });

  it("moves between the options of a row with the left and right keys", async () => {
    const at = frame();
    draw(
      at,
      true,
      <RadioGroup items={PLANS} orientation="horizontal" value="Starter" />
    );
    act(() => radios(at)[0]?.focus());
    act(() => {
      radios(at)[0]?.dispatchEvent(
        new KeyboardEvent("keydown", { bubbles: true, key: "ArrowRight" })
      );
    });
    await act(() => Promise.resolve());
    expect(checked(at)).toBe("Pro");
  });

  it("is disabled as a whole, and lays its options out as its orientation says", () => {
    const at = frame();
    draw(
      at,
      false,
      <RadioGroup disabled items={PLANS} orientation="horizontal" />
    );
    expect(
      radios(at).every((radio) => radio.hasAttribute("data-disabled"))
    ).toBe(true);
    expect(
      at.shadow
        .querySelector('[data-slot="radio-group"]')
        ?.getAttribute("data-orientation")
    ).toBe("horizontal");
    // Nothing chosen: no option is selected.
    expect(checked(at)).toBeUndefined();
  });
});

const Field = SYSTEM_COMPONENT_VIEWS.Field as (
  props: Record<string, unknown>
) => React.ReactNode;

describe("a control that is wrong", () => {
  /** Each with the part its look draws wrong, and what that part's rules look for the mark on. */
  const WRONG = [
    ["Checkbox", '[data-slot="checkbox"]'],
    ["Switch", '[data-slot="switch"]'],
    ["Select", '[data-slot="select-trigger"]'],
    ["RadioGroup", '[data-slot="root"]'],
  ] as const;
  const MARKED = "[data-invalid], [aria-invalid]";

  it.each(WRONG)("marks %s by its own prop", (name, marked) => {
    const View = SYSTEM_COMPONENT_VIEWS[name] as typeof Input;
    const at = frame();
    draw(at, false, <View invalid items={["One", "Two"]} label="Terms" />);
    expect(at.shadow.querySelector(marked)?.hasAttribute("data-invalid")).toBe(
      true
    );
    expect(at.shadow.querySelector('[aria-invalid="true"]')).not.toBeNull();
    draw(at, false, <View items={["One", "Two"]} label="Terms" />);
    expect(at.shadow.querySelector("[data-invalid]")).toBeNull();
    expect(at.shadow.querySelector("[aria-invalid]")).toBeNull();
  });

  it.each(WRONG)(
    "draws %s in a Field that is wrong as it always was",
    (name, marked) => {
      const View = SYSTEM_COMPONENT_VIEWS[name] as typeof Input;
      const at = frame();
      draw(
        at,
        false,
        <Field error="Choose one" invalid label="Terms">
          <View data-ed-c={name} items={["One", "Two"]} />
        </Field>
      );
      const part = at.shadow.querySelector(
        `[data-ed-c="${name}"] ${marked}, [data-ed-c="${name}"]${marked}`
      );
      expect(part).not.toBeNull();
      expect(part?.matches(MARKED)).toBe(false);
      expect(
        at.shadow.querySelector(`[data-slot="radio"]:is(${MARKED})`)
      ).toBeNull();
    }
  );
});
