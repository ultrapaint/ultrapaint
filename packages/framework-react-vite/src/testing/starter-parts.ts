/** The starter's own components, from the sources the scaffold writes (`vitest.config.ts`). */
import { applicationFileOf } from "@ultrapaint/contracts/catalogue";
import type { Parts } from "./application-side.ts";

/** A starter component and its parts. */
export const partsOf = (name: string): Promise<Parts> =>
  import(
    /* @vite-ignore */ `../.starter/components/ui/${applicationFileOf(name)}`
  );
