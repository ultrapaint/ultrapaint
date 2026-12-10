/**
 * Start from, and Keep while it is Fresh (ADR 0021): where a round's takes start, and what a
 * Fresh round keeps of the design system, as tray choices.
 */
import type {
  VariationDistance,
  VariationKeep,
} from "@ultrapaint/contracts/variations";
import type { RefObject } from "react";
import type { StartFrom } from "../lib/ask-variations.ts";
import { TrayChoice, type TrayOption } from "./tray-choice.tsx";

const DISTANCES: readonly TrayOption<VariationDistance>[] = [
  {
    label: "This design",
    line: "Each take changes what should vary",
    value: "this",
  },
  {
    label: "Different",
    line: "Another layout, with all the content",
    value: "different",
  },
  {
    label: "Fresh",
    line: "A new design from the content alone",
    value: "fresh",
  },
];

const KEEPS: readonly TrayOption<VariationKeep>[] = [
  {
    label: "Design system",
    line: "Its colours, type, spacing and components",
    value: "system",
  },
  {
    label: "Brand only",
    line: "Its colours, typeface and logo; the rest is free",
    value: "brand",
  },
];

export const StartFromControls = ({
  field,
  offered,
  onChange,
  start,
}: {
  /** The field the menus give the focus back to. */
  field: RefObject<HTMLTextAreaElement | null>;
  /** The distances offered, when not all three. */
  offered?: readonly VariationDistance[];
  onChange: (start: StartFrom) => void;
  start: StartFrom;
}) => (
  <>
    <TrayChoice
      field={field}
      name="Start from"
      onChange={(distance) => onChange({ ...start, distance })}
      options={
        offered ? DISTANCES.filter((d) => offered.includes(d.value)) : DISTANCES
      }
      value={start.distance}
    />
    {start.distance === "fresh" ? (
      <TrayChoice
        field={field}
        name="Keep"
        onChange={(keep) => onChange({ ...start, keep })}
        options={KEEPS}
        value={start.keep}
      />
    ) : null}
  </>
);
