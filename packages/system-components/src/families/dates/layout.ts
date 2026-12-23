const STEPS =
  ':is([data-slot="calendar-previous"], [data-slot="calendar-next"])';
const SEGMENTED = ':is([data-slot="date-input"], [data-slot="time-input"])';
const SEGMENT =
  ':is([data-slot="date-input-segment"], [data-slot="time-input-segment"])';

/** What a look cannot say of a month, nor of a field typed one part at a time. */
export const DATES_LAYOUT = `
  /* ---- Dates ---- */
  [data-slot="calendar"] { max-width: 100%; }
  [data-system="calendar-header"] { display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; margin-bottom: 0.25rem; }
  [data-slot="calendar-heading"] { margin: 0; line-height: 1.25; text-align: center; }
  ${STEPS} {
    display: grid; place-items: center; flex: none; padding: 0; border: 0; background: none;
    cursor: pointer; outline: none; transition: background-color 0.15s, box-shadow 0.15s;
  }
  ${STEPS} svg { width: 1rem; height: 1rem; }
  [data-slot="calendar-previous"] svg { rotate: 90deg; }
  [data-slot="calendar-next"] svg { rotate: -90deg; }
  :dir(rtl) > [data-slot="calendar-previous"] svg { rotate: -90deg; }
  :dir(rtl) > [data-slot="calendar-next"] svg { rotate: 90deg; }
  [data-slot="calendar-grid"] { width: 100%; table-layout: fixed; border-collapse: separate; border-spacing: 0 0.125rem; }
  [data-slot="calendar-weekday"] { padding: 0; text-align: center; vertical-align: middle; }
  [data-slot="calendar-day"] {
    padding: 0; text-align: center; vertical-align: middle; line-height: 1; font-variant-numeric: tabular-nums;
    cursor: pointer; outline: none; transition: box-shadow 0.15s;
  }
  /* The ring of one shows over the days beside it. */
  [data-slot="calendar-day"]:focus-visible { position: relative; z-index: 1; }
  /* A day of the months around: 4.5:1 of the text's own colour on white and on near-black. */
  [data-slot="calendar-day"][data-outside]:not([data-checked]) { opacity: 0.6; }
  :is([data-slot="calendar-day"], ${STEPS})[data-disabled] { cursor: not-allowed; }
  /* The band between the ends of a range starts and stops flat against them. */
  [data-slot="calendar-day"][data-range-start]:not([data-range-end]) { border-start-end-radius: 0 !important; border-end-end-radius: 0 !important; }
  [data-slot="calendar-day"][data-range-end]:not([data-range-start]) { border-start-start-radius: 0 !important; border-end-start-radius: 0 !important; }

  ${SEGMENTED} {
    display: flex; align-items: center; width: 100%; min-width: 0; cursor: text;
    transition: border-color 0.15s, box-shadow 0.15s;
  }
  ${SEGMENTED}[data-disabled] { cursor: not-allowed; }
  /* As wide as its digits, whatever ui-sdk's \`size\` asks for, so that nothing moves as they are typed. */
  ${SEGMENT} {
    box-sizing: content-box; flex: none; width: 2ch; padding: 0.125rem; margin: 0; border: 0; background: none;
    font: inherit; font-variant-numeric: tabular-nums; line-height: 1.25; text-align: center; color: inherit; outline: none;
  }
  ${SEGMENT}[data-type="year"] { width: 4ch; }
  ${SEGMENT}[data-type="dayPeriod"] { width: 3ch; margin-inline-start: 0.25rem; }
  /* Its fill says it is the one typed in; the text ui-sdk selects in it says it again. */
  ${SEGMENT}::selection { background: transparent; }
  ${SEGMENT}::placeholder { color: var(--color-muted-foreground); opacity: 1; }
  ${SEGMENT}:disabled { cursor: not-allowed; }
  :is([data-slot="date-input-separator"], [data-slot="time-input-separator"]) { white-space: pre; }

  [data-slot="date-picker-input"] {
    width: 100%; min-width: 0; font-family: inherit; font-variant-numeric: tabular-nums; outline: none;
    padding-inline-end: 2.25rem !important; transition: border-color 0.15s, box-shadow 0.15s;
  }
  [data-slot="date-picker-input"]::placeholder { color: var(--color-muted-foreground); }
  [data-slot="date-picker-input"]:disabled { cursor: not-allowed; }
  [data-slot="date-picker-trigger"] {
    position: absolute; inset-block: 0; margin-block: auto; inset-inline-end: 0.375rem;
    display: grid; place-items: center; width: 1.5rem; height: 1.5rem; padding: 0;
    border: 0; background: none; cursor: pointer; outline: none;
  }
  [data-slot="date-picker-trigger"][data-disabled] { cursor: not-allowed; }
  [data-slot="date-picker-trigger"] svg { width: 1rem; height: 1rem; }
  [data-slot="date-picker-popup"] { min-width: 0; max-height: none; }
`;
