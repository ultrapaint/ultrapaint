/** A project with pages for their PNGs to be kept of (ADR 0009), and PNGs of several origins. */
import { withPngText } from "../png-text.ts";
import { aPicturePageWith, TINY_PNG } from "./pictures.ts";

/** A picture someone put there: nothing says Ultrapaint saved it. */
export const PLAIN = new Uint8Array(Buffer.from(TINY_PNG, "base64"));

/** A PNG as version 1.0.0 saved it: what it was drawn from, and nothing else. */
export const OF_1_0_0 = withPngText(PLAIN, "ultrapaint", "2f6c1a9e04b7d358");

const pageOf = (id: string, text: string) =>
  JSON.stringify({
    root: {
      children: [{ id: `${id}-title`, role: "heading", text, type: "text" }],
      id,
      type: "page",
    },
    version: 1,
  });

/** Beside the fixture's Home: two pages more, one in a canvas of its own. */
export const PAGE_FILES = {
  "designs/canvas.json": JSON.stringify({ frames: {}, version: 1 }),
  "designs/orders.page.json": pageOf("orders", "Orders"),
  "designs/shop/canvas.json": JSON.stringify({ frames: {}, version: 1 }),
  "designs/shop/plans.page.json": pageOf("plans", "Plans"),
};

/** The server's browser drawing every page asked, and saying where its layers are. */
export const drawer = aPicturePageWith(({ height, root, width }) => ({
  height,
  layers: [
    {
      box: { height, width, x: 0, y: 0 },
      id: root.id,
      size: { height, width },
    },
  ],
  width,
}));
