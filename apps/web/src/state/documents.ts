/**
 * The design documents of the open canvas, as the server last saved them: every page and the
 * canvas's loose nodes. The layers, the inspector and the preview all read them from here; every change goes
 * to the server as operations and comes back as the documents it produced, so there is one
 * truth, and an undo or an agent's edit reaches the editor the same way.
 */
import { isDropped } from "@ultrapaint/client-runtime/connection";
import { componentOfDoc } from "@ultrapaint/contracts/component-names";
import {
  type DesignNode,
  type DocumentChange,
  type DocumentEdit,
  type DocumentState,
  isWholeDocument,
} from "@ultrapaint/contracts/document";
import {
  type AppFileOf,
  findLayer,
  layerPath,
} from "@ultrapaint/design-document/instance-layers";
import { applyOps, DocumentOpError } from "@ultrapaint/design-document/ops";
import { withChangedNodes } from "@ultrapaint/design-document/patch";
import {
  canvasDocOf,
  canvasOfDoc,
  childrenOf,
  findNode,
  shareUnchanged,
} from "@ultrapaint/design-document/tree";
import { canvasIdOf } from "@ultrapaint/shared/canvas";
import { create } from "zustand";
import { appComponentOf, useComponents } from "./components.ts";
import { api } from "./connection.ts";
import { commitTokenWith, takeTokenMade } from "./design-system.ts";
import { documentShown, frameRefOf, nodeFrameOf } from "./frame-ref.ts";
import { reportError, useProject } from "./project.ts";
import { follow } from "./server-data.ts";
import { ensureEditable } from "./setup.ts";
import { viewedSnapshot } from "./snapshot-view.ts";

interface DocumentsStore {
  canvas: string | null;
  docs: Record<string, DocumentState>;
  /** The frame whose edits go to an app component's tree, while one does (`editFrameAs`). */
  edited: EditedAs | null;
  /** The canvas's documents couldn't be read: the Layers panel says so, with Try again. */
  failed: boolean;
  /** Opens a canvas's documents: every one of them, read. */
  load: (canvas: string) => Promise<void>;
  loaded: boolean;
  put: (state: DocumentState) => void;
  /**
   * Takes a change the server reports (ADR 0015): the whole document, or its changed nodes put
   * into the copy they were made over; a copy at another state reads the document again, and
   * what is told meanwhile waits for the answer.
   */
  take: (change: DocumentChange) => void;
}

export const useDocuments = create<DocumentsStore>((set) => ({
  canvas: null,
  docs: {},
  edited: null,
  failed: false,
  load: async (canvas) => {
    set({ canvas, docs: {}, failed: false, loaded: false });
    await documentsData.read().catch((error: unknown) => {
      // Only the canvas still open: one left meanwhile is not the panel's to say.
      if (useDocuments.getState().canvas === canvas) {
        set({ failed: true });
      }
      reportError(error);
    });
  },
  loaded: false,
  put: (state) =>
    set((s) => {
      if (state.root === null && state.problem === undefined) {
        const { [state.doc]: _gone, ...docs } = s.docs;
        return { docs };
      }
      return { docs: { ...s.docs, [state.doc]: sharedWith(s.docs, state) } };
    }),
  take: (change) => {
    // Before anything else: the answer may be older than a whole document, or than a change back
    // to the copy held, and a hash does not say which is newer.
    const waiting = reading.get(change.doc);
    if (waiting) {
      waiting.push(change);
      return;
    }
    const { docs, put } = useDocuments.getState();
    const known = docs[change.doc];
    if (known?.hash === change.hash) {
      return;
    }
    if (isWholeDocument(change)) {
      put(change);
      return;
    }
    const root =
      known?.hash === change.from && known.root && known.problem === undefined
        ? withChangedNodes(known.root, change.rootId, change.nodes)
        : null;
    if (root) {
      useDocuments.setState((s) => ({
        docs: {
          ...s.docs,
          [change.doc]: { doc: change.doc, hash: change.hash, root },
        },
      }));
      return;
    }
    readAgain(change.doc);
  },
}));

/** The documents being read again, with the changes reported while they are. */
const reading = new Map<string, DocumentChange[]>();

/**
 * A document read again, its copy having missed a change: what was reported while it was read is
 * taken once it is answered or fails. A read cut off with its connection is no failure: every
 * document is read again at the next open. A snapshot on screen reads them all again when the
 * editor goes back to now. A read the canvas's documents were read after, or a snapshot shown
 * after, is older than they are (`documentsData`): its answer is dropped.
 */
const readAgain = (doc: string) => {
  if (reading.has(doc) || viewedSnapshot()) {
    return;
  }
  const waiting: DocumentChange[] = [];
  reading.set(doc, waiting);
  const takeFrom = (first: number) => {
    for (const change of waiting.slice(first)) {
      useDocuments.getState().take(change);
    }
  };
  /** Ends the read: false when a newer one took its place. */
  const end = () => reading.get(doc) === waiting && reading.delete(doc);
  api()
    .request("documents.get", { doc })
    .then(
      (answer) => {
        if (end()) {
          useDocuments.getState().put(answer);
          // What the answer already has is not taken over it: it would read the document again.
          takeFrom(waiting.findLastIndex((c) => c.hash === answer.hash) + 1);
        }
      },
      (error: unknown) => {
        if (!end()) {
          return;
        }
        // A whole document told meanwhile is all the read was for.
        const whole = waiting.findLastIndex(isWholeDocument);
        if (whole === -1 && !isDropped(error)) {
          reportError(error);
        }
        // With none, the last change alone (-1) reads the document again, once for all of them.
        takeFrom(whole);
      }
    );
};

/**
 * Takes what the person's own edit answered with. Each change comes as an event too, in its
 * order: for a document being read again that one is enough, and the answer, which may come after
 * newer events, is left out.
 */
export const takeAnswered = (changes: readonly DocumentChange[]) => {
  for (const change of changes) {
    if (!reading.has(change.doc)) {
      useDocuments.getState().take(change);
    }
  }
};

/**
 * A document as the server sent it, the nodes that did not change kept as they were
 * (`shareUnchanged`): what is drawn of them, and read from them, stays as it is.
 */
const sharedWith = (
  docs: Record<string, DocumentState>,
  state: DocumentState
): DocumentState => {
  const root = shareUnchanged(docs[state.doc]?.root ?? null, state.root);
  return root === state.root ? state : { ...state, root };
};

/**
 * The documents of the canvas open, and every change the server reports, whoever made it; a
 * snapshot on screen shows the ones it kept.
 */
const documentsData = follow({
  apply: (states: readonly DocumentState[]) => {
    // Newer than any of its documents read again before it, and than what waits for those. An app
    // component's is not among them, and goes on being read.
    for (const doc of reading.keys()) {
      if (componentOfDoc(doc) === null) {
        reading.delete(doc);
      }
    }
    useDocuments.setState(({ docs }) => ({
      docs: Object.fromEntries(states.map((s) => [s.doc, sharedWith(docs, s)])),
      failed: false,
      loaded: true,
    }));
  },
  key: () => useDocuments.getState().canvas,
  // A change told while the list is read is taken after it: the list may be older.
  news: ["document"],
  on: {
    document: (change) => {
      const { docs, canvas } = useDocuments.getState();
      // A page of another canvas is not ours to show; one we already have, or are reading, is.
      if (
        docs[change.doc] ||
        reading.has(change.doc) ||
        belongsTo(change.doc, canvas)
      ) {
        useDocuments.getState().take(change);
      }
    },
  },
  read: (canvas) => api().request("documents.list", { canvas }),
  snapshot: (view, canvas) =>
    view.documents.filter((s) => belongsTo(s.doc, canvas)),
});

/** Whether a document is the open canvas's: one of its pages, or its loose nodes. */
export const belongsTo = (doc: string, canvas: string | null) => {
  if (canvas === null) {
    return false;
  }
  if (doc === canvasDocOf(canvas)) {
    return true;
  }
  // A canvas nested in another holds its own pages: the longest canvas path that holds the file.
  const ids = useProject.getState().canvases.map((c) => c.id);
  return canvasOfDoc(doc) === null && canvasIdOf(ids, doc) === canvas;
};

// ---- An edit tried ----

/** Documents drawn with an edit not made yet, each with what it was drawn over. */
type Trial = ReadonlyMap<
  string,
  { readonly before: DocumentState; readonly drawn: DocumentState }
>;

/** What is drawn now and may still be taken back. */
let trial: Trial = new Map();
/** Whether edits are drawn rather than sent, while `tryEdits` runs one. */
let trying = false;
/** What `settleEdits` hands to the edit it makes, which keeps it drawn until it is answered. */
let settling: Trial | null = null;

/** Puts `to` in the place of each document of a trial that still is as the trial left it. */
const swapTrial = (of: Trial, to: "before" | "drawn") => {
  const { docs } = useDocuments.getState();
  const swapped = [...of].filter(
    ([doc, states]) =>
      docs[doc] === states[to === "before" ? "drawn" : "before"]
  );
  if (swapped.length > 0) {
    useDocuments.setState({
      docs: {
        ...docs,
        ...Object.fromEntries(swapped.map(([doc, s]) => [doc, s[to]])),
      },
    });
  }
};

/** Draws edits over the documents, unsaved; one a document does not take is left out. */
const drawTrial = (edits: readonly DocumentEdit[]) => {
  const { docs } = useDocuments.getState();
  trial = new Map(
    edits.flatMap(({ doc, ops }) => {
      const before = docs[doc];
      if (!before?.root) {
        return [];
      }
      try {
        const { root } = applyOps(before.root, ops, {
          canvas: canvasOfDoc(doc) !== null,
          next: () => "tried",
        });
        const drawn = sharedWith(docs, { ...before, root });
        return [[doc, { before, drawn }] as const];
      } catch (error) {
        if (error instanceof DocumentOpError) {
          return [];
        }
        throw error;
      }
    })
  );
  swapTrial(trial, "drawn");
};

/** Takes back what `tryEdits` drew. */
export const endTrial = () => {
  swapTrial(trial, "before");
  trial = new Map();
};

/**
 * Draws what an edit would change without making it, as each step of a colour dragged in its
 * picker (ADR 0024): the edits `make` applies are drawn over the documents as they were before the
 * last one tried.
 */
export const tryEdits = (make: () => void) => {
  endTrial();
  trying = true;
  try {
    make();
  } finally {
    trying = false;
  }
};

/**
 * Makes the edit last tried: it is worked out from the documents as they are saved, and what was
 * drawn stays until it is answered.
 */
export const settleEdits = (make: () => void) => {
  const tried = trial;
  endTrial();
  settling = tried;
  try {
    make();
  } finally {
    settling = null;
  }
};

/**
 * Applies operations as one undo step; the documents come back and replace the old ones. The
 * editor's edits to nodes are `lib/node-actions.ts`'s, which knows where each lands.
 */
export const applyEdits = async (
  edits: readonly DocumentEdit[],
  label?: string
) => {
  if (!ensureEditable()) {
    return null;
  }
  if (trying) {
    drawTrial(edits);
    return null;
  }
  const tried = settling;
  if (tried) {
    swapTrial(tried, "drawn");
  }
  // A field set to a token made from its value goes in the token's step (ADR 0013).
  const token = takeTokenMade();
  try {
    const result = token
      ? {
          changes:
            (await commitTokenWith(token, { edits }, label)).changes ?? [],
          created: [],
        }
      : await api().request("documents.apply", {
          edits,
          ...(label !== undefined && { label }),
        });
    takeAnswered(result.changes);
    return result;
  } catch (error) {
    reportError(error);
    return null;
  } finally {
    // Refused, or answered with the document as it was: what was tried is drawn no longer.
    if (tried) {
      swapTrial(tried, "before");
    }
  }
};

// ---- Frames ----

/**
 * A frame whose edits go to another document: an app component's tree edited in place in it
 * (ADR 0015, `isolation.ts`), at one of its variants (`size=lg`) or at its own fields.
 */
interface EditedAs {
  /** The variant the edits land on, as a node's `at` keeps it; null for the node's own fields. */
  readonly at: string | null;
  readonly doc: string;
  readonly frame: string;
}

let editedAs: EditedAs | null = null;

/** Edits made in a frame go to another document from now on; null puts every frame back to its own. */
export const editFrameAs = (edited: EditedAs | null) => {
  editedAs = edited;
  useDocuments.setState({ edited });
};

/** The variant a frame's edits land on, while a component is edited in place in it at one. */
export const editedAtOf = (frame: string): string | null =>
  editedAs?.frame === frame ? editedAs.at : null;

/**
 * The document a frame's selection and edits belong to: the one it shows, or the app component
 * edited in place in it. A board's own frame shows none of the documents: its id is answered,
 * which no document has.
 */
export const docOfFrame = (frame: string, canvas: string | null): string =>
  editedAs?.frame === frame
    ? editedAs.doc
    : (documentShown(frameRefOf(frame), canvas) ?? frame);

const NO_NODES: readonly DesignNode[] = [];

/** The nodes on the canvas beside the pages; the same empty list when there are none. */
export const canvasNodes = (
  docs: Record<string, DocumentState>,
  canvas: string | null
): readonly DesignNode[] => {
  const root = canvas === null ? null : docs[canvasDocOf(canvas)]?.root;
  return root ? childrenOf(root) : NO_NODES;
};

/**
 * What a frame's selection and edits are in: what it draws, or the tree of the app component
 * edited in place in it.
 */
export const rootOfFrame = (
  docs: Record<string, DocumentState>,
  canvas: string | null,
  frame: string
): DesignNode | null =>
  editedAs?.frame === frame
    ? (docs[editedAs.doc]?.root ?? null)
    : drawnRootOf(docs, canvas, frame);

/**
 * What a frame draws: a page's root, or the node on the canvas it stands for. A board's frame
 * draws what its board generates, none of the documents.
 */
export const drawnRootOf = (
  docs: Record<string, DocumentState>,
  canvas: string | null,
  frame: string
): DesignNode | null => {
  const ref = frameRefOf(frame);
  switch (ref.kind) {
    case "node":
      return canvasNodes(docs, canvas).find((n) => n.id === ref.node) ?? null;
    case "board":
      return null;
    default:
      return docs[ref.page]?.root ?? null;
  }
};

/** An app component's file by its name, as the editor holds the components now. */
export const appFileOf: AppFileOf = (name) =>
  appComponentOf(useComponents.getState().components, name);

/**
 * A node of a frame, by id: one of its document's, or a layer of an instance as the instance draws
 * it (`shell/side`, ADR 0015).
 */
export const nodeIn = (
  docs: Record<string, DocumentState>,
  canvas: string | null,
  frame: string,
  id: string,
  fileOf: AppFileOf = appFileOf
): DesignNode | null => findLayer(rootOfFrame(docs, canvas, frame), id, fileOf);

/**
 * The way down to a node inside the frame's document, the frame's root first; to a layer of an
 * instance, through the instances that draw it.
 */
export const pathIn = (
  docs: Record<string, DocumentState>,
  canvas: string | null,
  frame: string,
  id: string
): DesignNode[] | null =>
  layerPath(rootOfFrame(docs, canvas, frame), id, appFileOf);

/** The frame a node of the canvas's document is shown in: its top-level ancestor's. */
export const frameOfCanvasNode = (
  docs: Record<string, DocumentState>,
  canvas: string | null,
  id: string
): string | null => {
  for (const top of canvasNodes(docs, canvas)) {
    if (findNode(top, id)) {
      return nodeFrameOf(top.id);
    }
  }
  return null;
};
