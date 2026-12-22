/**
 * The typefaces a design system names, loaded into the editor's page (ADR 0013): frames draw in
 * its shadow roots, and a face loaded in the document draws there too. Each font's `source` says
 * where its face is had: a Google Fonts stylesheet is linked as it is; a package installed in the
 * project, or a stylesheet of the repository, is linked from the editor's server, which answers
 * with its `@font-face` rules; a face's file of the repository is declared under the family the
 * font names first. A face that cannot be loaded is the Design system page's to say.
 *
 * A face is declared while its source is had, as the server says (`FaceProblem`): a declaration
 * that failed fails for good, so one whose source is not had yet waits for it, and is declared
 * once it is. A face that loaded is left as it is, and never asked for again: when a stylesheet
 * several faces come from gains one, that one's rules alone are taken from it anew.
 */
import {
  type DesignSystem,
  type FaceProblem,
  facesNotHad,
} from "@ultrapaint/contracts/design-system";
import {
  faceOf,
  fontAddress,
  fontSourceOf,
  isFaceFileSource,
  rulesDeclaring,
} from "@ultrapaint/contracts/font-source";
import { serverAddress } from "../platform.ts";

/** How long a picture waits for the stylesheets being read, as it waits for a face's file. */
const DECLARED_WAIT_MS = 3000;

/** The page's element for what `key` names, if it has it: each is added once. */
const elementOf = (key: string): HTMLElement | undefined =>
  [...document.head.querySelectorAll<HTMLElement>("[data-font]")].find(
    (node) => node.dataset.font === key
  );

/** The stylesheets being read, each until its rules are the page's or it failed. */
const reading = new Map<HTMLElement, Promise<void>>();

/**
 * The faces looked for in each stylesheet linked, and whether it had them the last time. One
 * never looked for is not in it: the design system did not name it yet.
 */
const looked = new WeakMap<HTMLElement, Map<string, boolean>>();

/** Holds `read` as what the stylesheet's faces wait for, until it is done or another follows. */
const hold = (link: HTMLElement, read: Promise<void>) => {
  reading.set(link, read);
  read.finally(() => {
    if (reading.get(link) === read) {
      reading.delete(link);
    }
  });
};

/**
 * Settled once every stylesheet declared so far has its rules in the page, or failed, or took too
 * long. `document.fonts.load` does not wait for one: it finds no face, and a picture taken then
 * is drawn in the fallback.
 */
export const facesDeclared = async (): Promise<void> => {
  if (reading.size === 0) {
    return;
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    Promise.all(reading.values()),
    new Promise((resolve) => {
      timer = setTimeout(resolve, DECLARED_WAIT_MS);
    }),
  ]);
  clearTimeout(timer);
};

const linkStylesheet = (href: string): HTMLLinkElement => {
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = href;
  link.dataset.font = href;
  // The server's answer is read as the editor's own: its faces are drawn into pictures too.
  link.crossOrigin = "anonymous";
  hold(
    link,
    new Promise((resolve) => {
      link.addEventListener("load", () => resolve(), { once: true });
      link.addEventListener("error", () => resolve(), { once: true });
    })
  );
  document.head.append(link);
  return link;
};

/** Takes an element's faces out of the page: they draw in the fallback. */
const takeAway = (key: string) => {
  const element = elementOf(key);
  if (element) {
    reading.delete(element);
    element.remove();
  }
};

const declareFace = (key: string, face: string, src: string) => {
  const style = document.createElement("style");
  style.dataset.font = key;
  style.dataset.face = face;
  // One file for every weight and style: what it does not have is the browser's to draw from it.
  style.textContent = `@font-face{font-family:${JSON.stringify(face)};src:url(${JSON.stringify(src)});font-weight:1 1000}`;
  document.head.append(style);
};

const declares = (rule: CSSRule | undefined, face: string) =>
  rulesDeclaring(rule?.cssText ?? "", face).length > 0;

/** Takes a face's rules out of a stylesheet: the others are not touched. */
const takeRules = (sheet: CSSStyleSheet, face: string) => {
  for (let i = sheet.cssRules.length - 1; i >= 0; i -= 1) {
    if (declares(sheet.cssRules[i], face)) {
      sheet.deleteRule(i);
    }
  }
};

/** The stylesheet as the server has it now; null when it could not be read. */
const readAnew = async (href: string): Promise<string | null> => {
  try {
    const response = await fetch(href, { cache: "no-cache" });
    return response.ok ? await response.text() : null;
  } catch {
    // Said by the null: the faces are asked for again the next time they are loaded.
    return null;
  }
};

/**
 * Declares the faces a linked stylesheet `gained` anew from it as the server has it now, in place
 * of their rules in the one linked. The other rules are not touched, so their faces are not asked
 * for again, as they would be with the stylesheet linked again. Nor is a face it had all along,
 * which the design system only names now: `gained` says which it did not have before.
 */
const declareAnew = async (
  link: HTMLLinkElement,
  faces: Map<string, boolean>,
  gained: ReadonlyMap<string, "again" | "first">,
  before: Promise<void> | undefined
) => {
  await before;
  const lacked = [...gained].flatMap(([face, time]) =>
    time === "again" ||
    ![...(link.sheet?.cssRules ?? [])].some((rule) => declares(rule, face))
      ? [face]
      : []
  );
  if (lacked.length === 0) {
    return;
  }
  const css = await readAnew(link.href);
  const { sheet } = link;
  // One lost again while the stylesheet was read stays in the fallback.
  for (const face of lacked.filter((one) => faces.get(one))) {
    if (css === null) {
      faces.set(face, false);
      continue;
    }
    const rules = rulesDeclaring(css, face);
    if (sheet === null || rules.length === 0) {
      continue;
    }
    takeRules(sheet, face);
    for (const rule of rules) {
      sheet.insertRule(rule, sheet.cssRules.length);
    }
  }
};

/** A font's face, and why its source does not have it, null when it does. */
interface Wanted {
  readonly face: string;
  readonly reason: FaceProblem["reason"] | null;
}

/**
 * A stylesheet's faces: linked while it is had, those it gains declared from it anew, and those
 * it loses taken away.
 */
const loadStylesheet = (href: string, wanted: readonly Wanted[]) => {
  // One that is there and lacks the face is linked all the same: the font may name another of it.
  if (
    wanted.every(({ reason }) => reason !== null && reason !== "not-in-source")
  ) {
    takeAway(href);
    return;
  }
  const now = new Map(
    wanted.map(({ face, reason }) => [face, reason === null] as const)
  );
  const link = elementOf(href) as HTMLLinkElement | undefined;
  if (!link) {
    looked.set(linkStylesheet(href), now);
    return;
  }
  const faces = looked.get(link) ?? new Map<string, boolean>();
  looked.set(link, faces);
  const gained = new Map<string, "again" | "first">();
  for (const [face, had] of now) {
    const before = faces.get(face);
    faces.set(face, had);
    if (had && before !== true) {
      gained.set(face, before === false ? "again" : "first");
    } else if (!had && before !== false && link.sheet !== null) {
      takeRules(link.sheet, face);
    }
  }
  if (gained.size > 0) {
    hold(link, declareAnew(link, faces, gained, reading.get(link)));
  }
};

/** Loads the faces `ds` names, but those `faces` says are not had. */
export const loadFonts = (
  ds: DesignSystem | null,
  faces?: readonly FaceProblem[]
) => {
  const notHad = facesNotHad(faces);
  /** Why a font's source does not have its face; a source the server was not asked about has it. */
  const reasonOf = (face: string, source: string) =>
    notHad.find((p) => p.face === face && p.source === source)?.reason ?? null;
  const stylesheets = new Map<string, Wanted[]>();
  for (const { source: written, value } of ds?.typography.fonts ?? []) {
    const source = written?.trim() ?? "";
    const kind = fontSourceOf(source);
    if (kind === null) {
      continue;
    }
    if (kind.kind === "google") {
      if (!elementOf(kind.url)) {
        linkStylesheet(kind.url);
      }
      continue;
    }
    const face = faceOf(value) ?? "";
    const reason = reasonOf(face, source);
    const address = serverAddress(fontAddress(source));
    if (!isFaceFileSource(kind)) {
      stylesheets.set(address, [
        ...(stylesheets.get(address) ?? []),
        { face, reason },
      ]);
      continue;
    }
    const key = `${face}\n${address}`;
    if (reason !== null) {
      takeAway(key);
    } else if (face !== "" && !elementOf(key)) {
      declareFace(key, face, address);
    }
  }
  for (const [href, wanted] of stylesheets) {
    loadStylesheet(href, wanted);
  }
};
