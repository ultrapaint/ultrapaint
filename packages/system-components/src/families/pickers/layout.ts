const INDICATORS =
  ':is([data-slot="select-item-indicator"], [data-slot="combobox-item-indicator"], [data-slot="listbox-item-indicator"])';

/** What a look cannot say of a list to pick from. */
export const PICKERS_LAYOUT = `
  [data-slot="select-trigger"] { display: flex; align-items: center; justify-content: space-between; cursor: pointer; text-align: left; }
  [data-slot="select-value"][data-placeholder] { color: var(--color-muted-foreground); }
  [data-slot="select-icon"] { display: flex; color: var(--color-muted-foreground); }
  [data-slot="select-icon"] svg, ${INDICATORS} svg { width: 1rem; height: 1rem; }

  ${INDICATORS} { position: absolute; left: 0.5rem; display: flex; }
  /*
   * What typing leaves out, and a list's word for nothing found while it found something: neither
   * is drawn, whatever direction a look gives the part.
   */
  :is([data-slot="combobox-item"], [data-slot="autocomplete-item"])[hidden], [data-slot="combobox-empty"]:empty { display: none !important; }
  [data-slot="listbox"] { overflow: auto; outline: 0; transition: border-color 0.15s, box-shadow 0.15s; }
`;
