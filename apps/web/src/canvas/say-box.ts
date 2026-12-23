/**
 * Tells a screen reader where something of the canvas was moved to, or what size it was given, by
 * the pointer or the arrow keys (ADR 0024). ui-sdk says only the last of what comes in a tenth of a
 * second, so a key held is said once it rests.
 */
import { announce } from "@ui-sdk/core";
import type { Box } from "@ultrapaint/contracts/canvas-layout";
import { findLayer } from "@ultrapaint/design-document/instance-layers";
import { nodeLabel } from "@ultrapaint/design-document/tree";
import { pageById } from "../lib/page-actions.ts";
import { appFileOf, rootOfFrame, useDocuments } from "../state/documents.ts";
import { useEditor } from "../state/editor.ts";
import { frameRefOf, pageOfRef } from "../state/frame-ref.ts";
import { allFrames } from "../state/surface.ts";

/** What is called so on the canvas: a page, a node on the canvas, or `nodeId` in the frame. */
export const nameOf = (frame: string, nodeId?: string): string => {
  const id = pageOfRef(frameRefOf(frame));
  if (nodeId === undefined && id !== null) {
    const page = pageById(id);
    return page?.state ? `${page.name} · ${page.state}` : (page?.name ?? "");
  }
  const root = rootOfFrame(
    useDocuments.getState().docs,
    useEditor.getState().canvas,
    frame
  );
  const node = nodeId === undefined ? root : findLayer(root, nodeId, appFileOf);
  return node ? nodeLabel(node) : "";
};

/** Says it at once, over anything said before it. */
export const say = (text: string) => announce(text, { priority: "assertive" });

/** What these frames are called together: one by its name, several by how many. */
export const nameOfFrames = (frames: readonly string[]) => {
  const [first] = frames;
  return frames.length === 1 && first !== undefined
    ? nameOf(first)
    : `${frames.length} frames`;
};

/** Says where these frames are now, from their top left. */
export const sayMoved = (frames: readonly string[]) => {
  const all = allFrames();
  const boxes = frames.flatMap((id) => all[id] ?? []);
  if (boxes.length === 0) {
    return;
  }
  const x = Math.round(Math.min(...boxes.map((b) => b.x)));
  const y = Math.round(Math.min(...boxes.map((b) => b.y)));
  say(`${nameOfFrames(frames)} moved to ${x}, ${y}.`);
};

/** Says the size a frame, or node `nodeId` in it, was given. */
export const saySized = (
  { height, width }: Pick<Box, "height" | "width">,
  frame: string,
  nodeId?: string
) =>
  say(
    `${nameOf(frame, nodeId)} resized to ${Math.round(width)} by ${Math.round(height)}.`
  );

/** Says the size of the box around these frames, sized together. */
export const sayFramesSized = (
  frames: readonly string[],
  { height, width }: Pick<Box, "height" | "width">
) => say(`${nameOfFrames(frames)} resized to ${width} by ${height}.`);

/** Says that what the arrow keys moved or sized is as it was, over the last place said. */
export const sayPutBack = () => say("Put back.");
