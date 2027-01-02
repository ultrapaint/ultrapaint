/**
 * What is done to a page as a whole, from the Pages panel, the layers, the inspector, the frame
 * on the canvas and the context menu alike.
 */
import { componentTarget } from "@ultrapaint/contracts/implementation";
import type { Page, ViewportPreset } from "@ultrapaint/contracts/pages";
import { slugOf } from "@ultrapaint/shared/path";
import { basePathOf, normaliseRoute } from "@ultrapaint/shared/route";
import { toast } from "@/components/ui/toast";
import { confirmDialog, promptDialog } from "../components/dialogs.tsx";

import { clearCanvasPicks, useCanvasPicks } from "../state/canvas-picks.ts";
import { api } from "../state/connection.ts";
import { useDocuments } from "../state/documents.ts";
import { useEditor } from "../state/editor.ts";
import { frameRefOf } from "../state/frame-ref.ts";
import { goTo } from "../state/location.ts";
import { setPreset } from "../state/page-layout.ts";
import { leftPanelShows, showLeftPanel } from "../state/panels.ts";
import { reportError, useProject } from "../state/project.ts";
import { ensureEditable } from "../state/setup.ts";
import { deleteNodes } from "./node-actions.ts";
import { reveal } from "./reveal.ts";
import { sayZoom } from "./say-zoom.ts";
import { startTask } from "./start-thread.ts";

/** What is said of a draft, a page without a route, wherever it is said (ADR 0011). */
export const DRAFT_HINT =
  "A draft: it has no route, so the presentation does not show it. Give it a route to put it in the click-through.";

/**
 * The page a state is drawn for, or the page itself: what serves the route, or none.
 */
export const basePageOf = (page: Page, pages: readonly Page[]): Page =>
  pages.find(
    (p) =>
      p.canvas === page.canvas &&
      p.state === undefined &&
      p.path === basePathOf(page.path)
  ) ?? page;

/** A draft: a page whose base page serves no route, which the presentation never shows (ADR 0011). */
export const isDraft = (page: Page, pages: readonly Page[]): boolean =>
  basePageOf(page, pages).route === undefined;

export const pageById = (id: string): Page | undefined =>
  useProject.getState().pages.find((p) => p.id === id);

/**
 * Goes to the page, unless it is already on screen with the parameters it was reached with: on
 * the page canvas, a board view open giving way to it (`goTo`).
 */
export const goToPage = (page: Page) => goTo({ page: page.id });

/** Brings the page's frame into view on the canvas, selected. */
export const zoomToPage = (page: Page) => {
  sayZoom();
  return reveal({ page: page.id });
};

export const setPagePreset = (page: Page, preset: ViewportPreset) =>
  setPreset(page.id, preset);

/** The route a URL typed is served as, and nothing at all for none. */
const typedUrl = (value: string): string | null => {
  const trimmed = value.trim();
  if (trimmed === "") {
    return null;
  }
  return normaliseRoute(trimmed);
};

/**
 * Serves the page at another URL, or at none. The editor stays on the page: when it was showing
 * it, it follows it to its new URL. Whether the page serves the URL asked for afterwards.
 */
export const setPageUrl = async (
  page: Page,
  value: string
): Promise<boolean> => {
  const route = typedUrl(value);
  if (route === (page.route ?? null)) {
    return true;
  }
  if (!ensureEditable()) {
    return false;
  }
  try {
    const changed = await api().request("pages.setRoute", {
      id: page.id,
      route,
    });
    const editor = useEditor.getState();
    if (editor.activePage === page.id) {
      await useProject.getState().load();
      goTo({ page: changed.id }, { push: false });
    }
    return true;
  } catch (error) {
    reportError(error);
    return false;
  }
};

/**
 * Asks for the URL the page serves in the presentation, a draft's filled in from its name; left
 * empty, it serves none. The URL it serves afterwards, or null.
 */
export const editPageUrl = async (page: Page): Promise<string | null> => {
  if (!ensureEditable()) {
    return null;
  }
  const to = await promptDialog({
    confirmLabel: page.route === undefined ? "Give route" : "Change",
    defaultValue: page.route ?? `/${slugOf(page.name)}`,
    description:
      page.route === undefined
        ? "Its address in the presentation, and where a link leads to reach it. A page without one is a draft, which the presentation does not show."
        : "Links to the page keep leading to it, a navigation menu's items too, unless the new route asks for a parameter they do not have. Leave it empty for no route: links still reach the page, a menu's items do not.",
    placeholder: "/settings/billing",
    title:
      page.route === undefined
        ? `Give ${page.name} a route`
        : `Change the route of ${page.name}`,
  });
  if (to === null) {
    return page.route ?? null;
  }
  return (await setPageUrl(page, to)) ? typedUrl(to) : null;
};

/** Renames the page to a name typed; its file follows the name, and its URL and every link to it stay. */
export const renamePageTo = async (page: Page, name: string) => {
  const trimmed = name.trim();
  if (trimmed === "" || trimmed === page.name || !ensureEditable()) {
    return;
  }
  try {
    const renamed = await api().request("pages.rename", {
      id: page.id,
      name: trimmed,
    });
    const editor = useEditor.getState();
    if (editor.activePage === page.id && renamed.route === undefined) {
      await useProject.getState().load();
      goTo({ page: renamed.id }, { push: false });
    }
  } catch (error) {
    reportError(error);
  }
};

/**
 * Asks for the page's new name as for an element's (`renameNode`): in its row of the layers panel
 * when the panel is on screen, and in a dialog when it is not.
 */
export const renamePage = async (page: Page) => {
  if (!ensureEditable()) {
    return;
  }
  const root = useDocuments.getState().docs[page.id]?.root;
  if (root && leftPanelShows("layers")) {
    showLeftPanel({ layers: { rename: { frame: page.id, nodeId: root.id } } });
    return;
  }
  const to = await promptDialog({
    confirmLabel: "Rename",
    defaultValue: page.name,
    description:
      "Its file takes the new name; its route and the links to it stay.",
    title: `Rename ${page.name}`,
  });
  if (to !== null) {
    await renamePageTo(page, to);
  }
};

export const duplicatePage = (page: Page) => {
  if (ensureEditable()) {
    api().request("pages.duplicate", { id: page.id }).catch(reportError);
  }
};

/**
 * Deletes the pages, their variants and states with a base page, without asking: one undo step
 * brings them all back, with their comments, frames and URLs.
 */
export const deletePages = (ids: readonly string[]) => {
  if (ids.length === 0 || !ensureEditable()) {
    return;
  }
  api().request("pages.delete", { ids }).catch(reportError);
};

/**
 * Deletes the frames picked together on the canvas (`canvas-picks.ts`): the pages' files, one
 * undo step, and the nodes placed on the canvas, another.
 */
export const deleteCanvasPicks = async () => {
  const { ids } = useCanvasPicks.getState();
  if (ids.length === 0 || !ensureEditable()) {
    return;
  }
  const pages = ids.filter((id) => frameRefOf(id).kind === "page");
  const nodes = ids.flatMap((id) => {
    const ref = frameRefOf(id);
    return ref.kind === "node" ? [{ frame: id, nodeId: ref.node }] : [];
  });
  clearCanvasPicks();
  deletePages(pages);
  if (nodes.length > 0) {
    await deleteNodes(nodes);
  }
};

/**
 * A page is named by its URL, in its canvas, when it has one, by its id otherwise: the task's
 * command reads `/implement /settings`, or `marketing:/pricing` in another canvas than the root.
 */
export const implementPage = (page: Page) =>
  startTask(
    page.route === undefined
      ? { _tag: "Implement", target: page.id }
      : { _tag: "Implement", canvas: page.canvas, target: page.route }
  );

/** The template a page starts from when none is picked, as the New page form has it. */
const DEFAULT_TEMPLATE = "centered";

/**
 * Makes a page in the open canvas and goes to it. Without a route it is a draft: a page is drawn
 * first, and given one when the presentation should reach it.
 */
const createPage = async (name: string, route?: string) => {
  if (!ensureEditable()) {
    return null;
  }
  try {
    const page = await api().request("pages.create", {
      canvas: useEditor.getState().canvas ?? "",
      name: name.trim(),
      ...(route !== undefined && { route }),
      template: DEFAULT_TEMPLATE,
    });
    await useProject.getState().load();
    goTo({ page: page.id });
    return page;
  } catch (error) {
    reportError(error);
    return null;
  }
};

/** Asks for a name and makes a page of it, in the open canvas. */
export const newPage = async () => {
  if (!ensureEditable()) {
    return;
  }
  // A page is drawn first; a URL is the presentation's business, given when a link needs one.
  const name = await promptDialog({
    confirmLabel: "Create",
    placeholder: "Billing settings",
    title: "New page",
  });
  if (name !== null && name.trim() !== "") {
    await createPage(name);
  }
};

/** Asks for a name and a route, and makes a page that serves it: a screen of the presentation. */
export const newRoutedPage = async () => {
  if (!ensureEditable()) {
    return;
  }
  const name = await promptDialog({
    confirmLabel: "Next",
    placeholder: "Billing settings",
    title: "New page with a route",
  });
  if (name === null || name.trim() === "") {
    return;
  }
  const to = await promptDialog({
    confirmLabel: "Create",
    defaultValue: `/${slugOf(name)}`,
    description:
      "Where the presentation serves it, and where a link leads to reach it.",
    placeholder: "/settings/billing",
    title: `The route of ${name.trim()}`,
  });
  const route = to === null ? null : typedUrl(to);
  if (route !== null) {
    await createPage(name, route);
  }
};

/**
 * The page drawn again in a state (ADR 0017): empty, loading, an error, a dialog open. A link
 * opens it; implementing the page implements it as a state of the same screen.
 */
export const newState = async (page: Page, state?: string) => {
  if (!ensureEditable()) {
    return;
  }
  const name =
    state ??
    (await promptDialog({
      confirmLabel: "Create",
      description:
        "The page again in another state of the same screen: empty, loading, an error, a dialog open. A link can open it, and implementing the page implements it as that state.",
      placeholder: "empty",
      title: `New state of ${page.name}`,
    }));
  if (name === null || name.trim() === "") {
    return;
  }
  try {
    const created = await api().request("pages.createState", {
      id: page.id,
      state: name.trim(),
    });
    goTo({ page: created.id }, { push: false });
  } catch (error) {
    reportError(error);
  }
};

/** Marks a page ready to implement, or not (ADR 0017). */
export const setPageReady = async (page: Page, ready: boolean) => {
  try {
    await api().request("implementation.setReady", { ready, target: page.id });
    toast.success(
      ready
        ? `${page.name} is ready to implement.`
        : `${page.name} is a draft again.`
    );
  } catch (error) {
    reportError(error);
  }
};

/** Marks several pages ready to implement at once; one implemented already is left as it is. */
export const setPagesReady = async (ids: readonly string[]) => {
  try {
    const { changed } = await api().request("implementation.setReadyAll", {
      ready: true,
      targets: [...ids],
    });
    toast.success(
      changed === 0
        ? "They are implemented already."
        : `${changed} page${changed === 1 ? " is" : "s are"} ready to implement.`
    );
  } catch (error) {
    reportError(error);
  }
};

/**
 * Has an agent find the code that already implements pages and link them (ADR 0017), without
 * changing the code: how a project built before it came into the editor brings its pages in.
 * The targets are canvases (`""` for the designs directory's own) or pages, by id.
 */
export const adoptPages = (targets: readonly string[]) =>
  startTask({ _tag: "Adopt", targets });

/**
 * Has an agent bring pages up to date from the code that draws them (ADR 0017): each rewritten in
 * place to show what the code draws now, its version before kept in the history, and linked to
 * its files again; a page not linked yet has its files found first. Drafted in a new chat, for
 * the person to send (ADR 0002). The targets are canvases (`""` for the designs directory's own)
 * or pages, by id.
 */
export const updatePagesFromCode = (targets: readonly string[]) =>
  startTask({ _tag: "UpdateFromCode", targets });

/**
 * Has an agent bring a component up to date from the code that draws it (ADR 0017), reconciled as
 * a page's update is; the pages that place it follow through their instances. Drafted in a new
 * chat, for the person to send (ADR 0002).
 */
export const updateComponentFromCode = (name: string) =>
  startTask({ _tag: "UpdateFromCode", targets: [componentTarget(name)] });

/**
 * Marks a design implemented by the files the user names, as it is now (ADR 0017): the next
 * implementation is told what changed since.
 */
export const markImplemented = async (
  target: string,
  name: string,
  files: readonly string[] = []
) => {
  const given = await promptDialog({
    confirmLabel: "Mark implemented",
    defaultValue: files.join(", "),
    description:
      "The files of the repository that implement it, separated by commas: src/routes/orders.tsx. The editor then tells you when either side changes.",
    placeholder: "src/routes/orders.tsx",
    title: `${name} is implemented by`,
  });
  if (given === null) {
    return;
  }
  const named = given
    .split(",")
    .map((f) => f.trim())
    .filter(Boolean);
  if (named.length === 0) {
    return;
  }
  try {
    await api().request("implementation.mark", { files: named, target });
    toast.success(`${name} is marked implemented.`);
  } catch (error) {
    reportError(error);
  }
};

/**
 * Takes back an agent's judgement that no code draws a page (ADR 0017): it is a draft again, and
 * the next update of its canvas takes it.
 */
export const unmarkExploration = async (page: Page) => {
  try {
    await api().request("implementation.unmarkExploration", {
      target: page.id,
    });
    toast.success(`${page.name} is a draft again.`);
  } catch (error) {
    reportError(error);
  }
};

/** Takes a design's link to its code off: it is a draft again. */
export const unlinkImplementation = async (target: string, name: string) => {
  const ok = await confirmDialog({
    confirmLabel: "Unlink",
    description: `What implements ${name} is forgotten, and how it was then: the next implementation starts from the design as a whole.`,
    title: `Unlink ${name} from its code?`,
  });
  if (!ok) {
    return;
  }
  try {
    await api().request("implementation.unbind", { target });
  } catch (error) {
    reportError(error);
  }
};
