// What one look at a page tells about the general rules. general.ts reads it after every action of an
// exploration; a walk runs the same look in the page, through `explore.mjs --look`. So `look` is sent
// to the page as text: it uses nothing from outside itself.

export function look({ document, window }) {
  const CONTROLS =
    "button, a[href], input:not([type=hidden]), select, textarea, [role=button], [role=menuitem], [role=tab], [role=switch], [role=checkbox], " +
    // Around an input of its own, such a role is a wrapper, and the input is the control.
    ["combobox", "textbox", "searchbox", "spinbutton", "slider"].map((role) => `[role=${role}]:not(:has(input, textarea))`).join(", ");
  // What these show is their value: a zoom field that reads "100%" does not say that it is the zoom.
  const SHOWS_ITS_VALUE = "input, select, textarea, [role=combobox], [role=textbox], [role=searchbox], [role=spinbutton], [role=slider]";

  const all = (selector) => Array.from(document.querySelectorAll(selector));
  const visible = (el) => {
    const box = el.getBoundingClientRect();
    const style = window.getComputedStyle(el);
    return box.width > 0 && box.height > 0 && style.visibility !== "hidden" && style.display !== "none";
  };
  const hiddenFromReaders = (el) => el.closest("[aria-hidden=true], [inert]") !== null;
  const named = (el) =>
    Boolean(
      el.getAttribute("aria-label")?.trim() ||
        el.getAttribute("aria-labelledby")?.split(/\s+/).some((id) => document.getElementById(id)?.textContent?.trim()) ||
        el.labels?.length ||
        el.getAttribute("title")?.trim() ||
        // Browsers do take a placeholder for the name, when there is no better one.
        el.getAttribute("placeholder")?.trim() ||
        (["submit", "reset", "button"].includes(el.type) && el.value) ||
        (!el.matches(SHOWS_ITS_VALUE) && (el.textContent?.trim() || el.querySelector("img[alt]:not([alt='']), svg[aria-label], svg title"))),
    );
  // Enough of an element to find it again: its tag, and the most stable handle it has.
  const handle = (el) => {
    const by = ["data-testid", "id", "data-slot", "role", "name", "class"].find((name) => el.getAttribute(name));
    return by ? `${el.tagName.toLowerCase()}[${by}="${el.getAttribute(by)?.slice(0, 60)}"]` : el.tagName.toLowerCase();
  };
  const ids = all("[id]").map((el) => el.id);
  const text = document.body?.innerText ?? "";
  const focused = document.activeElement;
  const controls = all(CONTROLS).filter((el) => visible(el) && !hiddenFromReaders(el));

  return {
    blank: text.trim() === "" && controls.length === 0 && !all("img, svg, canvas, video").some(visible),
    controls: controls.filter((el) => !el.disabled).length,
    unnamed: controls.filter((el) => !named(el)).map(handle).slice(0, 5),
    repeatedIds: [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))].slice(0, 5),
    rawValues: (text.match(/\[object \w+\]|\bundefined\b|\bNaN\b|\bInvalid Date\b/g) ?? []).slice(0, 5),
    popups: all("[role=dialog], [role=alertdialog], [role=menu], dialog[open]").filter(visible).length,
    sideways: document.documentElement.scrollWidth > window.innerWidth + 1,
    hiddenFocus: focused && focused !== document.body && hiddenFromReaders(focused) ? handle(focused) : null,
    status: window.performance.getEntriesByType("navigation")[0]?.responseStatus ?? 0,
    busy: all("[aria-busy=true], [role=progressbar]:not([aria-valuenow])").some(visible),
  };
}

/** The general rules that a single look decides. */
export const HOLDS = {
  // A page that refuses what was typed may well answer 400 or 422: that is the app working.
  noMissingOrFailedPage: (page) => ![404, 410].includes(page.status) && page.status < 500,
  everyControlHasAName: (page) => page.unnamed.length === 0,
  idsAreUnique: (page) => page.repeatedIds.length === 0,
  noRawValuesShown: (page) => page.rawValues.length === 0,
  noSidewaysScroll: (page) => !page.sideways,
  focusIsNeverHidden: (page) => page.hiddenFocus === null,
};

/** Those that give a page time. On a walk the page has had it: the look comes once the screen is ready. */
const SETTLED = {
  neverStaysBlank: (page) => !page.blank,
  loadingEnds: (page) => !page.busy,
  alwaysAWayOn: (page) => page.controls > 0,
};

/** An expression for any browser tool: the names of the rules the page breaks, and what was seen. */
export const expression = `(() => {
const look = ${look};
const page = look(window);
const rules = { ${Object.entries({ ...HOLDS, ...SETTLED }).map(([name, holds]) => `${name}: ${holds}`).join(", ")} };
return { broken: Object.keys(rules).filter((name) => !rules[name](page)), page };
})()`;
