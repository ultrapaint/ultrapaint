/**
 * The pictures of what threads work on, for their turns' cards: the node a thread was started
 * on, or its page, drawn by the preview with the system and app components. Drawn again only
 * when the document or the theme it is drawn in changed, and kept in the state directory so a card
 * has them at once.
 */
import {
  defaultTheme,
  themesOf,
  themeWord,
} from "@ultrapaint/contracts/themes";
import type { Thread } from "@ultrapaint/contracts/threads";
import { canvasDocOf } from "@ultrapaint/design-document/tree";
import { create } from "zustand";
import { drawSpecimen } from "../canvas/specimens.ts";
import { api } from "./connection.ts";
import { useDesignSystem } from "./design-system.ts";
import { frameOfCanvasNode, rootOfFrame, useDocuments } from "./documents.ts";
import { useEditor } from "./editor.ts";
import { frameThemeIn } from "./page-layout.ts";
import { useProject } from "./project.ts";

const KEY = "threads";
/** Twice the size a turn's card shows them at. */
const SIZE = 112;

interface PreviewsStore {
  pictures: Record<string, string>;
}

export const useThreadPreviews = create<PreviewsStore>(() => ({
  pictures: {},
}));

/** What each thread's picture was drawn from: the document's hash and the node. */
const drawnFrom = new Map<string, string>();
let loaded: Promise<void> | null = null;

/** The pictures drawn in earlier sessions, named `<thread>__<what it was drawn from>`. */
const loadStored = () => {
  loaded ??= api()
    .request("thumbnails.get", { key: KEY })
    .then((stored) => {
      const pictures: Record<string, string> = {};
      for (const [name, dataUrl] of Object.entries(stored)) {
        const [threadId, from] = name.split("__");
        if (threadId && from) {
          pictures[threadId] = dataUrl;
          drawnFrom.set(threadId, from);
        }
      }
      useThreadPreviews.setState((s) => ({
        pictures: { ...pictures, ...s.pictures },
      }));
    })
    // No stored pictures only means they are drawn again.
    .catch(() => undefined);
  return loaded;
};

/** Scales a picture into a square: an element whole on white, a page from its top. */
const shrink = (dataUrl: string, whole: boolean) =>
  new Promise<string>((resolve) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = SIZE;
      canvas.height = SIZE;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve(dataUrl);
        return;
      }
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, SIZE, SIZE);
      const scale = whole
        ? Math.min(SIZE / img.width, SIZE / img.height)
        : SIZE / img.width;
      const w = img.width * scale;
      const h = img.height * scale;
      ctx.drawImage(img, (SIZE - w) / 2, whole ? (SIZE - h) / 2 : 0, w, h);
      resolve(canvas.toDataURL("image/png"));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });

/**
 * The theme a frame's picture is drawn in, as what it was drawn from says it: its own, else its
 * canvas's, else the design system's default (ADR 0011). `light` is not said: the pictures kept
 * from version 1.0.0 are in it.
 */
const inTheme = (frameId: string) => {
  const { designSystem } = useDesignSystem.getState();
  const themes = designSystem ? themesOf(designSystem) : undefined;
  const theme =
    frameThemeIn(useEditor.getState(), frameId, themes) ??
    defaultTheme(designSystem);
  return theme === "light" ? "" : `-${themeWord(theme)}`;
};

/** The document, the root to draw and how, for a thread's scope; null when it is not open here. */
const sourceOf = (thread: Thread) => {
  const { scope } = thread;
  if (!scope) {
    return null;
  }
  const { docs } = useDocuments.getState();
  const { frames, canvas } = useEditor.getState();
  const page = useProject.getState().pages.find((p) => p.file === scope.file);
  if (page) {
    const doc = docs[page.id];
    const frame = frames[page.id];
    return doc?.root
      ? {
          from: `${doc.hash}-${scope.nodeId ?? "page"}${inTheme(page.id)}`,
          options: {
            canvas: page.canvas,
            height: frame?.height ?? 900,
            mode: "page" as const,
            theme: frame?.theme,
            width: frame?.width ?? 1440,
            ...(scope.nodeId === undefined ? {} : { nodeId: scope.nodeId }),
          },
          root: doc.root,
        }
      : null;
  }
  // A node beside the pages: drawn on its own, at its own size.
  if (scope.nodeId === undefined || canvas === null) {
    return null;
  }
  const frame = frameOfCanvasNode(docs, canvas, scope.nodeId);
  const root = frame ? rootOfFrame(docs, canvas, frame) : null;
  const hash = docs[canvasDocOf(canvas)]?.hash;
  return frame && root
    ? {
        from: `${hash}-${scope.nodeId}${inTheme(frame)}`,
        options: { canvas, mode: "fit" as const, nodeId: scope.nodeId },
        root,
      }
    : null;
};

const draw = async (thread: Thread) => {
  const source = sourceOf(thread);
  if (!source || drawnFrom.get(thread.id) === source.from) {
    return;
  }
  // Said before it is drawn, so a refresh begun meanwhile does not draw it too.
  drawnFrom.set(thread.id, source.from);
  let shot: string | null = null;
  try {
    shot = await drawSpecimen(
      source.root,
      useDesignSystem.getState().designSystem,
      source.options
    );
  } finally {
    // Not drawn (the frame took too long, or threw): the next refresh draws it, this one not again.
    if (!shot && drawnFrom.get(thread.id) === source.from) {
      drawnFrom.delete(thread.id);
    }
  }
  if (!shot) {
    return;
  }
  const picture = await shrink(shot, thread.scope?.nodeId !== undefined);
  useThreadPreviews.setState((s) => ({
    pictures: { ...s.pictures, [thread.id]: picture },
  }));
  api()
    .request("thumbnails.put", {
      dataUrl: picture,
      key: KEY,
      name: `${thread.id}__${source.from}`,
    })
    // Not kept means drawn again next time.
    .catch(() => undefined);
};

/** Brings the pictures of these threads up to date, one after the other. */
export const refreshPreviews = async (threads: readonly Thread[]) => {
  await loadStored();
  for (const thread of threads) {
    // One thread's picture that cannot be drawn does not keep the others from theirs.
    // biome-ignore lint/performance/noAwaitInLoops: one at a time, as the frame that draws them draws one thing.
    await draw(thread).catch(() => undefined);
  }
};
