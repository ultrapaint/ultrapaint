/** What a look cannot say of a button, a badge, a spinner, an avatar, a separator and a card. */
export const BASICS_LAYOUT = `
  /* ---- Button ---- */
  [data-system="button"] {
    display: inline-flex; align-items: center; justify-content: center;
    line-height: 1; white-space: nowrap; cursor: pointer;
    transition: background-color 0.15s, border-color 0.15s, color 0.15s, opacity 0.15s;
  }
  [data-system="button"][data-variant="link"] { text-decoration: underline; text-underline-offset: 4px; }
  [data-system="button"]:focus-visible { outline: 2px solid var(--color-ring); outline-offset: 2px; }
  [data-system="button"]:disabled { cursor: not-allowed; }
  [data-system="button"][data-loading] { opacity: 0.75; cursor: progress; }
  [data-slot="button-spinner"] { width: 0.875rem; height: 0.875rem; }
  [data-slot="button-spinner"], [data-system="spinner"] {
    display: inline-block; border-radius: 50%; flex: none;
    border: 2px solid currentColor; border-right-color: transparent;
    animation: ed-system-spin 0.7s linear infinite;
  }
  [data-system="spinner"][data-size="sm"] { border-width: 1.5px; }
  @keyframes ed-system-spin { to { rotate: 360deg; } }

  /* ---- Badge, Avatar, Separator, Card ---- */
  [data-system="badge"] { display: inline-flex; align-items: center; white-space: nowrap; }
  [data-system="avatar"] { display: inline-flex; align-items: center; justify-content: center; overflow: hidden; flex: none; }
  [data-slot="avatar-image"] { width: 100%; height: 100%; object-fit: cover; }
  [data-system="separator"] { display: block; flex: none; border: 0; }
  [data-system="separator"][data-orientation="horizontal"] { height: 1px; width: 100%; }
  [data-system="separator"][data-orientation="vertical"] { width: 1px; align-self: stretch; }
  [data-system="card"] { display: flex; flex-direction: column; }
  [data-slot="card-header"] { display: flex; flex-direction: column; }
  [data-slot="card-title"] { line-height: 1.25; }
  [data-slot="card-content"] { display: flex; flex-direction: column; }
  [data-slot="card-footer"] { display: flex; align-items: center; }
`;
