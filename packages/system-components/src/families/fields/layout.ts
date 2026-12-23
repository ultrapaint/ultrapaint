/** The boxes a value is typed or chosen in, by their parts. */
const BOXES = [
  "input",
  "textarea",
  "select-trigger",
  "number-input-control",
  "password-input-control",
  "combobox-input",
  "autocomplete-input",
  "trigger-menu-input",
];
/** The buttons over the end of a field's box. */
const END_BUTTONS = [
  "number-input-decrement",
  "number-input-increment",
  "password-input-toggle",
  "combobox-trigger",
];
const slots = (names: readonly string[]) =>
  `:is(${names.map((name) => `[data-slot="${name}"]`).join(", ")})`;

/**
 * What a look cannot say of a field: its label over its box, an icon over the start of it, buttons
 * over the end.
 */
export const FIELDS_LAYOUT = `
  /* ---- Fields ---- */
  [data-system="field"] { display: flex; flex-direction: column; min-width: 0; }
  [data-slot="field-label"] { line-height: 1.25; }
  ${slots(BOXES)} {
    width: 100%; min-width: 0; font: inherit;
    transition: border-color 0.15s, box-shadow 0.15s; outline: none;
  }
  [data-slot="textarea"] { resize: vertical; min-height: 4rem; }
  /*
   * An input's icon sits over the start of the input's box, which keeps its border and states:
   * 0.75rem in, centred on the box's height, the text 0.5rem after a 1rem icon. The text's start
   * is the icon's place, so it wins over a look's padding (a look's padding is not readable here).
   */
  [data-system="input-box"] { position: relative; display: flex; flex-direction: column; min-width: 0; }
  [data-slot="input-icon"] {
    position: absolute; inset-block: 0; inset-inline-start: 0.75rem;
    display: flex; align-items: center; gap: 0.25rem;
  }
  [data-slot="input-icon"] > * { flex: none; }
  [data-system="input-box"] > [data-slot="input"] { padding-inline-start: 2.25rem !important; }
  ${slots(BOXES)}::placeholder { color: var(--color-muted-foreground); }
  ${slots(BOXES)}:disabled,
  [data-slot="select-trigger"][data-disabled] { cursor: not-allowed; }
  /*
   * A field's buttons sit over the end of its box, which keeps its border and states: 1.5rem
   * squares, centred on the box's height, the text ending before them as it starts after an icon.
   */
  [data-system="end-box"] { position: relative; display: flex; flex-direction: column; min-width: 0; }
  ${slots(END_BUTTONS)} {
    position: absolute; inset-block: 0; margin-block: auto; inset-inline-end: 0.375rem;
    display: grid; place-items: center; width: 1.5rem; height: 1.5rem; padding: 0;
    border: 0; background: none; cursor: pointer; outline-offset: -2px;
  }
  [data-slot="number-input-decrement"] { inset-inline-end: 1.875rem; }
  ${slots(END_BUTTONS)} svg { width: 1rem; height: 1rem; }
  ${slots(END_BUTTONS)}[data-disabled] { cursor: not-allowed; }
  [data-slot="number-input-control"] { font-variant-numeric: tabular-nums; padding-inline-end: 3.75rem !important; }
  :is([data-slot="password-input-control"], [data-slot="combobox-input"]) { padding-inline-end: 2.25rem !important; }
  /* One input lies over the characters of a code, each drawn in its box. */
  [data-slot="otp-input"] { display: flex; align-items: center; gap: 0.5rem; width: fit-content; max-width: 100%; }
  [data-slot="otp-input-group"] { display: flex; min-width: 0; }
  [data-slot="otp-input-slot"] {
    display: grid; place-items: center; flex: 0 1 auto; min-width: 0; line-height: 1; font-variant-numeric: tabular-nums;
    transition: border-color 0.15s, box-shadow 0.15s;
  }
  [data-slot="otp-input-slot"][data-fake-caret]::after {
    content: ""; width: 1px; height: 1.25em; background: currentColor; animation: system-caret 1s step-end infinite;
  }
  @keyframes system-caret { 50% { opacity: 0; } }
  [data-slot="otp-input-separator"] { display: flex; }
  [data-slot="otp-input-separator"] svg { width: 1rem; height: 1rem; }
  /* A file's button is a button, its area a column of what it says and that button. */
  [data-slot="file-input-dropzone"] { display: flex; min-width: 0; transition: background-color 0.15s, border-color 0.15s; }
  [data-slot="file-input-trigger"] {
    display: inline-flex; align-items: center; justify-content: center; max-width: 100%;
    font-family: inherit; line-height: 1; white-space: nowrap; cursor: pointer; outline: none;
    transition: border-color 0.15s, box-shadow 0.15s;
  }
  :is([data-slot="file-input-trigger"], [data-slot="file-input-item-remove"]):disabled { cursor: not-allowed; }
  [data-slot="file-input-list"] { display: flex; flex-direction: column; min-width: 0; }
  [data-slot="file-input-list"]:empty { display: none !important; }
  [data-slot="file-input-item"] { display: flex; align-items: center; min-width: 0; outline: none; }
  [data-slot="file-input-item"] > span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  [data-slot="file-input-item-remove"] {
    display: grid; place-items: center; flex: none; width: 1.5rem; height: 1.5rem; padding: 0;
    border: 0; background: none; cursor: pointer;
  }
  [data-slot="file-input-item-remove"] svg { width: 1rem; height: 1rem; }
  [data-system="label"] { display: inline-flex; align-items: center; line-height: 1.25; }
  [data-slot="field-required"] { margin-inline-start: 0.25rem; }
  [data-slot="field-content"] { display: flex; flex-direction: column; min-width: 0; }
  /* As tall as a control: where the design is still to put one. */
  [data-slot="field-content"]:empty { min-height: 2.25rem; }
  :is([data-slot="field-description"], [data-slot="field-error"]) { margin: 0; }

  /* ---- TokenInput: as tall as what is written in it, then it scrolls ---- */
  /* As wide as a Textarea where nothing stretches it, whatever is written in it. */
  :has(> [data-slot="token-input-editor"]) { min-width: min(12rem, 100%); }
  [data-slot="token-input-editor"] {
    box-sizing: border-box; width: 100%; min-width: 0; min-height: 4rem; max-height: 15rem; overflow-y: auto;
    line-height: 1.5; white-space: pre-wrap; overflow-wrap: anywhere; cursor: text; outline: none;
    transition: border-color 0.15s, box-shadow 0.15s;
  }
  /* Drawn over the empty text, where the caret stays at its start. */
  [data-slot="token-input-editor"][data-empty]::before {
    content: attr(aria-placeholder); float: inline-start; width: 0; white-space: nowrap; color: var(--color-muted-foreground); pointer-events: none;
  }
  [data-slot="token-input-editor"][data-disabled] { cursor: not-allowed; }
  [data-slot="token-input-host"] { user-select: all; }
  [data-slot="token-input-token"] {
    display: inline-flex; align-items: center; box-sizing: border-box; max-width: 100%; margin-block: 0.125rem;
    line-height: 1.25rem; white-space: nowrap; cursor: default;
  }
  [data-system="token-input-name"] { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  [data-slot="token-input-token-remove"] {
    position: relative; display: inline-grid; place-items: center; flex: none; margin-inline-end: -0.25rem; cursor: pointer; transition: color 0.15s;
  }
  [data-slot="token-input-token-remove"]::after { content: ""; position: absolute; inset: -0.25rem -0.125rem; }
  [data-slot="token-input-token-remove"] svg { width: 0.75rem; height: 0.75rem; }
  /* A selected token is in one colour, and one that cannot be changed is not taken out. */
  [data-slot="token-input-token"][data-selected] > [data-slot="token-input-token-remove"] { color: inherit !important; }
  [data-slot="token-input-token-remove"][data-disabled] { display: none !important; }
`;
