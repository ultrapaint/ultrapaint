/**
 * Draws a state only a pointer or the keyboard brings on an element that names it: `data-force="hover"`,
 * or more than one, `data-force="hover active"`. Each rule of the page's stylesheets that asks for
 * the state also takes the elements that name it, so what is shown is the control's own rule.
 */
// Not the `\:focus-visible` a class has in its own name.
const STATE_RE = /(?<!\\):(hover|focus-visible|focus|active)(?![\w-])/g;

/** A control whose focus is on an input it holds: the control itself names the state. */
const HAS_RE =
  /(?<!\\):has\((?:[^()]|\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\))*\)/g;
const FOCUS_RE = /(?<!\\):focus-visible/;

/** `selector`, also matching the elements that name its states: `:hover` is `:is(:hover,[data-force~=hover])`. */
export const forced = (selector: string) =>
  selector
    .replaceAll(HAS_RE, (has) =>
      FOCUS_RE.test(has) ? `:is(${has},[data-force~=focus-visible])` : has
    )
    .replaceAll(STATE_RE, ":is(:$1,[data-force~=$1])");

const forceIn = (rules: CSSRuleList) => {
  for (const rule of rules) {
    if (rule instanceof CSSStyleRule && !rule.selectorText.includes("force")) {
      const next = forced(rule.selectorText);
      if (next !== rule.selectorText) {
        rule.selectorText = next;
      }
    }
    if ("cssRules" in rule) {
      forceIn(rule.cssRules as CSSRuleList);
    }
  }
};

const forceAll = () => {
  for (const sheet of document.styleSheets) {
    forceIn(sheet.cssRules);
  }
};

/** Keeps the page's rules so, as Vite writes its stylesheets again. */
export const followForcedStates = () => {
  forceAll();
  const observer = new MutationObserver(forceAll);
  observer.observe(document.head, {
    characterData: true,
    childList: true,
    subtree: true,
  });
  return () => observer.disconnect();
};
