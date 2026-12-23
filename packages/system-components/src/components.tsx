/** @jsxRuntime automatic */
// The runtime said here, not only in this package's tsconfig: the server runs this file under
// tsx in development with its own tsconfig, which tsx applies to its own files alone (ADR 0010).
/**
 * The system components, drawn (ADR 0015): ui-sdk's behaviour, every part marked with its `data-slot`
 * for the look (`look.ts`, then the project's looks) to style. The renderer gives each one the
 * props of its instance, its children (the default slot) and the nodes of its other slots
 * (`slots`), and the node's marks and box (`data-ed-*`, `style`), which go on the element that is
 * the instance on the page.
 *
 * An overlay is its trigger in the page's flow and its popup in the frame's body: drawn open, the
 * popup carries the node's marks too, so it can be pointed at and measured; its parts are marked
 * for the looks (`data-ed-p`) as they are not inside the instance's element.
 */
import { BASICS_VIEWS } from "./families/basics/views.tsx";
import { CHOICES_VIEWS } from "./families/choices/views.tsx";
import { CONTENT_VIEWS } from "./families/content/views.tsx";
import { DATES_VIEWS } from "./families/dates/views.tsx";
import { FIELDS_VIEWS } from "./families/fields/views.tsx";
import { MENUS_VIEWS } from "./families/menus/views.tsx";
import { NAVIGATION_VIEWS } from "./families/navigation/views.tsx";
import { OVERLAYS_VIEWS } from "./families/overlays/views.tsx";
import { PANES_VIEWS } from "./families/panes/views.tsx";
import { PICKERS_VIEWS } from "./families/pickers/views.tsx";
import type { SystemComponentViews } from "./families/views-kit.tsx";

/** Every system component's component, by the name its instances give, family by family. */
export const SYSTEM_COMPONENT_VIEWS: SystemComponentViews = {
  ...BASICS_VIEWS,
  ...FIELDS_VIEWS,
  ...CHOICES_VIEWS,
  ...PICKERS_VIEWS,
  ...DATES_VIEWS,
  ...NAVIGATION_VIEWS,
  ...CONTENT_VIEWS,
  ...PANES_VIEWS,
  ...OVERLAYS_VIEWS,
  ...MENUS_VIEWS,
};
