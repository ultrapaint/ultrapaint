// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import type { DesignNode } from "@ultrapaint/contracts/document";
import type { FrameLayout, Page } from "@ultrapaint/contracts/pages";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useProject } from "../state/project.ts";
import { fakeApi } from "../testing/fake-api.ts";
import { pageDoc } from "../testing/page-docs.ts";
import { exportScreens } from "./export-screens.ts";

vi.mock(
  "../state/connection.ts",
  async () => (await import("../testing/fake-api.ts")).connectionModule
);

/**
 * The frame nobody sees, the test's: each picture asked for, and a one-byte PNG for each, but
 * none for a page whose root id is in `undrawable`.
 */
const asked = vi.hoisted(
  () =>
    [] as {
      height?: number;
      root: string;
      scale?: number;
      theme?: string;
      width?: number;
    }[]
);
const undrawable = vi.hoisted(() => new Set<string>());
vi.mock("../canvas/specimens.ts", () => ({
  drawPicture: (
    root: DesignNode,
    _designSystem: unknown,
    options: {
      height?: number;
      scale?: number;
      theme?: string;
      width?: number;
    }
  ) => {
    asked.push({
      height: options.height,
      root: root.id,
      scale: options.scale,
      ...(options.theme !== undefined && { theme: options.theme }),
      width: options.width,
    });
    return Promise.resolve({
      picture: undrawable.has(root.id)
        ? null
        : `data:image/png;base64,${btoa(root.id)}`,
      undrawn: [],
    });
  },
}));

/** The zips handed to the browser's download. */
const downloads = vi.hoisted(() => [] as { blob: Blob; name: string }[]);
vi.mock("./download.ts", () => ({
  download: (blob: Blob, name: string) => downloads.push({ blob, name }),
}));

/** Every toast shown, in order, with its kind. */
const toasts = vi.hoisted(
  () => [] as { description?: string; kind: string; message: string }[]
);
vi.mock("@/components/ui/toast", () => {
  const shown =
    (kind: string) => (message: string, options?: { description?: string }) => {
      toasts.push({ description: options?.description, kind, message });
      return kind;
    };
  return {
    toast: Object.assign(shown("plain"), {
      dismiss: () => undefined,
      error: shown("error"),
      info: shown("info"),
      loading: shown("loading"),
      success: shown("success"),
      warning: shown("warning"),
    }),
  };
});

const page = (path: string, name: string): Page => ({
  canvas: "flow",
  file: `designs/flow/${path}`,
  id: `flow/${path}`,
  name,
  path,
});

const frame = (
  x: number,
  y: number,
  more: Partial<FrameLayout> = {}
): FrameLayout => ({
  height: 900,
  preset: "desktop",
  width: 1440,
  x,
  y,
  ...more,
});

/** Its page's document, its root named after the page so a picture says which it is of. */
const docOf = (p: Page) => ({
  ...pageDoc(p.id),
  root: { children: [], id: p.path, type: "page" } as DesignNode,
});

const BASKET = page("basket.page.json", "Basket");
const PAY = page("pay.page.json", "Pay");
const DONE = page("done.page.json", "Done");

/** The names of the files in a zip, read from its central directory. */
const namesIn = async (blob: Blob) => {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const view = new DataView(bytes.buffer);
  const names: string[] = [];
  for (let at = 0; at + 46 <= bytes.length; at += 1) {
    if (view.getUint32(at, true) === 0x02_01_4b_50) {
      const length = view.getUint16(at + 28, true);
      names.push(
        new TextDecoder().decode(bytes.slice(at + 46, at + 46 + length))
      );
    }
  }
  return names;
};

const lastToast = () => toasts.at(-1);

beforeEach(() => {
  fakeApi.reset();
  asked.length = 0;
  downloads.length = 0;
  toasts.length = 0;
  undrawable.clear();
  useProject.setState({
    canvases: [{ home: "/", id: "flow", name: "Checkout" }],
    // Listed in another order than the canvas reads.
    pages: [DONE, PAY, BASKET],
  });
  fakeApi.respond("canvas.get", () => ({
    frames: {
      [BASKET.path]: frame(0, 0, {
        views: [{ height: 844, id: "w390", width: 390, x: 1520, y: 0 }],
      }),
      [DONE.path]: frame(0, 1000),
      [PAY.path]: frame(2000, 0),
    },
    version: 1,
  }));
  fakeApi.respond("documents.list", () => [DONE, PAY, BASKET].map(docOf));
});

describe("Export screens…", () => {
  it("draws every page of the canvas at 2×, at its frame's and its views' widths, and downloads one zip named after the canvas, the files in reading order", async () => {
    await exportScreens("flow");
    expect(asked).toEqual([
      { height: 900, root: BASKET.path, scale: 2, width: 1440 },
      { height: 844, root: BASKET.path, scale: 2, width: 390 },
      { height: 900, root: PAY.path, scale: 2, width: 1440 },
      { height: 900, root: DONE.path, scale: 2, width: 1440 },
    ]);
    expect(downloads.map((d) => d.name)).toEqual(["Checkout screens.zip"]);
    const [zip] = downloads;
    expect(zip && (await namesIn(zip.blob))).toEqual([
      "01-basket@1440.png",
      "01-basket@390.png",
      "02-pay@1440.png",
      "03-done@1440.png",
    ]);
    expect(lastToast()).toMatchObject({
      kind: "success",
      message: "Exported 4 screens",
    });
  });

  it("draws a page set to a theme in that one, and says none for a page that names none (ADR 0011)", async () => {
    fakeApi.respond("canvas.get", () => ({
      frames: {
        [BASKET.path]: frame(0, 0, {
          theme: "light",
          views: [{ height: 844, id: "w390", width: 390, x: 1520, y: 0 }],
        }),
        [PAY.path]: frame(2000, 0),
      },
      version: 1,
    }));
    await exportScreens("flow", [BASKET.id, PAY.id]);
    expect(asked.map(({ root, theme }) => [root, theme])).toEqual([
      [BASKET.path, "light"],
      [BASKET.path, "light"],
      [PAY.path, undefined],
    ]);
  });

  it("exports only the pages picked", async () => {
    await exportScreens("flow", [DONE.id, PAY.id]);
    const [zip] = downloads;
    expect(zip && (await namesIn(zip.blob))).toEqual([
      "01-pay@1440.png",
      "02-done@1440.png",
    ]);
  });

  it("names the pages it could not draw and exports the rest", async () => {
    undrawable.add(PAY.path);
    useProject.setState((s) => ({
      pages: [...s.pages, page("broken.page.json", "Broken")],
    }));
    // A page whose file does not read as a page has no root to draw.
    fakeApi.respond("documents.list", () => [
      ...[DONE, PAY, BASKET].map(docOf),
      {
        doc: "flow/broken.page.json",
        hash: "x",
        problem: "bad JSON",
        root: null,
      },
    ]);
    await exportScreens("flow");
    const [zip] = downloads;
    // Numbered as if all were drawn: the gaps say which are missing. The page no frame places
    // is where the editor draws it, after the first row's.
    expect(zip && (await namesIn(zip.blob))).toEqual([
      "01-basket@1440.png",
      "01-basket@390.png",
      "04-done@1440.png",
    ]);
    expect(lastToast()).toMatchObject({
      kind: "warning",
      message: "Exported 3 screens",
    });
    expect(lastToast()?.description).toContain("Not drawn: Pay, Broken.");
  });

  it("downloads nothing when no page could be drawn, and says so", async () => {
    for (const p of [DONE, PAY, BASKET]) {
      undrawable.add(p.path);
    }
    await exportScreens("flow");
    expect(downloads).toEqual([]);
    expect(lastToast()).toMatchObject({
      kind: "error",
      message: "No screen could be drawn",
    });
  });
});
