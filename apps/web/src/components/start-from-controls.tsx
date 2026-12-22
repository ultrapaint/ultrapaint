/**
 * Start from, and Keep while it is Fresh (ADR 0021): where a round's takes start, and what a
 * Fresh round keeps of the design system, as selects in the tray.
 */
import type {
  VariationDistance,
  VariationKeep,
} from "@ultrapaint/contracts/variations";
import type { RefObject } from "react";
import type { StartFrom } from "../lib/ask-variations.ts";
import { OptionSelect } from "./ui/select.tsx";

/** Where to start or what to keep, and the line of what it does. */
interface Start<T extends string> {
  readonly description: string;
  readonly label: string;
  readonly value: T;
}

const DISTANCES: readonly Start<VariationDistance>[] = [
  {
    description: "Each take changes what should vary",
    label: "This design",
    value: "this",
  },
  {
    description: "Another layout, with all the content",
    label: "Different",
    value: "different",
  },
  {
    description: "A new design from the content alone",
    label: "Fresh",
    value: "fresh",
  },
];

const KEEPS: readonly Start<VariationKeep>[] = [
  {
    description: "Its colours, type, spacing and components",
    label: "Design system",
    value: "system",
  },
  {
    description: "Its colours, typeface and logo; the rest is free",
    label: "Brand only",
    value: "brand",
  },
];

export const StartFromControls = ({
  field,
  onChange,
  start,
}: {
  /** The field the menus give the focus back to. */
  field: RefObject<HTMLTextAreaElement | null>;
  onChange: (start: StartFrom) => void;
  start: StartFrom;
}) => (
  <>
    <OptionSelect
      finalFocus={() => field.current}
      look="tray"
      name="Start from"
      onChange={(distance) => onChange({ ...start, distance })}
      options={DISTANCES}
      value={start.distance}
    />
    {start.distance === "fresh" ? (
      <OptionSelect
        finalFocus={() => field.current}
        look="tray"
        name="Keep"
        onChange={(keep) => onChange({ ...start, keep })}
        options={KEEPS}
        value={start.keep}
      />
    ) : null}
  </>
);
