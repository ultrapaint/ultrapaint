// @vitest-environment happy-dom
import {
  type DesignSystem,
  emptyDesignSystem,
  type FontFamily,
} from "@ultrapaint/contracts/design-system";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { serverAddress } from "../platform.ts";
import { loadFonts } from "./fonts.ts";

const withFonts = (fonts: FontFamily[]): DesignSystem => {
  const empty = emptyDesignSystem();
  return { ...empty, typography: { ...empty.typography, fonts } };
};

const stylesheets = () =>
  [...document.head.querySelectorAll("link[rel=stylesheet]")].map(
    (link) => (link as HTMLLinkElement).href
  );

const faceRules = () =>
  [...document.head.querySelectorAll("style[data-face]")].map(
    (style) => style.textContent ?? ""
  );

/** happy-dom's own settings, which the test changes and puts back. */
const happyDomSettings = () =>
  (
    window as unknown as {
      happyDOM: {
        settings: {
          disableCSSFileLoading: boolean;
          handleDisabledFileLoadingAsSuccess: boolean;
        };
      };
    }
  ).happyDOM.settings;

const before = { ...happyDomSettings() };

beforeAll(() => {
  // The stylesheets are the server's to answer: the test reads what the page links, no more.
  const settings = happyDomSettings();
  settings.disableCSSFileLoading = true;
  settings.handleDisabledFileLoadingAsSuccess = true;
});

afterAll(() => {
  const settings = happyDomSettings();
  settings.disableCSSFileLoading = before.disableCSSFileLoading;
  settings.handleDisabledFileLoadingAsSuccess =
    before.handleDisabledFileLoadingAsSuccess;
});

afterEach(() => {
  for (const node of document.head.querySelectorAll(
    "link[rel=stylesheet], style[data-face]"
  )) {
    node.remove();
  }
});

describe("the faces a design system names, loaded into the editor's page (ADR 0013)", () => {
  it("links a Google Fonts stylesheet as it is, and a package's from the server", () => {
    loadFonts(
      withFonts([
        {
          name: "font-display",
          source: "https://fonts.googleapis.com/css2?family=Fraunces",
          value: "Fraunces, serif",
        },
        {
          name: "font-sans",
          source: "@fontsource-variable/figtree",
          value: "'Figtree Variable', sans-serif",
        },
        {
          name: "font-brand",
          source: "src/fonts.css",
          value: "Brand, sans-serif",
        },
      ])
    );
    expect(stylesheets()).toEqual([
      "https://fonts.googleapis.com/css2?family=Fraunces",
      serverAddress("/api/font?source=%40fontsource-variable%2Ffigtree"),
      serverAddress("/api/font?source=src%2Ffonts.css"),
    ]);
  });

  it("declares a face's file of the repository under the family the font names", () => {
    loadFonts(
      withFonts([
        {
          name: "font-allo",
          source: "fonts/Allo.woff2",
          value: '"Allo", system-ui',
        },
      ])
    );
    const [rule] = faceRules();
    expect(rule).toContain('font-family:"Allo"');
    expect(rule).toContain(
      `src:url("${serverAddress("/api/font?source=fonts%2FAllo.woff2")}")`
    );
  });

  it("loads each once, and nothing for a system face or a source of no kind it loads", () => {
    const system = withFonts([
      {
        name: "font-sans",
        source: "@fontsource/inter-once",
        value: "Inter, sans-serif",
      },
      { name: "font-mono", value: "ui-monospace, monospace" },
      { name: "font-odd", source: "Adobe Fonts", value: "Odd" },
    ]);
    loadFonts(system);
    loadFonts(system);
    expect(stylesheets()).toEqual([
      serverAddress("/api/font?source=%40fontsource%2Finter-once"),
    ]);
    expect(faceRules()).toEqual([]);
  });
});
