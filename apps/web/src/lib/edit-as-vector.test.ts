// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import type { DesignNode, ImageNode } from "@ultrapaint/contracts/document";
import { describe, expect, it } from "vitest";
import { atSize, inPlaceOf, isSvgSource } from "./edit-as-vector.ts";

describe("Edit as vector (ADR 0027)", () => {
  it("is offered on an SVG file or SVG data, not on another picture", () => {
    expect(isSvgSource("assets/logo.svg")).toBe(true);
    expect(isSvgSource("assets/logo.SVG?v=2")).toBe(true);
    expect(isSvgSource("data:image/svg+xml;base64,PHN2Zy8+")).toBe(true);
    expect(isSvgSource("assets/photo.png")).toBe(false);
    expect(isSvgSource("assets/svg-notes.png")).toBe(false);
    expect(isSvgSource(undefined)).toBe(false);
  });

  it("puts the vector in the image's place: its box and look, its name, none of an image's fields", () => {
    const image: ImageNode = {
      alt: "Logo",
      fill: "$color-surface",
      fit: "contain",
      height: 32,
      id: "img_1",
      opacity: 0.8,
      radius: 8,
      src: "assets/logo.svg",
      type: "image",
      width: 96,
      x: 10,
    };
    const imported = {
      height: 24,
      id: "vector_1",
      paths: [{ d: "M0 0L24 24" }],
      type: "vector",
      viewBox: "0 0 24 24",
      width: 24,
    } as DesignNode;
    const placed = inPlaceOf(image, imported);
    expect(placed).toEqual({
      height: 32,
      id: "vector_1",
      name: "Logo",
      opacity: 0.8,
      paths: [{ d: "M0 0L24 24" }],
      type: "vector",
      viewBox: "-24 0 72 24",
      width: 96,
      x: 10,
    });
  });

  it("scales the shapes of a drawing in parts to fit the image's box, centred", () => {
    const image: ImageNode = {
      height: 100,
      id: "img_1",
      src: "assets/mark.svg",
      type: "image",
      width: 100,
    };
    const imported = {
      children: [
        {
          height: 25,
          id: "vector_1",
          paths: [{ d: "M0 0L25 25" }],
          type: "vector",
          width: 25,
          x: 25,
          y: 0,
        },
      ],
      height: 25,
      id: "group_1",
      type: "group",
      width: 50,
    } as DesignNode;
    expect(inPlaceOf(image, imported)).toMatchObject({
      children: [{ height: 50, width: 50, x: 50, y: 25 }],
      height: 100,
      width: 100,
    });
  });

  it("draws at another size with its strokes scaled to it, its parts' too", () => {
    const line = {
      height: 20,
      id: "vector_1",
      paths: [{ d: "M0 0L40 20" }],
      stroke: "#111111",
      strokeWidth: 4,
      type: "vector",
      viewBox: "0 0 40 20",
      width: 40,
    } as DesignNode;
    expect(atSize(line, 20, 10)).toEqual({
      ...line,
      height: 10,
      strokeWidth: 2,
      width: 20,
    });
    const parts = {
      children: [{ ...line, x: 40, y: 0 }],
      height: 20,
      id: "group_1",
      type: "group",
      width: 80,
    } as DesignNode;
    expect(atSize(parts, 40, 10)).toMatchObject({
      children: [{ height: 10, strokeWidth: 2, width: 20, x: 20, y: 0 }],
      height: 10,
      width: 40,
    });
  });
});
