import type { ComponentProps, JSXElementConstructor, ReactNode } from "react";
import { cn } from "@/lib/cn";

/**
 * The props of a ui-sdk part whose wrapper adds classes or content of its own: `className` is a
 * string and `children` a node here, not the functions of the part's state ui-sdk also takes.
 */
export type Styled<
  // biome-ignore lint/suspicious/noExplicitAny: a component of any props, as React's own type has it.
  Part extends JSXElementConstructor<any>,
> = Omit<ComponentProps<Part>, "children" | "className"> & {
  children?: ReactNode;
  className?: string;
};

/**
 * `classes` with a part's own `className` after them, for a wrapper typed as its part is
 * (`typeof Part`), whose `className` may be ui-sdk's function of the part's state.
 */
export const classed = <State>(
  classes: string,
  className?: string | ((state: State) => string | undefined)
) =>
  typeof className === "function"
    ? (state: State) => cn(classes, className(state))
    : cn(classes, className);
