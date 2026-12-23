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
 * once it is. What loaded is left as it is, and never asked for again: when a stylesheet several
 * faces come from gains one, that one's rules alone are taken from it anew, and when a face of a
 * stylesheet of the repository gains a weight, that weight's rule alone (`FaceRule`). A rule whose
 * file is not there is kept out of the page, so the face's other rules draw its text.
 */
import {
  type DesignSystem,
  type FaceProblem,
  type FaceRule,
  facesNotHad,
} from "@ultrapaint/contracts/design-system";
import {
  faceOf,
  fontAddress,
  fontSourceOf,
  isFaceFileSource,
  ruleIdOf,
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

/** The rules a stylesheet has for a face, by id, each with whether its file was had. */
type Rules = ReadonlyMap<string, boolean>;

/** A face looked for in a stylesheet: whether it was had the last time, and which of its rules. */
interface Looked {
  readonly had: boolean;
  readonly rules: Rules;
}

/**
 * The faces looked for in each stylesheet linked, as they were the last time. One never looked
 * for is not in it: the design system did not name it yet.
 */
const looked = new WeakMap<HTMLElement, Map<string, Looked>>();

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

/** Tells one `@font-face` rule of the page from another. */
type IsRule = (rule: CSSRule | undefined) => boolean;

const declares =
  (face: string): IsRule =>
  (rule) =>
    rulesDeclaring(rule?.cssText ?? "", face).length > 0;

const isOneOf =
  (ids: ReadonlySet<string>): IsRule =>
  (rule) =>
    ids.has(ruleIdOf(rule?.cssText ?? "") ?? "");

const hasRule = (link: HTMLLinkElement, isRule: IsRule) =>
  [...(link.sheet?.cssRules ?? [])].some(isRule);

/** Takes the rules `isOut` says out of a stylesheet, once it is read: the others are not touched. */
const takeRules = ({ sheet }: HTMLLinkElement, isOut: IsRule) => {
  for (let i = (sheet?.cssRules.length ?? 0) - 1; i >= 0; i -= 1) {
    if (isOut(sheet?.cssRules[i])) {
      sheet?.deleteRule(i);
    }
  }
};

/** The rules, of those told `now` and `before`, that are not had now. */
const rulesNotHad = (now: Rules, before: Rules = new Map()) =>
  new Set([...now.keys(), ...before.keys()].filter((id) => !now.get(id)));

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
      link.addEventListener(
        "load",
        () => {
          for (const { rules } of looked.get(link)?.values() ?? []) {
            takeRules(link, isOneOf(rulesNotHad(rules)));
          }
          resolve();
        },
        { once: true }
      );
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

/** What a stylesheet gained of a face: one of its rules, by id, or with null all of them. */
interface Gain {
  readonly face: string;
  readonly rule: string | null;
}

const isOf = ({ face, rule }: Gain): IsRule =>
  rule === null ? declares(face) : isOneOf(new Set([rule]));

/** Whether what was gained is still had, as last told. */
const isStillHad = (faces: Map<string, Looked>, { face, rule }: Gain) => {
  const now = faces.get(face);
  return now?.had === true && (rule === null || now.rules.get(rule) === true);
};

/** Has what could not be read taken as not had, so that it is gained the next time. */
const forget = (faces: Map<string, Looked>, { face, rule }: Gain) => {
  const now = faces.get(face);
  if (now) {
    faces.set(
      face,
      rule === null
        ? { ...now, had: false }
        : { ...now, rules: new Map(now.rules).set(rule, false) }
    );
  }
};

/**
 * Declares what a linked stylesheet `gained`, where the page does not have it, from the stylesheet
 * as the server has it now. The rules the page has are not touched, so their files are not asked
 * for again, as they would be with the stylesheet linked again.
 */
const declareAnew = async (
  link: HTMLLinkElement,
  faces: Map<string, Looked>,
  gained: readonly Gain[],
  before: Promise<void> | undefined
) => {
  await before;
  const lacked = gained.filter((gain) => !hasRule(link, isOf(gain)));
  if (lacked.length === 0) {
    return;
  }
  const css = await readAnew(link.href);
  const { sheet } = link;
  // What was lost again while the stylesheet was read stays out.
  for (const gain of lacked.filter((one) => isStillHad(faces, one))) {
    if (css === null) {
      forget(faces, gain);
      continue;
    }
    const rules = rulesDeclaring(css, gain.face).filter((rule) => {
      const id = ruleIdOf(rule);
      return gain.rule === null
        ? // A weight whose file is not there yet is declared once it is.
          id === null || faces.get(gain.face)?.rules.get(id) !== false
        : id === gain.rule;
    });
    for (const rule of rules) {
      sheet?.insertRule(rule, sheet.cssRules.length);
    }
  }
};

/** A font's face, why its source does not have it, null when it does, and its rules if told. */
interface Wanted {
  readonly face: string;
  readonly reason: FaceProblem["reason"] | null;
  readonly rules: Rules;
}

/**
 * Takes out of the stylesheet linked what it does not have of a face, now `looked` for again, and
 * answers what it gained of it. What was not had before failed for good, if the page has it.
 */
const lookAgain = (
  link: HTMLLinkElement,
  face: string,
  { had, rules }: Looked,
  before: Looked | undefined
): Gain[] => {
  if (!had || before?.had === false) {
    takeRules(link, declares(face));
    return had ? [{ face, rule: null }] : [];
  }
  if (rules.size === 0) {
    return before ? [] : [{ face, rule: null }];
  }
  takeRules(link, isOneOf(rulesNotHad(rules, before?.rules)));
  return [...rules].flatMap(([rule, isHad]) =>
    isHad && before?.rules.get(rule) !== true ? [{ face, rule }] : []
  );
};

/**
 * A stylesheet's faces: linked while it is had, those it gains declared from it anew, and those
 * it loses taken away; and so with the rules of a face it keeps.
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
    wanted.map(
      ({ face, reason, rules }) =>
        [face, { had: reason === null, rules }] as const
    )
  );
  const link = elementOf(href) as HTMLLinkElement | undefined;
  if (!link) {
    looked.set(linkStylesheet(href), now);
    return;
  }
  const faces = looked.get(link) ?? new Map<string, Looked>();
  looked.set(link, faces);
  const gained: Gain[] = [];
  for (const [face, { had, rules: told }] of now) {
    const before = faces.get(face);
    // A face the server has not been asked about yet says nothing of its rules.
    const rules = told.size === 0 ? (before?.rules ?? told) : told;
    faces.set(face, { had, rules });
    gained.push(...lookAgain(link, face, { had, rules }, before));
  }
  if (gained.length > 0) {
    hold(link, declareAnew(link, faces, gained, reading.get(link)));
  }
};

/**
 * Loads the faces `ds` names, but those `faces` says are not had, and of a face from a stylesheet
 * of the repository the rules `faceRules` says are had.
 */
export const loadFonts = (
  ds: DesignSystem | null,
  faces?: readonly FaceProblem[],
  faceRules: readonly FaceRule[] = []
) => {
  const notHad = facesNotHad(faces);
  /** Why a font's source does not have its face; a source the server was not asked about has it. */
  const reasonOf = (face: string, source: string) =>
    notHad.find((p) => p.face === face && p.source === source)?.reason ?? null;
  const rulesOf = (face: string, source: string): Rules =>
    new Map(
      faceRules
        .filter((r) => r.face === face && r.source === source)
        .map(({ had, id }) => [id, had])
    );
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
        { face, reason, rules: rulesOf(face, source) },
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
