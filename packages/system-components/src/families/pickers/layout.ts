const INDICATORS =
  ':is([data-slot="select-item-indicator"], [data-slot="combobox-item-indicator"], [data-slot="listbox-item-indicator"])';

/** The squares a see-through colour shows over. */
const CHECKER =
  "repeating-conic-gradient(color-mix(in oklab, var(--color-foreground) 25%, var(--color-background)) 0% 25%, var(--color-background) 0% 50%) 0 0 / 8px 8px";
const THUMBS =
  ':is([data-slot="color-picker-area-thumb"], [data-slot="color-picker-slider-thumb"])';
const SWATCHES =
  ':is([data-slot="color-picker-swatch"], [data-slot="color-picker-swatch-item"])';

/** What a look cannot say of a list to pick from, nor of a colour and the panel it is picked in. */
export const PICKERS_LAYOUT = `
  [data-slot="select-trigger"] { display: flex; align-items: center; justify-content: space-between; cursor: pointer; text-align: left; }
  [data-slot="select-value"][data-placeholder] { color: var(--color-muted-foreground); }
  [data-slot="select-icon"] { display: flex; color: var(--color-muted-foreground); }
  [data-slot="select-icon"] svg { width: 1rem; height: 1rem; }
  ${INDICATORS} svg { width: 0.875rem; height: 0.875rem; }

  ${INDICATORS} { position: absolute; left: 0.5rem; display: flex; }
  /*
   * What typing leaves out, and a list's word for nothing found while it found something: neither
   * is drawn, whatever direction a look gives the part.
   */
  :is([data-slot="combobox-item"], [data-slot="autocomplete-item"])[hidden], [data-slot="combobox-empty"]:empty { display: none !important; }
  [data-slot="listbox"] { overflow: auto; outline: 0; transition: border-color 0.15s, box-shadow 0.15s; }

  /* ---- Color picker: its colours are ui-sdk's (\`--color-picker-color\`, a track's gradient) ---- */
  [data-slot="color-picker-trigger"] {
    display: flex; align-items: center; width: 100%; min-width: 0; font-family: inherit;
    cursor: pointer; text-align: left; outline: none; transition: border-color 0.15s, box-shadow 0.15s;
  }
  [data-slot="color-picker-trigger"][data-disabled] { cursor: not-allowed; }
  [data-slot="color-picker-value"] { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-variant-numeric: tabular-nums; }
  ${SWATCHES} { display: block; flex: none; padding: 0; outline: none; }
  :is(${SWATCHES}, ${THUMBS}) { background: linear-gradient(var(--color-picker-color), var(--color-picker-color)), ${CHECKER}; }
  [data-slot="color-picker-swatch-item"] { cursor: pointer; transition: box-shadow 0.15s; }
  [data-slot="color-picker-popup"] { min-width: 0; max-height: none; }
  [data-slot="color-picker-area"] { flex: none; height: 9rem; cursor: crosshair; background: var(--color-area-background); }
  [data-slot="color-picker-slider"] { flex: none; height: 0.75rem; border-radius: 9999px; background: var(--color-slider-spectrum); }
  [data-slot="color-picker-slider"][data-channel="alpha"] { background: var(--color-slider-background), ${CHECKER}; }
  /* A handle lies on any colour, its own included: a white ring with a dark edge shows on each. */
  ${THUMBS} {
    width: 1rem; height: 1rem; translate: -50% -50%; border: 2px solid white; border-radius: 50%; outline: none; cursor: grab;
    box-shadow: 0 0 0 1px rgb(0 0 0 / 0.45), inset 0 0 0 1px rgb(0 0 0 / 0.25);
  }
  ${THUMBS}:active { cursor: grabbing; }
  [data-slot="color-picker-slider-thumb"] { top: 50%; }
  [data-system="color-picker-row"] { display: flex; align-items: center; gap: 0.25rem; }
  [data-slot="color-picker-input"] {
    flex: 1; width: 100%; min-width: 0; font-family: inherit; font-variant-numeric: tabular-nums;
    outline: none; transition: border-color 0.15s, box-shadow 0.15s;
  }
  [data-slot="color-picker-eye-dropper"] {
    display: grid; place-items: center; flex: none; width: 2rem; height: 2rem; padding: 0;
    border: 0; background: none; cursor: pointer; outline: none;
  }
  [data-slot="color-picker-eye-dropper"] svg { width: 1rem; height: 1rem; }
  [data-slot="color-picker-eye-dropper"][data-unsupported] { display: none !important; }
  [data-slot="color-picker-swatches"] { display: flex; flex-wrap: wrap; }
`;
