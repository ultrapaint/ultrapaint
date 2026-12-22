import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { linesMatching } from "./testing/source-lines.ts";

/**
 * A focus ring drawn as a tint: the ring's colour at an opacity, or any colour at one behind a
 * focus variant, such as `focus-visible:ring-ring/25`.
 */
const TINTED_RING =
  /(?:ring|outline|border)-(?:sidebar-)?ring\/|focus[^\s"'`]*:(?:ring|outline|border)-[\w-]+\/[\d.[]/;

/** Its ring says that files are over it, not that it has the focus. */
const NOT_A_FOCUS = ["components/ui/file-input.tsx"];

it("rings a focused control in the solid colour, never a tint of it", () => {
  expect(linesMatching(TINTED_RING, NOT_A_FOCUS)).toEqual([]);
  const styles = readFileSync(new URL("styles.css", import.meta.url), "utf8");
  expect(styles).not.toMatch(TINTED_RING);
});
