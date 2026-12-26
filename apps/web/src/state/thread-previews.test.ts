import "../testing/fake-browser.ts";
import { emptyDesignSystem } from "@ultrapaint/contracts/design-system";
import type { DocumentState } from "@ultrapaint/contracts/document";
import type { Thread } from "@ultrapaint/contracts/threads";
import { canvasDocOf } from "@ultrapaint/design-document/tree";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeApi } from "../testing/fake-api.ts";
import { useDesignSystem } from "./design-system.ts";
import { useDocuments } from "./documents.ts";
import { useEditor } from "./editor.ts";
import { useProject } from "./project.ts";
import {
  drawnFromIn,
  refreshPreviews,
  useThreadPreviews,
} from "./thread-previews.ts";

vi.mock(
  "./connection.ts",
  async () => (await import("../testing/fake-api.ts")).connectionModule
);

/**
 * What the preview answers each drawing with, in order: a picture, none (it timed out), or a throw;
 * and the theme each was asked for in, undefined where none was named, and whether it was on paper.
 */
const shots = vi.hoisted(() => ({
  asked: 0,
  next: [] as (string | null | Error)[],
  onPaper: [] as (boolean | undefined)[],
  themes: [] as (string | undefined)[],
}));

vi.mock("../canvas/specimens.ts", async (original) => ({
  drawSpecimen: (
    _root: unknown,
    _ds: unknown,
    options: { onPaper?: boolean; theme?: string }
  ) => {
    shots.asked += 1;
    shots.onPaper.push(options.onPaper);
    shots.themes.push(options.theme);
    const shot = shots.next.shift() ?? null;
    return shot instanceof Error ? Promise.reject(shot) : Promise.resolve(shot);
  },
  hashOf: (await original<typeof import("../canvas/specimens.ts")>()).hashOf,
}));

/** A picture in `dark`: the theme, how it is drawn and the paper under it. */
const DARK_NAME = /^in-dark__home\.page\.json@0-page-dark-2-[\da-f]{8}$/;
const HOME = "home.page.json";
const FILE = `designs/${HOME}`;
const PICTURE = "data:image/png;base64,AAAA";

const home: DocumentState = {
  doc: HOME,
  hash: `${HOME}@0`,
  root: { children: [], id: "home", type: "page" } as DocumentState["root"],
};

/** A thread started on the home page. The pictures are kept by thread: each test has its own. */
const threadOn = (id: string): Thread => ({
  agentId: "claude",
  createdAt: 1,
  id,
  scope: { file: FILE, name: "Home" },
  status: "idle",
  title: id,
  updatedAt: 1,
});

beforeEach(() => {
  fakeApi.reset();
  fakeApi.respond("thumbnails.get", () => ({}));
  fakeApi.respond("thumbnails.put", () => undefined);
  shots.asked = 0;
  shots.onPaper = [];
  shots.next = [];
  shots.themes = [];
  // A picture that does not load is kept as it was drawn: no canvas to scale it on here.
  vi.stubGlobal(
    "Image",
    class {
      onerror: (() => void) | null = null;
      set src(_url: string) {
        this.onerror?.();
      }
    }
  );
  useProject.setState({
    pages: [{ canvas: "main", file: FILE, id: HOME, name: "Home", path: HOME }],
  });
  useDocuments.setState({ canvas: "main", docs: { [HOME]: home } });
  useThreadPreviews.setState({ pictures: {} });
  useDesignSystem.setState({ designSystem: null });
  useEditor.setState({
    canvas: null,
    frames: {},
    layout: { frames: {}, version: 1 },
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("a stored picture's name", () => {
  it("says the thread and all of what it was drawn from, a theme's own underscores with it", () => {
    expect(drawnFromIn("t-1__hash-page-dark__mode")).toEqual({
      from: "hash-page-dark__mode",
      threadId: "t-1",
    });
  });
});

describe("refreshPreviews", () => {
  it("draws a thread's picture once while its document stays the same", async () => {
    shots.next = [PICTURE];
    const thread = threadOn("drawn");
    await refreshPreviews([thread]);
    await refreshPreviews([thread]);
    expect(useThreadPreviews.getState().pictures).toEqual({ drawn: PICTURE });
    expect(shots.asked).toBe(1);
  });

  it("draws a picture again once the design system's default is a theme that is not light (ADR 0011)", async () => {
    shots.next = [PICTURE, PICTURE];
    const thread = threadOn("in-default");
    const refreshIn = (...themes: string[]) => {
      useDesignSystem.setState({
        designSystem: { ...emptyDesignSystem(), themes },
      });
      return refreshPreviews([thread]);
    };
    await refreshIn("light", "dark");
    await refreshIn("light");
    expect(shots.asked).toBe(1);
    await refreshIn("dark", "light");
    expect(shots.asked).toBe(2);
  });

  describe("where the design system's default is dark (ADR 0011)", () => {
    beforeEach(() => {
      shots.next = [PICTURE, PICTURE, PICTURE];
      useDesignSystem.setState({
        designSystem: { ...emptyDesignSystem(), themes: ["dark", "light"] },
      });
    });
    const setPageTo = (theme?: string) =>
      useEditor.setState({
        frames: {
          [HOME]: {
            height: 900,
            preset: "desktop",
            width: 1440,
            x: 0,
            y: 0,
            ...(theme !== undefined && { theme }),
          },
        },
      });

    it("draws a page set to a theme in that one, again once it is set to another", async () => {
      const thread = threadOn("set-to");
      setPageTo("light");
      await refreshPreviews([thread]);
      await refreshPreviews([thread]);
      setPageTo();
      await refreshPreviews([thread]);
      expect(shots.themes).toEqual(["light", undefined]);
    });

    it("draws a page that names none again once its canvas is set to another", async () => {
      const thread = threadOn("canvas-set-to");
      setPageTo();
      await refreshPreviews([thread]);
      useEditor.setState({
        layout: { defaults: { theme: "light" }, frames: {}, version: 1 },
      });
      await refreshPreviews([thread]);
      await refreshPreviews([thread]);
      expect(shots.asked).toBe(2);
    });
  });

  describe("what a thread's picture lies on (ADR 0011)", () => {
    /** The colours the square of each picture was laid in, in order. */
    let papers: string[];
    beforeEach(() => {
      papers = [];
      vi.stubGlobal(
        "Image",
        class {
          height = 900;
          onload: (() => void) | null = null;
          width = 1440;
          set src(_url: string) {
            this.onload?.();
          }
        }
      );
      vi.stubGlobal("document", {
        createElement: () => ({
          getContext: () => {
            const context = {
              drawImage: () => undefined,
              fillRect: () => papers.push(context.fillStyle),
              fillStyle: "#000000",
            };
            return context;
          },
          toDataURL: () => PICTURE,
        }),
      });
    });

    /** Draws the picture of a thread on the home page, or on its title, and says what it lies on. */
    const paperOf = async (
      id: string,
      themes: readonly string[],
      {
        background = "#101820",
        fill,
        nodeId,
      }: {
        readonly background?: string;
        readonly fill?: string;
        readonly nodeId?: string;
      } = {}
    ) => {
      shots.next = [PICTURE];
      useDesignSystem.setState({
        designSystem: {
          ...emptyDesignSystem(),
          colors: [
            {
              name: "Colours",
              tokens: [{ name: "color-background", value: background }],
            },
          ],
          themes: [...themes],
        },
      });
      const root = {
        ...home.root,
        ...(fill !== undefined && { fill }),
      } as DocumentState["root"];
      useDocuments.setState({
        canvas: "main",
        docs: { [HOME]: { ...home, root } },
      });
      const thread = threadOn(id);
      await refreshPreviews([
        nodeId === undefined
          ? thread
          : { ...thread, scope: { file: FILE, name: "Title", nodeId } },
      ]);
      return papers;
    };

    it("is the design's background in a dark theme, for a page with no fill", async () => {
      expect(await paperOf("dark-page", ["dark"])).toEqual(["#101820"]);
    });

    it("is so for an element in a dark theme, on a page with a fill too", async () => {
      expect(
        await paperOf("dark-title", ["dark"], { fill: "#222", nodeId: "title" })
      ).toEqual(["#101820"]);
    });

    /** Draws the picture of a thread on a title beside the pages, in a dark theme. */
    const drawBeside = async (id: string) => {
      shots.next = [PICTURE];
      useDesignSystem.setState({
        designSystem: { ...emptyDesignSystem(), themes: ["dark"] },
      });
      const doc = canvasDocOf("main");
      const title = { id: "title", text: "Title", type: "text" };
      useEditor.setState({ canvas: "main" });
      useDocuments.setState({
        canvas: "main",
        docs: {
          [doc]: {
            doc,
            hash: "canvas@0",
            root: {
              children: [title],
              id: "canvas",
              type: "page",
            } as DocumentState["root"],
          },
        },
      });
      await refreshPreviews([
        {
          ...threadOn(id),
          scope: { file: doc, name: "Title", nodeId: "title" },
        },
      ]);
    };

    it("is so for an element beside the pages", async () => {
      await drawBeside("beside");
      expect(papers).toEqual(["#09090b"]);
    });

    it("has a text that names no colour in the theme's, in an element beside the pages", async () => {
      await drawBeside("beside-ink");
      expect(shots.onPaper).toEqual([true]);
    });

    it("is drawn again when the design's background changes, only where it lies on it", async () => {
      const repapered = { background: "#0b1026" };
      await paperOf("repapered", ["dark"]);
      expect(await paperOf("repapered", ["dark"], repapered)).toEqual([
        "#101820",
        "#0b1026",
      ]);
      await paperOf("repapered-light", ["light"]);
      await paperOf("repapered-light", ["light"], repapered);
      expect(papers).toHaveLength(3);
    });

    it("is white in a light theme, for a page and for an element", async () => {
      await paperOf("light-page", ["light"]);
      await paperOf("light-title", ["light"], { nodeId: "title" });
      expect(papers).toEqual(["#ffffff", "#ffffff"]);
    });

    it("is white under a page with a fill, in a dark theme too", async () => {
      expect(
        await paperOf("filled-page", ["dark"], { fill: "#222222" })
      ).toEqual(["#ffffff"]);
    });
  });

  it("keeps a picture under the name earlier versions gave it only in `light` where that is the default, so their others are drawn again", async () => {
    const names: string[] = [];
    fakeApi.respond("thumbnails.put", ({ name }) => {
      names.push(name);
    });
    const namedIn = async (id: string, ...themes: string[]) => {
      shots.next = [PICTURE];
      useDesignSystem.setState({
        designSystem: { ...emptyDesignSystem(), themes },
      });
      await refreshPreviews([threadOn(id)]);
      return names.at(-1);
    };
    expect(await namedIn("in-light", "light", "dark")).toBe(
      `in-light__${HOME}@0-page`
    );
    expect(await namedIn("in-dark", "dark", "light")).toMatch(DARK_NAME);
    useEditor.setState({
      layout: { defaults: { theme: "light" }, frames: {}, version: 1 },
    });
    expect(await namedIn("light-of-dark", "dark", "light")).toBe(
      `light-of-dark__${HOME}@0-page-light-2`
    );
  });

  it("draws a picture that could not be drawn at the next refresh, not before", async () => {
    shots.next = [null, PICTURE];
    const thread = threadOn("timed-out");
    await refreshPreviews([thread]);
    expect(useThreadPreviews.getState().pictures).toEqual({});
    expect(shots.asked).toBe(1);
    await refreshPreviews([thread]);
    expect(useThreadPreviews.getState().pictures).toEqual({
      "timed-out": PICTURE,
    });
  });

  it("draws the other threads' when one's drawing throws, and that one's next time", async () => {
    shots.next = [new Error("no frame"), PICTURE, PICTURE];
    const threads = [threadOn("thrown"), threadOn("after")];
    await refreshPreviews(threads);
    expect(useThreadPreviews.getState().pictures).toEqual({ after: PICTURE });
    await refreshPreviews(threads);
    expect(useThreadPreviews.getState().pictures).toEqual({
      after: PICTURE,
      thrown: PICTURE,
    });
    expect(shots.asked).toBe(3);
  });
});
