// @vitest-environment happy-dom
import {
  type DesignSystem,
  emptyDesignSystem,
  type FaceProblem,
  type FaceRule,
  type FontFamily,
} from "@ultrapaint/contracts/design-system";
import { ruleAddress } from "@ultrapaint/contracts/font-source";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from "vitest";
import { serverAddress } from "../platform.ts";
import { facesDeclared, loadFonts } from "./fonts.ts";

const WEIGHT_RE = /font-weight:\s*(\d+)/;
const FACE_RE = /font-family:\s*["']?([^"';]+)/;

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
          fetch: {
            interceptor: {
              beforeAsyncRequest: (context: {
                request: Request;
              }) => Promise<Response>;
            } | null;
          };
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

/** A font of the design system, and what the server says while its source is not had. */
const BRAND: FontFamily = {
  name: "font-brand",
  source: "src/fonts.css",
  value: "Brand, sans-serif",
};
const HOUSE: FontFamily = {
  name: "font-house",
  source: "src/fonts.css",
  value: "House, sans-serif",
};
const notHad = (
  { name, source = "", value }: FontFamily,
  reason: FaceProblem["reason"] = "missing-file"
): FaceProblem => ({
  face: value.split(",")[0] ?? "",
  font: name,
  reason,
  source,
});
const SHEET = serverAddress("/api/font?source=src%2Ffonts.css");
const rule = (face: string, file = `${face}.woff2`) =>
  `@font-face { font-family: ${face}; src: url("/api/font?source=src%2Ffonts.css&file=${file}"); }`;

describe("a face declared as its source is had (ADR 0013)", () => {
  it("is not declared while its source is not had, then once, and taken away with it", () => {
    const allo: FontFamily = {
      name: "font-allo",
      source: " fonts/Allo.woff2 ",
      value: "Allo, system-ui",
    };
    const missing = { ...notHad(allo), source: "fonts/Allo.woff2" };
    const system = withFonts([allo]);
    loadFonts(system, [missing]);
    expect(faceRules()).toEqual([]);
    loadFonts(system);
    const [declared] = document.head.querySelectorAll("style[data-face]");
    loadFonts(system, []);
    expect([...document.head.querySelectorAll("style[data-face]")]).toEqual([
      declared,
    ]);
    loadFonts(system, [missing]);
    expect(faceRules()).toEqual([]);
  });

  it("links a package's stylesheet once it is installed, the other fonts' left as they are", () => {
    const sans: FontFamily = {
      name: "font-sans",
      source: "@fontsource-variable/figtree",
      value: "'Figtree Variable', sans-serif",
    };
    const problem: FaceProblem = {
      face: "Figtree Variable",
      font: "font-sans",
      reason: "not-installed",
      source: "@fontsource-variable/figtree",
    };
    const links = () => [
      ...document.head.querySelectorAll("link[rel=stylesheet]"),
    ];
    const system = withFonts([BRAND, sans]);
    loadFonts(system, [problem]);
    const [brand] = links();
    expect(stylesheets()).toEqual([SHEET]);
    loadFonts(system);
    expect(links()[0]).toBe(brand);
    expect(stylesheets()).toEqual([
      SHEET,
      serverAddress("/api/font?source=%40fontsource-variable%2Ffigtree"),
    ]);
    loadFonts(system, [problem]);
    expect(links()).toEqual([brand]);
  });

  it("is declared for a source the server's problem is not about: a trial's", () => {
    loadFonts(withFonts([{ ...BRAND, source: "src/other.css" }]), [
      notHad(BRAND),
    ]);
    expect(stylesheets()).toEqual([
      serverAddress("/api/font?source=src%2Fother.css"),
    ]);
  });
});

describe("a stylesheet several faces come from (ADR 0013)", () => {
  /** What the server answers the stylesheet with, and every address the page asked it for. */
  let css = "";
  let status = 200;
  let asked: string[] = [];

  beforeEach(() => {
    asked = [];
    status = 200;
    const settings = happyDomSettings();
    settings.disableCSSFileLoading = false;
    settings.fetch.interceptor = {
      beforeAsyncRequest: ({ request }) => {
        asked.push(request.url);
        return Promise.resolve(
          new Response(css, {
            headers: { "content-type": "text/css" },
            status,
          })
        );
      },
    };
  });

  afterEach(() => {
    const settings = happyDomSettings();
    settings.disableCSSFileLoading = true;
    settings.fetch.interceptor = null;
  });

  const rulesNow = () => {
    const link = document.head.querySelector<HTMLLinkElement>("link");
    return [...(link?.sheet?.cssRules ?? [])];
  };
  const facesNow = () =>
    rulesNow().map((r) => {
      const family: RegExpExecArray | null = FACE_RE.exec(r.cssText);
      return family?.[1];
    });

  it("has the face it gains declared anew from it, and the loaded one's rule left as it is", async () => {
    css = `${rule("Brand")}\n${rule("House")}`;
    const system = withFonts([BRAND, HOUSE]);
    loadFonts(system, [notHad(HOUSE)]);
    await facesDeclared();
    const [brand, house] = rulesNow();
    expect(facesNow()).toEqual(["Brand", "House"]);
    expect(asked).toHaveLength(1);

    // House's file is added.
    loadFonts(system);
    await facesDeclared();
    expect(facesNow()).toEqual(["Brand", "House"]);
    expect(rulesNow()[0]).toBe(brand);
    expect(rulesNow()[1]).not.toBe(house);
    expect(document.head.querySelectorAll("link")).toHaveLength(1);
    expect(asked).toHaveLength(2);

    // Sent again with nothing changed, nothing is asked for.
    loadFonts(system);
    await facesDeclared();
    expect(asked).toHaveLength(2);

    // House's file is removed: it draws in the fallback, as the page opened again would.
    loadFonts(system, [notHad(HOUSE)]);
    await facesDeclared();
    expect(facesNow()).toEqual(["Brand"]);
    expect(rulesNow()[0]).toBe(brand);
    expect(asked).toHaveLength(2);
  });

  it("has a face written into it later declared, with no page reload", async () => {
    css = rule("Brand");
    const system = withFonts([BRAND, HOUSE]);
    loadFonts(system, [notHad(HOUSE, "not-in-source")]);
    await facesDeclared();
    expect(facesNow()).toEqual(["Brand"]);
    css = `${rule("Brand")}\n${rule("House")}`;
    loadFonts(system);
    await facesDeclared();
    expect(facesNow()).toEqual(["Brand", "House"]);
  });

  it("has a face the design system names only now left as it is, or declared when it is new", async () => {
    css = `${rule("Brand")}\n${rule("House")}`;
    loadFonts(withFonts([BRAND]));
    await facesDeclared();
    const [, house] = rulesNow();
    const system = withFonts([BRAND, HOUSE]);
    loadFonts(system);
    await facesDeclared();
    expect(rulesNow()[1]).toBe(house);
    expect(asked).toHaveLength(1);

    // Written into the stylesheet, then named: never said to be missing.
    css += `\n${rule("Lodge")}`;
    const lodge = { ...HOUSE, name: "font-lodge", value: "Lodge, serif" };
    loadFonts(withFonts([BRAND, HOUSE, lodge]));
    await facesDeclared();
    expect(facesNow()).toEqual(["Brand", "House", "Lodge"]);
    expect(rulesNow()[1]).toBe(house);
    expect(asked).toHaveLength(2);
  });

  it("does not declare a face lost again while the stylesheet was read", async () => {
    css = rule("Brand");
    const system = withFonts([BRAND, HOUSE]);
    loadFonts(system, [notHad(HOUSE)]);
    await facesDeclared();
    css = `${rule("Brand")}\n${rule("House")}`;
    loadFonts(system);
    loadFonts(system, [notHad(HOUSE)]);
    await facesDeclared();
    expect(facesNow()).toEqual(["Brand"]);
  });

  it("is read again the next time when it could not be read", async () => {
    css = rule("Brand");
    const system = withFonts([BRAND, HOUSE]);
    loadFonts(system, [notHad(HOUSE)]);
    await facesDeclared();
    css = `${rule("Brand")}\n${rule("House")}`;
    status = 500;
    loadFonts(system);
    await facesDeclared();
    expect(facesNow()).toEqual(["Brand"]);
    status = 200;
    loadFonts(system);
    await facesDeclared();
    expect(facesNow()).toEqual(["Brand", "House"]);
  });

  /** Brand's rule for a weight, as the server answers it, and what it says of the rule. */
  const weight = (value: number) =>
    `@font-face { font-family: Brand; font-weight: ${value}; src: url("${ruleAddress(`Brand-${value}.woff2`, `w${value}`)}"); }`;
  const told = (value: number, had = true): FaceRule => ({
    face: "Brand",
    had,
    id: `w${value}`,
    source: "src/fonts.css",
  });
  const weightsNow = () =>
    rulesNow().map((r) => {
      const found: RegExpExecArray | null = WEIGHT_RE.exec(r.cssText);
      return found?.[1];
    });

  it("has the weight whose file is added declared alone, the loaded one's rule left as it is", async () => {
    css = `${weight(400)}\n${weight(700)}`;
    const system = withFonts([BRAND]);
    loadFonts(system, undefined, [told(400), told(700, false)]);
    await facesDeclared();
    // The rule without its file is out of the page, where it would fail for good.
    expect(weightsNow()).toEqual(["400"]);
    const [regular] = rulesNow();
    expect(asked).toEqual([SHEET]);

    loadFonts(system, undefined, [told(400), told(700)]);
    await facesDeclared();
    expect(weightsNow()).toEqual(["400", "700"]);
    expect(rulesNow()[0]).toBe(regular);
    expect(asked).toEqual([SHEET, SHEET]);

    // Sent again with nothing changed, nothing is asked for.
    const rules = rulesNow();
    loadFonts(system, undefined, [told(400), told(700)]);
    await facesDeclared();
    expect(rulesNow()).toEqual(rules);
    expect(asked).toEqual([SHEET, SHEET]);
  });

  it("has the weight whose file is removed taken out, and nothing asked for", async () => {
    css = `${weight(400)}\n${weight(700)}`;
    const system = withFonts([BRAND]);
    loadFonts(system, undefined, [told(400), told(700)]);
    await facesDeclared();
    const [regular] = rulesNow();
    loadFonts(system, undefined, [told(400), told(700, false)]);
    await facesDeclared();
    expect(rulesNow()).toHaveLength(1);
    expect(rulesNow()[0]).toBe(regular);
    expect(asked).toEqual([SHEET]);
  });

  it("declares a weight whose rule was removed without its file, and written again with it", async () => {
    css = `${weight(400)}\n${weight(700)}`;
    const system = withFonts([BRAND]);
    loadFonts(system, undefined, [told(400), told(700, false)]);
    await facesDeclared();
    loadFonts(system, undefined, [told(400)]);
    loadFonts(system, undefined, [told(400), told(700)]);
    await facesDeclared();
    expect(weightsNow()).toEqual(["400", "700"]);
    expect(asked).toEqual([SHEET, SHEET]);
  });

  it("leaves a weight had by the time the stylesheet is read as the stylesheet declares it", async () => {
    css = `${weight(400)}\n${weight(700)}`;
    const system = withFonts([BRAND]);
    loadFonts(system, undefined, [told(400), told(700, false)]);
    loadFonts(system, undefined, [told(400), told(700)]);
    await facesDeclared();
    expect(weightsNow()).toEqual(["400", "700"]);
    expect(asked).toEqual([SHEET]);
  });

  it("has a weight written into it declared, the ones the page has left as they are", async () => {
    css = weight(400);
    const system = withFonts([BRAND]);
    loadFonts(system, undefined, [told(400)]);
    await facesDeclared();
    const [regular] = rulesNow();
    css = `${weight(400)}\n${weight(700)}`;
    loadFonts(system, undefined, [told(400), told(700)]);
    await facesDeclared();
    expect(weightsNow()).toEqual(["400", "700"]);
    expect(rulesNow()[0]).toBe(regular);

    // Told in another order, they are the same rules.
    const [, bold] = rulesNow();
    loadFonts(system, undefined, [told(700), told(400)]);
    await facesDeclared();
    expect(rulesNow()[1]).toBe(bold);
    expect(asked).toHaveLength(2);
  });

  it("has the weight written since for a face the design system names only now", async () => {
    css = `${rule("House")}\n${weight(400)}`;
    loadFonts(withFonts([HOUSE]));
    await facesDeclared();
    const [, regular] = rulesNow();
    css += `\n${weight(700)}`;
    loadFonts(withFonts([HOUSE, BRAND]), undefined, [told(400), told(700)]);
    await facesDeclared();
    expect(weightsNow()).toEqual([undefined, "400", "700"]);
    expect(rulesNow()[1]).toBe(regular);
  });

  it("does not declare a weight lost again while it was read", async () => {
    css = weight(400);
    const system = withFonts([BRAND]);
    loadFonts(system, undefined, [told(400), told(700, false)]);
    await facesDeclared();
    css = `${weight(400)}\n${weight(700)}`;
    loadFonts(system, undefined, [told(400), told(700)]);
    loadFonts(system, undefined, [told(400), told(700, false)]);
    await facesDeclared();
    expect(weightsNow()).toEqual(["400"]);
  });

  it("reads a weight again the next time when it could not be read", async () => {
    css = weight(400);
    const system = withFonts([BRAND]);
    loadFonts(system, undefined, [told(400), told(700, false)]);
    await facesDeclared();
    css = `${weight(400)}\n${weight(700)}`;
    status = 500;
    loadFonts(system, undefined, [told(400), told(700)]);
    await facesDeclared();
    expect(weightsNow()).toEqual(["400"]);
    status = 200;
    loadFonts(system, undefined, [told(400), told(700)]);
    await facesDeclared();
    expect(weightsNow()).toEqual(["400", "700"]);
  });

  it("keeps the weights of a face whose rules the server has not told yet", async () => {
    css = `${weight(400)}\n${weight(700)}`;
    const system = withFonts([BRAND]);
    loadFonts(system, undefined, [told(400), told(700)]);
    await facesDeclared();
    const rules = rulesNow();
    loadFonts(system);
    await facesDeclared();
    expect(rulesNow()).toEqual(rules);
    expect(asked).toHaveLength(1);
  });

  it("is waited for by a picture until its rules are the page's", async () => {
    css = rule("Brand");
    loadFonts(withFonts([BRAND]));
    expect(rulesNow()).toEqual([]);
    await facesDeclared();
    expect(facesNow()).toEqual(["Brand"]);
  });

  it("no longer holds a picture once it is taken away", async () => {
    happyDomSettings().fetch.interceptor = {
      beforeAsyncRequest: () => new Promise<Response>(() => undefined),
    };
    const system = withFonts([BRAND]);
    loadFonts(system);
    loadFonts(system, [notHad(BRAND)]);
    await facesDeclared();
    expect(stylesheets()).toEqual([]);
  });
});
