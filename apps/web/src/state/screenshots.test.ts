import "../testing/fake-browser.ts";
import { RequestError } from "@ultrapaint/client-runtime/connection";
import {
  type DesignSystem,
  emptyDesignSystem,
} from "@ultrapaint/contracts/design-system";
import type { ScreenshotRequest } from "@ultrapaint/contracts/screenshots";
import { beforeEach, expect, it, vi } from "vitest";
import { fakeApi } from "../testing/fake-api.ts";
import { useComponents } from "./components.ts";
import { useDesignSystem } from "./design-system.ts";
import { bindScreenshots } from "./screenshots.ts";

vi.mock(
  "./connection.ts",
  async () => (await import("../testing/fake-api.ts")).connectionModule
);

/** What each picture was drawn in. */
const drawnIn: (DesignSystem | null)[] = [];
vi.mock("../canvas/picture-answer.ts", () => ({
  answerPicture: (_request: ScreenshotRequest, system: DesignSystem | null) => {
    drawnIn.push(system);
    return Promise.resolve({ dataUrl: "data:image/png;base64,AAAA" });
  },
}));

const darkFirst: DesignSystem = {
  ...emptyDesignSystem(),
  themes: ["dark", "light"],
};

const asked: ScreenshotRequest = {
  canvas: "",
  height: 900,
  mode: "page",
  requestId: "r1",
  root: { children: [], id: "root", type: "page" },
  width: 1440,
};

const delivered = () =>
  fakeApi.calls.filter((c) => c.method === "screenshots.deliver");

beforeEach(() => {
  fakeApi.reset();
  drawnIn.length = 0;
  useDesignSystem.setState({ designSystem: null, loaded: false });
  useComponents.setState({ status: "loading" });
  fakeApi.respond("designSystem.get", () => ({
    designSystem: darkFirst,
    document: null,
  }));
  fakeApi.respond("components.list", () => ({ components: [] }));
  fakeApi.respond("screenshots.deliver", () => undefined);
  bindScreenshots();
});

it("draws a picture asked for before the design system is read once it is read", async () => {
  fakeApi.emit("screenshot", asked);
  await fakeApi.requested("screenshots.deliver");
  expect(drawnIn).toEqual([darkFirst]);
});

it("reads nothing again for a picture once both are read", async () => {
  fakeApi.emit("screenshot", asked);
  await fakeApi.requested("screenshots.deliver");
  fakeApi.emit("screenshot", { ...asked, requestId: "r2" });
  await fakeApi.requested("screenshots.deliver", 2);
  expect(fakeApi.calls.map((c) => c.method)).toEqual([
    "designSystem.get",
    "components.list",
    "screenshots.deliver",
    "screenshots.deliver",
  ]);
});

it("says why it draws no picture when the design system cannot be read", async () => {
  fakeApi.respond("designSystem.get", () =>
    Promise.reject(new RequestError("internal", "unreadable"))
  );
  fakeApi.emit("screenshot", asked);
  await fakeApi.requested("screenshots.deliver");
  expect(drawnIn).toEqual([]);
  expect(delivered()).toEqual([
    {
      input: {
        problem:
          "the editor could not read the design system or its components",
        requestId: "r1",
      },
      method: "screenshots.deliver",
    },
  ]);
});
