import type { ReactNode } from "react";
import { cn } from "../lib/cn.ts";

/** One variant or state of a control, under its name. */
export const Specimen = ({
  children,
  className,
  name,
}: {
  children: ReactNode;
  className?: string;
  name: string;
}) => (
  <figure
    className={cn("flex w-52 min-w-0 flex-col items-start gap-2", className)}
  >
    <figcaption className="font-body-small text-muted-foreground">
      {name}
    </figcaption>
    {children}
  </figure>
);

/** A control with its name beside it, which fades as the control does: a checkbox, a radio. */
export const Choice = ({
  children,
  name,
}: {
  children: ReactNode;
  name: string;
}) => (
  // biome-ignore lint/a11y/noLabelWithoutControl: the control is inside, whichever it is
  <label className="flex w-fit items-center gap-2 font-body">
    {children}
    <span className="[:disabled~&]:opacity-50 [[data-disabled]~&]:opacity-50">
      {name}
    </span>
  </label>
);

/** The states a pointer or the keyboard brings, as `data-force` draws them (`forced-states.ts`). */
export const FORCED = [
  { force: "hover", name: "Hover" },
  { force: "focus focus-visible", name: "Focus" },
  { force: "hover active", name: "Pressed" },
] as const;
