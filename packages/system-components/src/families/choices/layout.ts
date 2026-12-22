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
`;
