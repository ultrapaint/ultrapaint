/** What a surface over the page is laid out as, whichever way it comes in: its backdrop and its parts. */
const overPage = (at: string) => `
  [data-slot="${at}-backdrop"] { position: fixed; inset: 0; z-index: 40; }
  [data-slot="${at}-header"] { display: flex; flex-direction: column; }
  [data-slot="${at}-title"] { margin: 0; line-height: 1.375; }
  [data-slot="${at}-description"] { margin: 0; }
  [data-slot="${at}-content"] { display: flex; flex-direction: column; }
  [data-slot="${at}-footer"] { display: flex; justify-content: flex-end; }`;

const centred = (at: string, width: string) => `
  [data-slot="${at}-backdrop"] { transition: opacity 0.2s; }
  [data-slot="${at}-backdrop"]:is([data-starting-style], [data-ending-style]) { opacity: 0; }
  [data-slot="${at}"] {
    position: fixed; z-index: 41; top: 50%; left: 50%; translate: -50% -50%;
    width: min(${width}, 100% - 2rem); max-height: calc(100% - 3rem); overflow: auto;
    display: flex; flex-direction: column; outline: 0;
    transition: opacity 0.2s, scale 0.2s, translate 0.25s;
  }
  [data-slot="${at}"]:is([data-starting-style], [data-ending-style]) { opacity: 0; scale: 0.95; }`;

/** A dialog on a narrow frame; `and` is the dialog in what else sets its width. */
const sheet = (at: string, and?: string) => `
    [data-system-portal][data-slot="${at}"]${and ? `, ${and}` : ""} {
      top: auto; bottom: 0; left: 0; translate: 0 0; width: 100%; max-height: calc(100% - 2.5rem);
      border-radius: var(--radius-lg) var(--radius-lg) 0 0; border-bottom-width: 0;
    }
    [data-slot="${at}"]:is([data-starting-style], [data-ending-style]) { opacity: 1; scale: 1; translate: 0 100%; }
    [data-slot="${at}-footer"] { flex-direction: column-reverse; }
    [data-slot="${at}-footer"] > * { width: 100%; }`;

/** The cross in the corner. */
const closer = (at: string) => `
  [data-slot="${at}"] {
    position: absolute; top: 1rem; right: 1rem; display: grid; place-items: center;
    padding: 0; border: 0; cursor: pointer;
  }
  [data-slot="${at}"] svg { width: 1rem; height: 1rem; }`;

/** What a look cannot say of a menu, a popover, a tooltip, a toast, and what lies over the page. */
export const OVERLAYS_LAYOUT = `
  [data-slot="menu-separator"] { margin: 0.25rem -0.25rem; }

  [data-slot="popover"] { outline: 0; transform-origin: var(--transform-origin); transition: opacity 0.14s, scale 0.14s; }
  [data-slot="popover"]:is([data-starting-style], [data-ending-style]) { opacity: 0; scale: 0.96; }
  [data-slot="popover-title"] { margin: 0 0 0.5rem; line-height: 1.375; }
  [data-slot="popover-content"] { display: flex; flex-direction: column; }

  [data-slot="tooltip"] {
    max-width: 16rem; line-height: 1.4;
    transform-origin: var(--transform-origin); transition: opacity 0.12s, scale 0.12s;
  }
  [data-slot="tooltip"]:is([data-starting-style], [data-ending-style]) { opacity: 0; scale: 0.95; }

  /* ---- Toast: the frame's corner, the whole width of a narrow frame ---- */
  [data-system-toasts] { position: fixed; right: 1rem; bottom: 1rem; z-index: 60; width: 22rem; max-width: calc(100% - 2rem); }
  [data-system="toast"] { display: flex; flex-direction: column; }
  [data-slot="toast-action"] { display: flex; margin-top: 0.5rem; }

  /* ---- Dialogs: centred on a wide frame, a sheet at the bottom of a narrow one ---- */
${overPage("dialog")}
${centred("dialog", "32rem")}
  [data-slot="dialog"][data-size="sm"] { width: min(24rem, 100% - 2rem); }
  [data-slot="dialog"][data-size="lg"] { width: min(42rem, 100% - 2rem); }
  [data-slot="dialog-header"] { padding-right: 1.5rem; }
${closer("dialog-close")}
${overPage("alert-dialog")}
${centred("alert-dialog", "28rem")}
  :is([data-slot="alert-dialog-cancel"], [data-slot="alert-dialog-action"]) {
    display: inline-flex; align-items: center; justify-content: center; font-family: inherit; line-height: 1;
    white-space: nowrap; cursor: pointer; transition: background-color 0.15s, color 0.15s;
  }
  :is([data-slot="alert-dialog-cancel"], [data-slot="alert-dialog-action"]):focus-visible { outline: 2px solid var(--color-ring); outline-offset: 2px; }
  @container ed-frame (max-width: 640px) {
    ${sheet("dialog", '[data-system-portal][data-slot="dialog"]:is([data-size="sm"], [data-size="lg"])')}
    ${sheet("alert-dialog")}
    [data-system-toasts] { left: 0.75rem; right: 0.75rem; bottom: 0.75rem; width: auto; max-width: none; }
  }

  /* ---- Drawer: ui-sdk moves it and dims the page, so nothing here animates either ---- */
${overPage("drawer")}
${closer("drawer-close")}
  [data-slot="drawer-viewport"] { position: fixed; inset: 0; z-index: 41; display: flex; pointer-events: none; }
  /* ui-sdk hides the two until its sheet's code is there; the rules above would show them. */
  :is([data-slot="drawer-viewport"], [data-slot="drawer"])[hidden] { display: none !important; }
  [data-slot="drawer"] { position: relative; flex: none; display: flex; flex-direction: column; overflow: auto; }
  [data-slot="drawer"]:is([data-side="bottom"], [data-side="top"]) { width: 100%; max-height: calc(100% - 3rem); }
  [data-slot="drawer"]:is([data-side="left"], [data-side="right"]) { width: min(24rem, 100% - 3rem); height: 100%; }
  /* No line and no round corner along the frame's edge it comes from, whatever its look's are. */
  [data-slot="drawer"][data-side="bottom"] { border-inline-width: 0 !important; border-bottom-width: 0 !important; border-bottom-left-radius: 0 !important; border-bottom-right-radius: 0 !important; }
  [data-slot="drawer"][data-side="top"] { border-inline-width: 0 !important; border-top-width: 0 !important; border-top-left-radius: 0 !important; border-top-right-radius: 0 !important; }
  [data-slot="drawer"][data-side="left"] { border-block-width: 0 !important; border-left-width: 0 !important; border-top-left-radius: 0 !important; border-bottom-left-radius: 0 !important; }
  [data-slot="drawer"][data-side="right"] { border-block-width: 0 !important; border-right-width: 0 !important; border-top-right-radius: 0 !important; border-bottom-right-radius: 0 !important; }
  [data-slot="drawer-header"] { padding-right: 1.5rem; }
  [data-slot="drawer-content"] { flex: 1 1 auto; }
  /* The bar a finger takes: along the edge that is dragged. */
  [data-slot="drawer-handle"] { flex: none; align-self: center; padding: 0; border: 0; cursor: grab; }
  [data-slot="drawer"]:is([data-side="bottom"], [data-side="top"]) [data-slot="drawer-handle"] { margin-top: -0.75rem; }
  /* Moved and not pulled down by a margin: that leaves the drawer a few pixels to scroll, and one that scrolls is not dragged. */
  [data-slot="drawer"][data-side="top"] [data-slot="drawer-handle"] { position: relative; top: 0.75rem; order: 1; }
  [data-slot="drawer"]:is([data-side="left"], [data-side="right"]) [data-slot="drawer-handle"] { display: none; }

  /* A link is as wide as what it says, so the card opens beside it and not over an empty row. */
  [data-ed-c="HoverCard"][data-slot="trigger"] { width: fit-content; color: inherit; text-decoration: inherit; }
  /* A card is as wide as its look says, however long the link it opens from. */
  [data-slot="hover-card"][data-system-popup] { min-width: 0; }
  [data-slot="hover-card-content"] { display: flex; flex-direction: column; }
`;
