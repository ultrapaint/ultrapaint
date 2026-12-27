/**
 * How close a surface's controls stand. An inspector is dense: its controls are 24px high and its
 * text is 12px, by the `dense` class on it. What opens from it is drawn elsewhere in the page, so
 * a popup reads the density from here, and a dialog, which is a place of its own, ends it.
 */
import { createContext, useContext } from "react";

export const DenseContext = createContext(false);

/** The class a popup carries where the control that opens it is dense. */
export const useDense = (): "dense" | undefined =>
  useContext(DenseContext) ? "dense" : undefined;
