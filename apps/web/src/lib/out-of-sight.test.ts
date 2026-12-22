// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type Platform, setPlatform } from "../platform.ts";
import { useAnswers } from "../state/answers.ts";
import { useAttachments } from "../state/attachments.ts";
import { useBoard } from "../state/board.ts";
import { usePendingColors } from "../state/color-system-draft.ts";
import { useCommitDraft } from "../state/commit-draft.ts";
import { dropDraft, setDraft } from "../state/drafts.ts";
import { useEditor } from "../state/editor.ts";
import { keepView, restoreViews, viewKept } from "../state/kept-views.ts";
import { useLookPage } from "../state/look-page.ts";
import { useUnsentForms } from "../state/unsent-forms.ts";
import { followOutOfSight } from "./out-of-sight.ts";

/** Puts a store back as it was made. */
const resetOf = <T>(store: {
  getState: () => T;
  setState: (state: T, replace: true) => void;
}) => {
  const initial = store.getState();
  return () => store.setState(initial, true);
};

const resets = [
  resetOf(useAnswers),
  resetOf(useAttachments),
  resetOf(useBoard),
  resetOf(useCommitDraft),
  resetOf(useEditor),
  resetOf(useLookPage),
  resetOf(usePendingColors),
  resetOf(useUnsentForms),
];

let told: boolean[] = [];
let stop: () => void = () => undefined;

/** The page goes out of sight, or comes back, as the shell shows another tab. */
const seen = (visible: boolean) => {
  vi.spyOn(document, "hidden", "get").mockReturnValue(!visible);
  document.dispatchEvent(new Event("visibilitychange"));
};

beforeEach(() => {
  told = [];
  localStorage.clear();
  setPlatform({
    projects: {
      holdsUnsent: (held: boolean) => {
        told.push(held);
        return Promise.resolve();
      },
    },
    serverUrl: "",
  } as unknown as Platform);
  seen(true);
  stop = followOutOfSight();
});

afterEach(() => {
  stop();
  setPlatform(null);
  dropDraft("t1");
  for (const reset of resets) {
    reset();
  }
  localStorage.clear();
  restoreViews();
  vi.restoreAllMocks();
});

describe("a page going out of sight", () => {
  it("says nothing while it is seen, and that it holds nothing as it goes", () => {
    setDraft("t1", "Make it");
    dropDraft("t1");
    expect(told).toEqual([]);
    seen(false);
    expect(told).toEqual([false]);
  });

  it("says that a message is not sent, again when it is, and afresh each time it goes", () => {
    setDraft("t1", "Make it");
    seen(false);
    setDraft("t1", "Make it blue");
    dropDraft("t1");
    seen(true);
    seen(false);
    expect(told).toEqual([true, false, false]);
  });

  it.each([
    [
      "a picture in a composer",
      () =>
        useAttachments.setState({
          byThread: { t1: [{ kind: "page" } as never] },
        }),
    ],
    [
      "an answer picked",
      () =>
        useAnswers.setState({
          drafts: {
            q: { busy: false, other: {}, picked: { a: "b" }, step: 0 },
          },
        }),
    ],
    [
      "colours not applied",
      () => usePendingColors.setState({ pending: {} as never }),
    ],
    [
      "a commit's message",
      () => useCommitDraft.setState({ message: "Tighten the header" }),
    ],
    [
      "a commit's files, picked",
      () => useCommitDraft.setState({ unticked: new Set(["a.json"]) }),
    ],
    ["a look being tried", () => useLookPage.setState({ open: true })],
    ["a form being filled in", () => useUnsentForms.setState({ holding: 1 })],
  ])("says that %s is unsent", (_what, begin) => {
    begin();
    seen(false);
    expect(told).toEqual([true]);
  });

  it("holds nothing for a question of several choices with none picked", () => {
    useAnswers.setState({
      drafts: { q: { busy: false, other: {}, picked: { a: [] }, step: 0 } },
    });
    seen(false);
    expect(told).toEqual([false]);
  });

  it("keeps the view of each canvas and of each board with the project", () => {
    useEditor.setState({ canvas: "main", view: { x: 1, y: 2, zoom: 0.5 } });
    seen(false);
    seen(true);
    // On to a board: the camera is the board's, the canvas's put aside.
    useBoard.setState({
      left: { view: { x: 7, y: 8, zoom: 2 } } as never,
      open: { item: "color", view: "design-system" } as never,
    });
    useEditor.setState({ view: { x: 3, y: 4, zoom: 1 } });
    seen(false);
    useBoard.setState({ cameras: {}, left: null, open: null });
    // Looked at since, on a page let go with it: what was written is what is back.
    useEditor.setState({ view: { x: 0, y: 0, zoom: 3 } });
    keepView();
    restoreViews();
    expect(viewKept("main")).toEqual({ x: 7, y: 8, zoom: 2 });
    expect(useBoard.getState().cameras).toEqual({
      "design-system/color": { x: 3, y: 4, zoom: 1 },
    });
  });

  it("leaves the views kept as they are when it goes before a canvas is open", () => {
    const kept = '{"boards":{},"canvases":{"main":{"x":1,"y":2,"zoom":2}}}';
    localStorage.setItem("ultrapaint:views", kept);
    seen(false);
    expect(localStorage.getItem("ultrapaint:views")).toBe(kept);
  });

  it("opens as the first time when what was kept cannot be read", () => {
    localStorage.setItem(
      "ultrapaint:views",
      '{"boards":[1],"canvases":{"c":{"x":1}}}'
    );
    restoreViews();
    expect(viewKept("c")).toBeUndefined();
    expect(useBoard.getState().cameras).toEqual({});
    localStorage.setItem("ultrapaint:views", "{");
    restoreViews();
    expect(useBoard.getState().cameras).toEqual({});
  });
});
