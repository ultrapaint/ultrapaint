/** What a look cannot say of sections that open, of a collapsible, of a progress bar and of a meter. */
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

  @media (prefers-reduced-motion: reduce) {
    :is([data-slot="accordion-indicator"], [data-slot="collapsible-indicator"], [data-slot="accordion-body"], [data-slot="collapsible-body"]),
    :is([data-slot="progress-indicator"], [data-slot="meter-indicator"]) { transition: none; }
    [data-slot="progress-indicator"][data-indeterminate] { width: 100%; opacity: 0.5; animation: none; }
  }
`;
