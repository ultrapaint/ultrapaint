/** What a look cannot say of a field: its label over its box, an icon over the start of it. */
export const FIELDS_LAYOUT = `
  /* ---- Fields ---- */
  [data-system="field"] { display: flex; flex-direction: column; min-width: 0; }
  [data-slot="field-label"] { line-height: 1.25; }
  [data-slot="input"], [data-slot="textarea"], [data-slot="select-trigger"] {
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
  :is([data-slot="input"], [data-slot="textarea"])::placeholder { color: var(--color-muted-foreground); }
  :is([data-slot="input"], [data-slot="textarea"], [data-slot="select-trigger"]):disabled,
  [data-slot="select-trigger"][data-disabled] { cursor: not-allowed; }
  [data-system="label"] { display: inline-flex; align-items: center; line-height: 1.25; }
  [data-slot="field-required"] { margin-inline-start: 0.25rem; }
  [data-slot="field-content"] { display: flex; flex-direction: column; min-width: 0; }
  /* As tall as a control: where the design is still to put one. */
  [data-slot="field-content"]:empty { min-height: 2.25rem; }
  :is([data-slot="field-description"], [data-slot="field-error"]) { margin: 0; }
`;
