/**
 * Writes `text` in a field as the browser does when it is typed: past the setter React watches,
 * then the event that says so. The caller wraps it in `act`.
 */
export const typed = (
  field: HTMLInputElement | HTMLTextAreaElement,
  text: string
) => {
  const type =
    field instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement
      : HTMLInputElement;
  Object.getOwnPropertyDescriptor(type.prototype, "value")?.set?.call(
    field,
    text
  );
  field.dispatchEvent(new InputEvent("input", { bubbles: true }));
};
