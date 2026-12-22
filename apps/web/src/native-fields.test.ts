import { existsSync } from "node:fs";
import { expect, it } from "vitest";
import { linesMatching } from "./testing/source-lines.ts";

/** A field the browser draws and handles itself: a select, a number, a colour, a radio. */
const NATIVE_FIELD = /<select\b|type="(?:color|number|radio)"/;

/** Fields the wrappers of `components/ui` took the place of (ADR 0023). */
const REPLACED = [
  "components/option-select.tsx",
  "components/quiet-select.tsx",
  "components/tray-choice.tsx",
  "lib/picker-hex.ts",
];

it("draws its fields with the wrappers, never with the browser's own", () => {
  expect(linesMatching(NATIVE_FIELD)).toEqual([]);
});

it("keeps no field of its own beside the wrapper that took its place", () => {
  const left = REPLACED.filter((file) =>
    existsSync(new URL(file, import.meta.url))
  );
  expect(left).toEqual([]);
});
