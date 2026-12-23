/** Every button of the pages, the steps and the tools. */
const BUTTONS = `:is([data-slot="pagination-link"], [data-slot="pagination-previous"], [data-slot="pagination-next"],
  [data-slot="stepper-trigger"], [data-slot="stepper-previous"], [data-slot="stepper-next"], [data-slot="toolbar-button"])`;

/** What a look cannot say of tabs, of a list's pages, of steps and of a bar of tools. */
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

  ${BUTTONS} {
    display: inline-flex; align-items: center; justify-content: center; border: 0 solid; font-family: inherit; line-height: 1.25;
    white-space: nowrap; text-decoration: none; cursor: pointer; outline: none;
    transition: background-color 0.15s, border-color 0.15s, color 0.15s;
  }
  ${BUTTONS}[data-disabled] { cursor: not-allowed; }
  :is([data-slot="pagination-list"], [data-slot="stepper-list"]) { margin: 0; padding: 0; list-style: none; }

  /* ---- Pagination ---- */
  [data-slot="pagination-list"] { display: flex; flex-wrap: wrap; align-items: center; }
  [data-slot="pagination-link"] { min-width: 2.25rem; font-variant-numeric: tabular-nums; }
  [data-slot="pagination-ellipsis"] { display: inline-flex; align-items: center; justify-content: center; width: 2.25rem; }
  :is([data-slot="pagination-previous"], [data-slot="pagination-next"]) svg { flex: none; width: 1rem; height: 1rem; }
  [data-slot="pagination-previous"] svg { rotate: 90deg; }
  [data-slot="pagination-next"] svg { rotate: -90deg; }

  /* ---- Stepper: its steps above their panel, or beside it ---- */
  [data-system="stepper"] { display: flex; }
  [data-system="stepper-body"] { display: flex; flex: 1; flex-direction: column; gap: 1.5rem; min-width: 0; }
  [data-system="stepper-actions"] { display: flex; justify-content: space-between; gap: 0.5rem; }
  [data-slot="stepper-list"] { display: flex; }
  [data-slot="stepper-item"] { display: flex; flex: 1 1 auto; align-items: center; gap: inherit; }
  [data-slot="stepper-item"]:last-child { flex: 0 1 auto; }
  [data-slot="stepper-item"][data-orientation="vertical"] { flex-direction: column; flex: none; align-items: flex-start; }
  /* Where the steps lack the room, their words take a second line. */
  [data-slot="stepper-trigger"] { background: none; padding: 0; text-align: start; white-space: normal; }
  [data-slot="stepper-next"] { margin-inline-start: auto; }
  [data-slot="stepper-indicator"] {
    display: inline-flex; flex: none; align-items: center; justify-content: center; font-variant-numeric: tabular-nums;
    transition: background-color 0.15s, border-color 0.15s, color 0.15s;
  }
  [data-slot="stepper-indicator"] svg { width: 0.875rem; height: 0.875rem; }
  :is([data-slot="stepper-title"], [data-slot="stepper-description"]) { display: block; }
  [data-slot="stepper-separator"] { flex: 1; min-width: 0.25rem; height: 1px; }
  /* Under the middle of its step's number. */
  [data-slot="stepper-separator"][data-orientation="vertical"] { flex: none; min-width: 0; width: 1px; height: 1.25rem; margin-inline-start: 0.875rem; }
  [data-slot="stepper-panel"] { display: flex; flex-direction: column; min-width: 0; }

  /* ---- Toolbar: a bar of its own width, whatever the page gives it ---- */
  [data-system="toolbar"] { display: flex; flex-wrap: wrap; align-items: center; width: fit-content; max-width: 100%; }
  [data-system="toolbar"][data-orientation="vertical"] { align-items: stretch; }
  [data-slot="toolbar-separator"] { flex: none; align-self: stretch; width: 1px; margin: 0.25rem; }
  [data-slot="toolbar-separator"][data-orientation="horizontal"] { width: auto; height: 1px; }
`;
