/** What a look cannot say of a carousel, of a scroll area and of resizable panels. */
export const PANES_LAYOUT = `
  /* ---- Carousel: a page is as wide as what is seen of it, its slides sharing it out ---- */
  [data-system="carousel"] { display: flex; flex-direction: column; width: 100%; min-width: 0; }
  /* The slides beyond the one shown are no part of the width it asks for. */
  [data-slot="carousel-viewport"] { min-width: min(12rem, 100%); contain: inline-size; border-radius: inherit; outline: 0; scrollbar-width: none; }
  [data-slot="carousel-viewport"][data-orientation="vertical"] { flex: 1; min-height: 0; contain: none; }
  [data-slot="carousel-content"][data-orientation="vertical"] { height: 100%; }
  [data-slot="carousel-page"] {
    display: grid; flex: 0 0 100%; gap: inherit; min-width: 0; min-height: 0;
    grid-template-columns: repeat(var(--slides), minmax(0, 1fr));
  }
  [data-slot="carousel-page"][data-orientation="vertical"] { grid-template: repeat(var(--slides), minmax(0, 1fr)) / minmax(0, 1fr); }
  [data-slot="carousel-item"] { display: flex; flex-direction: column; min-width: 0; min-height: 0; }
  /* Where a slide goes, while there is none. */
  [data-slot="carousel-item"]:empty { min-height: 10rem; border-radius: var(--radius-lg); background: color-mix(in oklab, currentColor 8%, transparent); }
  [data-slot="carousel-controls"] { display: flex; align-items: center; justify-content: center; }
  :is([data-slot="carousel-previous"], [data-slot="carousel-next"]) {
    display: inline-flex; flex: none; align-items: center; justify-content: center; padding: 0; border: 0; background: none;
    cursor: pointer; outline: 0; transition: background-color 0.15s, color 0.15s;
  }
  :is([data-slot="carousel-previous"], [data-slot="carousel-next"])[data-disabled] { cursor: not-allowed; }
  :is([data-slot="carousel-previous"], [data-slot="carousel-next"]) svg { width: 1rem; height: 1rem; }
  [data-slot="carousel-previous"] svg { rotate: 90deg; }
  [data-slot="carousel-next"] svg { rotate: -90deg; }
  [data-system="carousel"][data-orientation="vertical"] > [data-slot="carousel-controls"] > [data-slot="carousel-previous"] svg { rotate: 180deg; }
  [data-system="carousel"][data-orientation="vertical"] > [data-slot="carousel-controls"] > [data-slot="carousel-next"] svg { rotate: none; }
  [data-slot="carousel-indicators"] { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; }
  [data-slot="carousel-indicator"] {
    position: relative; flex: none; padding: 0; border: 0; cursor: pointer; outline: 0; transition: background-color 0.15s;
  }
  /* A dot is pressed over more than it draws. */
  [data-slot="carousel-indicator"]::after { content: ""; position: absolute; inset: -0.5rem -0.25rem; }

  /* ---- ScrollArea ---- */
  [data-system="scroll-area"] { display: flex; flex-direction: column; min-width: 0; min-height: 0; }
  [data-slot="scroll-area-viewport"] { flex: 1 1 auto; width: 100%; min-height: 0; border-radius: inherit; outline: 0; }
  [data-slot="scroll-area-content"] { display: flex; flex-direction: column; box-sizing: border-box; line-height: 1.5; }
  /* What scrolls sideways keeps the width it asks for: text on one line, and nothing squeezed. */
  [data-system="scroll-area"][data-orientation="horizontal"] > [data-slot="scroll-area-viewport"] > [data-slot="scroll-area-content"] { width: max-content; min-width: 100% !important; }
  [data-slot="scroll-area-scrollbar"] { display: flex; box-sizing: border-box; opacity: 0; transition: opacity 0.15s; }
  [data-slot="scroll-area-scrollbar"][data-visible] { opacity: 1; }
  [data-slot="scroll-area-scrollbar"][data-orientation="vertical"] { width: 0.625rem; }
  [data-slot="scroll-area-scrollbar"][data-orientation="horizontal"] { flex-direction: column; height: 0.625rem; }
  [data-slot="scroll-area-thumb"] { flex: 1; transition: background-color 0.15s; }

  /* ---- Resizable ---- */
  [data-system="resizable"] { width: 100%; min-width: 0; overflow: hidden; }
  :is([data-slot="resizable-start"], [data-slot="resizable-end"]) { display: flex; flex-direction: column; box-sizing: border-box; overflow: auto; }
  [data-slot="resizable-handle"] {
    position: relative; z-index: 1; display: flex; align-items: center; justify-content: center;
    cursor: col-resize; outline: 0; transition: background-color 0.15s;
  }
  [data-slot="resizable-handle"][data-orientation="vertical"] { cursor: row-resize; }
  [data-slot="resizable-handle"][data-disabled] { cursor: not-allowed; }
  [data-slot="resizable-grip"] { flex: none; transition: background-color 0.15s; }

  @media (prefers-reduced-motion: reduce) {
    :is([data-slot="scroll-area-scrollbar"], [data-slot="scroll-area-thumb"], [data-slot="resizable-handle"], [data-slot="resizable-grip"]),
    :is([data-slot="carousel-previous"], [data-slot="carousel-next"], [data-slot="carousel-indicator"]) { transition: none; }
  }
`;
