/**
 * What a button reads: its text, less the half its `ButtonLabel` hides for now (happy-dom draws
 * no CSS, so both are in `textContent`).
 */
export const labelOf = (button: Element): string => {
  const hidden = button.hasAttribute("data-pending") ? "idle" : "pending";
  const shown = button.cloneNode(true) as Element;
  for (const half of shown.querySelectorAll(`[data-show="${hidden}"]`)) {
    half.remove();
  }
  return shown.textContent ?? "";
};
