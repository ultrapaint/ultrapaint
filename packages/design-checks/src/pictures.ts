/**
 * The build check's pictures (ADR 0017), made inside a browser page: the build's page made ready
 * for a picture of all of it, the design and the build side by side with the differences numbered
 * on both, and, given only a picture of the build, the places where the two pictures differ. Like
 * `record.ts`, each function is sent to the page as its source: plain DOM code that reaches nothing
 * outside itself, takes JSON and gives JSON back.
 */

/** A box in CSS pixels from the page's top left corner. */
export interface PictureBox {
  readonly height: number;
  readonly width: number;
  readonly x: number;
  readonly y: number;
}

/** One numbered difference, where it is in the design and in the build. */
export interface PictureMark {
  readonly build?: PictureBox;
  readonly design?: PictureBox;
  readonly n: number;
}

export interface SideBySide {
  readonly build: string;
  readonly buildScale: number;
  /** The design's picture and the build's, as PNG data URLs. */
  readonly design: string;
  /** How many image pixels a CSS pixel is in each, 1 unless drawn at 2×. */
  readonly designScale: number;
  readonly marks: readonly PictureMark[];
  /** The widest the picture may be, in pixels: wider is scaled down. */
  readonly maxWidth: number;
}

/**
 * The design and the build side by side, each under its name, each difference boxed and numbered
 * on both: a PNG data URL.
 */
export const sideBySideInBrowser = async (
  asked: SideBySide
): Promise<string> => {
  const load = (src: string) =>
    new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("a picture could not be read"));
      image.src = src;
    });
  const [design, build] = await Promise.all([
    load(asked.design),
    load(asked.build),
  ]);
  const gutter = 24;
  const header = 32;
  // Both drawn at CSS pixels, then the whole scaled to fit.
  const dw = design.naturalWidth / asked.designScale;
  const dh = design.naturalHeight / asked.designScale;
  const bw = build.naturalWidth / asked.buildScale;
  const bh = build.naturalHeight / asked.buildScale;
  const width = dw + gutter + bw;
  const height = header + Math.max(dh, bh);
  const scale = Math.min(2, asked.maxWidth / width);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const g = canvas.getContext("2d");
  if (!g) {
    throw new Error("no canvas to draw the picture on");
  }
  g.scale(scale, scale);
  g.fillStyle = "#e4e4e7";
  g.fillRect(0, 0, width, height);
  g.fillStyle = "#18181b";
  g.font = "600 15px system-ui, sans-serif";
  g.textBaseline = "middle";
  g.fillText("Design", 4, header / 2);
  g.fillText("Build", dw + gutter + 4, header / 2);
  g.drawImage(design, 0, header, dw, dh);
  g.drawImage(build, dw + gutter, header, bw, bh);
  const red = "#e11d48";
  const mark = (n: number, box: PictureBox, left: number) => {
    const x = left + box.x;
    const y = header + box.y;
    g.strokeStyle = red;
    g.lineWidth = 2;
    g.strokeRect(
      x - 1,
      y - 1,
      Math.max(box.width, 2) + 2,
      Math.max(box.height, 2) + 2
    );
    const label = String(n);
    g.font = "700 12px system-ui, sans-serif";
    const r = Math.max(9, g.measureText(label).width / 2 + 5);
    const cx = Math.max(r, x - 2);
    const cy = Math.max(header + r, y - 2);
    g.fillStyle = red;
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "#ffffff";
    g.textAlign = "center";
    g.fillText(label, cx, cy + 0.5);
    g.textAlign = "start";
  };
  for (const m of asked.marks) {
    if (m.design) {
      mark(m.n, m.design, 0);
    }
    if (m.build) {
      mark(m.n, m.build, dw + gutter);
    }
  }
  return canvas.toDataURL("image/png");
};

/** A target's listeners, which Chrome tells only a script run as one typed in its console. */
declare const getEventListeners: (target: EventTarget) => {
  readonly resize?: readonly {
    readonly listener: EventListener;
    readonly useCapture: boolean;
  }[];
};

/**
 * Keeps the page as it is laid out while the browser draws past its window, which tells the page
 * that the window changed size, though it did not: a page that lays itself out anew on that would
 * not be the one that was read. So the page listens for it no more, and nothing is read of it after
 * its picture. A listener added here to stop the event would be called after the page's own.
 */
export const keepSteadyInBrowser = () => {
  for (const target of [window, window.visualViewport]) {
    if (!target) {
      continue;
    }
    target.onresize = null;
    for (const { listener, useCapture } of getEventListeners(target).resize ??
      []) {
      target.removeEventListener("resize", listener, useCapture);
    }
  }
};

/**
 * Carries the page's backdrops past its window: one held in the window (an element's background
 * attached `fixed`) is drawn in the window's part of a picture of the whole page and nowhere else,
 * so one whose box goes further is laid over that box instead. What the element's own style said is
 * kept on it, for `returnBackdropsInBrowser`.
 */
export const carryBackdropsInBrowser = () => {
  for (const el of document.querySelectorAll<HTMLElement>("*")) {
    const attached = getComputedStyle(el).backgroundAttachment;
    if (!attached.includes("fixed")) {
      continue;
    }
    const { bottom, top } = el.getBoundingClientRect();
    // The root's and the body's are the page's own, however tall their boxes are.
    const isPage = el === document.body || el === document.documentElement;
    if (isPage || top < 0 || bottom > window.innerHeight) {
      el.dataset.carriedBackdrop = el.style.cssText;
      el.style.setProperty(
        "background-attachment",
        attached.replaceAll("fixed", "scroll"),
        "important"
      );
    }
  }
};

/** Holds the backdrops `carryBackdropsInBrowser` carried in the window again, as the page has them. */
export const returnBackdropsInBrowser = () => {
  for (const el of document.querySelectorAll<HTMLElement>(
    "[data-carried-backdrop]"
  )) {
    el.style.cssText = el.dataset.carriedBackdrop ?? "";
    delete el.dataset.carriedBackdrop;
  }
};

export interface PicturesCompared {
  readonly build: string;
  /** The design's picture and the build's, as PNG data URLs. */
  readonly design: string;
  /** How many image pixels a CSS pixel is in the design's picture. */
  readonly designScale: number;
}

export interface PictureDifference {
  readonly buildHeight: number;
  readonly height: number;
  /** The places that differ, in the design's CSS pixels, top to bottom. */
  readonly regions: readonly PictureBox[];
  /** The design's size, in CSS pixels, and the build's, scaled to the design's width. */
  readonly width: number;
}

/**
 * Where the build's picture differs from the design's: the build scaled to the design's width,
 * both cut into cells of 8 CSS pixels, a cell differing when its colours do on average by more
 * than a tenth, and touching cells joined into one place.
 */
export const comparePicturesInBrowser = async (
  asked: PicturesCompared
): Promise<PictureDifference> => {
  const load = (src: string) =>
    new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("a picture could not be read"));
      image.src = src;
    });
  const [design, build] = await Promise.all([
    load(asked.design),
    load(asked.build),
  ]);
  const width = Math.round(design.naturalWidth / asked.designScale);
  const height = Math.round(design.naturalHeight / asked.designScale);
  const buildHeight = Math.round(
    (build.naturalHeight * width) / build.naturalWidth
  );
  const pixels = (image: HTMLImageElement, h: number) => {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = h;
    const g = canvas.getContext("2d", { willReadFrequently: true });
    if (!g) {
      throw new Error("no canvas to compare the pictures on");
    }
    g.fillStyle = "#ffffff";
    g.fillRect(0, 0, width, h);
    g.drawImage(image, 0, 0, width, h);
    return g.getImageData(0, 0, width, Math.min(h, height)).data;
  };
  const a = pixels(design, height);
  const b = pixels(build, buildHeight);
  const rows = Math.min(height, buildHeight);
  const cell = 8;
  const cols = Math.ceil(width / cell);
  const lines = Math.ceil(rows / cell);
  // A cell differs when its colours do on average by more than a tenth.
  const cellDiffers = (cx: number, cy: number) => {
    let sum = 0;
    let count = 0;
    for (let y = cy * cell; y < Math.min(rows, (cy + 1) * cell); y += 1) {
      for (let x = cx * cell; x < Math.min(width, (cx + 1) * cell); x += 1) {
        const i = (y * width + x) * 4;
        sum +=
          Math.abs((a[i] ?? 0) - (b[i] ?? 0)) +
          Math.abs((a[i + 1] ?? 0) - (b[i + 1] ?? 0)) +
          Math.abs((a[i + 2] ?? 0) - (b[i + 2] ?? 0));
        count += 3;
      }
    }
    return count > 0 && sum / count > 25.5;
  };
  const differs = new Uint8Array(cols * lines);
  for (let at = 0; at < differs.length; at += 1) {
    differs[at] = cellDiffers(at % cols, Math.floor(at / cols)) ? 1 : 0;
  }
  const seen = new Uint8Array(cols * lines);
  const joins = (nx: number, ny: number) =>
    nx >= 0 &&
    nx < cols &&
    ny >= 0 &&
    ny < lines &&
    differs[ny * cols + nx] === 1 &&
    seen[ny * cols + nx] !== 1;
  // The place of the touching differing cells from `start`, marking them seen.
  const regionFrom = (start: number): PictureBox => {
    let x0 = cols;
    let y0 = lines;
    let x1 = 0;
    let y1 = 0;
    const stack = [start];
    seen[start] = 1;
    while (stack.length > 0) {
      const at = stack.pop() ?? 0;
      const x = at % cols;
      const y = Math.floor(at / cols);
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
      for (const [nx, ny] of [
        [x - 1, y],
        [x + 1, y],
        [x, y - 1],
        [x, y + 1],
      ] as const) {
        if (joins(nx, ny)) {
          seen[ny * cols + nx] = 1;
          stack.push(ny * cols + nx);
        }
      }
    }
    return {
      height: Math.min(rows, (y1 + 1) * cell) - y0 * cell,
      width: Math.min(width, (x1 + 1) * cell) - x0 * cell,
      x: x0 * cell,
      y: y0 * cell,
    };
  };
  const regions: PictureBox[] = [];
  for (let start = 0; start < differs.length; start += 1) {
    if (differs[start] === 1 && seen[start] !== 1) {
      regions.push(regionFrom(start));
    }
  }
  regions.sort((p, q) => p.y - q.y || p.x - q.x);
  return { buildHeight, height, regions, width };
};
