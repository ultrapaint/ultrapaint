import { emptyDesignSystem } from "@ultrapaint/contracts/design-system";
import type { ScreenshotRequest } from "@ultrapaint/contracts/screenshots";
import { afterEach, describe, expect, it, vi } from "vitest";
import { servePictures } from "./picture-page.ts";

vi.mock("./canvas/picture-answer.ts", () => ({
  answerPicture: async (request: ScreenshotRequest) =>
    request.width > 0
      ? { dataUrl: `data:image/png;base64,${request.requestId}` }
      : { problem: "it draws nothing" },
}));
const { loadFonts } = vi.hoisted(() => ({ loadFonts: vi.fn() }));
vi.mock("./lib/fonts.ts", () => ({ loadFonts }));
vi.mock("./canvas/specimens.ts", () => ({
  provideCanvasDefaults: () => undefined,
}));

afterEach(() => {
  loadFonts.mockReset();
});

const asked = (requestId: string, width = 1440): ScreenshotRequest => ({
  canvas: "",
  height: 900,
  mode: "page",
  requestId,
  root: { children: [], id: "page", type: "page" },
  width,
});

/**
 * The server, as the picture page's socket reaches it: it serves the requests the test sends, and
 * keeps the answers. The design system is whatever `look.system` is when it is read.
 */
const aServer = () => {
  const look = {
    faceRules: undefined as unknown,
    faces: undefined as unknown,
    system: null as unknown,
  };
  const answers: unknown[] = [];
  let serve: (request: ScreenshotRequest) => void = () => undefined;
  let delivered: () => void = () => undefined;
  const connection = {
    follow: (_name: string, _input: unknown, handlers: unknown) => {
      serve = (handlers as { onItem: typeof serve }).onItem;
      return () => undefined;
    },
    request: (name: string, input: unknown) => {
      if (name === "designSystem.get") {
        return Promise.resolve({
          designSystem: look.system,
          faceRules: look.faceRules,
          faces: look.faces,
        });
      }
      if (name === "components.list") {
        return Promise.resolve({ components: [] });
      }
      answers.push(input);
      delivered();
      return Promise.resolve(undefined);
    },
  };
  /** Serves `requests`, and waits until each is answered. */
  const send = (...requests: ScreenshotRequest[]) =>
    new Promise<void>((done) => {
      const until = answers.length + requests.length;
      delivered = () => {
        if (answers.length === until) {
          done();
        }
      };
      for (const request of requests) {
        serve(request);
      }
    });
  return { answers, connection, look, send };
};

describe("the server's picture page", () => {
  it("answers each picture it is served, in order, with the picture or why there is none", async () => {
    const server = aServer();
    servePictures(server.connection as never, { setLook: () => undefined });
    await server.send(asked("a"), asked("b", 0));
    expect(server.answers).toEqual([
      { dataUrl: "data:image/png;base64,a", requestId: "a" },
      { problem: "it draws nothing", requestId: "b" },
    ]);
  });

  it("sets the design's look again only when it changed", async () => {
    const server = aServer();
    const setLook = vi.fn();
    servePictures(server.connection as never, { setLook });
    await server.send(asked("a"), asked("b"));
    expect(setLook).toHaveBeenCalledTimes(1);
    server.look.system = emptyDesignSystem();
    await server.send(asked("c"));
    expect(setLook).toHaveBeenCalledTimes(2);
  });

  it("loads the faces for each picture, as their sources are had then (ADR 0013)", async () => {
    const server = aServer();
    const setLook = vi.fn();
    const system = emptyDesignSystem();
    const missing = [
      {
        face: "Brand",
        font: "font-brand",
        reason: "missing-file",
        source: "fonts/Brand.woff2",
      },
    ];
    server.look.system = system;
    server.look.faces = missing;
    servePictures(server.connection as never, { setLook });
    await server.send(asked("a"));
    expect(loadFonts).toHaveBeenLastCalledWith(system, missing, undefined);
    // The file is added: the page kept open draws the next picture in it, its look the same.
    server.look.faces = undefined;
    const rules = [
      { face: "Brand", had: true, id: "a1", source: "src/fonts.css" },
    ];
    server.look.faceRules = rules;
    await server.send(asked("b"));
    expect(loadFonts).toHaveBeenLastCalledWith(system, undefined, rules);
    expect(setLook).toHaveBeenCalledTimes(1);
  });
});
