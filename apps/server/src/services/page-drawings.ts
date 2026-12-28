import { pictureFrameOf } from "@ultrapaint/contracts/canvas-layout";
import type { ComponentFile } from "@ultrapaint/contracts/components";
import {
  type DesignSystemState,
  drawnWithout,
  facesNotHad,
  ruleIdsOf,
} from "@ultrapaint/contracts/design-system";
import type { DesignNode } from "@ultrapaint/contracts/document";
import type { CanvasLayout, Page } from "@ultrapaint/contracts/pages";
import {
  componentFilesDrawn,
  componentsPlaced,
} from "@ultrapaint/design-document/app-components";
import { Effect, Option } from "effect";
import { componentLookHash, hashContent } from "../hash.ts";
import { ComponentService } from "./components.ts";
import { DesignSystemService } from "./design-system.ts";
import { PagesService } from "./pages.ts";

/** What a page's file says of its picture: its hash, its tree and the components it places, by name. */
export interface PageRead {
  readonly hash: string;
  readonly placed: ReadonlySet<string>;
  readonly root: DesignNode;
}

export const pageRead = ({
  hash,
  root,
}: {
  readonly hash: string;
  readonly root: DesignNode;
}): PageRead => ({ hash, placed: componentsPlaced(root), root });

/** How a page is drawn: at which size, in which theme, over which defaults of its canvas. */
export interface PageDrawing {
  readonly defaults: CanvasLayout["defaults"];
  readonly frame: { readonly height: number; readonly width: number };
  /**
   * The key of a PNG drawn from the page as read, in the faces had now, or in every one of them,
   * as another machine may have them.
   */
  readonly keyFor: (read: PageRead, had?: "now" | "all") => string;
  /** The page's own, where its frame names one. */
  readonly theme: string | undefined;
}

/**
 * What every page is drawn in, hashed: the design system, and the faces and the weights whose
 * source is not had, so that a page drawn without one is drawn again once it is (ADR 0013). With
 * all of them had, the key says nothing of them.
 */
const contextOf = ({
  designSystem,
  ...had
}: Pick<DesignSystemState, "designSystem" | "faceRules" | "faces">): string => {
  const notHad = drawnWithout(had);
  return hashContent(
    JSON.stringify([designSystem, ...(notHad.length > 0 ? [notHad] : [])])
  );
};

/**
 * What the pages are drawn from as it is at one moment: a pass asks once, and each page's drawing
 * of the answer.
 */
export const makeDrawings = Effect.gen(function* () {
  const pages = yield* PagesService;
  const componentFiles = yield* ComponentService;
  const designSystem = yield* DesignSystemService;

  return Effect.fnUntraced(function* () {
    const system = yield* designSystem.get;
    const contexts = {
      all: contextOf({ designSystem: system.designSystem }),
      now: contextOf(system),
    };
    const rulesHad = ruleIdsOf(system.faceRules?.filter(({ had }) => had));
    const components = yield* componentFiles.components;
    /** Each component's file, hashed the first time a page draws it. */
    const hashes = new Map<string, string>();
    const hashOf = (file: ComponentFile) => {
      const hash = hashes.get(file.name) ?? componentLookHash(file);
      hashes.set(file.name, hash);
      return hash;
    };
    const componentsOf = (placed: ReadonlySet<string>) =>
      componentFilesDrawn(placed, components).map(hashOf).sort().join();
    const layouts = new Map<string, CanvasLayout | null>();
    const layoutOf = Effect.fnUntraced(function* (canvas: string) {
      if (!layouts.has(canvas)) {
        const read = yield* Effect.option(pages.readCanvas(canvas));
        layouts.set(canvas, Option.getOrNull(read));
      }
      return layouts.get(canvas) ?? null;
    });

    const of = Effect.fnUntraced(function* (page: Page) {
      const layout = yield* layoutOf(page.canvas);
      // In the page's own theme, else its canvas's, else the design system's default, which the
      // preview answers (ADR 0011). The key says the first; the other two are in what it hashes.
      const { frame, theme } = pictureFrameOf(layout?.frames[page.path]);
      // The canvas's page defaults draw on every page of it (its fill, its type).
      const defaults = layout?.defaults;
      return {
        defaults,
        frame,
        keyFor: ({ hash, placed }, had = "now") =>
          hashContent(
            JSON.stringify([
              contexts[had],
              hash,
              componentsOf(placed),
              frame.width,
              frame.height,
              defaults ?? null,
              theme ?? null,
            ])
          ),
        theme,
      } satisfies PageDrawing as PageDrawing;
    });

    return {
      components,
      designSystem: system.designSystem,
      /**
       * Whether a picture drawn in the rules `drawnIn` may lose one of its faces or weights drawn
       * in what is had now. The rules of a face not had are not told, and one edited is another
       * rule: any may be the one lost.
       */
      mayLose: (drawnIn: readonly string[]) =>
        facesNotHad(system.faces).length > 0 ||
        drawnIn.some((id) => !rulesHad.includes(id)),
      of,
      rulesHad,
    };
  });
});

/** What the pages are drawn from at one moment. */
export type Drawings = Effect.Success<
  ReturnType<Effect.Success<typeof makeDrawings>>
>;
