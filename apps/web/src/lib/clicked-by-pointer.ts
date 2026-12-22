/**
 * Whether a click came from the pointer: Enter's own click, and a script's, count no press. ui-sdk
 * focuses a toggle of a toolbar and a tab as they are clicked, whether or not the press was
 * prevented, so a row that takes no focus from the pointer tells the two apart by this.
 */
export const clickedByPointer = (click: { detail: number }) => click.detail > 0;
