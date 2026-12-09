import "../testing/fake-browser.ts";
import type { ApplyInput, DocumentState } from "@ultrapaint/contracts/document";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { insertTarget, updateSelection } from "../lib/node-actions.ts";
import { stepBack } from "../lib/shortcuts.ts";
import { fakeApi } from "../testing/fake-api.ts";
import { fakeBrowser } from "../testing/fake-browser.ts";
import {
  followBoardHistory,
  leaveBoard,
  openBoard,
  openBoardInUrl,
  openStage,
  placeOfUrl,
  useBoard,
} from "./board.ts";
import { measureViewportWith } from "./camera.ts";
import {
  clearCanvasPicks,
  pickFrames,
  useCanvasPicks,
} from "./canvas-picks.ts";
import { useDocuments } from "./documents.ts";
import { useEditor } from "./editor.ts";
import { useProject } from "./project.ts";
import { select } from "./selection.ts";
import { allFrames, surfaceNow } from "./surface.ts";
import { readUrl } from "./url.ts";

vi.mock(
  "./connection.ts",
  async () => (await import("../testing/fake-api.ts")).connectionModule
);

const HOME = "main/home.page.json";
const ABOUT = "main/about.page.json";
const ENTRANCE = `entrance:${HOME}`;
const TITLE = { frame: ABOUT, nodeId: "title" };
const PAGE_VIEW = { x: 10, y: 20, zoom: 0.5 };

const pageDoc = (doc: string): DocumentState => ({
  doc,
  hash: `${doc}@0`,
  root: {
    children: [
      {
        animation: {
          from: { opacity: 0 },
          transition: { duration: 300, type: "ease" },
        },
        id: "hero",
        role: "heading",
        text: "Hi",
        type: "text",
      },
      { id: "title", role: "heading", text: "About", type: "text" },
    ],
    id: "root",
    type: "page",
  } as DocumentState["root"],
});

const initial = useEditor.getState();
const initialBoard = useBoard.getState();
const initialProject = useProject.getState();
const initialDocuments = useDocuments.getState();
let hideViewport: () => void = () => undefined;

beforeEach(() => {
  fakeApi.reset();
  useBoard.setState(initialBoard, true);
  useEditor.setState(initial, true);
  useEditor.setState({
    canvas: "main",
    frames: {
      [ABOUT]: { height: 700, preset: "desktop", width: 1280, x: 2000, y: 0 },
      [HOME]: { height: 900, preset: "desktop", width: 1440, x: 0, y: 0 },
    },
    leftTab: "layers",
    mode: "group",
    selection: TITLE,
    view: PAGE_VIEW,
    workspace: "design",
  });
  useDocuments.setState({
    canvas: "main",
    docs: { [ABOUT]: pageDoc(ABOUT), [HOME]: pageDoc(HOME) },
  });
  fakeBrowser.visit("/?canvas=main");
  hideViewport = measureViewportWith(() => ({
    height: 800,
    width: 1000,
    x: 300,
  }));
});

afterEach(() => {
  leaveBoard("none");
  hideViewport();
  useBoard.setState(initialBoard, true);
  useEditor.setState(initial, true);
  useDocuments.setState(initialDocuments, true);
  useProject.setState(initialProject, true);
  clearCanvasPicks();
});

describe("an animation's Stage (ADR 0012)", () => {
  it("opens in the page canvas's place, named by the URL, the Animations place open", () => {
    openStage(ENTRANCE);
    expect(surfaceNow().kind).toBe("stage");
    expect(readUrl().board).toEqual({ item: ENTRANCE, view: "stage" });
    expect(useEditor.getState()).toMatchObject({
      leftTab: "animations",
      mode: "select",
      selection: null,
    });
    // Opening it from the page is a navigation of its own.
    expect(fakeBrowser.history().entries).toHaveLength(2);
  });

  it("draws the real frame of the entrance's page, at its size on the canvas, and nothing else", () => {
    openStage(ENTRANCE);
    expect(allFrames()).toEqual({
      [HOME]: { height: 900, width: 1440, x: 0, y: 0 },
    });
  });

  it("selects in its page's frame, where an edit is the page's", async () => {
    openStage(ENTRANCE);
    select({ frame: HOME, nodeId: "title" });
    expect(useEditor.getState().selection).toEqual({
      frame: HOME,
      nodeId: "title",
    });
    expect(surfaceNow().rightPanel).toBe("tabs");

    useProject.setState({
      info: { configured: true, storage: { mode: "managed" } },
    });
    fakeApi.respond("documents.apply", () => ({ changes: [], created: [] }));
    await updateSelection({ opacity: 0.5 }, "Change opacity");
    expect(
      fakeApi.calls
        .filter((c) => c.method === "documents.apply")
        .map((c) => (c.input as ApplyInput).edits)
    ).toEqual([
      [
        {
          doc: HOME,
          ops: [{ id: "title", op: "update", set: { opacity: 0.5 } }],
        },
      ],
    ]);
  });

  it("inserts into a page it draws, and nowhere with nothing selected and the page left not drawn", () => {
    useEditor.setState({ activePage: ABOUT });
    openStage(ENTRANCE);
    expect(insertTarget()).toBeNull();
    select({ frame: HOME, nodeId: "title" });
    expect(insertTarget()).toMatchObject({ doc: HOME, parent: "root" });

    leaveBoard("none");
    useEditor.setState({ activePage: HOME });
    openStage(ENTRANCE);
    expect(insertTarget()).toMatchObject({ doc: HOME, name: "the page" });
  });

  it("puts frames picked together aside, picked again on the way back", () => {
    select(null);
    pickFrames([HOME, ABOUT]);
    openStage(ENTRANCE);
    expect(useCanvasPicks.getState().ids).toEqual([]);
    leaveBoard();
    expect(useCanvasPicks.getState().ids).toEqual([HOME, ABOUT]);
  });

  it("picks again on the way back only the frames still there", () => {
    select(null);
    pickFrames([HOME, ABOUT]);
    openStage(ENTRANCE);
    useDocuments.setState({ docs: { [HOME]: pageDoc(HOME) } });
    leaveBoard();
    expect(useCanvasPicks.getState().ids).toEqual([]);
  });

  it("takes the page canvas back as it was on Escape with nothing selected", () => {
    openStage(ENTRANCE);
    select({ frame: HOME, nodeId: "title" });
    // The selection is let go of first, as on the page canvas.
    expect(surfaceNow().escape()).toBe(false);
    select(null);
    expect(stepBack()).toBe(true);
    expect(useBoard.getState().open).toBeNull();
    expect(useEditor.getState()).toMatchObject({
      mode: "group",
      selection: TITLE,
      view: PAGE_VIEW,
    });
    expect(readUrl().board).toBeNull();
  });

  it("is left for a board, and a board for it, in the entry it was opened in", () => {
    openStage(ENTRANCE);
    openBoard({ item: "color", view: "system" });
    expect(surfaceNow().kind).toBe("board");
    openStage(ENTRANCE);
    expect(surfaceNow().kind).toBe("stage");
    expect(fakeBrowser.history().entries).toHaveLength(2);
    leaveBoard();
    expect(useEditor.getState().selection).toEqual(TITLE);
  });

  it("follows back to the page and forward to the Stage", () => {
    const stop = followBoardHistory();
    openStage(ENTRANCE);
    window.history.back();
    expect(useBoard.getState().open).toBeNull();
    expect(useEditor.getState().view).toEqual(PAGE_VIEW);
    window.history.forward();
    expect(useBoard.getState().open).toEqual({
      item: ENTRANCE,
      view: "stage",
    });
    stop();
  });

  it("opens again on a reload or a link that names it", () => {
    fakeBrowser.visit(`/?canvas=main&view=stage&item=${ENTRANCE}`);
    openBoardInUrl();
    expect(surfaceNow().kind).toBe("stage");
    expect(fakeBrowser.history().entries).toHaveLength(1);
  });

  it("is named by a URL only with an animation it can play", () => {
    expect(placeOfUrl({ item: ENTRANCE, view: "stage" })).toEqual({
      item: ENTRANCE,
      view: "stage",
    });
    expect(placeOfUrl({ item: null, view: "stage" })).toBeNull();
    expect(placeOfUrl({ item: "nothing", view: "stage" })).toBeNull();
  });
});
