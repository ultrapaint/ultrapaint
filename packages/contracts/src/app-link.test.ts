import { describe, expect, it } from "vitest";
import { appLink, readAppLink } from "./app-link.ts";

describe("the app link", () => {
  it("leads to the project and the place in it the browser's editor is at", () => {
    const link = appLink({
      host: "devbox.local",
      machine: "devbox",
      project: "/work/my shop",
      search: "?canvas=redesign&route=/vibe&node=c_1",
    });
    expect(link.startsWith("ultrapaint://app/?")).toBe(true);
    expect(readAppLink(link)).toEqual({
      host: "devbox.local",
      machine: "devbox",
      place: "/?canvas=redesign&route=%2Fvibe&node=c_1",
      project: "/work/my shop",
    });
  });

  it("carries only a place: settings open in the browser do not open in the app", () => {
    const link = appLink({ project: "/work/shop", search: "?settings=agents" });
    expect(readAppLink(link)).toEqual({ place: "/", project: "/work/shop" });
  });

  it("reads a link copied in the app, which names no machine", () => {
    expect(
      readAppLink(
        "ultrapaint://app/?canvas=main&route=/&project=%2Fwork%2Fshop"
      )
    ).toEqual({ place: "/?canvas=main&route=%2F", project: "/work/shop" });
  });

  it("drops whatever else a link asks for", () => {
    expect(
      readAppLink(
        "ultrapaint://app/?project=/work/shop&command=rm&settings=git"
      )
    ).toEqual({ place: "/", project: "/work/shop" });
  });

  it.each(["-oProxyCommand=rm", "dev box", "dev\nbox"])(
    "names no machine where the link gives none a machine can have: %s",
    (name) => {
      const said = encodeURIComponent(name);
      expect(
        readAppLink(
          `ultrapaint://app/?project=/work/shop&host=${said}&machine=${said}`
        )
      ).toEqual({
        place: "/",
        project: "/work/shop",
      });
    }
  );

  it.each([
    "https://app/?project=/work/shop",
    "ultrapaint://evil/?project=/work/shop",
    "ultrapaint://app/tabs.html?project=/work/shop",
    "ultrapaint://app/?canvas=main",
    "ultrapaint://app/?project=work/shop",
    "ultrapaint://app/",
    "/work/shop",
  ])("is no app link: %s", (address) => {
    expect(readAppLink(address)).toBeUndefined();
  });
});
