/** What a look cannot say of the tabs. */
export const NAVIGATION_LAYOUT = `
  /* ---- Tabs ---- */
  [data-system="tabs"] { display: flex; flex-direction: column; }
  [data-slot="tabs-list"] { position: relative; display: flex; }
  [data-slot="tab"] { border: 0; background: none; font: inherit; cursor: pointer; }
  [data-slot="tabs-indicator"] {
    position: absolute; bottom: -1px; left: var(--active-tab-left); width: var(--active-tab-width);
    transition: left 0.2s, width 0.2s;
  }
  [data-slot="tab-panel"] { display: flex; flex-direction: column; }
`;
