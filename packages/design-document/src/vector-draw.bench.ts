/**
 * Combining two paths of 200 points each, of lines or of cubic curves, as the canvas draws a
 * combined vector on every frame of a drag (ADR 0027). Run by `vitest bench`.
 */
import type {
  CombineOperation,
  VectorNode,
} from "@ultrapaint/contracts/document";
import { describe, expect, it } from "vitest";
import { drawVector } from "./vector-draw.ts";

const POINTS = 200;
const FRAME = 16;

/** The point at `angle` on a wavy ring, so no two segments are alike. */
const onRing = (angle: number, r: number) => {
  const radius = r + Math.sin(angle * 9) * r * 0.08;
  return {
    x: 100 + Math.cos(angle) * radius,
    y: 100 + Math.sin(angle) * radius,
  };
};

const xy = (p: { x: number; y: number }) =>
  `${p.x.toFixed(2)} ${p.y.toFixed(2)}`;

/** A closed ring of `POINTS` points, joined by lines or by cubic curves bowing outwards. */
const ring = (curves: boolean): string => {
  const step = (Math.PI * 2) / POINTS;
  const segments = Array.from({ length: POINTS }, (_, i) => {
    const to = onRing((i + 1) * step, 90);
    if (!curves) {
      return `L${xy(to)}`;
    }
    const c1 = onRing((i + 1 / 3) * step, 94);
    const c2 = onRing((i + 2 / 3) * step, 94);
    return `C${xy(c1)} ${xy(c2)} ${xy(to)}`;
  });
  return `M${xy(onRing(0, 90))}${segments.join("")}Z`;
};

const part = (id: string, x: number, curves: boolean): VectorNode => ({
  height: 200,
  id,
  paths: [{ d: ring(curves) }],
  type: "vector",
  viewBox: "0 0 200 200",
  width: 200,
  x,
  y: 0,
});

const combined = (
  operation: CombineOperation,
  curves: boolean,
  { at = 70, width = 270 } = {}
): VectorNode => ({
  children: [part("a", 0, curves), part("b", at, curves)],
  combine: operation,
  height: 200,
  id: "mark",
  type: "vector",
  viewBox: "0 0 270 200",
  width,
});

const OPERATIONS = ["union", "subtract", "intersect", "exclude"] as const;

describe("combining two paths of 200 points", () => {
  for (const curves of [false, true]) {
    const of = curves ? "cubic curves" : "lines";
    for (const operation of OPERATIONS) {
      // Each run moves the second shape a little, as dragging it does, so none is drawn from a
      // kept combination. Cubic curves take about 35 ms, two frames: the engine tests each
      // curve against its neighbours, which touch it where they meet.
      const frames = curves ? 3 : 1;
      it(`${operation}s two of ${of} in under ${frames === 1 ? "a frame" : `${frames} frames`}`, async ({
        bench,
      }) => {
        let step = 0;
        const result = await bench(`${operation}, ${of}`, () => {
          step += 1;
          drawVector(combined(operation, curves, { at: 70 + step / 1000 }));
        }).run({ time: 100 });
        expect(result.latency.mean).toBeLessThan(FRAME * frames);
      });
    }
  }

  it("draws a combination of cubic curves again in under a frame, as a resize does", async ({
    bench,
  }) => {
    let step = 0;
    drawVector(combined("union", true));
    const result = await bench("redrawn", () => {
      step += 1;
      drawVector(combined("union", true, { width: 270 + (step % 50) }));
    }).run({ time: 100 });
    expect(result.latency.mean).toBeLessThan(FRAME / 4);
  });
});
