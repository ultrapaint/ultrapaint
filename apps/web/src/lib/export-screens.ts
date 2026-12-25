/**
 * Export screens… (ADR 0008): a canvas's pages, or the ones picked, drawn at 2× at each of their
 * widths, in the canvas's reading order, and handed to the person as one zip through the
 * browser's download. The pages are drawn as an agent's pictures are, in the frame nobody sees
 * (`drawPicture`), from the documents as the server has them, so another canvas than the one
 * open exports too. A page that cannot be drawn is named, and the rest are exported.
 */
import { ownThemeOf } from "@ultrapaint/contracts/canvas-layout";
import {
  EXPORT_SCALE,
  type ExportedScreen,
  screensOf,
} from "@ultrapaint/contracts/screen-export";
import { plural } from "@ultrapaint/shared/text";
import { toast } from "@/components/ui/toast";
import { drawPicture } from "../canvas/specimens.ts";
import { api } from "../state/connection.ts";
import { useDesignSystem } from "../state/design-system.ts";
import { reportError, useProject } from "../state/project.ts";
import { download } from "./download.ts";
import { pngBytesOf } from "./png.ts";
import { type ZipEntry, zipOf } from "./zip.ts";

/** A name for the zip from the canvas's, safe in any file system. */
const zipName = (canvas: string) =>
  `${(canvas.trim() || "screens").replace(/[\\/:*?"<>|]+/g, "-")} screens.zip`;

/** One screen drawn, in its page's own theme if it has one, or null when it could not be. */
const drawn = async (
  screen: ExportedScreen,
  root: Parameters<typeof drawPicture>[0],
  theme: string | undefined
): Promise<ZipEntry | null> => {
  const { picture } = await drawPicture(
    root,
    useDesignSystem.getState().designSystem,
    {
      canvas: screen.page.canvas,
      height: screen.height,
      mode: "page",
      scale: EXPORT_SCALE,
      theme,
      width: screen.width,
    }
  ).catch(() => ({ picture: null }));
  const bytes = picture ? pngBytesOf(picture) : null;
  return bytes ? { bytes, name: screen.file } : null;
};

/**
 * Exports the screens of canvas `canvasId`, or of `pageIds` of it: one zip downloaded, and a
 * toast that names the pages left out.
 */
export const exportScreens = async (
  canvasId: string,
  pageIds?: readonly string[]
) => {
  const { canvases, pages } = useProject.getState();
  const name = canvases.find((c) => c.id === canvasId)?.name ?? canvasId;
  const progress = toast.loading("Drawing the screens…");
  try {
    const [layout, docs] = await Promise.all([
      api().request("canvas.get", { canvas: canvasId }),
      api().request("documents.list", { canvas: canvasId }),
    ]);
    const screens = screensOf(
      pages.filter((p) => p.canvas === canvasId),
      layout.frames,
      { pages: pageIds }
    );
    if (screens.length === 0) {
      toast.info("No pages to export", { id: progress });
      return;
    }
    const roots = new Map(docs.map((d) => [d.doc, d.root]));
    const files: ZipEntry[] = [];
    const missed = new Set<string>();
    for (const [i, screen] of screens.entries()) {
      toast.loading(`Drawing screen ${i + 1} of ${screens.length}…`, {
        id: progress,
      });
      const root = roots.get(screen.page.id);
      const file =
        root?.type === "page"
          ? // biome-ignore lint/performance/noAwaitInLoops: one frame draws them, one after the other.
            await drawn(
              screen,
              root,
              ownThemeOf(layout.frames[screen.page.path], null)
            )
          : null;
      if (file) {
        files.push(file);
      } else {
        missed.add(screen.page.name);
      }
    }
    const notDrawn = `Not drawn: ${[...missed].join(", ")}. Open them on the canvas to see why, then export them again.`;
    if (files.length === 0) {
      toast.error("No screen could be drawn", {
        description: notDrawn,
        id: progress,
      });
      return;
    }
    download(zipOf(files), zipName(name));
    const done = `Exported ${plural(files.length, "screen")}`;
    if (missed.size === 0) {
      toast.success(done, { id: progress });
    } else {
      toast.warning(done, { description: notDrawn, id: progress });
    }
  } catch (error) {
    toast.dismiss(progress);
    reportError(error);
  }
};
