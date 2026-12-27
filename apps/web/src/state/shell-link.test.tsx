// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import type { DocumentState } from "@ultrapaint/contracts/document";
import type { Page } from "@ultrapaint/contracts/pages";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useOpenNodeLink } from "../lib/open-node-link.ts";
import { type Platform, setPlatform } from "../platform.ts";
import { fakeApi } from "../testing/fake-api.ts";
import { until } from "../testing/until.ts";
import { useDocuments } from "./documents.ts";
import { useEditor } from "./editor.ts";
import { followHistory, goTo } from "./location.ts";
import { useProject } from "./project.ts";
import { useLinkedPlace } from "./shell-link.ts";

vi.mock(
  "./connection.ts",
  async () => (await import("../testing/fake-api.ts")).connectionModule
);

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const page = (id: string, canvas: string, route: string): Page => ({
  canvas,
  file: `designs/${id}`,
  id,
  name: id,
  path: id,
  route,
});
const pages = [
  page("home.page.json", "main", "/"),
  page("pricing.page.json", "main", "/pricing"),
  page("about.page.json", "other", "/about"),
];

/** A page's document, which holds the text `hero`. */
const docOf = (doc: string): DocumentState => ({
  doc,
  hash: `${doc}@0`,
  root: {
    children: [{ id: "hero", role: "paragraph", text: "a", type: "text" }],
    id: `${doc}-root`,
    type: "page",
  },
});

const initialEditor = useEditor.getState();
const initialProject = useProject.getState();
let mounted: Root | null = null;
let stopFollowing: () => void = () => undefined;

const Editor = () => {
  useOpenNodeLink();
  useLinkedPlace();
  return null;
};

/** The app's editor, open on the canvas main; `link` gives it an app link's place, as the app does. */
const editor = async () => {
  let place: string | null = null;
  let taken = 0;
  const listeners = new Set<() => void>();
  const tell = (next: string | null) => {
    place = next;
    for (const listener of listeners) {
      listener();
    }
  };
  setPlatform({
    link: {
      place: {
        current: () => place,
        subscribe: (listener: () => void) => {
          listeners.add(listener);
          return () => listeners.delete(listener);
        },
      },
      remote: { current: () => null, subscribe: () => () => undefined },
      taken: () => {
        taken += 1;
        tell(null);
        return Promise.resolve();
      },
    },
    serverUrl: "",
  } as unknown as Platform);
  await act(async () => {
    mounted?.render(<Editor />);
    await goTo({ canvas: "main" });
    await until(useDocuments, (s) => s.loaded);
  });
  return {
    link: (next: string) => act(() => tell(next)),
    taken: () => taken,
  };
};

const at = () => {
  const { canvas, route } = useEditor.getState();
  return { canvas, route };
};

beforeEach(() => {
  fakeApi.reset();
  fakeApi.respond("canvas.get", () => ({ frames: {}, version: 1 }));
  fakeApi.respond("documents.list", ({ canvas }) =>
    pages.filter((p) => p.canvas === canvas).map((p) => docOf(p.id))
  );
  useProject.setState(
    {
      ...initialProject,
      canvases: [
        { home: "/", id: "main", name: "Main" },
        { home: "/about", id: "other", name: "Other" },
      ],
      pages,
    },
    true
  );
  useEditor.setState(initialEditor, true);
  useDocuments.setState({ canvas: null, docs: {}, loaded: false });
  localStorage.clear();
  window.history.replaceState(null, "", "/");
  stopFollowing = followHistory();
  document.body.innerHTML = '<div id="root"></div>';
  mounted = createRoot(document.getElementById("root") as HTMLElement);
});

afterEach(() => {
  act(() => mounted?.unmount());
  mounted = null;
  stopFollowing();
  setPlatform(null);
  localStorage.clear();
  useEditor.setState(initialEditor, true);
  useProject.setState(initialProject, true);
  document.body.innerHTML = "";
});

describe("an app link to a project open already (ADR 0005)", () => {
  it("takes its editor to the link's page, once", async () => {
    const { link, taken } = await editor();
    await link("/?canvas=main&route=%2Fpricing");
    expect(at()).toEqual({ canvas: "main", route: "/pricing" });
    expect(taken()).toBe(1);
  });

  it("selects the node the link names, on the canvas open", async () => {
    const { link } = await editor();
    await link("/?canvas=main&route=%2Fpricing&node=hero");
    await act(() => until(useEditor, (s) => s.selection !== null));
    expect(useEditor.getState().selection).toEqual({
      frame: "pricing.page.json",
      nodeId: "hero",
    });
  });

  it("selects the node the link names on another canvas, once that one is open", async () => {
    const { link } = await editor();
    await link("/?canvas=other&route=%2Fabout&node=hero");
    await act(() => until(useEditor, (s) => s.selection !== null));
    expect(at()).toEqual({ canvas: "other", route: "/about" });
    expect(useEditor.getState().selection).toEqual({
      frame: "about.page.json",
      nodeId: "hero",
    });
  });
});
