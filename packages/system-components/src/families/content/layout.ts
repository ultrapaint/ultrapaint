/** What a look cannot say of sections that open, of a collapsible, of a progress bar, of a meter, of a
 * list of events and of a tree. */
export const CONTENT_LAYOUT = `
  /* ---- Accordion, Collapsible: what opens grows from nothing to the height ui-sdk measures ---- */
  [data-system="accordion"], [data-system="collapsible"] { display: flex; flex-direction: column; min-width: 0; }
  [data-slot="accordion-header"] { margin: 0; font: inherit; }
  :is([data-slot="accordion-trigger"], [data-slot="collapsible-trigger"]) {
    display: flex; align-items: center; justify-content: space-between; border: 0; background: none;
    font-family: inherit; line-height: 1.5; text-align: start; cursor: pointer; outline: 0;
    transition: color 0.15s, box-shadow 0.15s;
  }
  [data-slot="accordion-trigger"] { width: 100%; }
  [data-slot="collapsible-trigger"] { align-self: flex-start; max-width: 100%; padding: 0; }
  :is([data-slot="accordion-trigger"], [data-slot="collapsible-trigger"])[data-disabled] { cursor: not-allowed; }
  :is([data-slot="accordion-indicator"], [data-slot="collapsible-indicator"]) { display: flex; flex: none; transition: rotate 0.15s; }
  :is([data-slot="accordion-indicator"], [data-slot="collapsible-indicator"]) svg { width: 1rem; height: 1rem; }
  [data-open] > :is([data-slot="accordion-indicator"], [data-slot="collapsible-indicator"]) { rotate: 180deg; }
  [data-slot="accordion-body"] { height: var(--accordion-panel-height, auto); }
  [data-slot="collapsible-body"] { height: var(--collapsible-panel-height, auto); }
  :is([data-slot="accordion-body"], [data-slot="collapsible-body"]) { overflow: clip; transition: height 0.15s; }
  :is([data-slot="accordion-body"], [data-slot="collapsible-body"]):is([data-starting-style], [data-ending-style]) { height: 0; }
  :is([data-slot="accordion-panel"], [data-slot="collapsible-panel"]) { display: flex; flex-direction: column; min-width: 0; }
  [data-slot="accordion-description"] { margin: 0; line-height: 1.5; }

  /* ---- Progress, Meter: a bar as wide as the page gives it, wide enough to see in a row ---- */
  :is([data-system="progress"], [data-system="meter"]) { display: flex; flex-direction: column; min-width: 0; }
  :is([data-slot="progress-label"], [data-slot="meter-label"]) { line-height: 1.25; }
  :is([data-slot="progress-value"], [data-slot="meter-value"]) { margin-inline-start: auto; line-height: 1.25; font-variant-numeric: tabular-nums; }
  :is([data-slot="progress-track"], [data-slot="meter-track"]) { position: relative; overflow: hidden; }
  :is([data-slot="progress-track"], [data-slot="meter-track"])::before { content: ""; display: block; width: 10rem; }
  :is([data-slot="progress-indicator"], [data-slot="meter-indicator"]) { position: absolute; inset-block: 0; transition: width 0.2s; }
  [data-slot="progress-indicator"][data-indeterminate] {
    inset-inline-start: 0; width: 40%; animation: ed-system-progress 1.2s ease-in-out infinite alternate;
  }
  /* Both ends are on the track, so that a picture taken at any moment has the bar on it. */
  @keyframes ed-system-progress { to { inset-inline-start: 60%; } }

  /* ---- Timeline: a dot by each event, and a line from it to the next ---- */
  [data-system="timeline"] { display: flex; flex-direction: column; margin: 0; padding: 0; list-style: none; min-width: 0; }
  [data-system="timeline"][data-orientation="horizontal"] { flex-direction: row; }
  [data-slot="timeline-item"] { display: flex; min-width: 0; outline: 0; }
  [data-slot="timeline-item"][data-orientation="horizontal"] { flex: 1 1 0; flex-direction: column; }
  [data-system="timeline-rail"] { display: flex; flex: none; flex-direction: column; align-items: center; gap: 0.25rem; padding-top: 0.1875rem; }
  [data-orientation="horizontal"] > [data-system="timeline-rail"] { flex-direction: row; padding: 0; }
  /* The pointer does nothing to a dot, and a pressed one would be drawn as the event the list is at. */
  [data-slot="timeline-marker"] { box-sizing: border-box; flex: none; pointer-events: none; }
  [data-slot="timeline-connector"] { flex: 1; width: 1px; }
  [data-slot="timeline-connector"][data-orientation="horizontal"] { width: auto; height: 1px; margin-inline-end: 0.25rem; }
  [data-slot="timeline-content"] { display: flex; flex: 1; flex-direction: column; min-width: 0; line-height: 1.25; }
  [data-system="timeline"][data-orientation="vertical"] > :last-child > [data-slot="timeline-content"] { padding-bottom: 0; }
  [data-slot="timeline-description"] { line-height: 1.5; }

  /* ---- Tree: a row for each item, those of a branch under it ---- */
  :is([data-system="tree"], [data-slot="tree-group"]) { margin: 0; padding: 0; list-style: none; min-width: 0; }
  [data-slot="tree-group"][hidden] { display: none !important; }
  [data-slot="tree-item"] { outline: 0; }
  [data-slot="tree-label"] { display: flex; align-items: center; line-height: 1.25rem; cursor: pointer; outline: 0; }
  [data-slot="tree-label"][data-disabled] { cursor: not-allowed; }
  [data-system="tree-name"] { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  [data-slot="tree-indicator"] { display: flex; flex: none; width: 1rem; rotate: -90deg; transition: rotate 0.15s; }
  [data-slot="tree-indicator"][data-expanded] { rotate: none; }
  /* An item with nothing under it keeps an arrow's room, so that names line up, and shows none of its look. */
  [data-slot="tree-indicator"]:empty { visibility: hidden; }
  [data-slot="tree-indicator"] svg { width: 1rem; height: 1rem; }

  @media (prefers-reduced-motion: reduce) {
    :is([data-slot="accordion-indicator"], [data-slot="collapsible-indicator"], [data-slot="tree-indicator"], [data-slot="accordion-body"], [data-slot="collapsible-body"]),
    :is([data-slot="progress-indicator"], [data-slot="meter-indicator"]) { transition: none; }
    [data-slot="progress-indicator"][data-indeterminate] { width: 100%; opacity: 0.5; animation: none; }
  }
`;
