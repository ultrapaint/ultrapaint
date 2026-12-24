// Rules any web app keeps, whatever its user does. Nothing in here knows the app: a file of its own
// rules re-exports these, per WEB.md. explore.mjs --self-test shows each one failing on broken.html.
import { always, eventually, next, now } from "@antithesishq/bombadil";
import { actions, extract, weighted } from "@antithesishq/bombadil/browser";
import { back, clicks, inputs, lastAction, scroll, waitOnce } from "@antithesishq/bombadil/browser/defaults/actions";

export {
  noConsoleErrors,
  noUncaughtExceptions,
  noUnhandledPromiseRejections,
} from "@antithesishq/bombadil/browser/defaults/properties";

const ESCAPE = 27;
const CONTROLS = "button, a[href], input:not([type=hidden]), select, textarea, [role=button], [role=menuitem], [role=tab], [role=switch], [role=checkbox]";

const page = extract((state) => {
  const { document, window } = state;
  const all = (selector: string) => Array.from(document.querySelectorAll(selector));
  const visible = (el: Element) => {
    const box = el.getBoundingClientRect();
    const style = window.getComputedStyle(el);
    return box.width > 0 && box.height > 0 && style.visibility !== "hidden" && style.display !== "none";
  };
  const hiddenFromReaders = (el: Element) => el.closest("[aria-hidden=true], [inert]") !== null;
  const named = (el: Element) =>
    Boolean(
      el.getAttribute("aria-label")?.trim() ||
        el.getAttribute("aria-labelledby")?.split(/\s+/).some((id) => document.getElementById(id)?.textContent?.trim()) ||
        el.textContent?.trim() ||
        el.getAttribute("title")?.trim() ||
        el.getAttribute("placeholder")?.trim() ||
        el.querySelector("img[alt]:not([alt='']), svg[aria-label], svg title") ||
        (el as HTMLInputElement).labels?.length ||
        (["submit", "reset", "button"].includes((el as HTMLInputElement).type) && (el as HTMLInputElement).value),
    );
  // Enough of an element to find it again: its tag, and the most stable handle it has.
  const handle = (el: Element) => {
    const by = ["data-testid", "id", "data-slot", "role", "name", "class"].find((name) => el.getAttribute(name));
    return by ? `${el.tagName.toLowerCase()}[${by}="${el.getAttribute(by)?.slice(0, 60)}"]` : el.tagName.toLowerCase();
  };
  const ids = all("[id]").map((el) => el.id);
  const text = document.body?.innerText ?? "";
  const focused = document.activeElement;
  const controls = all(CONTROLS).filter((el) => visible(el) && !hiddenFromReaders(el));

  return {
    blank: text.trim() === "" && controls.length === 0 && !all("img, svg, canvas, video").some(visible),
    controls: controls.filter((el) => !(el as HTMLButtonElement).disabled).length,
    unnamed: controls.filter((el) => !named(el)).map(handle).slice(0, 5),
    repeatedIds: [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))].slice(0, 5),
    rawValues: (text.match(/\[object \w+\]|\bundefined\b|\bNaN\b|\bInvalid Date\b/g) ?? []).slice(0, 5),
    popups: all("[role=dialog], [role=alertdialog], [role=menu], dialog[open]").filter(visible).length,
    sideways: document.documentElement.scrollWidth > window.innerWidth + 1,
    hiddenFocus: focused && focused !== document.body && hiddenFromReaders(focused) ? handle(focused) : null,
    status: (window.performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined)?.responseStatus ?? 0,
    busy: all("[aria-busy=true], [role=progressbar]:not([aria-valuenow])").some(visible),
  };
});

export const neverStaysBlank = always(now(() => page.current.blank).implies(eventually(() => !page.current.blank).within(5, "seconds")));
export const loadingEnds = always(now(() => page.current.busy).implies(eventually(() => !page.current.busy).within(15, "seconds")));
export const alwaysAWayOn = always(now(() => page.current.controls === 0).implies(eventually(() => page.current.controls > 0).within(15, "seconds")));
// A page that refuses what was typed may well answer 400 or 422: that is the app working.
export const noMissingOrFailedPage = always(() => ![404, 410].includes(page.current.status) && page.current.status < 500);
export const everyControlHasAName = always(() => page.current.unnamed.length === 0);
export const idsAreUnique = always(() => page.current.repeatedIds.length === 0);
export const noRawValuesShown = always(() => page.current.rawValues.length === 0);
export const noSidewaysScroll = always(() => !page.current.sideways);
export const focusIsNeverHidden = always(() => page.current.hiddenFocus === null);

const pressedEscape = () => {
  const action = lastAction.current;
  return typeof action === "object" && action !== null && "PressKey" in action && action.PressKey.code === ESCAPE;
};
// Closing may animate, so the popup gets a moment. One formula per number of popups open at once.
const escapeCloses = (open: number) =>
  now(() => page.current.popups === open).implies(
    next(now(pressedEscape).implies(eventually(() => page.current.popups < open).within(2, "seconds"))),
  );
export const escapeClosesAPopup = always(escapeCloses(1).and(escapeCloses(2)).and(escapeCloses(3)));

// The explorer acts many times a second, and leaving a page ends its wait: without lingering, a
// loader that never ends is always left behind before its time is up, and the rule holds.
const LONGEST_WAIT_MS = 16_000; // Just past the longest limit above, then it moves on.
let waitingSince: number | null = null;
const lingers = () => {
  const { blank, busy, controls } = page.current;
  if (!blank && !busy && controls > 0) {
    waitingSince = null;
    return false;
  }
  waitingSince ??= Date.now();
  return Date.now() - waitingSince < LONGEST_WAIT_MS;
};

const wait = actions(() => ["Wait" as const]); // `waitOnce` never waits twice in a row.
const escape = actions(() => [{ PressKey: { code: ESCAPE } }]);

// Without actions of its own a spec gets the explorer's defaults, which on some apps are mostly
// reloads and waits. These act the way a person does: mostly pressing, sometimes typing.
const acts = weighted([
  [12, clicks],
  [4, inputs],
  [2, scroll],
  [2, escape],
  [1, back],
  [1, waitOnce],
]);

export const explore = weighted([
  [1, wait.when(lingers)],
  [1, acts.when(() => !lingers())],
]);
