/**
 * The forms with something typed and not sent, which no store holds (ADR 0005). Apart from
 * `unsent.ts`, which reads every store: a dialog of the start page says so too.
 */
import { useEffect } from "react";
import { create } from "zustand";

/** How many of the forms drawn hold something. */
export const useUnsentForms = create<{ holding: number }>(() => ({
  holding: 0,
}));

/** Says, for as long as `held`, that this form has something typed and not sent. */
export const useUnsent = (held: boolean) => {
  useEffect(() => {
    if (!held) {
      return;
    }
    useUnsentForms.setState((s) => ({ holding: s.holding + 1 }));
    return () => useUnsentForms.setState((s) => ({ holding: s.holding - 1 }));
  }, [held]);
};
