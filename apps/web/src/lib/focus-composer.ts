/** Puts the caret in the chat's prompt: what went away in the transcript hands it the focus. */
export const focusComposer = () =>
  document
    .querySelector<HTMLElement>("[data-composer] [role=textbox]")
    ?.focus();
