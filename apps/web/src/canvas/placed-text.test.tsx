// @vitest-environment happy-dom
/**
 * A text placed with the Text tool, typed in before its frame has drawn it (ADR 0024): on the real
 * preview core, with the editor's own keys on the window beside it.
 */
import { RequestError } from "@ultrapaint/client-runtime/connection";
import type { DesignNode, DocumentState } from "@ultrapaint/contracts/document";
import { canvasDocOf, findNode } from "@ultrapaint/design-document/tree";
import { NODE_ATTRIBUTE } from "@ultrapaint/preview-core/preview";
import { BODY_ATTRIBUTE } from "@ultrapaint/preview-core/styles";
import { scriptedPreview } from "@ultrapaint/preview-core/testing";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useKeymap } from "../lib/keymap.ts";
import { useDocuments } from "../state/documents.ts";
import { useEditor } from "../state/editor.ts";
import { nodeFrameOf } from "../state/frame-ref.ts";
import { useProject } from "../state/project.ts";
import { fakeApi } from "../testing/fake-api.ts";
import { useSpacePan } from "./camera.ts";
import { beginCreate, cancelCreate, endCreate } from "./create-tool.ts";
import { frameOf } from "./editor-frame.ts";

vi.mock(
  "../state/connection.ts",
  async () => (await import("../testing/fake-api.ts")).connectionModule
);

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const HOME = "home.page.json";
/** The frame of its own the text gets when it is placed on the canvas. */
const LOOSE = nodeFrameOf("words");
const PLACEHOLDER = "Write something here.";
const core = scriptedPreview();

const docWith = (doc: string, hash: string, children: readonly DesignNode[]) =>
  ({
    doc,
    hash,
    root: { children, id: "home-root", type: "page" },
  }) as unknown as DocumentState;

const placedText = (text: string) =>
  ({ id: "words", role: "paragraph", text, type: "text" }) as DesignNode;

let mounted: Root;
let body: Element;
let edits: number;

/** The editor's own keys, as the canvas has them. */
const Keys = () => {
  useSpacePan();
  useKeymap();
  return null;
};

const press = (key: string, init: KeyboardEventInit = {}) => {
  const e = new KeyboardEvent("keydown", {
    bubbles: true,
    cancelable: true,
    code: key === " " ? "Space" : "",
    key,
    ...init,
  });
  act(() => {
    document.body.dispatchEvent(e);
  });
};

const type = (words: string) => {
  for (const key of words) {
    press(key);
  }
};

/** The Text tool pressed and let go in the page, its insert answered at once. */
const place = (x = 40) => {
  act(() => {
    useEditor.getState().setMode("text");
    beginCreate("text", x, 40);
  });
  act(() => {
    endCreate("text");
  });
};

/** The text placed as its frame draws it, once it does. */
const draw = (into = body) => {
  const el = document.createElement("p");
  el.setAttribute(NODE_ATTRIBUTE, "words");
  el.textContent = PLACEHOLDER;
  into.append(el);
};

const passes = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

/** What the document has of the text; null when it has none. */
const wordsKept = () => {
  const kept = findNode(useDocuments.getState().docs[HOME]?.root, "words");
  return kept?.type === "text" ? kept.text : null;
};

/** A frame of the canvas opened on the preview core: its body, where what it draws goes. */
const openFrame = (id: string) => {
  const holder = document.createElement("div");
  document.body.append(holder);
  const { host } = frameOf(id).open({
    canvas: "main",
    holder,
    preview: core.preview,
  });
  return {
    body: host.shadowRoot?.querySelector(`[${BODY_ATTRIBUTE}]`) as Element,
    shadow: host.shadowRoot as ShadowRoot,
  };
};

const initial = {
  documents: useDocuments.getState(),
  editor: useEditor.getState(),
  project: useProject.getState(),
};

beforeEach(() => {
  vi.useFakeTimers();
  fakeApi.reset();
  edits = 0;
  fakeApi.respond("documents.apply", ({ edits: [edit] }) => {
    edits += 1;
    const [op] = edit?.ops ?? [];
    const created = op?.op === "insert" ? ["words"] : [];
    const text = op?.op === "update" ? String(op.set.text) : PLACEHOLDER;
    const doc = edit?.doc ?? HOME;
    const now = docWith(doc, `${doc}@${edits}`, [placedText(text)]);
    return { changes: [now], created } as never;
  });
  useProject.setState({ info: { ...initial.project.info, configured: true } });
  useDocuments.setState({ docs: { [HOME]: docWith(HOME, `${HOME}@0`, []) } });
  useEditor.setState({
    also: [],
    canvas: "main",
    frames: {
      [HOME]: { height: 900, preset: "desktop", width: 1440, x: 0, y: 0 },
    },
    mode: "select",
    selection: null,
    spacePan: false,
    view: { x: 0, y: 0, zoom: 1 },
    workspace: "design",
  });
  const home = openFrame(HOME);
  ({ body } = home);
  const page = document.createElement("div");
  page.setAttribute(NODE_ATTRIBUTE, "home-root");
  body.append(page);
  // happy-dom lays nothing out: the page is what is under the pointer.
  home.shadow.elementsFromPoint = () => [page];
  const ground = document.createElement("div");
  document.body.append(ground);
  mounted = createRoot(ground);
  act(() => mounted.render(<Keys />));
});

afterEach(() => {
  act(() => {
    cancelCreate();
    window.dispatchEvent(new Event("blur"));
    // Another key: one that ended a wait is no longer taken as held.
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Shift" }));
    mounted.unmount();
  });
  frameOf(HOME).drop();
  frameOf(LOOSE).drop();
  getSelection()?.removeAllRanges();
  vi.useRealTimers();
  vi.restoreAllMocks();
  document.body.replaceChildren();
  useEditor.setState(initial.editor, true);
  useDocuments.setState(initial.documents, true);
  useProject.setState(initial.project, true);
});

/** The text placed and typed in at once, before its insert is answered or its frame draws it. */
const placeAndType = (words: string) => {
  place();
  type(words);
};

const tool = () => useEditor.getState().mode;
const edited = () => body.querySelector("[contenteditable]")?.textContent;

describe("a text typed in before it is drawn", () => {
  it("opens with every character typed, in order, in place of its placeholder", async () => {
    placeAndType("Hello there, Città 日");
    await passes(0);
    draw();
    await passes(100);
    expect(edited()).toBe("Hello there, Città 日");
  });

  it("runs no shortcut: the tool and the selection stay, and nothing else is changed", async () => {
    placeAndType("Hello there");
    press("Tab");
    press("Delete");
    await passes(0);
    expect(tool()).toBe("select");
    expect(useEditor.getState().selection).toEqual({
      frame: HOME,
      nodeId: "words",
    });
    expect(fakeApi.calls).toHaveLength(1);
  });

  it("is given a Space as a character: the canvas is not panned by it", async () => {
    placeAndType("a b");
    await passes(0);
    expect(useEditor.getState().spacePan).toBe(false);
    draw();
    await passes(100);
    expect(edited()).toBe("a b");
  });

  it("loses the last character typed to Backspace", async () => {
    placeAndType("Hey");
    press("Backspace");
    type("llo");
    await passes(0);
    draw();
    await passes(100);
    expect(edited()).toBe("Hello");
  });

  it("stays placed at a Backspace with nothing typed", async () => {
    placeAndType("");
    press("Backspace");
    await passes(0);
    press("Backspace");
    await passes(0);
    expect(fakeApi.calls).toHaveLength(1);
    expect(wordsKept()).toBe(PLACEHOLDER);
  });

  it("breaks the line at Shift+Enter", async () => {
    placeAndType("One");
    press("Enter", { shiftKey: true });
    type("Two");
    await passes(0);
    draw();
    await passes(100);
    expect(edited()).toBe("One\nTwo");
  });

  it("is given what is typed before the press is let go", async () => {
    act(() => {
      useEditor.getState().setMode("text");
      beginCreate("text", 40, 40);
    });
    type("He");
    act(() => {
      endCreate("text");
    });
    type("llo");
    await passes(0);
    draw();
    await passes(100);
    expect(edited()).toBe("Hello");
  });

  it("is given what AltGr types, which Windows reports as Ctrl and Alt", async () => {
    placeAndType("a");
    press("@", { altKey: true, ctrlKey: true });
    await passes(0);
    draw();
    await passes(100);
    expect(edited()).toBe("a@");
  });

  it("is not typed the T still held from picking the tool", async () => {
    placeAndType("");
    press("t", { repeat: true });
    await passes(0);
    draw();
    await passes(100);
    expect(edited()).toBe(PLACEHOLDER);
  });

  it("opens with its placeholder selected when nothing was typed", async () => {
    placeAndType("");
    await passes(0);
    draw();
    await passes(100);
    expect(edited()).toBe(PLACEHOLDER);
    expect(getSelection()?.toString()).toBe(PLACEHOLDER);
  });

  it("opens the same on the empty canvas, once the frame it gets there has loaded", async () => {
    place(2000);
    type("Hello there");
    await passes(700);
    expect(useEditor.getState().selection).toEqual({
      frame: LOOSE,
      nodeId: "words",
    });
    const loose = openFrame(LOOSE).body;
    draw(loose);
    await passes(100);
    expect(loose.querySelector("[contenteditable]")?.textContent).toBe(
      "Hello there"
    );
    expect(tool()).toBe("select");
  });

  it("opens on the canvas though the canvas's document is still being read again", async () => {
    // The answer to an edit of a document being read again is left out: the read brings it.
    fakeApi.respond(
      "documents.apply",
      () => ({ changes: [], created: ["words"] }) as never
    );
    place(2000);
    type("Hello");
    await passes(0);
    type(" there");
    expect(tool()).toBe("select");
    const loose = openFrame(LOOSE).body;
    draw(loose);
    await passes(100);
    expect(loose.querySelector("[contenteditable]")?.textContent).toBe(
      "Hello there"
    );
  });

  it("leaves a chord to run as it does", async () => {
    fakeApi.respond("edit.undo", () => ({ changes: [] }) as never);
    placeAndType("a");
    press("z", { ctrlKey: true });
    await passes(0);
    expect(fakeApi.calls.map((c) => c.method)).toContain("edit.undo");
  });
});

/** The ways the wait ends before the text is drawn. */
const ends: readonly [string, () => void][] = [
  ["Escape", () => press("Escape")],
  ["Enter", () => press("Enter")],
  [
    "a press elsewhere",
    () =>
      document.body.dispatchEvent(new Event("pointerdown", { bubbles: true })),
  ],
  ["the window left", () => window.dispatchEvent(new Event("blur"))],
  ["another selection", () => useEditor.setState({ selection: null })],
  [
    "another workspace",
    () => useEditor.setState({ workspace: "presentation" }),
  ],
];

describe.each(ends)("%s while a text opens", (_, end) => {
  it("keeps the words typed so far, and does not open it", async () => {
    placeAndType("So far");
    await passes(0);
    act(end);
    await passes(0);
    expect(wordsKept()).toBe("So far");
    draw();
    await passes(200);
    expect(edited()).toBeUndefined();
  });

  it("makes the keys shortcuts again", async () => {
    placeAndType("");
    await passes(0);
    act(end);
    act(() => useEditor.setState({ workspace: "design" }));
    press("r");
    await passes(0);
    expect(tool()).toBe("shape");
    expect(wordsKept()).toBe(PLACEHOLDER);
  });
});

describe("a text that does not open", () => {
  it("stays selected while the Escape that ended its wait is held", async () => {
    placeAndType("Kept");
    await passes(0);
    press("Escape");
    press("Escape", { repeat: true });
    expect(useEditor.getState().selection?.nodeId).toBe("words");
    press("Escape");
    expect(useEditor.getState().selection?.nodeId).not.toBe("words");
  });

  it("gives the keys back when it is not drawn in time, and keeps the words", async () => {
    placeAndType("Unseen");
    await passes(2900);
    press("r");
    expect(tool()).toBe("select");
    await passes(200);
    press("r");
    expect(tool()).toBe("shape");
    expect(wordsKept()).toBe("Unseenr");
  });

  it("gives the keys back when it could not be placed", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    fakeApi.respond("documents.apply", () =>
      Promise.reject(new RequestError("internal", "The page is gone"))
    );
    placeAndType("Lost");
    await passes(0);
    press("r");
    expect(tool()).toBe("shape");
    expect(fakeApi.calls).toHaveLength(1);
  });

  it("gives the keys back when the server never answers", async () => {
    fakeApi.respond(
      "documents.apply",
      () =>
        new Promise(() => {
          // Never answered.
        })
    );
    placeAndType("Lost");
    await passes(3000);
    press("r");
    expect(tool()).toBe("shape");
  });

  it.each([
    ["in a page", 40, HOME],
    ["on the canvas", 2000, canvasDocOf("main")],
  ])(
    "gives the keys back once it is undone %s, and is not written again",
    async (_, x, doc) => {
      place(x);
      type("Gone");
      await passes(0);
      act(() =>
        useDocuments.setState({ docs: { [doc]: docWith(doc, `${doc}@9`, []) } })
      );
      press("r");
      await passes(0);
      expect(tool()).toBe("shape");
      expect(fakeApi.calls).toHaveLength(1);
    }
  );

  it("is written its words though its document is still being read again", async () => {
    fakeApi.respond(
      "documents.apply",
      () => ({ changes: [], created: ["words"] }) as never
    );
    placeAndType("Unread");
    await passes(0);
    press("Escape");
    await passes(0);
    expect(fakeApi.calls.at(-1)?.input).toMatchObject({
      edits: [{ doc: HOME, ops: [{ id: "words", set: { text: "Unread" } }] }],
    });
  });

  it("does not take the focus from a field opened meanwhile", async () => {
    placeAndType("Kept");
    await passes(0);
    const field = document.createElement("input");
    document.body.append(field);
    act(() => field.focus());
    draw();
    await passes(100);
    expect(document.activeElement).toBe(field);
    expect(edited()).toBeUndefined();
    expect(wordsKept()).toBe("Kept");
  });

  it("leaves the keys to the tool that is picked meanwhile", async () => {
    placeAndType("Left");
    await passes(0);
    act(() => useEditor.getState().setMode("text"));
    press("v");
    await passes(0);
    expect(tool()).toBe("select");
    expect(wordsKept()).toBe("Left");
  });

  it("gives the keys back when its press is cancelled", () => {
    act(() => {
      useEditor.getState().setMode("text");
      beginCreate("text", 40, 40);
      cancelCreate();
    });
    press("r");
    expect(tool()).toBe("shape");
  });
});
