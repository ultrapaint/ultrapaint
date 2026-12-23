import { describe, expect, it } from "vitest";
import {
  appComponentFileOf,
  applicationFileOf,
  applicationNameOf,
} from "./catalogue.ts";

describe("the names an application gives a component", () => {
  it.each([
    { component: "RadioGroup", file: "radio-group" },
    { component: "Dialog", file: "dialog" },
    { component: "OTPInput", file: "otp-input" },
    { component: "Heading2", file: "heading2" },
  ])(
    "keeps the system component $component in $file",
    ({ component, file }) => {
      expect(applicationFileOf(component)).toBe(file);
    }
  );

  it.each([
    { component: "OrderSummary", file: "order-summary" },
    { component: "FAQSection", file: "faqsection" },
  ])("keeps the app component $component in $file", ({ component, file }) => {
    expect(appComponentFileOf(component)).toBe(file);
  });

  it.each([
    { component: "Dialog", name: "DialogTrigger", slot: "trigger" },
    { component: "Dialog", name: "DialogFooter", slot: "dialog-footer" },
    { component: "OTPInput", name: "OTPInputSlot", slot: "otp-input-slot" },
  ])("names $component's $slot $name", ({ component, name, slot }) => {
    expect(applicationNameOf(component, slot)).toBe(name);
  });
});
