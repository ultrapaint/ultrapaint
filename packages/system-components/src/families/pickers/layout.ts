/** What a look cannot say of a select. */
export const PICKERS_LAYOUT = `
  [data-slot="select-trigger"] { display: flex; align-items: center; justify-content: space-between; cursor: pointer; text-align: left; }
  [data-slot="select-value"][data-placeholder] { color: var(--color-muted-foreground); }
  [data-slot="select-icon"] { display: flex; color: var(--color-muted-foreground); }
  [data-slot="select-icon"] svg, [data-slot="select-item-indicator"] svg { width: 1rem; height: 1rem; }

  [data-slot="select-item-indicator"] { position: absolute; left: 0.5rem; display: flex; }
`;
