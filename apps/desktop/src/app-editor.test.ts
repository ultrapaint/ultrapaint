import { APP_ORIGIN } from "@ultrapaint/contracts/app-link";
import { describe, expect, it } from "vitest";
import {
  APP_EDITOR_URL,
  atPlace,
  nextPage,
  onOrigin,
  originOf,
  placeOf,
} from "./app-editor.ts";

describe("a view's origin", () => {
  it("is the app's own scheme and host, or a server's scheme, host and port", () => {
    expect(originOf("ultrapaint://app/tabs.html")).toBe(APP_ORIGIN);
    expect(originOf("http://127.0.0.1:45279/vibe?x=1")).toBe(
      "http://127.0.0.1:45279"
    );
    expect(originOf("about:blank")).toBeNull();
    expect(originOf("")).toBeNull();
  });

  it("lets a view show only the origin given it: no other port, host or scheme", () => {
    const server = "http://127.0.0.1:45279";
    expect(onOrigin("http://127.0.0.1:45279/canvas", server)).toBe(true);
    expect(onOrigin("http://127.0.0.1:6006/", server)).toBe(false);
    expect(onOrigin("http://localhost:45279/", server)).toBe(false);
    expect(onOrigin("ultrapaint://app/", server)).toBe(false);
    expect(onOrigin("ultrapaint://app/welcome.html", APP_ORIGIN)).toBe(true);
    expect(onOrigin("ultrapaint://evil/", APP_ORIGIN)).toBe(false);
    expect(onOrigin("https://example.com/", APP_ORIGIN)).toBe(false);
    // A view given none (the window's own page) shows nothing.
    expect(onOrigin("ultrapaint://app/", undefined)).toBe(false);
  });
});

describe("where in the editor a page is", () => {
  it("is taken from one server's address to another's, or to the app's own editor", () => {
    const place = placeOf(
      "http://127.0.0.1:45279/?canvas=redesign&route=/vibe#c_1"
    );
    expect(atPlace("http://127.0.0.1:5000/", place)).toBe(
      "http://127.0.0.1:5000/?canvas=redesign&route=/vibe#c_1"
    );
    expect(placeOf(atPlace(APP_EDITOR_URL, place))).toBe(place);
  });

  it("is nowhere for a page that is not the editor", () => {
    expect(placeOf("ultrapaint://app/welcome.html")).toBeNull();
    expect(placeOf("")).toBeNull();
    expect(atPlace(APP_EDITOR_URL, null)).toBe(APP_EDITOR_URL);
  });
});

describe("the page a project view shows", () => {
  const welcome = "ultrapaint://app/welcome.html";
  const own = { ownEditor: APP_EDITOR_URL, waiting: false, welcome };
  const server = "http://127.0.0.1:45279";

  it("shows an opening on the app's own editor, which waits to be told its server", () => {
    expect(nextPage({ _tag: "Opening" }, own)).toEqual({
      _tag: "Load",
      url: APP_EDITOR_URL,
      waits: true,
    });
  });

  it("keeps the page an opening already shows on, so its paint stays", () => {
    expect(nextPage({ _tag: "Opening" }, { ...own, waiting: true })).toEqual({
      _tag: "Stay",
    });
  });

  it("tells the waiting page its server rather than loading the editor again", () => {
    expect(
      nextPage(
        { _tag: "Editor", server, url: APP_EDITOR_URL },
        { ...own, waiting: true }
      )
    ).toEqual({ _tag: "Stay" });
  });

  it("loads the editor a server serves, which the waiting page is not", () => {
    expect(
      nextPage({ _tag: "Editor", url: `${server}/` }, { ...own, waiting: true })
    ).toEqual({ _tag: "Load", url: `${server}/`, waits: false });
  });

  it("loads the app's own editor on a view not waiting for it", () => {
    expect(
      nextPage({ _tag: "Editor", server, url: APP_EDITOR_URL }, own)
    ).toEqual({ _tag: "Load", url: APP_EDITOR_URL, waits: false });
  });

  it("shows an opening on the start page without an editor of the app's own", () => {
    expect(
      nextPage({ _tag: "Opening" }, { ...own, ownEditor: undefined })
    ).toEqual({ _tag: "Load", url: welcome, waits: false });
  });
});
