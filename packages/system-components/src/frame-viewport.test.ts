// @vitest-environment happy-dom
import { computePosition, shift } from "@floating-ui/dom";
import { afterEach, describe, expect, it } from "vitest";
import { installFrameViewport } from "./frame-viewport.ts";

afterEach(() => {
  document.body.replaceChildren();
});

/** Gives an element the box it would have on the screen, as happy-dom lays nothing out. */
const placed = (
  element: HTMLElement,
  box: { x: number; y: number; width: number; height: number }
) => {
  element.getBoundingClientRect = () => DOMRect.fromRect(box);
  for (const [key, value] of Object.entries({
    clientHeight: box.height,
    clientWidth: box.width,
    offsetHeight: box.height,
    offsetWidth: box.width,
  })) {
    Object.defineProperty(element, key, { configurable: true, value });
  }
};

/**
 * The editor's canvas, which clips its frames, its camera, and a frame on it half past the canvas's
 * right edge, its Filters button past it too.
 */
const frameHalfOffTheCanvas = () => {
  const canvas = document.createElement("div");
  canvas.style.position = "relative";
  canvas.style.overflow = "hidden";
  placed(canvas, { height: 300, width: 400, x: 0, y: 0 });
  const camera = document.createElement("div");
  camera.style.transform = "translate(0px, 0px)";
  placed(camera, { height: 0, width: 0, x: 0, y: 0 });
  const host = document.createElement("div");
  host.setAttribute("data-ed-frame-host", "test");
  placed(host, { height: 600, width: 800, x: 200, y: 0 });
  camera.append(host);
  canvas.append(camera);
  document.body.append(canvas);
  const button = document.createElement("button");
  placed(button, { height: 30, width: 80, x: 900, y: 100 });
  const popup = document.createElement("div");
  popup.style.position = "fixed";
  popup.style.width = "236px";
  popup.style.height = "160px";
  placed(popup, { height: 160, width: 236, x: 0, y: 0 });
  host.attachShadow({ mode: "open" }).append(button, popup);
  return { button, popup };
};

describe("the frame viewport", () => {
  it("places a popup of a frame by the frame alone, not by the canvas that clips the frame", async () => {
    installFrameViewport();
    const { button, popup } = frameHalfOffTheCanvas();

    const { x, y } = await computePosition(button, popup, {
      middleware: [shift()],
      placement: "bottom-end",
      strategy: "fixed",
    });

    expect({ x, y }).toEqual({ x: 980 - 236, y: 130 });
  });
});
