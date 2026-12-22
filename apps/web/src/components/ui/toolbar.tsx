import {
  ToolbarButton as ButtonPrimitive,
  ToolbarGroup as GroupPrimitive,
  ToolbarInput as InputPrimitive,
  ToolbarLink as LinkPrimitive,
  Toolbar as RootPrimitive,
  ToolbarSeparator as SeparatorPrimitive,
} from "@ui-sdk/react/toolbar";
import type { VariantProps } from "class-variance-authority";
import { cn } from "@/lib/cn";
import { buttonVariants } from "./button.tsx";
import { fieldBoxClass } from "./looks.ts";
import type { Styled } from "./styled.ts";

/**
 * Controls with one tab stop, the arrow keys going between them. Named by `aria-label`. A `Toggle`,
 * a `ToggleGroup` or a `SegmentedControl` joins it as it is, and the trigger of a menu or a select
 * through `ToolbarButton`'s `render`.
 */
function Toolbar({ className, ...props }: Styled<typeof RootPrimitive>) {
  return (
    <RootPrimitive
      className={cn(
        "flex w-fit items-center gap-1 data-[orientation=vertical]:flex-col",
        className
      )}
      {...props}
    />
  );
}

function ToolbarButton({
  className,
  size = "default",
  variant = "ghost",
  ...props
}: Styled<typeof ButtonPrimitive> & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      className={cn(
        buttonVariants({ size, variant }),
        "data-disabled:pointer-events-none",
        className
      )}
      {...props}
    />
  );
}

function ToolbarLink({
  className,
  size = "default",
  variant = "ghost",
  ...props
}: Styled<typeof LinkPrimitive> & VariantProps<typeof buttonVariants>) {
  return (
    <LinkPrimitive
      className={cn(
        buttonVariants({ size, variant }),
        "data-disabled:pointer-events-none",
        className
      )}
      {...props}
    />
  );
}

function ToolbarInput({
  className,
  ...props
}: Omit<Styled<typeof InputPrimitive>, "children">) {
  return (
    <InputPrimitive
      className={cn(
        fieldBoxClass,
        "w-20 px-2 placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring aria-invalid:border-destructive",
        className
      )}
      {...props}
    />
  );
}

/** Items that belong together, named by `aria-label`. */
function ToolbarGroup({ className, ...props }: Styled<typeof GroupPrimitive>) {
  return (
    <GroupPrimitive
      className={cn(
        "flex items-center gap-0.5 data-[orientation=vertical]:flex-col",
        className
      )}
      {...props}
    />
  );
}

/** The line between two sets of items, across the toolbar. */
function ToolbarSeparator({
  className,
  ...props
}: Styled<typeof SeparatorPrimitive>) {
  return (
    <SeparatorPrimitive
      className={cn(
        "shrink-0 bg-border data-[orientation=vertical]:mx-1 data-[orientation=horizontal]:my-1 data-[orientation=horizontal]:h-px data-[orientation=vertical]:h-4 data-[orientation=horizontal]:w-4 data-[orientation=vertical]:w-px",
        className
      )}
      {...props}
    />
  );
}

export {
  Toolbar,
  ToolbarButton,
  ToolbarGroup,
  ToolbarInput,
  ToolbarLink,
  ToolbarSeparator,
};
