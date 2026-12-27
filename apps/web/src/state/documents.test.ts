import "../testing/fake-browser.ts";
import { componentDocOf } from "@ultrapaint/contracts/component-names";
import type {
  DesignNode,
  DocumentChange,
  DocumentState,
} from "@ultrapaint/contracts/document";
import type { PointView } from "@ultrapaint/contracts/snapshots";
import { canvasDocOf, childrenOf } from "@ultrapaint/design-document/tree";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeApi } from "../testing/fake-api.ts";
import {
  applyEdits,
  belongsTo,
  drawnRootOf,
  endTrial,
  settleEdits,
  tryEdits,
  useDocuments,
} from "./documents.ts";
import { boardFrameOf } from "./frame-ref.ts";
import { useProject } from "./project.ts";
import { followServer, viewSnapshot } from "./server-data.ts";

vi.mock(
  "./connection.ts",
  async () => (await import("../testing/fake-api.ts")).connectionModule
);

const canvas = (id: string) => ({ home: "/", id, name: id, variants: [] });

beforeEach(() => {
  useProject.setState({
    canvases: [canvas(""), canvas("marketing"), canvas("marketing/promo")],
    error: null,
  });
});

describe("belongsTo", () => {
  it("holds the canvas's own pages and its loose nodes", () => {
    expect(belongsTo("marketing/home.page.json", "marketing")).toBe(true);
    expect(belongsTo(canvasDocOf("marketing"), "marketing")).toBe(true);
  });

  it("leaves a nested canvas's pages to it", () => {
    expect(belongsTo("marketing/promo/sale.page.json", "marketing")).toBe(
      false
    );
    expect(belongsTo("marketing/promo/sale.page.json", "marketing/promo")).toBe(
      true
    );
    expect(belongsTo("about.page.json", "")).toBe(true);
    expect(belongsTo("marketing/home.page.json", "")).toBe(false);
  });

  it("holds no other canvas's loose nodes, and nothing with no canvas open", () => {
    expect(belongsTo(canvasDocOf("marketing/promo"), "marketing")).toBe(false);
    expect(belongsTo("marketing/home.page.json", null)).toBe(false);
  });
});

const HOME = "home.page.json";
const text = (id: string, t: string) =>
  ({ id, text: t, type: "text" }) as DesignNode;
const pageOf = (title: string) =>
  ({
    children: [
      { children: [text("t", title)], id: "hero", type: "column" },
      { children: [text("f", "Footer")], id: "footer", type: "row" },
    ],
    id: "root",
    type: "page",
  }) as DesignNode;
const stateAt = (hash: string, title: string): DocumentState => ({
  doc: HOME,
  hash,
  root: pageOf(title),
});
/** The change of the title, over the state `from`. */
const retitled = (from: string, hash: string, title: string) => ({
  doc: HOME,
  from,
  hash,
  nodes: [{ node: { id: "t", text: title, type: "text" } }],
  rootId: "root",
});
const held = () => useDocuments.getState().docs[HOME];

/**
 * From now on a document read again is answered, or fails, when the test says; with fake timers,
 * what takes the answer has run once it is said.
 */
const holdRead = () => {
  let resolve: (state: DocumentState) => void = () => undefined;
  let reject: (error: Error) => void = () => undefined;
  fakeApi.respond(
    "documents.get",
    () =>
      new Promise<DocumentState>((answered, failed) => {
        resolve = answered;
        reject = failed;
      })
  );
  return {
    answer: async (state: DocumentState) => {
      resolve(state);
      await vi.advanceTimersByTimeAsync(0);
    },
    fail: async (message: string) => {
      reject(new Error(message));
      await vi.advanceTimersByTimeAsync(0);
    },
  };
};

describe("a document's changes", () => {
  beforeEach(() => {
    fakeApi.reset();
    useDocuments.setState({
      canvas: "",
      docs: { [HOME]: stateAt("h1", "One") },
    });
  });

  it("go into the copy they were made over, what did not change kept as it was", () => {
    const before = held();
    useDocuments.getState().take(retitled("h1", "h2", "Two"));
    expect(held()).toEqual(stateAt("h2", "Two"));
    const [hero, footer] = childrenOf(held()?.root as DesignNode);
    const [heroBefore, footerBefore] = childrenOf(before?.root as DesignNode);
    expect(footer).toBe(footerBefore);
    expect(hero).not.toBe(heroBefore);
    expect(fakeApi.calls).toEqual([]);
  });

  describe("told while the document is read again", () => {
    const tell = (change: DocumentChange) =>
      useDocuments.getState().take(change);
    let read: ReturnType<typeof holdRead>;

    beforeEach(() => {
      vi.useFakeTimers();
      read = holdRead();
      // The change to h2 was missed: this one reads the document again.
      tell(retitled("h2", "h3", "Three"));
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it("wait for the answer and are taken after it", async () => {
      expect(fakeApi.calls.map((c) => c.method)).toEqual(["documents.get"]);
      tell(retitled("h3", "h4", "Four"));
      expect(held()?.hash).toBe("h1");
      await read.answer(stateAt("h3", "Three"));
      expect(held()).toEqual(stateAt("h4", "Four"));
      expect(fakeApi.calls).toHaveLength(1);
    });

    it("wait for the answer when they are whole documents, the last one told staying", async () => {
      tell(stateAt("h4", "Four"));
      tell(stateAt("h5", "Five"));
      expect(held()?.hash).toBe("h1");
      await read.answer(stateAt("h3", "Three"));
      expect(held()).toEqual(stateAt("h5", "Five"));
      expect(fakeApi.calls).toHaveLength(1);
    });

    it("wait for the answer when they bring back the copy held", async () => {
      tell(stateAt("h1", "One"));
      await read.answer(stateAt("h3", "Three"));
      expect(held()).toEqual(stateAt("h1", "One"));
    });

    it("leave the document gone when it was removed, whatever the read answers", async () => {
      tell({ doc: HOME, hash: "", root: null });
      await read.answer(stateAt("h3", "Three"));
      expect(held()).toBeUndefined();
    });

    it("are left out when the answer already has them", async () => {
      tell(retitled("h3", "h4", "Four"));
      tell(retitled("h4", "h5", "Five"));
      tell(retitled("h5", "h6", "Six"));
      await read.answer(stateAt("h5", "Five"));
      expect(held()).toEqual(stateAt("h6", "Six"));
      expect(fakeApi.calls).toHaveLength(1);
    });

    it("stay in the order they were told when the answer to the person's own edit comes last", async () => {
      useProject.setState({
        info: { configured: true, storage: { mode: "managed" } },
      });
      fakeApi.respond("documents.apply", () => ({
        changes: [stateAt("h5", "Mine")],
        created: [],
      }));
      tell(stateAt("h5", "Mine"));
      tell(retitled("h5", "h6", "Theirs"));
      await applyEdits([
        { doc: HOME, ops: [{ id: "t", op: "update", set: { text: "Mine" } }] },
      ]);
      await read.answer(stateAt("h3", "Three"));
      expect(held()).toEqual(stateAt("h6", "Theirs"));
    });

    it("are taken from the last whole document on when the read fails, which is no loss to report", async () => {
      tell(retitled("h3", "h4", "Four"));
      tell(stateAt("h5", "Five"));
      tell(retitled("h5", "h6", "Six"));
      await read.fail("The page could not be read");
      expect(held()).toEqual(stateAt("h6", "Six"));
      expect(fakeApi.calls).toHaveLength(1);
      expect(useProject.getState().error).toBeNull();
    });

    it("read the document once more when the read fails and none of them is whole", async () => {
      tell(retitled("h3", "h4", "Four"));
      tell(retitled("h4", "h5", "Five"));
      await read.fail("The page could not be read");
      expect(useProject.getState().error).toBe("The page could not be read");
      await read.fail("The page could not be read");
      expect(fakeApi.calls.map((c) => c.method)).toEqual([
        "documents.get",
        "documents.get",
      ]);
    });

    it("are taken when the connection drops under the read", async () => {
      tell(stateAt("h5", "Five"));
      fakeApi.disconnect();
      await vi.advanceTimersByTimeAsync(0);
      expect(held()?.hash).toBe("h5");
      expect(useProject.getState().error).toBeNull();
    });

    describe("and the canvas's documents are read meanwhile", () => {
      beforeEach(() => {
        fakeApi.respond("documents.list", () => [stateAt("h5", "Five")]);
      });
      afterEach(async () => {
        // Back to now reads every piece again, and only the documents have an answer here.
        await viewSnapshot(null).catch(() => undefined);
        useDocuments.setState({ loaded: false });
      });

      it("go into the newer list's document at once", async () => {
        await useDocuments.getState().load("");
        tell(retitled("h5", "h6", "Six"));
        expect(held()).toEqual(stateAt("h6", "Six"));
      });

      it("leave the newer list's document as it is when the read is answered", async () => {
        await useDocuments.getState().load("");
        await read.answer(stateAt("h3", "Three"));
        expect(held()).toEqual(stateAt("h5", "Five"));
      });

      it("leave the point of the history on screen as it was kept", async () => {
        await viewSnapshot({
          canvases: [],
          documents: [stateAt("kept", "Kept")],
          layouts: {},
          pages: [],
          point: { id: "p1" } as PointView["point"],
        });
        await read.answer(stateAt("h3", "Three"));
        expect(held()).toEqual(stateAt("kept", "Kept"));
      });

      it("are taken when they are an app component's, which the list does not hold", async () => {
        const doc = componentDocOf("Promo");
        const promo = holdRead();
        tell({ ...retitled("h2", "h3", "Three"), doc });
        useDocuments.setState({ canvas: "marketing" });
        // Following the server reads the canvas's documents.
        const stop = followServer({ report: () => undefined });
        await vi.advanceTimersByTimeAsync(0);
        fakeApi.emit("document", { ...retitled("h3", "h4", "Four"), doc });
        stop();
        await promo.answer({ ...stateAt("h3", "Three"), doc });
        expect(useDocuments.getState().docs[doc]).toEqual({
          ...stateAt("h4", "Four"),
          doc,
        });
      });
    });
  });

  it("take the whole document as it is told, and the answer to an edit as the change it made", async () => {
    useDocuments.getState().take(stateAt("h9", "Whole"));
    expect(held()).toEqual(stateAt("h9", "Whole"));
    fakeApi.respond("documents.apply", () => ({
      changes: [retitled("h9", "h10", "Edited")],
      created: [],
    }));
    useProject.setState({
      info: { configured: true, storage: { mode: "managed" } },
    });
    await applyEdits([
      { doc: HOME, ops: [{ id: "t", op: "update", set: { text: "Edited" } }] },
    ]);
    expect(held()).toEqual(stateAt("h10", "Edited"));
  });
});

describe("a board's frame", () => {
  const frame = boardFrameOf({ item: "color", name: "light", view: "system" });

  it("draws none of the documents", () => {
    const docs = {
      [frame]: { doc: frame, hash: "x", root: pageOf("Not a page") },
    };
    expect(drawnRootOf(docs, "", frame)).toBeNull();
  });
});

describe("an edit tried", () => {
  const retitle = (title: string) => () =>
    applyEdits([
      { doc: HOME, ops: [{ id: "t", op: "update", set: { text: title } }] },
    ]);

  beforeEach(() => {
    fakeApi.reset();
    useDocuments.setState({
      canvas: "",
      docs: { [HOME]: stateAt("h1", "One") },
    });
  });

  it("is drawn and not sent, each over the document as it was", () => {
    tryEdits(retitle("Two"));
    tryEdits(retitle("Three"));
    expect(held()?.root).toEqual(pageOf("Three"));
    expect(fakeApi.calls).toEqual([]);
    endTrial();
    expect(held()).toEqual(stateAt("h1", "One"));
  });

  it("is sent once when it is settled, and stays drawn until it is answered", async () => {
    let answer: () => void = () => undefined;
    fakeApi.respond(
      "documents.apply",
      () =>
        new Promise((resolve) => {
          answer = () =>
            resolve({
              changes: [retitled("h1", "h2", "Two")],
              created: [],
            });
        })
    );
    tryEdits(retitle("Two"));
    settleEdits(retitle("Two"));
    await fakeApi.requested("documents.apply");
    expect(fakeApi.calls).toHaveLength(1);
    expect(held()?.root).toEqual(pageOf("Two"));
    answer();
    await vi.waitFor(() => expect(held()).toEqual(stateAt("h2", "Two")));
  });

  it("is taken back when the server refuses it", async () => {
    fakeApi.respond("documents.apply", () => {
      throw new Error("no");
    });
    tryEdits(retitle("Two"));
    settleEdits(retitle("Two"));
    await vi.waitFor(() => expect(held()).toEqual(stateAt("h1", "One")));
  });
});
