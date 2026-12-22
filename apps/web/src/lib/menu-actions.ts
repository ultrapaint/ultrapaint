/**
 * A target's context menu, as the menu host and the command palette ask for it: `menuFor` reads
 * the facts the target's menu is built from off the stores and gives its items, each with its
 * action bound to the target; `runMenuAction` does what an action says, one case for each. What
 * the menus hold is `menu-model.ts`'s.
 */

import { familyOf } from "@ultrapaint/contracts/canvas-layout";
import type { Comment } from "@ultrapaint/contracts/comments";
import type { DesignNode } from "@ultrapaint/contracts/document";
import { isBusy } from "@ultrapaint/contracts/threads";
import { isLayerOf } from "@ultrapaint/design-document/instance-layers";
import { nodeLabel } from "@ultrapaint/design-document/tree";
import { pageOfLink } from "@ultrapaint/shared/link";
import { toast } from "@/components/ui/toast";
import { intersectionOf, unionOf } from "../canvas/boxes.ts";
import { frameOf } from "../canvas/editor-frame.ts";
import { layersUnder } from "../canvas/hit-test.ts";
import { sendComment } from "../canvas/send-to-agent.tsx";
import {
  cornersToTurn,
  roundedCornersOf,
  sameRadiusCorners,
  useVectorEdit,
} from "../canvas/vector-edit.ts";
import { pickComponent } from "../components/component-picker.tsx";
import { confirmDialog, promptDialog } from "../components/dialogs.tsx";
import { askLinkUrl } from "../components/link-field.tsx";
import { markUnread, useAgents } from "../state/agents.ts";
import { openBoard } from "../state/board.ts";
import { canvasPoint, viewportSize } from "../state/camera.ts";
import { placeOnCanvas, useCanvasGrid } from "../state/canvas-grid.ts";
import { useChatRename } from "../state/chat-rename.ts";
import {
  commentFrame,
  commentLayoutNow,
  deleteComment,
  revealComment,
  startComment,
  updateComment,
  useComments,
} from "../state/comments.ts";
import { useComponents } from "../state/components.ts";
import { api } from "../state/connection.ts";
import {
  type MenuTarget,
  type Point,
  useContextMenu,
} from "../state/context-menu.ts";
import { nodeIn, rootOfFrame, useDocuments } from "../state/documents.ts";
import { pagesOfCanvas, type Selection, useEditor } from "../state/editor.ts";
import {
  frameRefOf,
  hasPresentationLinks,
  ownFrameOf,
  pageOfRef,
  takesComments,
} from "../state/frame-ref.ts";
import {
  componentCodeChanged,
  useImplementation,
} from "../state/implementation.ts";
import { isolate } from "../state/isolation.ts";
import { pagesActedOn } from "../state/page-picks.ts";
import { showRightPanel } from "../state/panels.ts";
import { reportError, useProject } from "../state/project.ts";
import { noteLanded } from "../state/recent-components.ts";
import { isSelected, select } from "../state/selection.ts";
import { ensureEditable } from "../state/setup.ts";
import { onPageCanvas } from "../state/surface.ts";
import { newVariation } from "../state/variations.ts";
import { addToChat } from "./add-to-chat.ts";
import { requestAsk } from "./ask-variations.ts";
import {
  canvasById,
  copyPagesTo,
  deleteCanvas,
  duplicateCanvas,
  duplicateCanvasWithAgent,
  moveCanvas,
  openCanvas,
  renameCanvas,
} from "./canvas-actions.ts";
import {
  copyNode,
  cutNode,
  pasteAt,
  pasteInto,
  pasteIntoPage,
  useClipboard,
} from "./clipboard.ts";
import { runCommand } from "./commands.ts";
import {
  deleteAppComponent,
  removeComponent,
  takeOverLook,
} from "./component-actions.ts";
import { copyCode } from "./copy-code.ts";
import { copyPng } from "./copy-png.ts";
import { copySvg, saveSvg } from "./copy-svg.ts";
import { exportScreens } from "./export-screens.ts";
import { linkToPage } from "./links.ts";
import {
  type CanvasAction,
  type CanvasEntryAction,
  type CommentAction,
  type ComponentAction,
  canvasEntries,
  canvasListEntries,
  commentEntries,
  componentEntries,
  type Entry,
  mapActions,
  type NodeAction,
  nodeEntries,
  type PageAction,
  type Pictured,
  type PointsAction,
  pageEntries,
  pointsEntries,
  type ThreadAction,
  threadEntries,
} from "./menu-model.ts";
import {
  actedOn,
  areSiblings,
  arrangeNode,
  deleteSelection,
  detachInstances,
  duplicateSelection,
  insertNode,
  insertNodesAt,
  insertTarget,
  nodeContext,
  nodesOf,
  outermost,
  placeOf,
  renameNode,
  selected,
  selectParent,
  setHidden,
  setLocked,
  unwrapSelection,
  updateSelection,
  wrapSelection,
} from "./node-actions.ts";
import { copyNodeLink, copyNodeRef, copyPageLink } from "./node-links.ts";
import {
  adoptPages,
  deletePages,
  duplicatePage,
  editPageUrl,
  goToPage,
  implementPage,
  isDraft,
  markImplemented,
  newState,
  pageById,
  renamePage,
  setPagePreset,
  setPageReady,
  setPagesReady,
  setPageUrl,
  unlinkImplementation,
  unmarkExploration,
  updateComponentFromCode,
  updatePagesFromCode,
  zoomToPage,
} from "./page-actions.ts";
import { reveal } from "./reveal.ts";
import { sayZoom } from "./say-zoom.ts";
import { startTask } from "./start-thread.ts";
import { copyStyle, pasteStyle, useCopiedStyle } from "./style-clipboard.ts";
import { swapInstance } from "./swap.ts";
import { deleteThread, openChat, stopThread } from "./thread-actions.ts";

// ---- An action, bound to what it acts on ----

type TargetOf<K extends MenuTarget["kind"]> = Extract<MenuTarget, { kind: K }>;

/** What each target's items do. */
interface Actions extends Record<MenuTarget["kind"], unknown> {
  canvas: CanvasAction;
  canvasEntry: CanvasEntryAction;
  comment: CommentAction;
  component: ComponentAction;
  node: NodeAction;
  page: PageAction;
  points: PointsAction;
  thread: ThreadAction;
}

type ActionOn<K extends keyof Actions> = {
  [P in K]: { act: Actions[P]; on: P; target: TargetOf<P> };
}[K];

/** What a menu item does, with the target it does it to: `runMenuAction` runs it. */
export type MenuAction = ActionOn<keyof Actions>;

export type MenuEntry = Entry<MenuAction>;

const bind = <K extends keyof Actions>(
  on: K,
  target: TargetOf<K>,
  entries: readonly Entry<Actions[K]>[]
): Entry<ActionOn<K>>[] =>
  mapActions(entries, (act): ActionOn<K> => ({ act, on, target }));

// ---- What a menu holds ----

const canPaste = () => useClipboard.getState().nodes.length > 0;

const canPasteStyle = () => useCopiedStyle.getState().style !== null;

const onCanvas = () => useEditor.getState().workspace !== "presentation";

const commentById = (id: string) =>
  useComments.getState().comments.find((c) => c.id === id);

/** The nodes of these selections, as the documents have them now. */
const nodesAt = (targets: readonly Selection[]) =>
  nodesOf(targets).map((n) => n.node);

/** Every one of these nodes is hidden: showing them is what toggling does. */
const allHidden = (targets: readonly Selection[]) => {
  const nodes = nodesAt(targets);
  return nodes.length > 0 && nodes.every((n) => n.hidden === true);
};

/** The canvas's base pages a link can lead to, by name: the routes, then the drafts (ADR 0011). */
const linkTargets = () => {
  const pages = pagesOfCanvas(useEditor.getState().canvas);
  return pages
    .filter((p) => p.state === undefined)
    .map((p) => ({
      draft: isDraft(p, pages),
      name: p.name,
      path: linkToPage(p),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
};

/**
 * The layers under the point a node's menu was right-clicked at, as Select layer lists them (ADR
 * 0143), each named as Layers names it: a page's root by the page's name. None without a point.
 */
const layerFactsAt = (frame: string, at: Point | undefined) => {
  if (!at) {
    return [];
  }
  const page = pageOfRef(frameRefOf(frame));
  return layersUnder(frame, at.x, at.y).map((node) => ({
    id: node.id,
    label:
      node.type === "page" && page
        ? (pageById(page)?.name ?? nodeLabel(node))
        : nodeLabel(node),
    selected: isSelected(frame, node.id),
  }));
};

/**
 * What Copy as › PNG pictures in frame `frame`, as it draws it right now (ADR 0010): the nodes
 * that draw, as one box, the smallest holding them, kept inside the page whose picture it is cut
 * from. A node that draws nothing, hidden, is measured as a point and left out, as the picture
 * leaves it out. Undefined when none of them draws.
 */
const picturedIn = (
  frame: string,
  nodeIds: readonly string[]
): Pictured | undefined => {
  const root = rootOfFrame(
    useDocuments.getState().docs,
    useEditor.getState().canvas,
    frame
  );
  const rects = frameOf(frame).measure(
    root ? [...new Set([root.id, ...nodeIds])] : nodeIds
  );
  const box = unionOf(
    nodeIds.flatMap((id) => {
      const rect = rects[id];
      return rect && (rect.width > 0 || rect.height > 0) ? [rect] : [];
    })
  );
  if (!box) {
    return;
  }
  const whole = (root && rects[root.id]) || box;
  const cut = intersectionOf(box, whole) ?? box;
  return { box: cut, whole };
};

/** What Copy as › PNG pictures from a node's menu: the outermost it acts on, in the first's frame. */
const picturedOfNodes = (targets: readonly Selection[]) => {
  const nodes = outermost(targets);
  const [first] = nodes;
  return (
    first &&
    picturedIn(
      first.frame,
      nodes.map((n) => n.nodeId)
    )
  );
};

const nodeMenu = (target: Selection & { at?: Point }) => {
  const ctx = nodeContext(target);
  const current = selected(ctx);
  if (!current) {
    return null;
  }
  const place = placeOf(ctx);
  const targets = actedOn(target);
  const frame = frameRefOf(target.frame);
  return nodeEntries({
    canPaste: canPaste(),
    canPasteStyle: canPasteStyle(),
    count: targets.length,
    frame,
    hidden: allHidden(targets),
    index: place?.siblings.findIndex((c) => c.id === current.node.id) ?? 0,
    layer: isLayerOf(
      rootOfFrame(ctx.docs, ctx.canvas, target.frame),
      current.node.id
    ),
    layersUnder: layerFactsAt(target.frame, target.at),
    linkTargets: hasPresentationLinks(frame) ? linkTargets() : [],
    node: current.node,
    parentSelectable: !!place?.parent && place.parent.type !== "page",
    pictured: picturedOfNodes(targets),
    siblings: place?.siblings.length ?? 1,
    wrappable: targets.length === 1 || areSiblings(targets),
  });
};

/**
 * The page a page's menu is about. A view of a page is the page (ADR 0011): right-clicked, its
 * title and its ground open the page's menu, which acts on the page.
 */
const pageOfTarget = (pageId: string) => pageById(ownFrameOf(pageId));

/** The page's root, as the frame the menu was opened on draws it (a view's at its own width). */
const picturedOfPage = (frame: string) => {
  const root = rootOfFrame(
    useDocuments.getState().docs,
    useEditor.getState().canvas,
    frame
  );
  return root ? picturedIn(frame, [root.id]) : undefined;
};

const pageMenu = (pageId: string) => {
  const page = pageOfTarget(pageId);
  if (!page) {
    return null;
  }
  const { canvases, pages } = useProject.getState();
  // The page's drawings so far: the same screen in the same canvas.
  const drawings = familyOf(pages, page);
  const stated = new Set(drawings.flatMap((p) => p.state ?? []));
  const canvas = canvases.find((c) => c.id === page.canvas);
  return pageEntries({
    canPaste: canPaste(),
    canvases: canvases
      .filter((c) => c.id !== page.canvas)
      .map((c) => ({ id: c.id, name: c.name })),
    count: pagesActedOn(page.id).length,
    name: page.name,
    onCanvas: onCanvas(),
    pictured: picturedOfPage(pageId),
    preset: useEditor.getState().frames[page.id]?.preset ?? null,
    ...(page.route !== undefined && { route: page.route }),
    ...(page.state !== undefined && { state: page.state }),
    implementation:
      useImplementation.getState().byTarget[page.id]?.status ?? "draft",
    statesFree: (canvas?.states ?? []).filter((v) => !stated.has(v)),
  });
};

const canvasEntryMenu = (canvasId: string) => {
  const { canvases } = useProject.getState();
  const index = canvases.findIndex((c) => c.id === canvasId);
  return index === -1
    ? null
    : canvasListEntries({
        current: useEditor.getState().canvas === canvasId,
        first: index === 0,
        last: index === canvases.length - 1,
        only: canvases.length === 1,
      });
};

const commentMenu = (commentId: string) => {
  const comment = commentById(commentId);
  if (!comment) {
    return null;
  }
  const { current: id, threads } = useAgents.getState();
  const current = threads.find((t) => t.id === id);
  return commentEntries({
    behaviour: comment.kind === "behaviour",
    current: current
      ? { busy: isBusy(current.status), id: current.id, title: current.title }
      : null,
    hasElement: !!comment.nodeId && !!commentedFrame(comment),
    onPage: comment.page !== null,
    resolved: comment.resolved,
  });
};

const threadMenu = (threadId: string, inList?: boolean) => {
  const { following, threads } = useAgents.getState();
  const thread = threads.find((t) => t.id === threadId);
  return thread
    ? threadEntries({
        following: following === thread.id,
        inList: inList === true,
        running: isBusy(thread.status),
        title: thread.title,
      })
    : null;
};

/**
 * The menu of a target, read off the stores as they are now, its items bound to it; null when
 * what it was for is gone.
 */
export const menuFor = (target: MenuTarget): MenuEntry[] | null => {
  switch (target.kind) {
    case "node": {
      const entries = nodeMenu(target);
      return entries && bind("node", target, entries);
    }
    case "page": {
      const entries = pageMenu(target.pageId);
      return entries && bind("page", target, entries);
    }
    case "canvasEntry": {
      const entries = canvasEntryMenu(target.canvasId);
      return entries && bind("canvasEntry", target, entries);
    }
    case "canvas":
      return bind(
        "canvas",
        target,
        canvasEntries({
          canPaste: canPaste(),
          commentsVisible: useComments.getState().visible,
          gridVisible: useCanvasGrid.getState().visible,
        })
      );
    case "comment": {
      const entries = commentMenu(target.commentId);
      return entries && bind("comment", target, entries);
    }
    case "component":
      return bind(
        "component",
        target,
        componentEntries({
          ...componentOrigin(target.name),
          codeChanged: componentCodeChanged(target.name),
          name: target.name,
          // Inserted on the page canvas: not from a board view, whose ground is no document.
          onCanvas: onPageCanvas() && useEditor.getState().canvas !== null,
          target: insertTarget()?.name ?? null,
        })
      );
    case "points": {
      const { target: open } = useVectorEdit.getState();
      return open?.frame === target.frame && open.nodeId === target.nodeId
        ? bind(
            "points",
            target,
            pointsEntries({
              rounded: roundedCornersOf().size > 0,
              sameRadius: sameRadiusCorners().size > 0,
              turnable: cornersToTurn().turned > 0,
            })
          )
        : null;
    }
    case "thread": {
      const entries = threadMenu(target.threadId, target.inList);
      return entries && bind("thread", target, entries);
    }
    default:
      return null;
  }
};

// ---- What an item does ----

const copyText = (text: string, what = text) =>
  navigator.clipboard?.writeText(text).then(
    () => toast(`Copied ${what}`),
    () => undefined
  );

/**
 * Starts a comment on the node: where it was clicked, else in the middle of it. A node of a page
 * or of the canvas takes one; a board's, generated, does not.
 */
const commentOn = (target: Selection, at?: Point) => {
  const { docs } = useDocuments.getState();
  const node = nodeIn(
    docs,
    useEditor.getState().canvas,
    target.frame,
    target.nodeId
  );
  if (!(node && takesComments(frameRefOf(target.frame)))) {
    return;
  }
  let point = at;
  if (!point) {
    const rect = frameOf(target.frame).measure([node.id])[node.id];
    point = rect
      ? { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }
      : { x: 24, y: 24 };
  }
  startComment(target.frame, point, node);
};

/**
 * The frame whose element a comment is pinned on: the one it is drawn in, a page's, a view's or
 * a node's beside the pages. None on the canvas itself, nor for a page gone.
 */
const commentedFrame = (comment: Comment) =>
  commentFrame(comment, commentLayoutNow()) ?? null;

/**
 * Selects the element a comment is pinned on, in the frame it was left in. The presentation shows no
 * selection, so from there it is selected on the canvas, in the design workspace, and brought
 * into view.
 */
const selectCommented = (frame: string, nodeId: string) => {
  const target = { frame, nodeId };
  if (useEditor.getState().workspace === "presentation") {
    return reveal(target);
  }
  return select(target);
};

/** Sets where a node leads: a page's file or back; `null` for nowhere. */
/** Links the node; to a draft, once it is given a route (ADR 0011). */
const setLink = async (sel: Selection, link: string | null) => {
  const pages = pagesOfCanvas(useEditor.getState().canvas);
  const led = link === null ? undefined : pageOfLink(pages, link);
  if (led && isDraft(led, pages) && !(await editPageUrl(led))) {
    return;
  }
  await updateSelection(
    { link },
    link === null ? "Remove the link" : "Link",
    sel
  );
};

/** Asks for a URL or another site for the node to lead to. */
const askLink = async (sel: Selection) => {
  const link = await askLinkUrl(selected(nodeContext(sel))?.node.link);
  if (link !== null) {
    await setLink(sel, link);
  }
};

/** An instance swapped for the component picked from the catalogue (ADR 0015). */
const swapFromMenu = async (sel: Selection) => {
  const node = selected(nodeContext(sel))?.node;
  if (!(node?.type === "instance" && ensureEditable())) {
    return;
  }
  const picked = await pickComponent({
    // Where the menu was: its request outlives the menu closing.
    anchor: useContextMenu.getState().request?.anchor,
    except: { component: node.component, from: node.from },
    title: `Swap ${node.component} for`,
  });
  if (picked) {
    await swapInstance(sel, picked);
  }
};

/**
 * Nodes of a page, siblings, made an app component (ADR 0015): they become its tree, and an
 * instance of it takes their place, which other pages can place too.
 */
export const makeAppOf = async (sel: Selection) => {
  const node = selected(nodeContext(sel))?.node;
  if (!(node && ensureEditable())) {
    return;
  }
  const nodeIds = actedOn(sel)
    .filter((s) => s.frame === sel.frame)
    .map((s) => s.nodeId);
  const name = await promptDialog({
    confirmLabel: "Make component",
    defaultValue: nodeIds.length === 1 ? (node.name ?? "") : "",
    description:
      "One of your own components, placed from Components like the system ones. Every instance draws its tree; implementing it writes it as your application's component.",
    placeholder: "Pricing card",
    title: "An app component",
  });
  if (!name?.trim()) {
    return;
  }
  try {
    const entry = await api().request("components.makeApp", {
      id: sel.frame,
      name: name.trim(),
      nodeIds,
    });
    toast.success(`${entry.component?.name ?? name} is an app component.`);
  } catch (error) {
    reportError(error);
  }
};

/**
 * A node's item. Most act on the whole selection when the node is one of it (the actions find it
 * through `actedOn`); renaming, editing text, selecting the parent, commenting, the links and
 * arranging are about the node itself.
 */
const runNode = (target: TargetOf<"node">, act: NodeAction): unknown => {
  const sel = { frame: target.frame, nodeId: target.nodeId };
  if (!selected(nodeContext(sel))) {
    return;
  }
  switch (act.kind) {
    case "ask":
      return addToChat(actedOn(sel), { newThread: act.newChat });
    case "variations":
      select(sel);
      return requestAsk();
    case "editText":
      select(sel);
      return frameOf(sel.frame).editText(sel.nodeId);
    case "rename":
      return renameNode(sel);
    case "viewCode":
      // The workspace first: it brings back the selection it kept.
      showRightPanel("code");
      return select(sel);
    case "copyCode":
      return copyCode(sel, act.format);
    case "copyPng":
      return copyPng(sel, act.scale);
    case "copySvg":
      return copySvg(sel);
    case "saveSvg":
      return saveSvg(sel);
    case "comment":
      return commentOn(sel, target.at);
    case "makeApp":
      return makeAppOf(sel);
    case "editComponent": {
      const node = selected(nodeContext(sel))?.node;
      return node?.type === "instance" && isolate(sel.frame, node);
    }
    case "detach":
      return ensureEditable() && detachInstances(sel);
    case "swap":
      return swapFromMenu(sel);
    case "link":
      return setLink(sel, act.to);
    case "linkUrl":
      return askLink(sel);
    case "selectParent":
      return selectParent(sel);
    case "selectLayerUnder":
      // In the view right-clicked in, at its breakpoint (ADR 0011); a page's root is the page.
      return select({ frame: sel.frame, nodeId: act.id });
    case "copyLink":
      return copyNodeLink(sel);
    case "copyRef":
      return copyNodeRef(sel);
    case "copy":
      return copyNode(sel);
    case "cut":
      return cutNode(sel);
    case "paste":
      return pasteInto(sel);
    case "duplicate":
      return duplicateSelection(sel);
    case "copyStyle":
      return copyStyle(sel);
    case "pasteStyle":
      return pasteStyle(sel);
    case "wrap":
      return wrapSelection(act.in, sel);
    case "unwrap":
      return unwrapSelection(sel);
    case "arrange":
      return arrangeNode(act.to, sel);
    case "hide":
      return setHidden(act.hidden, sel);
    case "lock":
      return setLocked(act.locked, sel);
    case "zoomTo":
      sayZoom();
      return reveal(sel);
    case "delete":
      return deleteSelection(sel);
    default:
      return unhandled(act);
  }
};

const runPage = (target: TargetOf<"page">, act: PageAction): unknown => {
  const page = pageOfTarget(target.pageId);
  if (!page) {
    return;
  }
  switch (act.kind) {
    case "goTo":
      return goToPage(page);
    case "zoomTo":
      return zoomToPage(page);
    case "paste":
      return pasteIntoPage(page.id);
    case "preset":
      return setPagePreset(page, act.preset);
    case "rename":
      return renamePage(page);
    case "setUrl":
      return editPageUrl(page);
    case "removeUrl":
      return setPageUrl(page, "");
    case "duplicate":
      return duplicatePage(page);
    case "variations": {
      const root = useDocuments.getState().docs[page.id]?.root;
      if (root) {
        select({ frame: page.id, nodeId: root.id });
        requestAsk();
      }
      return;
    }
    case "copyPng": {
      // The frame the menu was opened on, the page's own from the Layers panel or the keyboard: a
      // view's draws the page at its own width (ADR 0011).
      const root = rootOfFrame(
        useDocuments.getState().docs,
        useEditor.getState().canvas,
        target.pageId
      );
      return (
        root && copyPng({ frame: target.pageId, nodeId: root.id }, act.scale)
      );
    }
    case "newVariation": {
      const root = useDocuments.getState().docs[page.id]?.root;
      return root
        ? newVariation({ frame: page.id, nodeId: root.id }).catch(reportError)
        : undefined;
    }
    case "state":
      return newState(page, act.state ?? undefined);
    case "copyTo": {
      const ids = pagesActedOn(page.id);
      return copyPagesTo(
        useProject.getState().pages.filter((p) => ids.includes(p.id)),
        act.canvas,
        act.move
      );
    }
    case "implement":
      return implementPage(page);
    case "adopt":
      return adoptPages(pagesActedOn(page.id));
    case "updateFromCode":
      return updatePagesFromCode(pagesActedOn(page.id));
    case "ready":
      return setPageReady(page, act.ready);
    case "readyAll":
      return setPagesReady(pagesActedOn(page.id));
    case "markImplemented":
      return markImplemented(
        page.id,
        page.name,
        useImplementation.getState().byTarget[page.id]?.files
      );
    case "unlink":
      return unlinkImplementation(page.id, page.name);
    case "unmarkExploration":
      return unmarkExploration(page);
    case "comment":
      // In the frame the menu was opened on, a view's own (ADR 0024), at the point clicked there.
      return startComment(target.pageId, target.at ?? { x: 40, y: 40 });
    case "copyLink":
      return copyPageLink(page);
    case "exportScreens":
      return exportScreens(page.canvas, pagesActedOn(page.id));
    case "delete":
      return deletePages(pagesActedOn(page.id));
    default:
      return unhandled(act);
  }
};

const runCanvasEntry = (
  target: TargetOf<"canvasEntry">,
  act: CanvasEntryAction
): unknown => {
  const canvas = canvasById(target.canvasId);
  if (!canvas) {
    return;
  }
  switch (act.kind) {
    case "openCanvas":
      return openCanvas(canvas.id);
    case "rename":
      return renameCanvas(canvas);
    case "duplicate":
      return duplicateCanvas(canvas);
    case "duplicateWithAgent":
      return duplicateCanvasWithAgent(canvas);
    case "readyAll":
      return setPagesReady(
        useProject
          .getState()
          .pages.filter((p) => p.canvas === canvas.id)
          .map((p) => p.id)
      );
    case "adopt":
      return adoptPages([canvas.id]);
    case "updateFromCode":
      return updatePagesFromCode([canvas.id]);
    case "exportScreens":
      return exportScreens(canvas.id);
    case "move":
      return moveCanvas(canvas, act.by);
    case "delete":
      return deleteCanvas(canvas);
    default:
      return unhandled(act);
  }
};

const runCanvas = (target: TargetOf<"canvas">, act: CanvasAction): unknown => {
  switch (act.kind) {
    case "paste":
      return pasteAt(target.at);
    case "comment":
      return startComment(null, target.at);
    case "command":
      return runCommand(act.id);
    default:
      return unhandled(act);
  }
};

const runComment = async (
  target: TargetOf<"comment">,
  act: CommentAction
): Promise<unknown> => {
  const comment = commentById(target.commentId);
  if (!comment) {
    return;
  }
  switch (act.kind) {
    case "open":
      return revealComment(comment);
    case "selectElement": {
      const frame = commentedFrame(comment);
      return frame && comment.nodeId
        ? selectCommented(frame, comment.nodeId)
        : undefined;
    }
    case "resolve":
      return updateComment(comment.id, { resolved: act.resolved });
    case "note":
      return updateComment(comment.id, {
        kind: act.behaviour ? "behaviour" : "comment",
      });
    case "send":
      return sendComment(
        comment,
        act.threadId === null
          ? { newThread: true }
          : { threadId: act.threadId },
        undefined
      );
    case "copyText":
      return copyText(comment.text, "the comment");
    case "delete": {
      const ok = await confirmDialog({
        confirmLabel: "Delete comment",
        description: "Its replies go with it.",
        destructive: true,
        title: "Delete this comment?",
      });
      return ok ? deleteComment(comment.id) : undefined;
    }
    default:
      return unhandled(act);
  }
};

/** Puts a new node on the canvas, in the middle of what can be seen of it. */
const insertOnCanvas = (node: DesignNode) => {
  const el = document.querySelector("[data-canvas]");
  const { x, width, height } = viewportSize();
  const r = el?.getBoundingClientRect() ?? { left: 0, top: 0 };
  const at = canvasPoint(r.left + x + width / 2, r.top + height / 2);
  return insertNodesAt({ at: placeOnCanvas(at), kind: "canvas" }, [node]);
};

/**
 * Whether a component is an app component, and whether a system component's look is the
 * project's own: what its menu ends on.
 */
const componentOrigin = (name: string) => {
  const file = useComponents.getState().components.find((c) => c.name === name);
  return {
    app: file?.origin === "app",
    ownLook: file?.origin === "system",
  };
};

/** Inserts a component into the selection, or the page; noted as Recent once it lands. */
export const insertComponent = (make: () => DesignNode) => {
  const node = make();
  return Promise.resolve(insertNode(node)).then(noteLanded(node));
};

const runComponent = (
  target: TargetOf<"component">,
  act: ComponentAction
): unknown => {
  switch (act.kind) {
    case "insert":
      return insertComponent(target.make);
    case "insertCanvas": {
      const node = target.make();
      return insertOnCanvas(node).then(noteLanded(node));
    }
    case "openBoard":
      return openBoard({ item: target.name, view: "library" });
    case "implement":
      return startTask({ _tag: "Implement", target: target.name });
    case "updateFromCode":
      return updateComponentFromCode(target.name);
    case "copyName":
      return copyText(target.name);
    case "takeOver":
      return takeOverLook(target.name);
    case "resetLook":
      return removeComponent(target.name);
    case "delete":
      return deleteAppComponent(target.name);
    default:
      return unhandled(act);
  }
};

const runThread = (target: TargetOf<"thread">, act: ThreadAction): unknown => {
  switch (act.kind) {
    case "open":
      return openChat(target.threadId);
    case "follow":
      return useAgents
        .getState()
        .setFollowing(act.follow ? target.threadId : null);
    case "stop":
      return stopThread(target.threadId);
    case "rename":
      return useChatRename.getState().start(target.threadId);
    case "markUnread":
      return markUnread(target.threadId);
    case "delete":
      return deleteThread(target.threadId);
    default:
      return unhandled(act);
  }
};

/** An action no case runs: the type checker refuses it, so a new one is run or nothing builds. */
const unhandled = (action: never): never => action;

/**
 * Does what a menu item says, to what it was for. What it gives back is what its action gave:
 * the promise of a request, for one that makes one.
 */
export const runMenuAction = (action: MenuAction): unknown => {
  switch (action.on) {
    case "node":
      return runNode(action.target, action.act);
    case "page":
      return runPage(action.target, action.act);
    case "canvasEntry":
      return runCanvasEntry(action.target, action.act);
    case "canvas":
      return runCanvas(action.target, action.act);
    case "points":
      return runCommand(action.act.id);
    case "comment":
      return runComment(action.target, action.act);
    case "component":
      return runComponent(action.target, action.act);
    case "thread":
      return runThread(action.target, action.act);
    default:
      return unhandled(action);
  }
};
