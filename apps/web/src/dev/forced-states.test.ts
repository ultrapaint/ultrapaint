import { expect, it } from "vitest";
import { forced } from "./forced-states.ts";

it("a rule for a state also takes the elements that name it", () => {
  expect(forced(".a:hover")).toBe(".a:is(:hover,[data-force~=hover])");
  expect(forced(".a:focus-visible > svg")).toBe(
    ".a:is(:focus-visible,[data-force~=focus-visible]) > svg"
  );
});

it("a control whose input has the focus is told of it on itself", () => {
  expect(forced(".a:has(:focus-visible)")).toBe(
    ".a:is(:has(:is(:focus-visible,[data-force~=focus-visible])),[data-force~=focus-visible])"
  );
});

it("a control that names which of its fields has the focus is told of it too", () => {
  expect(forced(".a:has(:is(input,[role=x]):focus-visible)")).toBe(
    ".a:is(:has(:is(input,[role=x]):is(:focus-visible,[data-force~=focus-visible])),[data-force~=focus-visible])"
  );
  expect(forced(".a:has(svg)")).toBe(".a:has(svg)");
});

it("a class that has a state in its name keeps it", () => {
  const name = ".hover\\:x, .has-\\[input\\:focus-visible\\]\\:y";
  expect(forced(name)).toBe(name);
  expect(forced(":focus-within")).toBe(":focus-within");
});
