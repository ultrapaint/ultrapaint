// @vitest-environment happy-dom
/**
 * A system component is the same size on the canvas and in a new application (ADR 0015): what the
 * two stylesheets declare for each part. `pnpm measure:components` measures what they come to.
 */
import {
  SYSTEM_COMPONENTS,
  type SystemComponentMeta,
} from "@ultrapaint/system-components/catalogue";
import { SYSTEM_COMPONENTS_CSS } from "@ultrapaint/system-components/look";
import {
  settled,
  typeIn,
} from "@ultrapaint/system-components/testing/controls";
import { act } from "react";
import { beforeAll, beforeEach, expect, it, vi } from "vitest";
import { showIn, typedField } from "./testing/application-page.ts";
import { canvasPage } from "./testing/canvas-page.ts";
import {
  rulesOf,
  type Size,
  type Sizes,
  sizesIn,
} from "./testing/declared-sizes.ts";
import {
  COLUMN,
  differencesOf,
  type Parts,
  partAt,
  reasonOf,
  saidOf,
  TOLERANCE,
} from "./testing/differences.ts";
import { type Drawn, drawnOf } from "./testing/drawn.ts";
import { starterCss } from "./testing/starter-css.ts";
import { partsOf } from "./testing/starter-parts.ts";

const canvasSizes = sizesIn(rulesOf(SYSTEM_COMPONENTS_CSS));
let applicationSizes: (el: Element) => Sizes;
beforeAll(async () => {
  applicationSizes = sizesIn(rulesOf(await starterCss()));
});

let page: ReturnType<typeof canvasPage>;
beforeEach(() => {
  // Sizes alone are read here: ui-sdk's word on what a drawing leaves without a name is not.
  vi.stubGlobal("__UI_SDK_STRICT__", false);
  vi.useFakeTimers();
  window.addEventListener("input", typedByAPerson, true);
  page = canvasPage("");
  return () => {
    window.removeEventListener("input", typedByAPerson, true);
    page.clear();
    document.body.replaceChildren();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  };
});

/** The sizes of each part under `root`. */
const sizesOf = (
  root: ParentNode,
  meta: SystemComponentMeta,
  read: (el: Element) => Sizes
): Parts<Size> =>
  new Map(
    meta.slots.flatMap(({ name }) =>
      [...root.querySelectorAll(`[data-slot="${name}"]`)].map(
        (el, i) => [partAt(name, i), read(el)] as const
      )
    )
  );

const canvasOf = async (meta: SystemComponentMeta, drawn: Drawn) => {
  // The frame draws itself, in its own time: outside React's `act`, which would hold it back.
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", false);
  const shown = page.draw(drawn, COLUMN);
  await vi.advanceTimersByTimeAsync(100);
  return sizesOf(await shown, meta, canvasSizes);
};

/** Has what is typed in the page taken for a person's own, which a TriggerMenu's list opens for alone. */
const typedByAPerson = (event: Event) =>
  Object.defineProperty(event, "isTrusted", { value: true });

const applicationOf = async (meta: SystemComponentMeta, drawn: Drawn) => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const parts = await partsOf(drawn.component);
  const root = await act(async () => showIn(parts, drawn, COLUMN));
  await settled();
  const typed = typedField(drawn);
  if (typed) {
    typed.value = "";
    await typeIn(typed, String(drawn.props.value));
  }
  const sizes = sizesOf(document, meta, applicationSizes);
  act(() => root.unmount());
  await settled();
  return sizes;
};

/** Whether two sizes differ; what only a layout knows is measured in a browser. */
const isOther = (a: Size | undefined, b: Size | undefined) =>
  a !== b &&
  a !== "laid out" &&
  b !== "laid out" &&
  !(a !== undefined && b !== undefined && Math.abs(a - b) <= TOLERANCE);

it.each(SYSTEM_COMPONENTS.map((meta) => [meta.name, meta] as const))(
  "%s is declared the same sizes on the canvas and in the application",
  async (_, meta) => {
    for (const drawn of drawnOf(meta)) {
      // biome-ignore lint/performance/noAwaitInLoops: both sides are drawn in the one document.
      const canvas = await canvasOf(meta, drawn);
      const application = await applicationOf(meta, drawn);
      expect(canvas.size).toBeGreaterThan(0);
      expect(
        differencesOf(drawn, canvas, application, isOther)
          .filter((d) => reasonOf(d) === undefined)
          .map(saidOf)
      ).toEqual([]);
    }
  }
);
