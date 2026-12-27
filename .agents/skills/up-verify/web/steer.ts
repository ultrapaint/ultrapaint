// What an app's own rules may ask of the explorer. In a file of its own: whatever the rules file
// exports is a rule or an action to Bombadil, and these are neither.
import { extract, type ActionTemplate } from "@antithesishq/bombadil/browser";

const selectors: string[] = [];
const conditions: (() => boolean)[] = [];

/** Leaves a control unpressed, such as one with a known defect that ends every run. */
export const avoid = (selector: string) => {
  selectors.push(selector);
};

/** Keeps the explorer on the page while the condition holds, 16 seconds at most, so that a rule about it gets its time. */
export const lingerWhile = (condition: () => boolean) => {
  conditions.push(condition);
};

export const awaited = () => conditions.some((condition) => condition());

const boxes = extract(({ document }) =>
  selectors
    .flatMap((selector) => Array.from(document.querySelectorAll(selector)))
    .map((el) => el.getBoundingClientRect())
    .map(({ left, top, right, bottom }) => ({ left, top, right, bottom })),
);

export const avoided = (action: ActionTemplate) => {
  if (typeof action !== "object" || !("Click" in action)) return false;
  const { x, y } = action.Click.point as { x: number; y: number };
  return boxes.current.some((box) => x >= box.left && x <= box.right && y >= box.top && y <= box.bottom);
};
