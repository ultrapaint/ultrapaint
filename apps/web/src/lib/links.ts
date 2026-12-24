/**
 * Links as the editor uses them: followed when pressed in the presentation, and named in the fields
 * that set them. The forms a link takes are in `@ultrapaint/shared/link`.
 */
import type { Page } from "@ultrapaint/contracts/pages";
import {
  isBrokenLink,
  linkedNodeIds,
  linkTargetOf,
  pageOfLink,
} from "@ultrapaint/shared/link";
import { matchRoute, pathOfAddress } from "@ultrapaint/shared/route";
import { toast } from "@/components/ui/toast";
import { useDocuments } from "../state/documents.ts";
import { pagesOfCanvas, type Selection, useEditor } from "../state/editor.ts";
import { goBack, goTo } from "../state/location.ts";
import { updateSelection } from "./node-actions.ts";
import {
  basePageOf,
  DRAFT_HINT,
  editPageUrl,
  isDraft,
} from "./page-actions.ts";
import { reveal } from "./reveal.ts";

/**
 * Goes where a link pressed in the presentation leads: a page of the canvas, at its URL or as its
 * state, in the variant the presentation is in; a URL; back, which leads nowhere on the first
 * route shown (ADR 0012); or another site, beside it. A draft has no route, and the presentation
 * never shows it (ADR 0011): the link says so, and offers to give it one.
 */
export const followLink = (link: string, options?: { push?: boolean }) => {
  const target = linkTargetOf(link);
  const editor = useEditor.getState();
  if (target?.kind === "back") {
    goBack();
    return;
  }
  if (target?.kind === "external") {
    window.open(target.url, "_blank", "noopener,noreferrer");
    return;
  }
  if (target?.kind === "url") {
    goTo({ route: target.route }, options);
    return;
  }
  const pages = pagesOfCanvas(editor.canvas);
  const page = pageOfLink(pages, link);
  if (!page) {
    toast.error("This link leads nowhere", {
      description: `${link} is not a page of this canvas. Choose where it goes in the Presentation tab.`,
    });
    return;
  }
  if (isDraft(page, pages)) {
    const draft = basePageOf(page, pages);
    toast(`${draft.name} is a draft`, {
      action: {
        label: "Give it a route",
        onAction: () => {
          editPageUrl(draft);
        },
      },
      description: DRAFT_HINT,
    });
    return;
  }
  goTo({ page: page.id }, options);
};

/**
 * A link pressed on the canvas, where every page is a frame: the frame of the page it leads to
 * is selected and brought into view, rather than changing what the pressed frame shows.
 */
export const focusLink = (link: string) => {
  const target = linkTargetOf(link);
  if (target?.kind === "external") {
    window.open(target.url, "_blank", "noopener,noreferrer");
    return;
  }
  const editor = useEditor.getState();
  const page = pageOfLink(pagesOfCanvas(editor.canvas), link);
  if (page) {
    reveal({ page: page.id });
  } else if (target?.kind !== "back") {
    toast.error("This link leads nowhere", {
      description: `${link} is not a page of this canvas.`,
    });
  }
};

/**
 * How the editor names where a link goes, whether it goes anywhere, and the draft it leads to,
 * which the presentation does not show until it has a route (ADR 0011).
 */
export const describeLink = (
  pages: readonly Page[],
  link: string
): { broken: boolean; draft: Page | null; label: string } => {
  const target = linkTargetOf(link);
  const broken = isBrokenLink(pages, link);
  const led = pageOfLink(pages, link);
  const draft = led && isDraft(led, pages) ? basePageOf(led, pages) : null;
  if (target?.kind === "back") {
    return { broken, draft, label: "Back" };
  }
  if (target?.kind === "external") {
    return { broken, draft, label: target.url };
  }
  if (led) {
    return {
      broken,
      draft,
      label: target?.kind === "url" ? `${led.name} · ${link}` : led.name,
    };
  }
  return { broken, draft, label: `${link} (no page)` };
};

/**
 * The same for an address, which a component's own link opens as a browser does: a URL of the
 * canvas, a place in the page (`#prices`) or another site, never a page's file.
 */
export const describeAddress = (
  pages: readonly Page[],
  address: string
): { broken: boolean; draft: null; label: string } => {
  const kind = linkTargetOf(address)?.kind;
  // The page is found by the path: what follows it, a query or a place, is the page's to read.
  const path = pathOfAddress(address);
  if (path !== null) {
    const led = matchRoute(pages, path)?.entry;
    return led
      ? { broken: false, draft: null, label: `${led.name} · ${address}` }
      : { broken: true, draft: null, label: `${address} (no page)` };
  }
  // A URL that is none of the canvas's (`//example.com`) is another site's.
  const elsewhere = kind === "external" || kind === "url";
  const broken = !(elsewhere || address.startsWith("#"));
  return { broken, draft: null, label: address };
};

/** The link a field writes for a page: its file, which no change of URL breaks. */
export const linkToPage = (page: Page) => page.path;

/**
 * Sets where a node leads: a page's file, back, a URL or another site; `null` for nowhere. To a
 * draft, once it is given a route (ADR 0011). Whether it was set.
 */
export const linkNode = async (
  node: Selection,
  link: string | null
): Promise<boolean> => {
  const pages = pagesOfCanvas(useEditor.getState().canvas);
  const led = link === null ? undefined : pageOfLink(pages, link);
  if (led && isDraft(led, pages) && !(await editPageUrl(led))) {
    return false;
  }
  const saved = await updateSelection(
    { link },
    link === null ? "Remove the link" : "Link",
    node
  );
  return Boolean(saved);
};

/** Every linked node of a document, for the presentation's hotspots. */
export const linkedNodesOf = (doc: string | null): string[] => {
  if (doc === null) {
    return [];
  }
  return linkedNodeIds(useDocuments.getState().docs[doc]?.root);
};
