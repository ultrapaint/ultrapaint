// @vitest-environment happy-dom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SYSTEM_COMPONENT_VIEWS } from "../../components.tsx";
import { press, pressKey, settled, typeIn } from "../../testing/controls.ts";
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
const FileInput = viewOf("FileInput");
const Input = viewOf("Input");
const Label = viewOf("Label");
const NumberInput = viewOf("NumberInput");
const OTPInput = viewOf("OTPInput");
const PasswordInput = viewOf("PasswordInput");
const TokenInput = viewOf("TokenInput");

const part = (at: TestFrame, slot: string) =>
  at.shadow.querySelector<HTMLElement>(`[data-slot="${slot}"]`);
/** ui-sdk finds a field's control once its handlers are bound, in a microtask. */
const bound = () => act(() => Promise.resolve());
/** The texts an attribute's ids point at in the frame. */
const texts = (at: TestFrame, el: Element | null, attribute: string) =>
  (el?.getAttribute(attribute) ?? "")
    .split(" ")
    .filter(Boolean)
    .map((id) => at.shadow.getElementById(id)?.textContent);

// fake clock: ui-sdk's fields settle a frame after a press.
beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(async () => {
  clearFrames();
  await settled();
  vi.useRealTimers();
});

describe("a label", () => {
  it("is a label of its text, marked as required when the design says so", () => {
    const at = frame();
    draw(at, false, <Label required>Email</Label>);
    expect(part(at, "root")?.tagName).toBe("LABEL");
    expect(part(at, "label-required")?.getAttribute("aria-label")).toBe(
      "required"
    );
    draw(at, false, <Label>Email</Label>);
    expect(part(at, "root")?.textContent).toBe("Email");
  });
});

describe("a field", () => {
  it("names and describes the control placed in it", async () => {
    const at = frame();
    draw(
      at,
      false,
      <Field description="We never share it." label="Email">
        <Input />
      </Field>
    );
    await bound();
    const input = part(at, "input");
    expect(texts(at, input, "aria-labelledby")).toEqual(["Email"]);
    expect(texts(at, input, "aria-describedby")).toEqual([
      "We never share it.",
    ]);
  });

  it("draws its error only while it is invalid, its control drawn as wrong", async () => {
    const at = frame();
    const draws = (invalid: boolean) =>
      draw(
        at,
        false,
        <Field error="Enter an email." invalid={invalid} label="Email">
          <Input />
        </Field>
      );
    draws(false);
    await bound();
    expect(part(at, "field-error")).toBeNull();
    expect(part(at, "input")?.hasAttribute("aria-invalid")).toBe(false);
    draws(true);
    await bound();
    expect(part(at, "field-error")?.textContent).toBe("Enter an email.");
    expect(part(at, "input")?.getAttribute("aria-invalid")).toBe("true");
  });

  it("disables the control in it with itself", async () => {
    const at = frame();
    draw(
      at,
      true,
      <Field disabled label="Email">
        <Input />
      </Field>
    );
    await bound();
    expect(part(at, "input")?.hasAttribute("disabled")).toBe(true);
  });
});

describe("a number input", () => {
  const valueIn = (at: TestFrame) =>
    (part(at, "number-input-control") as HTMLInputElement).value;

  it("steps with its buttons between its ends in a running frame", async () => {
    const at = frame();
    draw(at, true, <NumberInput label="Guests" max={3} min={1} value={2} />);
    await settled();
    await press(part(at, "number-input-increment"));
    expect(valueIn(at)).toBe("3");
    await press(part(at, "number-input-increment"));
    expect(valueIn(at)).toBe("3");
    await press(part(at, "number-input-decrement"));
    expect(valueIn(at)).toBe("2");
  });

  it("steps with the arrow keys, by its step", async () => {
    const at = frame();
    draw(at, true, <NumberInput label="Price" step={5} value={10} />);
    await settled();
    act(() => part(at, "number-input-control")?.focus());
    await pressKey("ArrowUp", at.shadow);
    expect(valueIn(at)).toBe("15");
  });

  it("stays as the design has it while it is designed", async () => {
    const at = frame();
    draw(at, false, <NumberInput label="Guests" value={2} />);
    await settled();
    await press(part(at, "number-input-increment"));
    expect(valueIn(at)).toBe("2");
  });
});

describe("a password input", () => {
  const typeOf = (at: TestFrame) =>
    part(at, "password-input-control")?.getAttribute("type");

  it("hides what is typed until its button shows it", async () => {
    const at = frame();
    draw(at, true, <PasswordInput label="Password" />);
    await settled();
    await typeIn(
      part(at, "password-input-control") as HTMLInputElement,
      "secret"
    );
    expect(typeOf(at)).toBe("password");
    await press(part(at, "password-input-toggle"));
    expect(typeOf(at)).toBe("text");
    expect(
      part(at, "password-input-toggle")?.getAttribute("aria-pressed")
    ).toBe("true");
  });

  it("is shown when the design says so", () => {
    const at = frame();
    draw(at, false, <PasswordInput label="Password" value="secret" visible />);
    expect(typeOf(at)).toBe("text");
  });
});

describe("a one-time code", () => {
  const boxes = (at: TestFrame) =>
    [...at.shadow.querySelectorAll('[data-slot="otp-input-slot"]')].map(
      (slot) => slot.textContent
    );

  it("has a box for each character, its halves parted by a dash when they are grouped", () => {
    const at = frame();
    draw(at, false, <OTPInput label="Code" length={4} value="12" />);
    expect(boxes(at)).toEqual(["1", "2", "", ""]);
    expect(part(at, "otp-input-separator")).toBeNull();
    draw(at, false, <OTPInput grouped label="Code" length={5} />);
    const groups = at.shadow.querySelectorAll('[data-slot="otp-input-group"]');
    expect([...groups].map((group) => group.children.length)).toEqual([3, 2]);
    expect(part(at, "otp-input-separator")).not.toBeNull();
  });

  it("takes the characters its pattern has in a running frame, and marks the box the next one goes in", async () => {
    const at = frame();
    draw(at, true, <OTPInput label="Code" length={4} />);
    await settled();
    await typeIn(part(at, "otp-input-control") as HTMLInputElement, "1a2");
    expect(boxes(at)).toEqual(["1", "2", "", ""]);
    const slots = at.shadow.querySelectorAll('[data-slot="otp-input-slot"]');
    expect(
      [...slots].map((slot) => slot.hasAttribute("data-focus-visible"))
    ).toEqual([false, false, true, false]);
  });

  it("is marked invalid by its own prop, or by the Field it is in", async () => {
    const at = frame();
    const marked = () =>
      part(at, "otp-input-slot")?.closest('[data-slot="root"]');
    draw(at, false, <OTPInput label="Code" />);
    expect(marked()?.hasAttribute("data-invalid")).toBe(false);
    draw(at, false, <OTPInput invalid label="Code" />);
    expect(marked()?.hasAttribute("data-invalid")).toBe(true);
    draw(
      at,
      false,
      <Field error="Wrong code." invalid label="Code">
        <OTPInput />
      </Field>
    );
    await bound();
    expect(marked()?.hasAttribute("data-invalid")).toBe(true);
  });

  it("draws at least one box and at most thirty-two", () => {
    const at = frame();
    draw(at, false, <OTPInput length={0} />);
    expect(boxes(at)).toHaveLength(1);
    draw(at, false, <OTPInput length={400} />);
    expect(boxes(at)).toHaveLength(32);
  });
});

/** The fields of one line that ui-sdk draws, by what their control is called. */
const CONTROLS = [
  { name: "NumberInput", own: "Number", slot: "number-input-control" },
  { name: "PasswordInput", own: "Password", slot: "password-input-control" },
  { name: "OTPInput", own: "One-time code", slot: "otp-input-control" },
];
describe.each(CONTROLS)("the control of a $name", ({ name, own, slot }) => {
  const View = viewOf(name);

  it("is what its label names and points at", async () => {
    const at = frame();
    draw(at, false, <View label="Amount" />);
    await bound();
    const control = part(at, slot);
    expect(texts(at, control, "aria-labelledby")).toEqual(["Amount"]);
    expect(part(at, "field-label")?.getAttribute("for")).toBe(control?.id);
  });

  it("has a name of its own without a label", async () => {
    const at = frame();
    draw(at, false, <View />);
    await bound();
    expect(part(at, slot)?.getAttribute("aria-label")).toBe(own);
    expect(part(at, "field-label")).toBeNull();
  });

  it("is named, disabled and wrong as the Field it is in", async () => {
    const at = frame();
    draw(
      at,
      true,
      <Field disabled invalid label="Amount">
        <View />
      </Field>
    );
    await settled();
    const control = part(at, slot);
    expect(texts(at, control, "aria-labelledby")).toEqual(["Amount"]);
    expect(control?.hasAttribute("disabled")).toBe(true);
    expect(control?.getAttribute("aria-invalid")).toBe("true");
  });

  it("says it is wrong when the design says so", async () => {
    const at = frame();
    draw(at, false, <View invalid label="Amount" />);
    await bound();
    expect(part(at, slot)?.getAttribute("aria-invalid")).toBe("true");
  });
});

describe("a file input", () => {
  const files = (at: TestFrame) =>
    [...at.shadow.querySelectorAll('[data-slot="file-input-item"] > span')].map(
      (name) => name.textContent
    );
  const input = (at: TestFrame) =>
    at.shadow.querySelector<HTMLInputElement>('input[type="file"]');
  /** Picks files as the browser's dialog does. */
  const choose = async (at: TestFrame, ...names: string[]) => {
    const chooser = input(at);
    const picked = new DataTransfer();
    for (const name of names) {
      picked.items.add(new File(["x"], name));
    }
    act(() => {
      if (chooser) {
        chooser.files = picked.files;
      }
      chooser?.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await settled();
  };

  it("draws the names of its files, and follows them while designed", async () => {
    const at = frame();
    draw(at, false, <FileInput value={["plan.pdf"]} />);
    await settled();
    expect(files(at)).toEqual(["plan.pdf"]);
    draw(at, false, <FileInput value={["a.png", "b.png"]} />);
    await settled();
    expect(files(at)).toEqual(["a.png", "b.png"]);
  });

  it("is named by its label with what its button says, which a press on the label presses", async () => {
    const at = frame();
    draw(at, false, <FileInput button="Browse" label="Contract" />);
    await settled();
    const button = part(at, "file-input-trigger");
    expect(texts(at, button, "aria-labelledby")).toEqual([
      "Contract",
      "Browse",
    ]);
    expect(part(at, "field-label")?.getAttribute("for")).toBe(button?.id);
  });

  it("is named by the Field it is in", async () => {
    const at = frame();
    draw(
      at,
      false,
      <Field label="Contract">
        <FileInput button="Browse" />
      </Field>
    );
    await settled();
    expect(
      texts(at, part(at, "file-input-trigger"), "aria-labelledby")
    ).toEqual(["Contract", "Browse"]);
  });

  it("starts from the design's files when it runs: more are chosen, and each is removed", async () => {
    const at = frame();
    draw(at, true, <FileInput multiple value={["plan.pdf"]} />);
    await settled();
    await choose(at, "terms.pdf");
    expect(files(at)).toEqual(["plan.pdf", "terms.pdf"]);
    const remove = part(at, "file-input-item-remove");
    expect(remove?.getAttribute("aria-label")).toBe("Remove plan.pdf");
    await press(remove);
    expect(files(at)).toEqual(["terms.pdf"]);
  });

  it("keeps the one file it takes, and what it accepts", async () => {
    const at = frame();
    draw(at, true, <FileInput accept=".pdf" value={["plan.pdf"]} />);
    await settled();
    expect(input(at)?.accept).toBe(".pdf");
    await choose(at, "terms.pdf");
    expect(files(at)).toEqual(["terms.pdf"]);
  });

  it("is an area with a prompt, or its button alone", async () => {
    const at = frame();
    draw(at, false, <FileInput />);
    await settled();
    expect(part(at, "file-input-prompt")?.textContent).toBe(
      "Drop files here, or"
    );
    draw(at, false, <FileInput variant="button" />);
    await settled();
    expect(part(at, "file-input-prompt")).toBeNull();
    expect(part(at, "file-input-trigger")).not.toBeNull();
  });
});

describe("a token input", () => {
  const TO = "[@Ada](person:ada) and [@Design](group:design)";
  const editor = (at: TestFrame) => part(at, "token-input-editor");
  const tokens = (at: TestFrame) =>
    [...at.shadow.querySelectorAll('[data-slot="token-input-token"]')].map(
      (el) => el.textContent
    );

  it("draws its tokens among its text, and follows them while designed", async () => {
    const at = frame();
    draw(at, false, <TokenInput value={TO} />);
    await settled();
    expect(tokens(at)).toEqual(["Ada", "Design"]);
    expect(editor(at)?.textContent).toContain(" and ");
    draw(at, false, <TokenInput value="[@Grace](person:grace)" />);
    await settled();
    expect(tokens(at)).toEqual(["Grace"]);
  });

  it("is named by its label, or by the Field it is in", async () => {
    const own = frame();
    draw(own, false, <TokenInput label="To" />);
    const inField = frame();
    draw(
      inField,
      false,
      <Field label="Cc">
        <TokenInput />
      </Field>
    );
    await settled();
    expect(texts(own, editor(own), "aria-labelledby")).toEqual(["To"]);
    expect(texts(inField, editor(inField), "aria-labelledby")).toEqual(["Cc"]);
  });

  it("says its placeholder while it is empty", async () => {
    const at = frame();
    draw(at, false, <TokenInput placeholder="Add people" />);
    await settled();
    expect(editor(at)?.getAttribute("aria-placeholder")).toBe("Add people");
    expect(editor(at)?.hasAttribute("data-empty")).toBe(true);
  });

  it("is named by its placeholder when no label names it", async () => {
    const at = frame();
    draw(at, false, <TokenInput placeholder="Add people" />);
    await settled();
    expect(editor(at)?.getAttribute("aria-label")).toBe("Add people");
  });

  it("says that it is invalid", async () => {
    const at = frame();
    draw(at, false, <TokenInput invalid />);
    await settled();
    expect(editor(at)?.getAttribute("aria-invalid")).toBe("true");
  });

  it.each([{ zoom: 0.25 }, { zoom: 1 }, { zoom: 2 }])(
    "scrolls to its caret after it starts again from another text, at $zoom",
    async ({ zoom }) => {
      const at = frame();
      draw(at, true, <TokenInput value="One" />);
      await settled();
      draw(at, true, <TokenInput value="Two" />);
      await settled();
      const field = editor(at) as HTMLElement;
      // happy-dom lays nothing out: a text of 400 in a field of 200 by 100, its caret 50 below it.
      const laidOut = {
        clientHeight: 100,
        offsetWidth: 200,
        scrollHeight: 400,
      };
      for (const [key, value] of Object.entries(laidOut)) {
        Object.defineProperty(field, key, { value });
      }
      field.getBoundingClientRect = () =>
        new DOMRect(0, 0, 200 * zoom, 100 * zoom);
      vi.spyOn(Range.prototype, "getClientRects").mockReturnValue([
        new DOMRect(0, 130 * zoom, 0, 20 * zoom),
      ] as unknown as DOMRectList);
      const selection = document.getSelection() as Selection;
      const own = selection.getComposedRanges;
      selection.getComposedRanges = () => [
        {
          collapsed: true,
          endContainer: field,
          endOffset: 0,
          startContainer: field,
          startOffset: 0,
        },
      ];
      act(() => {
        document.dispatchEvent(new Event("selectionchange"));
      });
      selection.getComposedRanges = own;
      vi.restoreAllMocks();
      expect(field.scrollTop).toBeCloseTo(50);
    }
  );

  it("loses a token by its button in a running frame, and has it again when designed", async () => {
    const at = frame();
    draw(at, true, <TokenInput value={TO} />);
    await settled();
    await press(part(at, "token-input-token-remove"));
    expect(tokens(at)).toEqual(["Design"]);
    draw(at, false, <TokenInput value={TO} />);
    await settled();
    expect(tokens(at)).toEqual(["Ada", "Design"]);
  });

  it.each([
    { interactive: false, props: {}, state: "designed" },
    { interactive: true, props: { disabled: true }, state: "disabled" },
  ])("keeps its tokens while it is $state", async ({ interactive, props }) => {
    const at = frame();
    draw(at, interactive, <TokenInput {...props} value={TO} />);
    await settled();
    await press(part(at, "token-input-token-remove"));
    expect(tokens(at)).toEqual(["Ada", "Design"]);
  });
});
