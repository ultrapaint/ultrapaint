/**
 * The little of a canvas the splash's paint reaches for, which happy-dom draws none of: a 2D
 * context that keeps what was drawn as lines and pictures, and animation frames run one at a time
 * when the test says.
 */

/** What a context was asked to draw, in order. */
export type Drawn =
  | {
      readonly kind: "line";
      readonly from: readonly [number, number];
      readonly to: readonly [number, number];
    }
  | { readonly kind: "picture"; readonly source: unknown };

/** A 2D context that records its lines and pictures and ignores the rest. */
export const recordingContext = () => {
  const drawn: Drawn[] = [];
  let from: [number, number] = [0, 0];
  let to: [number, number] = [0, 0];
  const ignore = () => undefined;
  const context = {
    beginPath: ignore,
    clearRect: ignore,
    drawImage: (source: unknown) => drawn.push({ kind: "picture", source }),
    fillRect: ignore,
    fillStyle: "",
    globalAlpha: 1,
    globalCompositeOperation: "source-over",
    lineCap: "butt",
    lineJoin: "miter",
    lineTo: (x: number, y: number) => {
      to = [x, y];
    },
    lineWidth: 1,
    moveTo: (x: number, y: number) => {
      from = [x, y];
    },
    setTransform: ignore,
    stroke: () => drawn.push({ from, kind: "line", to }),
    strokeStyle: "",
  };
  return { context, drawn };
};

/** Animation frames that wait for `next`, which runs those asked for so far at `now`. */
export const manualFrames = () => {
  const waiting = new Map<number, FrameRequestCallback>();
  let id = 0;
  return {
    cancel: (handle: number) => {
      waiting.delete(handle);
    },
    next: (now: number) => {
      const due = [...waiting.values()];
      waiting.clear();
      for (const callback of due) {
        callback(now);
      }
    },
    request: (callback: FrameRequestCallback) => {
      id += 1;
      waiting.set(id, callback);
      return id;
    },
    /** How many frames are asked for: none once the painting stopped. */
    waiting: () => waiting.size,
  };
};
