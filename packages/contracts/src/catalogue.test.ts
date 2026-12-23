import { describe, expect, it } from "vitest";
import { applicationFileOf, applicationNameOf } from "./catalogue.ts";

describe("the names an application gives a component", () => {
  it.each([
    { component: "OrderSummary", file: "order-summary" },
    { component: "Dialog", file: "dialog" },
    { component: "OTPInput", file: "otp-input" },
    { component: "Heading2", file: "heading2" },
  ])("keeps $component in $file", ({ component, file }) => {
    expect(applicationFileOf(component)).toBe(file);
  });

  it.each([
    { component: "Dialog", name: "DialogTrigger", slot: "trigger" },
    { component: "Dialog", name: "DialogFooter", slot: "dialog-footer" },
    { component: "OTPInput", name: "OTPInputSlot", slot: "otp-input-slot" },
  ])("names $component's $slot $name", ({ component, name, slot }) => {
    expect(applicationNameOf(component, slot)).toBe(name);
  });
});
