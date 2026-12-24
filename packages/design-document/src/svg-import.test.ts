import type { GroupNode, VectorNode } from "@ultrapaint/contracts/document";
import { describe, expect, it } from "vitest";
import { importSvg, isSvgMarkup } from "./svg-import.ts";

const ids = () => {
  let n = 0;
  return (prefix: string) => {
    n += 1;
    return `${prefix}_${n}`;
  };
};

const vectorOf = (markup: string): VectorNode => {
  const result = importSvg(markup, ids());
  if (!result.ok) {
    throw new Error(result.reason);
  }
  return result.node as VectorNode;
};

describe("importSvg", () => {
  it("reads an icon copied from a design tool as one vector at the svg's size", () => {
    const node =
      vectorOf(`<svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
<path d="M4 4h16v16H4z" fill="#111111"/>
<rect x="8" y="8" width="8" height="8" rx="2" fill="#111111"/>
</svg>`);
    expect(node).toMatchObject({
      fill: "#111111",
      height: 24,
      id: "v_1",
      type: "vector",
      viewBox: "0 0 24 24",
      width: 24,
    });
    expect(node.paths?.map((p) => p.d)).toEqual([
      "M4 4L20 4L20 20L4 20Z",
      expect.stringContaining("M10 8L14 8C15.105 8 16 8.895 16 10L16 14C"),
    ]);
    expect(node.paths?.every((p) => p.fill === undefined)).toBe(true);
  });

  it("keeps each path's paint when the paths differ, opacity laid over the colour", () => {
    const node = vectorOf(`<svg viewBox="0 0 10 10">
<circle cx="5" cy="5" r="5" fill="#ff0000" opacity="0.5"/>
<line x1="0" y1="0" x2="10" y2="10" stroke="#00f" stroke-width="2" stroke-linecap="round"/>
</svg>`);
    expect(node.fill).toBeUndefined();
    expect(node.paths?.[0]?.fill).toBe(
      "color-mix(in srgb, #ff0000 50%, transparent)"
    );
    expect(node.paths?.[1]).toMatchObject({
      d: "M0 0L10 10",
      fill: "#000000",
      stroke: "#00f",
      strokeWidth: 2,
    });
    expect(node.strokeCap).toBe("round");
    expect(node).toMatchObject({ height: 10, width: 10 });
  });

  it("applies group transforms and scales stroke widths with them", () => {
    const node = vectorOf(`<svg viewBox="0 0 40 20">
<g transform="translate(20 0) scale(2)"><rect width="5" height="5" stroke="#000" stroke-width="1"/></g>
</svg>`);
    expect(node.paths?.[0]?.d).toBe("M20 0L30 0L30 10L20 10Z");
    expect(node.strokeWidth).toBe(2);
  });

  it("draws strokes and dashes as heavy as at the size it lands at, each part's too", () => {
    const icon = vectorOf(
      `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#111" stroke-width="2" stroke-dasharray="4 2"><path d="M4 4L20 20"/></svg>`
    );
    expect(icon).toMatchObject({ strokeDash: [2, 1], strokeWidth: 1 });
    const parts = importSvg(
      `<svg width="48" height="48" viewBox="0 0 24 24"><g stroke="#111"><path d="M0 0L8 8"/><path d="M0 0L4 4" stroke-width="3"/></g><g><path d="M8 8H16V16Z"/></g></svg>`,
      ids()
    );
    expect((parts as { node: GroupNode }).node.children[0]).toMatchObject({
      paths: [{ strokeWidth: 2 }, { strokeWidth: 6 }],
    });
  });

  it("takes paint from class rules and style, over what is inherited", () => {
    const node =
      vectorOf(`<svg viewBox="0 0 10 10"><defs><style>.a{fill:#123456}.b{fill:#abcdef}</style></defs>
<g fill="#999"><path class="a" d="M0 0h5v5z"/><path class="b" style="fill:#ffffff" d="M5 5h5v5z"/><path d="M0 5h5v5z"/></g>
</svg>`);
    expect(node.paths?.map((p) => p.fill)).toEqual([
      "#123456",
      "#ffffff",
      "#999",
    ]);
  });

  it("reads even-odd fills, moves a view box off its origin, and leaves out hidden and defined shapes", () => {
    const node =
      vectorOf(`<svg viewBox="-2 -2 14 14"><defs><path id="x" d="M0 0h1v1z"/></defs>
<path fill-rule="evenodd" d="M0 0h10v10H0zM2 2h6v6H2z"/><path display="none" d="M0 0h1v1z"/>
</svg>`);
    expect(node.viewBox).toBe("0 0 14 14");
    expect(node.paths).toEqual([
      { d: "M2 2L12 2L12 12L2 12ZM4 4L10 4L10 10L4 10Z", fillRule: "evenodd" },
    ]);
  });

  it("makes a group of vectors, one for each group at the top level, placed where they were", () => {
    const result = importSvg(
      `<svg width="100" height="50" viewBox="0 0 200 100">
<g id="mark"><rect x="0" y="0" width="100" height="100"/></g>
<g id="word"><rect x="120" y="40" width="80" height="20"/></g>
</svg>`,
      ids()
    );
    expect(result.ok).toBe(true);
    const group = (result as { node: GroupNode }).node;
    expect(group).toMatchObject({ height: 50, type: "group", width: 100 });
    expect(group.children).toMatchObject([
      {
        height: 50,
        type: "vector",
        viewBox: "0 0 100 100",
        width: 50,
        x: 0,
        y: 0,
      },
      {
        height: 10,
        type: "vector",
        viewBox: "0 0 80 20",
        width: 40,
        x: 60,
        y: 20,
      },
    ]);
  });

  it("refuses what a vector cannot hold, saying what it was", () => {
    const refused = (markup: string) => {
      const result = importSvg(markup, ids());
      return result.ok ? null : result.reason;
    };
    expect(refused(`<svg viewBox="0 0 10 10"><text>Hi</text></svg>`)).toBe(
      "it has text, which a vector cannot hold"
    );
    expect(
      refused(
        `<svg viewBox="0 0 10 10"><defs><linearGradient id="g"/></defs><rect width="5" height="5" fill="url(#g)"/></svg>`
      )
    ).toBe("it has gradients, which a vector cannot hold");
    expect(
      refused(`<svg viewBox="0 0 10 10"><path d="M0 0L"/></svg>`)
    ).toContain('its path data does not read: expected a number after "L"');
    expect(refused(`<svg viewBox="0 0 10 10"></svg>`)).toBe(
      "it draws no shapes"
    );
    expect(refused("<div>no</div>")).toBe("it is not SVG markup that reads");
  });
});

describe("isSvgMarkup", () => {
  it("tells SVG markup from other text", () => {
    expect(
      isSvgMarkup(
        `<?xml version="1.0"?>\n<!-- made by hand -->\n<svg viewBox="0 0 1 1"/>`
      )
    ).toBe(true);
    expect(isSvgMarkup("  <svg>")).toBe(true);
    expect(isSvgMarkup("<div><svg></svg></div>")).toBe(false);
    expect(isSvgMarkup("svg")).toBe(false);
  });
});
