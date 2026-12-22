"use client";

import {
  Switch as SwitchPrimitive,
  SwitchThumb as SwitchThumbPrimitive,
} from "@ui-sdk/react/switch";
import { cn } from "@/lib/cn";
import type { Styled } from "./styled.ts";

const trackClass =
  "peer group/switch relative inline-flex shrink-0 items-center rounded-full border border-transparent outline-none transition-[color,background-color,border-color,box-shadow,opacity] after:absolute after:-inset-x-3 after:-inset-y-2 focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/25 group-has-[:focus-visible]/field-label:border-transparent group-has-[:focus-visible]/field-label:ring-0 aria-invalid:border-destructive aria-invalid:ring-2 aria-invalid:ring-destructive/20 data-[size=default]:h-[16.6px] data-[size=sm]:h-[14px] data-[size=default]:w-[28px] data-[size=sm]:w-[24px] data-disabled:cursor-not-allowed data-unchecked:border-muted-foreground/70 data-checked:bg-primary data-unchecked:bg-foreground/15 data-disabled:opacity-50 dark:data-unchecked:bg-foreground/10 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40";

const thumbClass =
  "pointer-events-none block rounded-full bg-background ring-0 transition-transform group-data-[size=default]/switch:size-3.5 group-data-[size=sm]/switch:size-3 group-data-[size=default]/switch:data-checked:translate-x-[calc(100%-2px)] group-data-[size=default]/switch:data-unchecked:translate-x-0 group-data-[size=sm]/switch:data-checked:translate-x-[calc(100%-2px)] group-data-[size=sm]/switch:data-unchecked:translate-x-0 dark:data-checked:bg-primary-foreground dark:data-unchecked:bg-foreground";

function Switch({
  className,
  onKeyDown,
  size = "default",
  ...props
}: Styled<typeof SwitchPrimitive> & {
  size?: "sm" | "default";
}) {
  // Enter turns it as Space does; ui-sdk leaves Enter to a form, and none of these is in one.
  const onEnter: typeof onKeyDown = (event) => {
    onKeyDown?.(event);
    if (event.key === "Enter" && !event.defaultPrevented) {
      event.preventDefault();
      event.currentTarget.click();
    }
  };
  return (
    <SwitchPrimitive
      className={cn(trackClass, className)}
      data-size={size}
      onKeyDown={onEnter}
      {...props}
    >
      <SwitchThumbPrimitive className={thumbClass} />
    </SwitchPrimitive>
  );
}

/**
 * The Switch as a picture, for a control that is itself the switch (a menu's checkbox item):
 * the same track and thumb, with no role and no focus of its own.
 */
function SwitchMark({
  checked,
  className,
  size = "default",
}: {
  checked: boolean;
  className?: string;
  size?: "sm" | "default";
}) {
  const state = checked ? { "data-checked": "" } : { "data-unchecked": "" };
  return (
    <span
      aria-hidden
      className={cn(trackClass, className)}
      data-size={size}
      data-slot="switch-mark"
      {...state}
    >
      <span className={thumbClass} {...state} />
    </span>
  );
}

export { Switch, SwitchMark };
