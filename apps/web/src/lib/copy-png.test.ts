import "../testing/fake-browser.ts";
import type { DesignNode, DocumentState } from "@ultrapaint/contracts/document";
import type { FramePicture } from "@ultrapaint/preview-core/preview";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EditorFrame } from "../canvas/editor-frame.ts";
import { useDocuments } from "../state/documents.ts";
import { useEditor } from "../state/editor.ts";
import { useProject } from "../state/project.ts";
import { selectMany } from "../state/selection.ts";
import { copyPng } from "./copy-png.ts";

vi.mock(
  "../state/connection.ts",
  async () => (await import("../testing/fake-api.ts")).connectionModule
);

/** The faces the page is still declaring: none, unless a test holds them. */
const { facesDeclared } = vi.hoisted(() => ({
  facesDeclared: vi.fn(async () => undefined),
}));
vi.mock("./fonts.ts", () => ({ facesDeclared }));

/** What the toasts said, the kind of each first, and the description when one was given. */
const toasts: string[] = [];
vi.mock("@/components/ui/toast", () => {
  const said =
    (kind: string) => (message: string, more?: { description?: string }) => {
      toasts.push(
        [kind, message, more?.description].filter(Boolean).join(": ")
      );
      return kind;
    };
  return {
    toast: {
      dismiss: () => toasts.push("dismissed"),
      loading: said("loading"),
      success: said("success"),
      warning: said("warning"),
    },
  };
});

const HOME = "home.page.json";

const text = (id: string): DesignNode =>
  ({ id, role: "paragraph", text: id, type: "text" }) as DesignNode;

const home: DocumentState = {
  doc: HOME,
  hash: `${HOME}@0`,
  root: {
    children: [
      text("title"),
      { children: [text("price"), text("per")], id: "row", type: "row" },
    ],
    id: "home",
    type: "page",
  } as DesignNode,
};

/** A PNG's first bytes, as a data URL. */
const PNG = "data:image/png;base64,iVBORw0KGgo=";

/** A PNG's signature and header (`IHDR`): 2880 × 1800 pixels. */
const SIZED_PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAC0AAAAcI";

const initialEditor = useEditor.getState();
const initialProject = useProject.getState();

/** What the clipboard holds, by type, and when the write was opened against when the picture came. */
let clipboard: Record<string, Blob> | null = null;
const events: string[] = [];
/** What the frame was asked to picture: its nodes and its scale. */
const asked: unknown[][] = [];

/** The clipboard's item, as a browser's: what it holds may still be on its way. */
class FakeClipboardItem {
  readonly items: Record<string, Promise<Blob> | Blob>;
  constructor(items: Record<string, Promise<Blob> | Blob>) {
    this.items = items;
  }
}

/** The frame answers `picture` when `answer` is called; at once without it. */
const frameAnswers = (picture: FramePicture | null) => {
  let answer: () => void = () => undefined;
  const answered = new Promise<void>((resolve) => {
    answer = resolve;
  });
  vi.spyOn(EditorFrame.prototype, "screenshot").mockImplementation(
    async (...args) => {
      asked.push(args);
      await answered;
      events.push("pictured");
      return picture;
    }
  );
  return answer;
};

beforeEach(() => {
  clipboard = null;
  events.length = 0;
  asked.length = 0;
  toasts.length = 0;
  vi.stubGlobal("ClipboardItem", FakeClipboardItem);
  vi.stubGlobal("navigator", {
    clipboard: {
      write: async (items: readonly FakeClipboardItem[]) => {
        events.push("write opened");
        const item = items[0]?.items ?? {};
        const held: Record<string, Blob> = {};
        for (const [type, blob] of Object.entries(item)) {
          // biome-ignore lint/performance/noAwaitInLoops: one type, as Copy as PNG writes.
          held[type] = await blob;
        }
        clipboard = held;
      },
    },
  });
  useEditor.setState(initialEditor, true);
  useEditor.setState({ canvas: "main", workspace: "design" });
  useDocuments.setState({ canvas: "main", docs: { [HOME]: home } });
  useProject.setState(initialProject, true);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  useEditor.setState(initialEditor, true);
  useProject.setState(initialProject, true);
});

const at = (nodeId: string) => ({ frame: HOME, nodeId });

const bytes = async (blob: Blob | undefined) =>
  blob ? [...new Uint8Array(await blob.arrayBuffer())] : null;

describe("Copy as PNG (ADR 0010)", () => {
  it("puts its frame's picture of the element at the scale asked on the clipboard as a PNG, and says so", async () => {
    frameAnswers({ dataUrl: PNG, undrawn: [] })();
    await copyPng(at("title"), 2);
    expect(asked).toEqual([[["title"], 2]]);
    expect(Object.keys(clipboard ?? {})).toEqual(["image/png"]);
    expect(clipboard?.["image/png"]?.type).toBe("image/png");
    // The PNG's own bytes: its signature, ‰PNG and the line ends after it.
    expect(await bytes(clipboard?.["image/png"])).toEqual([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ]);
    expect(toasts).toEqual([
      "loading: Drawing the PNG…",
      "success: PNG copied",
    ]);
  });

  it("pictures it at the scale its item names, and says the picture's size", async () => {
    frameAnswers({ dataUrl: SIZED_PNG, undrawn: [] })();
    await copyPng(at("title"), 4);
    expect(asked).toEqual([[["title"], 4]]);
    expect(toasts.at(-1)).toBe("success: PNG copied: 2880 × 1800 px");
  });

  it("says the picture's size before the images it could not draw", async () => {
    frameAnswers({ dataUrl: SIZED_PNG, undrawn: ["hero.jpg"] })();
    await copyPng(at("title"), 3);
    expect(toasts.at(-1)).toBe(
      "warning: PNG copied: 2880 × 1800 px. Some images couldn’t be drawn and are grey or clear in it: hero.jpg."
    );
  });

  it("opens the clipboard's write with the click, before the faces are had and the picture drawn", async () => {
    facesDeclared.mockImplementationOnce(() => {
      events.push("faces waited for");
      return Promise.resolve(undefined);
    });
    const answer = frameAnswers({ dataUrl: PNG, undrawn: [] });
    const copied = copyPng(at("title"), 2);
    // Still in the click: the write is open, its picture on its way.
    expect(events).toEqual(["faces waited for", "write opened"]);
    expect(clipboard).toBeNull();
    answer();
    await copied;
    expect(events).toEqual(["faces waited for", "write opened", "pictured"]);
    expect(clipboard).not.toBeNull();
  });

  it("asks one picture of the outermost of several elements selected", async () => {
    frameAnswers({ dataUrl: PNG, undrawn: [] })();
    selectMany([at("per"), at("row"), at("title")]);
    await copyPng(at("row"), 2);
    expect(asked).toEqual([[["row", "title"], 2]]);
  });

  it("copies a picture missing some of its images, and warns with their names", async () => {
    frameAnswers({ dataUrl: PNG, undrawn: ["hero.jpg", "logo.svg"] })();
    await copyPng(at("title"), 2);
    expect(clipboard?.["image/png"]).toBeDefined();
    expect(toasts.at(-1)).toBe(
      "warning: PNG copied: Some images couldn’t be drawn and are grey or clear in it: hero.jpg, logo.svg."
    );
  });

  it("writes nothing when the element can't be drawn, and says so", async () => {
    frameAnswers(null)();
    await copyPng(at("title"), 2);
    expect(clipboard).toBeNull();
    expect(toasts.at(-1)).toBe("dismissed");
    expect(useProject.getState().error).toBe(
      "The element could not be drawn, so nothing was copied. Show it on the canvas and try again."
    );
  });

  it("writes nothing when the browser refuses the clipboard, and says to click in the editor and try again", async () => {
    frameAnswers({ dataUrl: PNG, undrawn: [] })();
    vi.stubGlobal("navigator", {
      clipboard: {
        write: () =>
          Promise.reject(new DOMException("Document is not focused.")),
      },
    });
    await copyPng(at("title"), 2);
    expect(toasts.at(-1)).toBe("dismissed");
    expect(useProject.getState().error).toBe(
      "The browser refused the clipboard, so nothing was copied. Click in the editor and try again."
    );
  });

  it("draws nothing in a browser that can't put a picture on the clipboard, and points to Export screens…", async () => {
    frameAnswers({ dataUrl: PNG, undrawn: [] })();
    vi.stubGlobal("ClipboardItem", undefined);
    await copyPng(at("title"), 2);
    expect(asked).toEqual([]);
    expect(toasts).toEqual([]);
    expect(useProject.getState().error).toBe(
      "This browser cannot copy a picture here. Use Export screens… on the page’s menu to download PNGs."
    );
  });
});
