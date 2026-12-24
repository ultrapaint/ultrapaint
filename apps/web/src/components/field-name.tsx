/**
 * How a field without a name of its own is named for a screen reader: by the label of the row it is
 * drawn in, which the row gives it here. The style field, the segmented control and the text field
 * take it; a control that always says its own name does not ask.
 */
import { createContext, useContext } from "react";

const RowLabelContext = createContext<string | undefined>(undefined);

/** Names the fields inside it by a row's label; a row without one names none. */
export const RowLabel = RowLabelContext.Provider;

/** A field's name: its own when it has one, else its row's label. */
export const useFieldName = (own?: string): string | undefined => {
  const label = useContext(RowLabelContext);
  return own || label;
};
