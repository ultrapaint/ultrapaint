// @vitest-environment happy-dom
import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { SYSTEM_COMPONENT_VIEWS } from "../../components.tsx";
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
const Input = viewOf("Input");
const Label = viewOf("Label");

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

afterEach(clearFrames);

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
