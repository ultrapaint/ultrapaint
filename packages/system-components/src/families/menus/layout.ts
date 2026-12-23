/** The keys at the end of a command or of a menu's item. */
const SHORTCUTS =
  ':is([data-slot="command-shortcut"], [data-slot="menu-shortcut"], [data-slot="menubar-shortcut"])';
/** The buttons and the links of a bar. */
const BAR_ITEMS =
  ':is([data-slot="menubar-trigger"], [data-slot="navigation-menu-trigger"])';

/** What a look cannot say of a bar of menus, of a site's navigation, of commands and of a list at the caret. */
export const MENUS_LAYOUT = `
  /* ---- Menubar and NavigationMenu: a row of its own width, whatever the page gives it ---- */
  [data-system="menubar"] { display: flex; align-items: center; width: fit-content; max-width: 100%; }
  [data-slot="navigation-menu-list"] { display: flex; flex-wrap: wrap; align-items: center; margin: 0; padding: 0; list-style: none; }
  ${BAR_ITEMS} {
    display: inline-flex; align-items: center; border: 0; font-family: inherit; line-height: 1.25; white-space: nowrap;
    text-decoration: none; cursor: pointer; outline: none; transition: background-color 0.15s, color 0.15s;
  }
  [data-slot="menubar-trigger"] { cursor: default; user-select: none; }
  [data-slot="menubar-separator"] { margin: 0.25rem -0.25rem; }
  [data-slot="navigation-menu-icon"] { display: flex; }
  [data-slot="navigation-menu-icon"] svg { width: 1rem; height: 1rem; transition: rotate 0.2s; }
  [data-slot="navigation-menu-trigger"][data-open] [data-slot="navigation-menu-icon"] svg { rotate: 180deg; }
  [data-slot="navigation-menu-popup"] { display: flex; flex-direction: column; }
  /* ui-sdk keeps a closed panel in the page. */
  [data-slot="navigation-menu-popup"][hidden] { display: none !important; }
  [data-slot="navigation-menu-link"] { display: block; text-decoration: none; cursor: pointer; outline: none; transition: background-color 0.15s, color 0.15s; }

  ${SHORTCUTS} { flex: none; margin-inline-start: auto; padding-inline-start: 1.5rem; font-family: inherit; }

  /* ---- Command: a search over its list ---- */
  [data-slot="command"] { display: flex; flex-direction: column; min-width: 0; overflow: hidden; outline: 0; }
  [data-system="command-search"] { position: relative; flex: none; }
  [data-slot="command-input-icon"] {
    position: absolute; inset-block: 0; inset-inline-start: 0.875rem; display: flex; align-items: center; pointer-events: none;
  }
  [data-slot="command-input-icon"] svg { width: 1rem; height: 1rem; }
  [data-slot="command-input"] {
    display: block; width: 100%; min-width: 0; font-family: inherit; outline: none; transition: border-color 0.15s;
  }
  /* The text's start is the icon's place, so it wins over a look's padding, as an Input's does. */
  [data-slot="command-input-icon"] + [data-slot="command-input"] { padding-inline-start: 2.5rem !important; }
  [data-slot="command-list"] { max-height: 20rem; overflow: auto; outline: 0; }
  [data-slot="command-separator"] { margin: 0.25rem -0.25rem; }
  /*
   * What a search leaves out, and its word for nothing found while it found something: neither is
   * drawn, whatever direction a look gives the part.
   */
  :is([data-slot="command-item"], [data-slot="command-group"], [data-slot="command-separator"], [data-slot="trigger-menu-item"])[hidden],
  :is([data-slot="command-empty"], [data-slot="trigger-menu-empty"]):empty { display: none !important; }

  [data-slot="command-backdrop"] { position: fixed; inset: 0; z-index: 40; transition: opacity 0.2s; }
  [data-slot="command-backdrop"]:is([data-starting-style], [data-ending-style]) { opacity: 0; }
  /* Near the top: its list grows and shrinks as one types, and the search stays where it is. */
  [data-slot="command-dialog"] {
    position: fixed; z-index: 41; top: 12%; left: 50%; translate: -50% 0; width: min(32rem, 100% - 2rem);
    max-height: calc(100% - 12% - 1rem); display: flex; flex-direction: column; overflow: hidden; outline: 0;
    transition: opacity 0.2s, scale 0.2s;
  }
  [data-slot="command-dialog"] [data-slot="command"] { flex: 0 1 auto; min-height: 0; }
  [data-slot="command-dialog"]:is([data-starting-style], [data-ending-style]) { opacity: 0; scale: 0.96; }

  /* ---- TriggerMenu ---- */
  [data-slot="trigger-menu-input"] { resize: vertical; min-height: 4rem; }
`;
