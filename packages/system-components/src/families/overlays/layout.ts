/** What a look cannot say of a menu, a popover, a tooltip, a toast and a dialog. */
export const OVERLAYS_LAYOUT = `
  [data-slot="menu-separator"] { margin: 0.25rem -0.25rem; }

  [data-slot="popover"] { outline: 0; transform-origin: var(--transform-origin); transition: opacity 0.14s, scale 0.14s; }
  [data-slot="popover"]:is([data-starting-style], [data-ending-style]) { opacity: 0; scale: 0.96; }
  [data-slot="popover-title"] { margin: 0 0 0.5rem; }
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

  /* ---- Dialog: centred on a wide frame, a sheet at the bottom of a narrow one ---- */
  [data-slot="dialog-backdrop"] { position: fixed; inset: 0; z-index: 40; transition: opacity 0.2s; }
  [data-slot="dialog-backdrop"]:is([data-starting-style], [data-ending-style]) { opacity: 0; }
  [data-slot="dialog"] {
    position: fixed; z-index: 41; top: 50%; left: 50%; translate: -50% -50%;
    width: min(32rem, 100% - 2rem); max-height: calc(100% - 3rem); overflow: auto;
    display: flex; flex-direction: column; outline: 0;
    transition: opacity 0.2s, scale 0.2s, translate 0.25s;
  }
  [data-slot="dialog"][data-size="sm"] { width: min(24rem, 100% - 2rem); }
  [data-slot="dialog"][data-size="lg"] { width: min(42rem, 100% - 2rem); }
  [data-slot="dialog"]:is([data-starting-style], [data-ending-style]) { opacity: 0; scale: 0.95; }
  [data-slot="dialog-header"] { display: flex; flex-direction: column; padding-right: 1.5rem; }
  [data-slot="dialog-title"] { margin: 0; line-height: 1.3; }
  [data-slot="dialog-description"] { margin: 0; }
  [data-slot="dialog-content"] { display: flex; flex-direction: column; }
  [data-slot="dialog-footer"] { display: flex; justify-content: flex-end; }
  [data-slot="dialog-close"] {
    position: absolute; top: 1rem; right: 1rem; display: grid; place-items: center;
    padding: 0; border: 0; cursor: pointer;
  }
  [data-slot="dialog-close"] svg { width: 1rem; height: 1rem; }
  @container ed-frame (max-width: 640px) {
    [data-system-portal][data-slot="dialog"], [data-system-portal][data-slot="dialog"]:is([data-size="sm"], [data-size="lg"]) {
      top: auto; bottom: 0; left: 0; translate: 0 0; width: 100%; max-height: calc(100% - 2.5rem);
      border-radius: var(--radius-lg) var(--radius-lg) 0 0; border-bottom-width: 0;
    }
    [data-slot="dialog"]:is([data-starting-style], [data-ending-style]) { opacity: 1; scale: 1; translate: 0 100%; }
    [data-slot="dialog-footer"] { flex-direction: column-reverse; }
    [data-slot="dialog-footer"] > * { width: 100%; }
    [data-system-toasts] { left: 0.75rem; right: 0.75rem; bottom: 0.75rem; width: auto; max-width: none; }
  }
`;
