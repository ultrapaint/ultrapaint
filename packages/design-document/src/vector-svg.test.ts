import type { VectorNode } from "@ultrapaint/contracts/document";
import { describe, expect, it } from "vitest";
import { importSvg } from "./svg-import.ts";
import { vectorSvg, vectorSvgFile } from "./vector-svg.ts";

const css = (value: string | number) =>
  typeof value === "string" && value.startsWith("$")
    ? `var(--${value.slice(1)})`
    : String(value);

describe("vectorSvg", () => {
  it("draws the paths with their paint, a token as its variable, in the text's colour when unpainted", () => {
    const node: VectorNode = {
      height: 20,
      id: "v",
      paths: [
        { d: "M0 0L10 0L10 10Z", fill: "$color-primary" },
        { d: "M0 0L5 5" },
      ],
      stroke: "#000",
      strokeCap: "round",
      strokeWidth: 2,
      type: "vector",
      viewBox: "0 0 10 10",
      width: 20,
    };
    const svg = vectorSvg(node, css);
    expect(svg.attributes).toEqual({
      overflow: "visible",
      viewBox: "0 0 20 20",
    });
    expect(svg.children.map((c) => c.attributes)).toEqual([
      {
        d: "M0 0L20 0L20 20Z",
        fill: "var(--color-primary)",
        stroke: "#000",
        "stroke-linecap": "round",
        "stroke-width": "2",
      },
      {
        d: "M0 0L10 10",
        fill: "currentColor",
        stroke: "#000",
        "stroke-linecap": "round",
        "stroke-width": "2",
      },
    ]);
  });

  it("stretches a drawing whose size is not a number to its box, its strokes at their weight", () => {
    const svg = vectorSvg(
      {
        height: "fill",
        id: "v",
        paths: [{ d: "M0 0L10 10", stroke: "#000" }],
        type: "vector",
        viewBox: "0 0 10 10",
        width: "fill",
      },
      css
    );
    expect(svg.attributes.preserveAspectRatio).toBe("none");
    expect(svg.children[0]?.attributes["vector-effect"]).toBe(
      "non-scaling-stroke"
    );
  });

  it("draws a stroke inside its outline twice as wide, clipped to it, and outside masked from it", () => {
    const base: VectorNode = {
      fill: "#fff",
      height: 10,
      id: "v",
      shape: { kind: "rectangle" },
      stroke: "#000",
      strokeWidth: 2,
      type: "vector",
      width: 10,
    };
    const inside = vectorSvg({ ...base, strokeAlign: "inside" }, css);
    expect(inside.children.map((c) => c.tag)).toEqual(["defs", "path", "path"]);
    expect(inside.children[0]?.children[0]).toMatchObject({
      attributes: { id: "v-in-0" },
      tag: "clipPath",
    });
    expect(inside.children[2]?.attributes).toMatchObject({
      "clip-path": "url(#v-in-0)",
      fill: "none",
      "stroke-width": "4",
    });
    const outside = vectorSvg({ ...base, strokeAlign: "outside" }, css);
    expect(outside.children[0]?.children[0]).toMatchObject({
      attributes: { id: "v-out-0" },
      tag: "mask",
    });
    expect(outside.children[2]?.attributes.mask).toBe("url(#v-out-0)");
  });
});

describe("vectorSvgFile", () => {
  it("writes a file that reads back as the same vector", () => {
    const node: VectorNode = {
      fill: "#111111",
      height: 24,
      id: "v",
      paths: [{ d: "M4 4L20 4L20 20L4 20Z" }],
      type: "vector",
      viewBox: "0 0 24 24",
      width: 24,
    };
    const file = vectorSvgFile(node, { height: 24, width: 24 }, css);
    expect(
      file
    ).toBe(`<svg fill="none" height="24" width="24" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">
  <path d="M4 4L20 4L20 20L4 20Z" fill="#111111"/>
</svg>`);
    const back = importSvg(file, () => "v");
    expect(back).toMatchObject({
      node: { fill: "#111111", paths: [{ d: "M4 4L20 4L20 20L4 20Z" }] },
      ok: true,
    });
  });
});
