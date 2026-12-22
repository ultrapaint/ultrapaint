/** The composer's prompt in a test: a text that holds tokens, found and typed in as a person does. */
const ANCHORS_RE = /\u200B/g;

export const promptIn = (root: ParentNode) =>
  root.querySelector<HTMLElement>("[role='textbox'][aria-label='Prompt']");

/** What the prompt reads, without the anchors that hold the caret beside a token. */
export const promptRead = (root: ParentNode) =>
  promptIn(root)?.textContent.replace(ANCHORS_RE, "");

/** The browser's part of an edit: the event that asks for it, the edit unless taken, and its event. */
const edited = (field: HTMLElement, inputType: string, data: string | null) => {
  const init = { bubbles: true, cancelable: true, data, inputType };
  if (field.dispatchEvent(new InputEvent("beforeinput", init)) && data) {
    const selection = document.getSelection();
    const range = selection?.getRangeAt(0);
    const text = document.createTextNode(data);
    range?.insertNode(text);
    selection?.collapse(text, data.length);
    field.dispatchEvent(new InputEvent("input", init));
  }
};

/** Types `text` at the caret, put at the prompt's end when it is not in it. The caller wraps it in `act`. */
export const typedIn = (field: HTMLElement | null, text: string) => {
  if (!field) {
    return;
  }
  const selection = document.getSelection();
  if (document.activeElement !== field) {
    field.focus();
  }
  if (!field.contains(selection?.anchorNode ?? null)) {
    selection?.selectAllChildren(field);
    selection?.collapseToEnd();
  }
  edited(field, "insertText", text);
};

/** Writes `text` in place of all the prompt holds. The caller wraps it in `act`. */
export const typedOver = (field: HTMLElement | null, text: string) => {
  if (!field) {
    return;
  }
  field.focus();
  document.getSelection()?.selectAllChildren(field);
  edited(field, "insertText", text);
};

/** Backspace at the caret. The caller wraps it in `act`. */
export const erased = (field: HTMLElement | null) => {
  if (field) {
    edited(field, "deleteContentBackward", null);
  }
};
