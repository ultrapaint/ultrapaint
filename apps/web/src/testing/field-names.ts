/** What a screen reader calls a panel's fields, and which of them have no name of their own. */

const FIELDS =
  'input, textarea, select, [role="combobox"], [role="radiogroup"], [role="switch"], [role="checkbox"]';

/** An element's name: what labels it by reference, its own label, or the label element it is in. */
export const nameOf = (element: Element): string => {
  const by = element.getAttribute("aria-labelledby");
  const named = by
    ? by
        .split(" ")
        .map((id) => document.getElementById(id)?.textContent ?? "")
        .join(" ")
    : element.getAttribute("aria-label");
  return (named ?? element.closest("label")?.textContent ?? "").trim();
};

/** The fields drawn in `root`, and each group of choices once; not what a control hides. */
const fieldsIn = (root: ParentNode) =>
  [...root.querySelectorAll(FIELDS)].filter(
    (el) =>
      !(
        el.closest('[aria-hidden="true"]') ||
        el.getAttribute("type") === "hidden" ||
        el.parentElement?.closest('[role="radiogroup"]')
      )
  );

/** What a field is set to: the value typed in it, or the words of the choice a select is on. */
const setTo = (el: Element) =>
  el.matches("input, textarea, select")
    ? (el as HTMLInputElement).value
    : el.matches('button[role="combobox"]:not([data-placeholder])') &&
      el.textContent?.trim();

/** Every field's name in `root`, in the order drawn. */
export const fieldNames = (root: ParentNode) => fieldsIn(root).map(nameOf);

/** The fields in `root` named by nothing, or only by their value or their placeholder. */
export const unnamedFields = (root: ParentNode) =>
  fieldsIn(root)
    .filter((el) => {
      const name = nameOf(el);
      return (
        name === "" ||
        name === el.getAttribute("placeholder") ||
        name === setTo(el)
      );
    })
    .map((el) => el.outerHTML.slice(0, 200));

/** The names more than one field in `root` has, which leave a screen reader's user guessing. */
export const sharedNames = (root: ParentNode) => {
  const names = fieldNames(root);
  return [...new Set(names.filter((n, i) => names.indexOf(n) !== i))];
};

/** The combobox of a name, as a screen reader finds it. */
export const comboboxNamed = (root: ParentNode, name: string) =>
  [...root.querySelectorAll<HTMLInputElement>('input[role="combobox"]')].find(
    (el) => nameOf(el) === name
  );
