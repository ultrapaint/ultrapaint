import { describe, expect, it } from "vitest";
import {
  FONT_ROUTE,
  faceOf,
  facesDeclaredIn,
  fontAddress,
  fontFileType,
  fontSourceOf,
  googleFamiliesOf,
  isFaceFileSource,
  needsSource,
  ruleAddress,
  ruleIdOf,
} from "./font-source.ts";

const CSS_MARK_RE = /['"()\s]/;

describe("a font's source, told apart (ADR 0013)", () => {
  it("is a Google Fonts stylesheet, linked as it is", () => {
    const url =
      "https://fonts.googleapis.com/css2?family=Inter:wght@400;700&display=swap";
    expect(fontSourceOf(url)).toEqual({ kind: "google", url });
    expect(
      fontSourceOf("https://fonts.googleapis.com/css?family=Lato")
    ).toEqual({
      kind: "google",
      url: "https://fonts.googleapis.com/css?family=Lato",
    });
  });

  it("is a package installed in the project, its main stylesheet or another it names", () => {
    expect(fontSourceOf("@fontsource-variable/figtree")).toEqual({
      kind: "package",
      name: "@fontsource-variable/figtree",
      stylesheet: "",
    });
    expect(fontSourceOf("@fontsource/inter/400.css")).toEqual({
      kind: "package",
      name: "@fontsource/inter",
      stylesheet: "400.css",
    });
    expect(fontSourceOf("typeface-lato")).toEqual({
      kind: "package",
      name: "typeface-lato",
      stylesheet: "",
    });
  });

  it("is a file of the repository, a face or a stylesheet declaring faces, from its root", () => {
    expect(fontSourceOf("apps/web/src/fonts/Allo.woff2")).toEqual({
      kind: "file",
      path: "apps/web/src/fonts/Allo.woff2",
    });
    expect(fontSourceOf("src/fonts.css")).toEqual({
      kind: "file",
      path: "src/fonts.css",
    });
    expect(fontSourceOf("Brand-Bold.otf")).toEqual({
      kind: "file",
      path: "Brand-Bold.otf",
    });
  });

  it("is none of them when it names something the editor cannot load", () => {
    for (const source of [
      "",
      "system",
      "Google Fonts",
      "https://fonts.example.com/abc.css",
      "@fontsource/inter/files/inter-latin-400-normal.woff2",
      "src/fonts/brand.svg",
    ]) {
      expect(fontSourceOf(source), source).toBeNull();
    }
  });
});

describe("where the editor loads a source from", () => {
  it("is the server's route, with the source and the file inside it", () => {
    expect(fontAddress("@fontsource-variable/figtree")).toBe(
      `${FONT_ROUTE}?source=%40fontsource-variable%2Ffigtree`
    );
    expect(fontAddress("@fontsource/inter", "files/a b.woff2")).toBe(
      `${FONT_ROUTE}?source=%40fontsource%2Finter&file=files%2Fa%20b.woff2`
    );
  });
});

describe("the face a font's value names", () => {
  it("is its first family, unquoted", () => {
    expect(faceOf("'Figtree Variable', system-ui, sans-serif")).toBe(
      "Figtree Variable"
    );
    expect(faceOf('"Foo, Bar", serif')).toBe("Foo, Bar");
    expect(faceOf("  Inter Tight ,sans-serif")).toBe("Inter Tight");
    expect(faceOf("")).toBeNull();
  });

  it("needs a source unless every computer has it", () => {
    expect(needsSource("'Figtree Variable', system-ui, sans-serif")).toBe(true);
    expect(needsSource("Inter, sans-serif")).toBe(true);
    for (const value of [
      "ui-sans-serif, system-ui, sans-serif",
      "ui-monospace, SFMono-Regular, Menlo, monospace",
      "system-ui",
      "-apple-system, BlinkMacSystemFont, 'Segoe UI'",
      "Georgia, serif",
      "'Times New Roman', Times, serif",
      "Menlo, Consolas, monospace",
      "'SF Mono', monospace",
      "Arial",
      "sans-serif",
    ]) {
      expect(needsSource(value), value).toBe(false);
    }
  });
});

describe("what a source has", () => {
  it("serves a face's file or a stylesheet, and nothing else", () => {
    expect(fontFileType("files/a.WOFF2")).toBe("font/woff2");
    expect(fontFileType("index.css")).toBe("text/css; charset=utf-8");
    expect(fontFileType("package.json")).toBeUndefined();
    expect(fontFileType("LICENSE")).toBeUndefined();
    expect(isFaceFileSource({ kind: "file", path: "fonts/Brand.ttf" })).toBe(
      true
    );
    expect(isFaceFileSource({ kind: "file", path: "src/fonts.css" })).toBe(
      false
    );
  });

  it("declares the faces of its @font-face rules, its comments left out", () => {
    const css = `
      /* @font-face { font-family: Commented; } */
      @font-face { font-family: 'Figtree Variable'; src: url(a.woff2); }
      @font-face { font-family: Brand, serif; src: url(b.woff2); }
      body { font-family: Ignored; }`;
    expect([...facesDeclaredIn(css)]).toEqual(["figtree variable", "brand"]);
  });

  it("is asked for at an address nothing in it ends a url() of", () => {
    const address = fontAddress("app/(site)/it's here/fonts.css", "a(1).woff2");
    expect(address).not.toMatch(CSS_MARK_RE);
    expect(decodeURIComponent(address)).toBe(
      `${FONT_ROUTE}?source=app/(site)/it's here/fonts.css&file=a(1).woff2`
    );
  });

  it("finds a rule's id in its file's address, whatever the folder is called", () => {
    const ruleOf = (path: string) =>
      `@font-face { font-family: Brand; src: url("${ruleAddress(path, "a1b2")}") format("woff2"); }`;
    expect(ruleIdOf(ruleOf("fonts/Brand.woff2"))).toBe("a1b2");
    expect(ruleIdOf(ruleOf("app/(site)/it's here/Brand.woff2"))).toBe("a1b2");
    expect(
      ruleIdOf(
        '@font-face { src: url("https://example.com/a.woff2#rule-a1"); }'
      )
    ).toBeNull();
  });

  it("loads the families a Google Fonts address names", () => {
    expect(
      googleFamiliesOf(
        "https://fonts.googleapis.com/css2?family=Inter+Tight:wght@400&family=Lora&display=swap"
      )
    ).toEqual(["inter tight", "lora"]);
    expect(
      googleFamiliesOf(
        "https://fonts.googleapis.com/css?family=Lato|Roboto:400"
      )
    ).toEqual(["lato", "roboto"]);
    expect(googleFamiliesOf("not an address")).toEqual([]);
  });
});
