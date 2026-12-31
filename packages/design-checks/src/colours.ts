/** Colours and borders as a record has them: `#rrggbb`, `#rrggbbaa`, and `1 #d4d4d8`. */

export const channels = (hex: string) => {
  const h = hex.slice(1);
  return [0, 2, 4, 6].map((at) =>
    at < h.length ? Number.parseInt(h.slice(at, at + 2), 16) : 255
  );
};

/** Whether two colours are one, within the rounding a colour space conversion makes. */
export const sameColour = (a: string | undefined, b: string | undefined) => {
  if (a === undefined || b === undefined) {
    return a === b;
  }
  // `gradient`, and an icon's `none`, are like nothing but themselves.
  if (!(a.startsWith("#") && b.startsWith("#"))) {
    return a === b;
  }
  const ca = channels(a);
  const cb = channels(b);
  return ca.every((v, k) => Math.abs(v - (cb[k] ?? 0)) <= (k === 3 ? 8 : 4));
};

/** Whether nothing is seen through `colour`. */
export const isOpaque = (colour: string | undefined) =>
  colour?.startsWith("#") === true && channels(colour)[3] === 255;

/** `colour` as one drawn at `opacity` is, which fades it. */
export const fadedTo = (colour: string | undefined, opacity = 1) => {
  if (opacity >= 1 || !colour?.startsWith("#")) {
    return colour;
  }
  const alpha = Math.round((channels(colour)[3] ?? 255) * opacity);
  return `${colour.slice(0, 7)}${alpha.toString(16).padStart(2, "0")}`;
};

/** The colour seen where `fill` is drawn over `under`, which nothing is seen through. */
export const seenOver = (fill: string | undefined, under: string) => {
  if (!(fill?.startsWith("#") && under.startsWith("#"))) {
    return fill;
  }
  const [alpha = 255] = channels(fill).slice(3);
  const below = channels(under);
  const mixed = channels(fill)
    .slice(0, 3)
    .map((v, k) => (v * alpha + (below[k] ?? 0) * (255 - alpha)) / 255);
  return `#${mixed.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
};

export const sameBorder = (a: string | undefined, b: string | undefined) => {
  if (a === undefined || b === undefined) {
    return a === b;
  }
  const [wa = "", ca] = a.split(" ");
  const [wb = "", cb] = b.split(" ");
  return Math.abs(Number(wa) - Number(wb)) <= 0.5 && sameColour(ca, cb);
};

/** How wide a border is, `1 #d4d4d8`: 0 where there is none, `undefined` or `""`. */
export const lineWidthOf = (border: string | undefined) =>
  Number.parseFloat(border || "0");

/** The colour of a border, `#d4d4d8` of `1 #d4d4d8`. */
export const lineColourOf = (border: string | undefined) =>
  border?.split(" ")[1];

/** Whether two lines as they are written are one, or neither is there: `""` is none. */
export const isSameLine = (a: string, b: string) =>
  sameBorder(a || undefined, b || undefined);
