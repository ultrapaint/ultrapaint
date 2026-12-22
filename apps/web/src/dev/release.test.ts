import { expect, it } from "vitest";
import config from "../../vite.config.ts";

it("a build has no Controls page", () => {
  expect(Object.keys(config.build?.rolldownOptions?.input ?? {})).toEqual([
    "index",
    "picture",
    "tabs",
    "welcome",
  ]);
});
