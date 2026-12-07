/**
 * Floating UI keeps a popup inside the window and inside every ancestor that clips it. A frame is
 * a page of its own, and the window and the canvas that clips the frames are the editor's: a frame
 * half off the screen would push its popups around as the canvas pans. Here the viewport of
 * anything floating in a frame is the frame, the only ancestors that clip it are the frame's own,
 * and the space kept from its edges is in the frame's own pixels, so where a popup goes depends on
 * its page alone, whatever the camera does.
 *
 * Base UI positions with `@floating-ui/dom`'s shared `platform`; this wraps its clipping rect once,
 * for every popup of the editor's page. Outside a frame nothing changes.
 */
import { getOverflowAncestors, platform } from "@floating-ui/dom";

/** The space kept between a popup and its frame's edges, in the frame's pixels. */
const FRAME_EDGE = 6;

const FRAME_HOST_ATTRIBUTE = "data-ed-frame-host";

/** The frame an element is drawn in: its shadow root and that root's host, when they are a frame's. */
const frameOf = (
  element: unknown
): { readonly host: HTMLElement; readonly root: ShadowRoot } | null => {
  if (!(element instanceof Element)) {
    return null;
  }
  const root = element.getRootNode();
  const host = root instanceof ShadowRoot ? root.host : null;
  return host instanceof HTMLElement && host.hasAttribute(FRAME_HOST_ATTRIBUTE)
    ? { host, root: root as ShadowRoot }
    : null;
};

/** The ancestors of a popup in a frame that clip it, the frame's alone: the editor's around the frame are not its page's. */
const clippingAncestorsInFrame = (element: Element, root: ShadowRoot) =>
  getOverflowAncestors(element, [], false).filter(
    (ancestor): ancestor is Element =>
      ancestor instanceof Element && ancestor.getRootNode() === root
  );

let installed = false;

export const installFrameViewport = () => {
  if (installed) {
    return;
  }
  installed = true;
  const { getClippingRect } = platform;
  platform.getClippingRect = async function (args) {
    const frame = frameOf(args.element);
    if (!frame) {
      return getClippingRect.call(this, args);
    }
    const { host, root } = frame;
    const box = host.getBoundingClientRect();
    const rect = await getClippingRect.call(this, {
      ...args,
      boundary:
        args.boundary === "clippingAncestors"
          ? clippingAncestorsInFrame(args.element, root)
          : args.boundary,
      rootBoundary: {
        height: box.height,
        width: box.width,
        x: box.left,
        y: box.top,
      },
    });
    const zoom = host.offsetWidth > 0 ? box.width / host.offsetWidth : 1;
    const inset = FRAME_EDGE * (zoom || 1);
    return {
      height: Math.max(0, rect.height - 2 * inset),
      width: Math.max(0, rect.width - 2 * inset),
      x: rect.x + inset,
      y: rect.y + inset,
    };
  };
};
