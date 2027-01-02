import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cn, HEIGHTS, TYPE_TOKENS } from "./cn.ts";

describe("cn", () => {
  it("keeps one type token of two, the later", () => {
    expect(cn("font-body-medium", "font-heading-xsmall")).toBe(
      "font-heading-xsmall"
    );
    expect(
      cn("truncate font-body-medium text-muted-foreground", "font-body")
    ).toBe("truncate text-muted-foreground font-body");
    expect(cn("font-body", "font-code")).toBe("font-code");
  });

  it("knows every token styles.css defines, and no other", () => {
    const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
    const defined = [...css.matchAll(/@utility font-([\w-]+) \{/g)].map(
      (m) => m[1]
    );
    expect([...TYPE_TOKENS].sort()).toEqual(defined.sort());
  });

  it("keeps one height of a control's or a row's and another, the later", () => {
    expect(cn("h-control w-full", "h-full")).toBe("w-full h-full");
    expect(cn("size-control", "size-5")).toBe("size-5");
    expect(cn("min-h-control", "min-h-0")).toBe("min-h-0");
    expect(cn("h-control-sm", "h-control")).toBe("h-control");
    expect(cn("min-h-row", "min-h-control")).toBe("min-h-control");
    expect(cn("h-row", "h-auto")).toBe("h-auto");
  });

  it("knows every height styles.css defines in its spacing, and no other", () => {
    const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
    // Once each: `dense` gives some of them a second value.
    const defined = new Set(
      [...css.matchAll(/--spacing-([\w-]+):/g)].map((m) => m[1])
    );
    expect([...HEIGHTS].sort()).toEqual([...defined].sort());
  });
});
