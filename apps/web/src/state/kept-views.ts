/**
 * Where each canvas was looked at, so going back to one finds it as it was left. In the desktop
 * app, which lets the page of a project nobody looks at go (ADR 0005), the views are kept with
 * the project too, those of the board views' items included, and are back as the page is.
 */
import { boardCameras, useBoard } from "./board.ts";
import type { View } from "./camera.ts";
import { useEditor } from "./editor.ts";
import { readProjectItem, writeProjectItem } from "./project-storage.ts";

const VIEWS_KEY = "ultrapaint:views";

const views = new Map<string, View>();

/** The view a canvas was left at; undefined for one not looked at yet. */
export const viewKept = (canvas: string) => views.get(canvas);

/** Keeps the open canvas's view, as another is about to be shown. */
export const keepView = () => {
  const { canvas, view } = useEditor.getState();
  if (canvas !== null) {
    // With a board view open the editor's camera is the board's: the canvas's is put aside.
    views.set(canvas, useBoard.getState().left?.view ?? view);
  }
};

/**
 * Writes every view with the project, as the page may be let go. Nothing before a canvas is open:
 * those kept are not read yet, and would be written over with none.
 */
export const storeViews = () => {
  if (useEditor.getState().canvas === null) {
    return;
  }
  keepView();
  writeProjectItem(
    VIEWS_KEY,
    JSON.stringify({
      boards: boardCameras(),
      canvases: Object.fromEntries(views),
    })
  );
};

const isView = (value: unknown): value is View => {
  const v = value as Partial<View> | null;
  return [v?.x, v?.y, v?.zoom].every(Number.isFinite);
};

const viewsOf = (value: unknown) =>
  Object.entries(value ?? {}).filter((entry): entry is [string, View] =>
    isView(entry[1])
  );

/** Reads the views written with the project, as its page starts; what cannot be read is let go. */
export const restoreViews = () => {
  let kept: { boards?: unknown; canvases?: unknown } | null = null;
  try {
    kept = JSON.parse(readProjectItem(VIEWS_KEY) ?? "null");
  } catch {
    // Not what `storeViews` wrote: every canvas opens as the first time.
  }
  views.clear();
  for (const [canvas, view] of viewsOf(kept?.canvases)) {
    views.set(canvas, view);
  }
  useBoard.setState({ cameras: Object.fromEntries(viewsOf(kept?.boards)) });
};
