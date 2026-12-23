import "../testing/fake-browser.ts";
import { RequestError } from "@ultrapaint/client-runtime/connection";
import type { CanvasLayout, Page } from "@ultrapaint/contracts/pages";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeApi } from "../testing/fake-api.ts";
import { useEditor } from "./editor.ts";
import { applyLayout, layoutSaved } from "./page-layout.ts";
import { useProject } from "./project.ts";
import {
  createSavedAnimation,
  renameSavedAnimation,
} from "./saved-animations.ts";
import { followServer } from "./server-data.ts";

vi.mock(
  "./connection.ts",
  async () => (await import("../testing/fake-api.ts")).connectionModule
);

const home: Page = {
  canvas: "main",
  file: "designs/home.page.json",
  id: "home.page.json",
  name: "Home",
  path: "home.page.json",
  route: "/",
};

const empty: CanvasLayout = { frames: {}, version: 1 };

const initial = useEditor.getState();

/** The answers to the saves sent, in order, held until the test gives them. */
let answers: { reject: (e: unknown) => void; resolve: () => void }[] = [];
let stop: () => void = () => undefined;

const names = () =>
  (useEditor.getState().layout.animations ?? []).map((a) => a.name);

beforeEach(() => {
  answers = [];
  fakeApi.reset();
  fakeApi.respond("canvas.get", () => empty);
  fakeApi.respond("documents.list", () => []);
  fakeApi.respond(
    "canvas.setAnimations",
    () =>
      new Promise<void>((resolve, reject) => {
        answers.push({ reject, resolve });
      })
  );
  useProject.setState({
    canvases: [{ home: "/", id: "main", name: "Main" }],
    info: { configured: true, storage: { mode: "managed" } },
    pages: [home],
  });
  useEditor.setState(initial, true);
  useEditor.setState({ canvas: "main" });
  stop = followServer({ report: () => undefined });
  applyLayout("main", empty);
});

afterEach(async () => {
  stop();
  for (const answer of answers) {
    answer.resolve();
  }
  await layoutSaved();
  useEditor.setState(initial, true);
});

describe("saving a canvas's saved animations (ADR 0012)", () => {
  it("keeps the edits still on their way over a layout pushed meanwhile", () => {
    const first = createSavedAnimation(home);
    const second = createSavedAnimation(home);
    expect(names()).toEqual(["Home animation", "Home animation 2"]);
    // The first save's layout comes back while the second is on its way.
    const [one] = useEditor.getState().layout.animations ?? [];
    fakeApi.emit("canvas", {
      canvas: "main",
      layout: { ...empty, animations: one ? [one] : [] },
    });
    expect(names()).toEqual(["Home animation", "Home animation 2"]);

    renameSavedAnimation(first ?? "", "Checkout");
    const sent = fakeApi.calls
      .filter((c) => c.method === "canvas.setAnimations")
      .at(-1)?.input as { animations: { id: string }[] };
    expect(sent.animations.map((a) => a.id)).toEqual([first, second]);
  });

  it("takes back the canvas's animations as saved when a save fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    createSavedAnimation(home);
    expect(names()).toEqual(["Home animation"]);

    answers[0]?.reject(new RequestError("conflict", "The file changed"));
    await vi.waitFor(() => expect(names()).toEqual([]));
    vi.restoreAllMocks();
  });

  it("shows the canvas's animations as the server has them once a save is refused, a change not told yet among them", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    createSavedAnimation(home);
    const [mine] = useEditor.getState().layout.animations ?? [];
    fakeApi.respond("canvas.get", () => ({
      ...empty,
      animations: mine ? [{ ...mine, id: "theirs", name: "Theirs" }] : [],
    }));
    answers[0]?.reject(new RequestError("conflict", "The file changed"));
    await layoutSaved();
    expect(names()).toEqual(["Theirs"]);
    vi.restoreAllMocks();
  });
});
