/** What a look cannot say of a control that is chosen or switched. */
export const CHOICES_LAYOUT = `
  [data-system="check"] { display: inline-flex; align-items: center; cursor: pointer; }
  [data-slot="checkbox"] { display: inline-grid; place-items: center; padding: 0; flex: none; cursor: pointer; }
  [data-slot="checkbox-indicator"] { display: flex; }
  [data-slot="checkbox-indicator"] svg { width: 0.75rem; height: 0.75rem; }
  [data-slot="switch"] {
    position: relative; display: inline-flex; align-items: center; flex: none;
    border: 0; cursor: pointer; transition: background-color 0.15s;
  }
  [data-slot="switch-thumb"] { display: block; transition: translate 0.15s; }
  [data-slot="switch-thumb"][data-checked] { translate: 1rem 0; }
  :is([data-slot="checkbox"], [data-slot="switch"])[data-disabled] { cursor: not-allowed; }
  [data-slot="radio-item"] { display: inline-flex; align-items: center; cursor: pointer; }
  [data-slot="radio"] { display: inline-grid; place-items: center; flex: none; cursor: pointer; }
  [data-slot="radio-indicator"] { display: block; }
  [data-slot="radio-item"][data-disabled], [data-slot="radio"][data-disabled] { cursor: not-allowed; }
  :is([data-system="toggle"], [data-slot="toggle-group-item"], [data-slot="segmented-control-item"]) {
    display: inline-flex; align-items: center; justify-content: center; flex: none;
    font-family: inherit; line-height: 1; white-space: nowrap; cursor: pointer; outline: 0;
    transition: color 0.15s, background-color 0.15s, border-color 0.15s, box-shadow 0.15s;
  }
  :is([data-system="toggle"], [data-slot="toggle-group-item"], [data-slot="segmented-control-item"])[data-disabled] {
    cursor: not-allowed;
  }
  [data-slot="toggle-group"] { display: flex; width: fit-content; max-width: 100%; }
  [data-slot="segmented-control"] { position: relative; display: flex; }
  [data-slot="segmented-control-item"] { flex: 1 1 0; min-width: max-content; }
  [data-system="field-head"] { display: flex; align-items: baseline; justify-content: space-between; gap: 0.5rem; }
  [data-slot="slider-value"] { margin-inline-start: auto; line-height: 1.25; font-variant-numeric: tabular-nums; }
  [data-slot="slider-control"] { position: relative; display: flex; align-items: center; cursor: pointer; }
  [data-slot="slider-track"] { flex: 1 1 10rem; min-width: 0; }
  [data-slot="slider-control"][data-disabled] { cursor: not-allowed; }
  [data-slot="rating"] { display: flex; width: fit-content; }
  [data-slot="rating-item"] { display: block; flex: none; transition: box-shadow 0.15s; }
  [data-slot="rating-fill"] {
    position: absolute; inset: 0; padding: inherit;
    clip-path: inset(0 calc((1 - var(--rating-fill)) * 100%) 0 0);
  }
  [data-slot="rating-item"] svg { display: block; width: 100%; height: 100%; }
  [data-slot="rating-item"] button { cursor: pointer; outline: 0; }
  [data-slot="rating-item"] button[data-disabled] { cursor: not-allowed; }
`;
