import "../testing/fake-browser.ts";
import type { CanvasLayout, Page } from "@ultrapaint/contracts/pages";
import { matchRoute } from "@ultrapaint/shared/route";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  onTestFinished,
  vi,
} from "vitest";
import { fakeApi } from "../testing/fake-api.ts";
import { fakeBrowser } from "../testing/fake-browser.ts";
import { until } from "../testing/until.ts";
import {
  followBoardHistory,
  leaveBoard,
  openBoard,
  openBoardInUrl,
  useBoard,
} from "./board.ts";
import { useDocuments } from "./documents.ts";
import { pagesOfCanvas, useEditor } from "./editor.ts";
import {
  canGoBack,
  followHistory,
  goBack,
  goTo,
  landingOf,
  openStartCanvas,
  pagesChanged,
} from "./location.ts";
import { computeFrames, setFrame } from "./page-layout.ts";
import { useProject } from "./project.ts";
import { select, selectedPageNow, selectPage } from "./selection.ts";
import { readUrl } from "./url.ts";

vi.mock(
  "./connection.ts",
  async () => (await import("../testing/fake-api.ts")).connectionModule
);

const page = (
  id: string,
  extra: Partial<Page> = {},
  canvas = "main"
): Page => ({
  canvas,
  file: `designs/${id}`,
  id,
  name: id,
  path: id,
  ...extra,
});

const home = page("home.page.json", { route: "/" });
const pricing = page("pricing.page.json", { route: "/pricing" });
const draft = page("draft.page.json");
const about = page("about.page.json", { route: "/about" }, "other");
const mainPages = [home, pricing, draft];

const layoutOf = (frames: CanvasLayout["frames"] = {}): CanvasLayout => ({
  frames,
  version: 1,
});

/** The canvas asked for is open: its layout read, the editor at its place. */
const opened = (canvas: string) => until(useEditor, (s) => s.canvas === canvas);

/** The open canvas opened again: its frames laid out anew from the layout read. */
const reopened = (frames: ReturnType<typeof useEditor.getState>["frames"]) =>
  until(useEditor, (s) => s.frames !== frames);

const at = () => {
  const { activePage, canvas, route } = useEditor.getState();
  return { activePage, canvas, route };
};

/**
 * The invariant, as what breaks it: the page that is is the one serving the route (or, at no
 * URL, the page shown), and the URL says the same.
 */
const outOfStep = (): string[] => {
  const { activePage, canvas, route } = at();
  const out: string[] = [];
  if (route !== null) {
    const served = matchRoute(pagesOfCanvas(canvas), route)?.entry.id ?? null;
    if (served !== activePage) {
      out.push(`${served} serves ${route}, not ${activePage}`);
    }
  }
  const url = readUrl();
  const said = {
    canvas: canvas === "" ? null : canvas,
    page: route === null ? activePage : null,
    route,
  };
  for (const [key, value] of Object.entries(said)) {
    if (url[key as keyof typeof said] !== value) {
      out.push(
        `the URL's ${key} is ${url[key as keyof typeof said]}, not ${value}`
      );
    }
  }
  return out;
};

const initial = useEditor.getState();
const initialInfo = useProject.getState().info;
let stopFollowing: () => void = () => undefined;

beforeEach(() => {
  fakeApi.reset();
  fakeApi.respond("canvas.get", () => layoutOf());
  fakeApi.respond("documents.list", () => []);
  useProject.setState({
    canvases: [
      { home: "/", id: "main", name: "Main" },
      { home: "/about", id: "other", name: "Other" },
    ],
    info: initialInfo,
    pages: [...mainPages, about],
  });
  useEditor.setState(initial, true);
  useDocuments.setState({ canvas: null, docs: {}, loaded: false });
  localStorage.clear();
  fakeBrowser.visit("/");
  stopFollowing = followHistory();
});

afterEach(() => {
  vi.useRealTimers();
  stopFollowing();
});

/**
 * The documents of these pages of the canvas open, each holding the text `a`, once the canvas's
 * own are read: what is selected in them is found there.
 */
const withNodes = async (...pages: string[]) => {
  await until(useDocuments, (s) => s.loaded);
  useDocuments.setState({
    docs: Object.fromEntries(
      pages.map((doc) => [
        doc,
        {
          doc,
          hash: `${doc}@0`,
          root: {
            children: [{ id: "a", role: "paragraph", text: "a", type: "text" }],
            id: `${doc}-root`,
            type: "page",
          },
        },
      ])
    ),
  });
};

/** Starts on the canvas main, at its home, with the history holding that one entry. */
const startOnMain = async () => {
  await goTo({ canvas: "main" });
  fakeBrowser.visit(`${window.location.pathname}${window.location.search}`);
};

describe("landingOf", () => {
  const all = [home, pricing, draft];
  const base = [home, pricing, draft];

  it("opens on the page asked for when it serves no URL", () => {
    expect(landingOf(all, base, "/", draft.id)).toEqual({
      landing: null,
      shown: draft.id,
    });
  });

  it("opens on the page serving the route", () => {
    expect(landingOf(all, base, "/pricing", null)).toEqual({
      landing: "/pricing",
      shown: pricing.id,
    });
  });

  it("goes to the first URL served when the route has no page", () => {
    expect(landingOf(all, base, "/gone", null)).toEqual({
      landing: "/",
      shown: home.id,
    });
  });

  it("falls back to a page without a URL, then to nothing", () => {
    expect(landingOf([draft], [draft], "/", null)).toEqual({
      landing: null,
      shown: draft.id,
    });
    expect(landingOf([], [], "/x", null)).toEqual({
      landing: "/x",
      shown: null,
    });
  });
});

describe("openStartCanvas", () => {
  it("opens the canvas and the place the URL names", async () => {
    fakeBrowser.visit("/?canvas=main&route=/pricing");
    expect(openStartCanvas()).toBe("main");
    await opened("main");
    expect(at()).toEqual({
      activePage: pricing.id,
      canvas: "main",
      route: "/pricing",
    });
    expect(localStorage.getItem("ultrapaint:canvas")).toBe("main");
    expect(outOfStep()).toEqual([]);
  });

  it("keeps the board view the URL names, as a reload or a link lands on it (ADR 0016)", async () => {
    fakeBrowser.visit("/?canvas=main&view=library&item=Button");
    // As the editor starts: the canvas, then the board view over it.
    openStartCanvas();
    openBoardInUrl();
    await opened("main");
    expect(useBoard.getState().open).toEqual({
      item: "Button",
      view: "library",
    });
    expect(readUrl().board).toEqual({ item: "Button", view: "library" });
    leaveBoard("none");
  });

  it("opens on a page without a URL the URL names", async () => {
    fakeBrowser.visit(`/?canvas=main&page=${draft.id}`);
    openStartCanvas();
    await opened("main");
    expect(at()).toMatchObject({ activePage: draft.id, route: null });
    expect(outOfStep()).toEqual([]);
  });

  it("opens a link to a page variant on its page, the variant read once (ADR 0021)", async () => {
    fakeBrowser.visit("/?canvas=main&route=/pricing&variant=bold");
    openStartCanvas();
    await opened("main");
    expect(at()).toMatchObject({ activePage: pricing.id, route: "/pricing" });
    expect(readUrl().variant).toBeNull();
    expect(outOfStep()).toEqual([]);
  });

  it("opens the canvas opened last when the URL names none, on its home", async () => {
    localStorage.setItem("ultrapaint:canvas", "other");
    openStartCanvas();
    await opened("other");
    expect(at()).toEqual({
      activePage: about.id,
      canvas: "other",
      route: "/about",
    });
    expect(outOfStep()).toEqual([]);
  });

  it("remembers the canvas opened last per project, as one storage serves every project (ADR 0005)", async () => {
    useProject.setState({
      info: { ...initialInfo, configured: true, repoPath: "/work/shop" },
    });
    // Another project's last canvas is not this one's.
    localStorage.setItem("ultrapaint:canvas:/work/admin", "other");
    openStartCanvas();
    await opened("main");
    expect(localStorage.getItem("ultrapaint:canvas:/work/shop")).toBe("main");
  });

  it("opens the first canvas when neither names one", async () => {
    openStartCanvas();
    await opened("main");
    expect(at()).toMatchObject({ activePage: home.id, canvas: "main" });
    expect(window.location.search).toBe("?canvas=main");
    expect(outOfStep()).toEqual([]);
  });

  it("passes over a canvas the URL names that is not there, and its place", async () => {
    localStorage.setItem("ultrapaint:canvas", "other");
    fakeBrowser.visit("/?canvas=gone&route=/pricing");
    openStartCanvas();
    await opened("other");
    expect(at()).toMatchObject({ canvas: "other", route: "/about" });
    expect(outOfStep()).toEqual([]);
  });

  it("lands where the canvas opens for a page or a URL that is not there", async () => {
    fakeBrowser.visit("/?canvas=main&page=gone.page.json");
    openStartCanvas();
    await opened("main");
    expect(at()).toMatchObject({ activePage: home.id, route: "/" });
    expect(outOfStep()).toEqual([]);

    useEditor.setState({ canvas: null });
    fakeBrowser.visit("/?canvas=main&route=/gone");
    openStartCanvas();
    await opened("main");
    expect(at()).toMatchObject({
      activePage: home.id,
      route: "/",
    });
    expect(outOfStep()).toEqual([]);
  });

  it("reads a URL without a canvas as the designs directory's own", async () => {
    const root = page("index.page.json", { route: "/" }, "");
    const rootPricing = page("pricing.page.json", { route: "/pricing" }, "");
    useProject.setState({
      canvases: [
        { home: "/", id: "", name: "Designs" },
        { home: "/about", id: "other", name: "Other" },
      ],
      pages: [root, rootPricing, about],
    });
    localStorage.setItem("ultrapaint:canvas", "other");
    fakeBrowser.visit("/?route=/pricing");
    openStartCanvas();
    await opened("");
    expect(at()).toMatchObject({ canvas: "", route: "/pricing" });
    expect(outOfStep()).toEqual([]);
  });

  it("reads a link to a node of the home page without a canvas as the designs directory's own", async () => {
    const root = page("index.page.json", { route: "/" }, "");
    useProject.setState({
      canvases: [
        { home: "/", id: "", name: "Designs" },
        { home: "/about", id: "other", name: "Other" },
      ],
      pages: [root, about],
    });
    localStorage.setItem("ultrapaint:canvas", "other");
    fakeBrowser.visit("/?route=/&node=c_1");
    openStartCanvas();
    await opened("");
    expect(at()).toMatchObject({ activePage: root.id, canvas: "", route: "/" });
    expect(readUrl().node).toBe("c_1");
  });

  it("opens nothing while there are no canvases, or once one is open", async () => {
    useProject.setState({ canvases: [], pages: [] });
    expect(openStartCanvas()).toBeNull();
    useProject.setState({
      canvases: [{ home: "/", id: "main", name: "Main" }],
      pages: mainPages,
    });
    await goTo({ canvas: "main" });
    expect(openStartCanvas()).toBeNull();
    expect(outOfStep()).toEqual([]);
  });
});

describe("goTo", () => {
  beforeEach(startOnMain);

  it("goes to a URL as an entry of the history, and lets the selection go", () => {
    select({ frame: home.id, nodeId: "a" });
    goTo({ route: "/pricing" });
    expect(at()).toMatchObject({ activePage: pricing.id, route: "/pricing" });
    expect(useEditor.getState().selection).toBeNull();
    expect(fakeBrowser.history().entries).toHaveLength(2);
    expect(outOfStep()).toEqual([]);
  });

  it("pushes a page opened, and replaces with push false", () => {
    goTo({ page: draft.id });
    expect(at()).toMatchObject({ activePage: draft.id, route: null });
    expect(fakeBrowser.history().entries).toHaveLength(2);
    goTo({ page: pricing.id }, { push: false });
    expect(at()).toMatchObject({ activePage: pricing.id, route: "/pricing" });
    expect(fakeBrowser.history().entries).toEqual([
      "/?canvas=main",
      "/?canvas=main&route=%2Fpricing",
    ]);
    expect(outOfStep()).toEqual([]);
  });

  it("stays on a page already shown at its URL", () => {
    goTo({ route: "/pricing" });
    select({ frame: pricing.id, nodeId: "a" });
    goTo({ page: pricing.id });
    expect(useEditor.getState().selection).not.toBeNull();
    expect(fakeBrowser.history().entries).toHaveLength(2);
    expect(outOfStep()).toEqual([]);
  });

  it("does nothing for a page that is not there", () => {
    goTo({ page: "gone.page.json" });
    expect(at()).toMatchObject({ activePage: home.id, route: "/" });
    expect(outOfStep()).toEqual([]);
  });

  it("opens a canvas in place of the entry, remembered for the next start", async () => {
    await goTo({ canvas: "other" });
    expect(at()).toMatchObject({ activePage: about.id, canvas: "other" });
    expect(fakeBrowser.history().entries).toEqual([
      "/?canvas=other&route=%2Fabout",
    ]);
    expect(localStorage.getItem("ultrapaint:canvas")).toBe("other");
    expect(outOfStep()).toEqual([]);
  });

  it("opens the last canvas asked for, whichever layout arrives last", async () => {
    let answerMain: (layout: CanvasLayout) => void = () => undefined;
    fakeApi.respond("canvas.get", ({ canvas }: { canvas: string }) =>
      canvas === "main"
        ? new Promise<CanvasLayout>((resolve) => {
            answerMain = resolve;
          })
        : layoutOf()
    );
    const first = goTo({ canvas: "main" });
    const second = goTo({ canvas: "other" });
    await second;
    answerMain(layoutOf());
    await first;
    expect(at()).toMatchObject({ activePage: about.id, canvas: "other" });
    expect(outOfStep()).toEqual([]);
  });

  it("saves a move to the canvas it was made on, another canvas opened right after", async () => {
    vi.useFakeTimers();
    useEditor.setState({ frames: computeFrames([home], layoutOf()) });
    const moved = {
      height: 900,
      preset: "desktop",
      width: 1440,
      x: 300,
      y: 40,
    } as const;
    setFrame(home.id, moved);
    await goTo({ canvas: "other" });
    expect(fakeApi.calls.filter((c) => c.method === "canvas.set")).toEqual([
      {
        input: { canvas: "main", frames: { [home.path]: moved } },
        method: "canvas.set",
      },
    ]);
    // Nothing is saved later onto the canvas opened.
    await vi.advanceTimersByTimeAsync(1000);
    expect(fakeApi.calls.filter((c) => c.method === "canvas.set")).toHaveLength(
      1
    );
    expect(outOfStep()).toEqual([]);
  });
});

describe("goBack in the presentation (ADR 0012)", () => {
  beforeEach(() => {
    // The tab showed another page before the editor was opened in it.
    fakeBrowser.visit("/another-page");
    window.history.pushState(null, "", "/?mode=presentation&canvas=main");
    useEditor.getState().setWorkspace("presentation");
    goTo({ route: "/" }, { push: false });
  });

  /**
   * A browser that goes back and forward later, not as it is asked: calling the answer makes it
   * go, `steps` of the times asked, or all.
   */
  const slowBrowser = () => {
    const asked: (() => void)[] = [];
    for (const way of ["back", "forward"] as const) {
      const go = window.history[way];
      const spy = vi
        .spyOn(window.history, way)
        .mockImplementation(() => asked.push(go));
      onTestFinished(() => spy.mockRestore());
    }
    return (steps = asked.length) => {
      for (const go of asked.splice(0, steps)) {
        go();
      }
    };
  };

  it("stays on the first route shown", () => {
    expect(canGoBack()).toBe(false);
    goBack();
    expect(fakeBrowser.history().at).toBe(1);
  });

  it("knows its place as the browser's own back and forward walk the history", () => {
    goTo({ route: "/pricing" });
    goTo({ route: "/" });
    window.history.back();
    window.history.back();
    expect(canGoBack()).toBe(false);
    window.history.forward();
    expect(canGoBack()).toBe(true);
    goBack();
    expect(at().route).toBe("/");
    expect(canGoBack()).toBe(false);
  });

  it("stops at the first route shown, pressed again before the browser went back", () => {
    goTo({ route: "/pricing" });
    const browserGoes = slowBrowser();
    goBack();
    goBack();
    browserGoes();
    expect(fakeBrowser.history().at).toBe(1);
  });

  it("stops at the first route shown when a Forward asked before is made in between", () => {
    goTo({ route: "/pricing" });
    goTo({ route: "/" });
    window.history.back();
    const browserGoes = slowBrowser();
    window.history.forward();
    goBack();
    // Forward is made: a step more to go back, of which one is asked already.
    browserGoes(1);
    goBack();
    goBack();
    browserGoes();
    expect(fakeBrowser.history().at).toBe(1);
  });

  it("goes back again a moment after a step the browser never made", () => {
    vi.useFakeTimers();
    goTo({ route: "/pricing" });
    // Chrome drops a step back asked in the same instant as a forward.
    const back = vi
      .spyOn(window.history, "back")
      .mockImplementationOnce(() => undefined);
    onTestFinished(() => back.mockRestore());
    goBack();
    goBack();
    expect(back).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1000);
    goBack();
    expect(at().route).toBe("/");
  });

  it("goes back again from a route followed after a step the browser made late", () => {
    goTo({ route: "/pricing" });
    const browserGoes = slowBrowser();
    goBack();
    browserGoes();
    goTo({ route: "/pricing" });
    goBack();
    browserGoes();
    expect(at().route).toBe("/");
  });

  it("knows how far back it can go in an editor loaded again", async () => {
    goTo({ route: "/pricing" });
    vi.resetModules();
    const loaded = await import("./location.ts");
    onTestFinished(loaded.followHistory());
    expect(loaded.canGoBack()).toBe(true);
  });

  it("starts over at a page worked in on the canvas, though it adds no entry", async () => {
    await goTo({ canvas: "main" });
    goTo({ route: "/pricing" });
    expect(canGoBack()).toBe(true);
    useEditor.getState().setWorkspace("design");
    select({ frame: draft.id, nodeId: "x" });
    expect(at().activePage).toBe(draft.id);
    useEditor.getState().setWorkspace("presentation");
    expect(canGoBack()).toBe(false);
  });

  it("still goes back once closed and played again on the same route", () => {
    goTo({ route: "/pricing" });
    useEditor.getState().setWorkspace("design");
    useEditor.getState().setWorkspace("presentation");
    goBack();
    expect(at().route).toBe("/");
  });
});

describe("a board view (ADR 0016)", () => {
  beforeEach(async () => {
    await goTo({ canvas: "main" });
  });

  afterEach(() => {
    leaveBoard("none");
  });

  it("is left by a navigation, in one entry of the history that back walks to it again", () => {
    const stop = followBoardHistory();
    openBoard({ item: "color", view: "system" });
    const entries = fakeBrowser.history().entries.length;
    goTo({ page: pricing.id });
    expect(useBoard.getState().open).toBeNull();
    expect(at()).toMatchObject({ activePage: pricing.id, route: "/pricing" });
    expect(readUrl().board).toBeNull();
    expect(fakeBrowser.history().entries).toHaveLength(entries + 1);
    window.history.back();
    expect(useBoard.getState().open).toEqual({ item: "color", view: "system" });
    stop();
  });

  it("is kept while the editor only follows the frame worked in or the page list", () => {
    openBoard({ item: "color", view: "system" });
    pagesChanged();
    expect(useBoard.getState().open).toEqual({ item: "color", view: "system" });
    expect(readUrl().board).toEqual({ item: "color", view: "system" });
  });

  it("is kept when a page comes, with what the page canvas was left with", async () => {
    await withNodes(pricing.id, draft.id);
    select({ frame: pricing.id, nodeId: "a" });
    openBoard({ item: "color", view: "system" });
    useProject.setState({
      pages: [...mainPages, page("faq.page.json", { route: "/faq" }), about],
    });
    const { frames } = useEditor.getState();
    pagesChanged();
    await reopened(frames);
    expect(useBoard.getState().open).toEqual({ item: "color", view: "system" });
    expect(readUrl().board).toEqual({ item: "color", view: "system" });
    leaveBoard("none");
    expect(useEditor.getState().selection).toEqual({
      frame: pricing.id,
      nodeId: "a",
    });
  });

  it("hands back no selection in a page that went while it was open", async () => {
    await withNodes(pricing.id, draft.id);
    select({ frame: draft.id, nodeId: "a" });
    openBoard({ item: "color", view: "system" });
    useProject.setState({
      pages: mainPages.filter((p) => p.id !== draft.id).concat(about),
    });
    const { frames } = useEditor.getState();
    pagesChanged();
    await reopened(frames);
    expect(useBoard.getState().open).toEqual({ item: "color", view: "system" });
    leaveBoard("none");
    expect(useEditor.getState().selection).toBeNull();
  });
});

describe("back and forward", () => {
  beforeEach(startOnMain);

  it("restore the page and the URL of each entry", () => {
    goTo({ route: "/pricing" });
    goTo({ page: draft.id });
    select({ frame: draft.id, nodeId: "a" });

    window.history.back();
    expect(at()).toMatchObject({
      activePage: pricing.id,
      route: "/pricing",
    });
    expect(useEditor.getState().selection).toBeNull();
    expect(outOfStep()).toEqual([]);

    window.history.back();
    expect(at()).toMatchObject({
      activePage: home.id,
      route: "/",
    });
    expect(outOfStep()).toEqual([]);

    window.history.forward();
    window.history.forward();
    expect(at()).toMatchObject({
      activePage: draft.id,
      route: null,
    });
    // Going back wrote no entry of its own.
    expect(fakeBrowser.history().entries).toHaveLength(3);
    expect(outOfStep()).toEqual([]);
  });

  it("open the canvas of an entry", async () => {
    goTo({ route: "/pricing" });
    goTo({ route: "/" });
    await goTo({ canvas: "other" });

    window.history.back();
    await opened("main");
    expect(at()).toEqual({
      activePage: pricing.id,
      canvas: "main",
      route: "/pricing",
    });
    expect(outOfStep()).toEqual([]);

    window.history.forward();
    await opened("other");
    expect(at()).toMatchObject({ activePage: about.id, canvas: "other" });
    expect(outOfStep()).toEqual([]);
  });

  it("open the designs directory's own canvas for an entry that names none", async () => {
    // The designs directory's own canvas is named "", which the URL leaves out.
    const root = page("index.page.json", { route: "/" }, "");
    const docs = page("docs.page.json", { route: "/docs" }, "");
    useProject.setState({
      canvases: [
        { home: "/", id: "", name: "App" },
        { home: "/about", id: "other", name: "Other" },
      ],
      pages: [root, docs, about],
    });
    await goTo({ canvas: "" });
    fakeBrowser.visit(`${window.location.pathname}${window.location.search}`);
    goTo({ route: "/docs" });
    // In the entry's place: the one before it is still the home of the canvas left.
    await goTo({ canvas: "other" });
    expect(fakeBrowser.history()).toMatchObject({ at: 1, entries: ["/", {}] });
    expect(at()).toMatchObject({ activePage: about.id, canvas: "other" });

    window.history.back();
    await opened("");
    expect(at()).toMatchObject({ activePage: root.id, canvas: "", route: "/" });
    expect(outOfStep()).toEqual([]);
  });

  it("keep the workspace", () => {
    goTo({ route: "/pricing" });
    useEditor.getState().setWorkspace("presentation");
    window.history.back();
    expect(readUrl().mode).toBe("presentation");
    expect(outOfStep()).toEqual([]);
  });
});

describe("followFrame", () => {
  beforeEach(startOnMain);

  it("goes to the URL of a page selected in, in place of the entry", () => {
    select({ frame: pricing.id, nodeId: "x" });
    expect(at()).toMatchObject({
      activePage: pricing.id,
      route: "/pricing",
    });
    expect(useEditor.getState().selection).toEqual({
      frame: pricing.id,
      nodeId: "x",
    });
    expect(fakeBrowser.history().entries).toHaveLength(1);
    expect(outOfStep()).toEqual([]);
  });

  it("goes to a page without a URL as itself", async () => {
    await withNodes(draft.id);
    selectPage(draft.id);
    expect(at()).toMatchObject({ activePage: draft.id, route: null });
    expect(selectedPageNow()).toBe(draft.id);
    expect(outOfStep()).toEqual([]);
  });

  it("goes to the page of a view selected in", () => {
    select({ frame: `${pricing.id}#w390`, nodeId: "x" });
    expect(at()).toMatchObject({ activePage: pricing.id, route: "/pricing" });
    expect(outOfStep()).toEqual([]);
  });

  it("stays at the URL a page was reached with, its route taking parameters", () => {
    const invoice = page("invoice.page.json", { route: "/invoices/:id" });
    useProject.setState({ pages: [...mainPages, invoice, about] });
    goTo({ route: "/invoices/42" });
    expect(at()).toMatchObject({ activePage: invoice.id });
    select({ frame: invoice.id, nodeId: "x" });
    expect(at()).toMatchObject({
      activePage: invoice.id,
      route: "/invoices/42",
    });
    expect(readUrl().route).toBe("/invoices/42");
    expect(outOfStep()).toEqual([]);
  });

  it("stays where it is for a node on the canvas", () => {
    goTo({ route: "/pricing" });
    select({ frame: "node:n1", nodeId: "n1" });
    expect(at()).toMatchObject({ activePage: pricing.id, route: "/pricing" });
    expect(outOfStep()).toEqual([]);
  });
});

describe("pagesChanged", () => {
  beforeEach(startOnMain);

  it("gives a canvas deleted while open way to the first one left", async () => {
    await goTo({ canvas: "other" });
    useProject.setState({
      canvases: [{ home: "/", id: "main", name: "Main" }],
      pages: mainPages,
    });
    pagesChanged();
    await opened("main");
    expect(at()).toMatchObject({ activePage: home.id, canvas: "main" });
    expect(outOfStep()).toEqual([]);
  });

  it("opens the canvas again where it is when a page comes or goes", async () => {
    goTo({ route: "/pricing" });
    const added = page("faq.page.json", { route: "/faq" });
    useProject.setState({ pages: [...mainPages, added, about] });
    fakeApi.calls.length = 0;
    const { frames } = useEditor.getState();
    pagesChanged();
    await reopened(frames);
    expect(fakeApi.calls.map((c) => c.method)).toContain("canvas.get");
    expect(useEditor.getState().frames[added.id]).toBeDefined();
    expect(at()).toMatchObject({
      activePage: pricing.id,
    });
    expect(outOfStep()).toEqual([]);
  });

  it("keeps what is selected when a page comes, where it was measured", async () => {
    await withNodes(pricing.id);
    select({ frame: pricing.id, nodeId: "a" });
    const rects = { [pricing.id]: { a: { height: 1, width: 1, x: 0, y: 0 } } };
    useEditor.setState({ rects });
    useProject.setState({
      pages: [...mainPages, page("faq.page.json", { route: "/faq" }), about],
    });
    const { frames } = useEditor.getState();
    pagesChanged();
    await reopened(frames);
    expect(useEditor.getState()).toMatchObject({
      rects,
      selection: { frame: pricing.id, nodeId: "a" },
    });
    expect(outOfStep()).toEqual([]);
  });

  it("lets go of what is selected in a page that went, its document still held", async () => {
    await withNodes(pricing.id, draft.id);
    select({ frame: draft.id, nodeId: "a" });
    useProject.setState({
      pages: mainPages.filter((p) => p.id !== draft.id).concat(about),
    });
    const { frames } = useEditor.getState();
    pagesChanged();
    await reopened(frames);
    expect(useEditor.getState().selection).toBeNull();
    expect(outOfStep()).toEqual([]);
  });

  it("leaves a canvas whose pages have views as it is", async () => {
    fakeApi.respond("canvas.get", () =>
      layoutOf({
        [home.path]: {
          height: 900,
          preset: "desktop",
          views: [{ height: 800, id: "w390", width: 390, x: 1500, y: 0 }],
          width: 1440,
          x: 0,
          y: 0,
        },
      })
    );
    await goTo({ canvas: "main" });
    fakeApi.calls.length = 0;
    pagesChanged();
    expect(fakeApi.calls).toEqual([]);
    expect(outOfStep()).toEqual([]);
  });

  it("goes with a page shown without a URL to the URL it is given", () => {
    goTo({ page: draft.id });
    useProject.setState({
      pages: [home, pricing, { ...draft, route: "/draft" }, about],
    });
    pagesChanged();
    expect(at()).toMatchObject({ activePage: draft.id, route: "/draft" });
    expect(fakeBrowser.history().entries).toHaveLength(2);
    expect(outOfStep()).toEqual([]);
  });

  it("gives a page shown that is gone way to where the canvas opens", async () => {
    goTo({ page: draft.id });
    useProject.setState({
      pages: [home, pricing, about],
    });
    const { frames } = useEditor.getState();
    pagesChanged();
    await reopened(frames);
    expect(at()).toMatchObject({ activePage: home.id, route: "/" });
    expect(outOfStep()).toEqual([]);
  });

  it("follows the page serving the URL in the list", () => {
    goTo({ route: "/pricing" });
    // Another page serves the URL now, the frames unchanged.
    useProject.setState({
      pages: [
        home,
        { ...pricing, route: "/prices" },
        { ...draft, route: "/pricing" },
        about,
      ],
    });
    pagesChanged();
    expect(at()).toMatchObject({ activePage: draft.id, route: "/pricing" });
    expect(outOfStep()).toEqual([]);
  });
});
