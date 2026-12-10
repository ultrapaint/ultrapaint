/**
 * The colour system's choices not applied yet (ADR 0013). Each choice in the colour inspector is
 * drawn on the boards as a draft is (`draftEdits`) and kept here, also while the inspector is
 * closed; Apply makes them all as one `setColorSystem` edit, one undo step, and Discard lets
 * them go.
 */
import type { ColorSystem } from "@ultrapaint/contracts/color-system";
import type { DesignSystemEdit } from "@ultrapaint/contracts/design-system-edit";
import type { TokenPreset } from "@ultrapaint/contracts/token-presets";
import { tokenPresetOf } from "@ultrapaint/design-document/color-system";
import { create } from "zustand";
import { commitEdits, draftEdits, useDesignSystem } from "./design-system.ts";

/** A colour system chosen and the names its tokens take, not applied yet. */
export interface PendingColors {
  readonly system: ColorSystem;
  readonly tokenPreset: TokenPreset;
}

export const usePendingColors = create<{ pending: PendingColors | null }>(
  () => ({ pending: null })
);

const opOf = ({ system, tokenPreset }: PendingColors): DesignSystemEdit => ({
  op: "setColorSystem",
  system,
  tokenPreset,
});

/** Whether `p` is the colour system saved, as the server last sent it. */
const isSaved = (p: PendingColors) => {
  const { saved } = useDesignSystem.getState();
  return (
    saved?.colorSystem !== undefined &&
    tokenPresetOf(saved) === p.tokenPreset &&
    JSON.stringify(saved.colorSystem) === JSON.stringify(p.system)
  );
};

/** Draws the choices not applied, or the saved colours when there are none. */
export const redrawColors = () => {
  const { pending } = usePendingColors.getState();
  draftEdits(pending ? [opOf(pending)] : null);
};

/** Keeps a choice and draws it, until it is applied or let go; back to the saved, none is kept. */
export const proposeColors = (pending: PendingColors) => {
  usePendingColors.setState({ pending: isSaved(pending) ? null : pending });
  redrawColors();
};

/** Draws a choice being dragged or typed, keeping nothing until it is let go. */
export const drawColors = (pending: PendingColors) =>
  draftEdits([opOf(pending)]);

/** Makes the choices kept, one undo step; they stay kept when the edit is refused. */
export const applyColors = async () => {
  const { pending } = usePendingColors.getState();
  if (!pending) {
    return true;
  }
  usePendingColors.setState({ pending: null });
  const made = await commitEdits([opOf(pending)]);
  if (!made) {
    usePendingColors.setState({ pending });
    redrawColors();
  }
  return made;
};

/** Lets the choices kept go, the saved colours drawn again. */
export const discardColors = () => {
  usePendingColors.setState({ pending: null });
  draftEdits(null);
};
