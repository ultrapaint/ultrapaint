import {
  ToggleGroup as ToggleGroupPrimitive,
  Toggle as TogglePrimitive,
} from "@ui-sdk/react/toggle";
import { cva, type VariantProps } from "class-variance-authority";
import {
  type ComponentProps,
  type CSSProperties,
  createContext,
  type ReactNode,
  use,
} from "react";
import { cn } from "@/lib/cn";
import type { Styled } from "./styled.ts";

const toggleVariants = cva(
  "group/toggle inline-flex items-center justify-center gap-1 whitespace-nowrap rounded-md font-control outline-none transition-[color,background-color,border-color,box-shadow,opacity] hover:bg-accent hover:text-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/25 disabled:pointer-events-none disabled:opacity-50 aria-pressed:bg-accent aria-invalid:border-destructive aria-invalid:ring-destructive/20 data-disabled:pointer-events-none data-disabled:opacity-50 dark:aria-invalid:ring-destructive/40 [&_svg:not([class*='size-'])]:size-4 [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    defaultVariants: {
      size: "default",
      variant: "default",
    },
    variants: {
      size: {
        default:
          "h-control min-w-control px-2 has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5",
        lg: "h-control-lg min-w-control-lg px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2",
        sm: "h-control-sm min-w-control-sm rounded-[min(var(--radius-md),8px)] px-2 has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3",
      },
      variant: {
        default: "bg-transparent",
        outline: "border border-foreground/15 bg-transparent hover:bg-accent",
      },
    },
  }
);

/** What a group gives the toggles in it. */
const ToggleGroupContext = createContext<
  (VariantProps<typeof toggleVariants> & { spacing: number }) | null
>(null);

function ToggleGroup<Value extends string = string>({
  className,
  variant,
  size,
  spacing = 2,
  orientation = "horizontal",
  style,
  children,
  ...props
}: Omit<
  ComponentProps<typeof ToggleGroupPrimitive<Value>>,
  "children" | "className" | "style"
> &
  VariantProps<typeof toggleVariants> & {
    children?: ReactNode;
    className?: string;
    spacing?: number;
    style?: CSSProperties;
  }) {
  return (
    <ToggleGroupPrimitive<Value>
      className={cn(
        "group/toggle-group flex w-fit flex-row items-center gap-[--spacing(var(--gap))] rounded-md data-vertical:flex-col data-vertical:items-stretch data-[size=sm]:rounded-[min(var(--radius-md),8px)]",
        className
      )}
      data-size={size}
      data-spacing={spacing}
      data-variant={variant}
      orientation={orientation}
      style={{ "--gap": spacing, ...style } as CSSProperties}
      {...props}
    >
      <ToggleGroupContext value={{ size, spacing, variant }}>
        {children}
      </ToggleGroupContext>
    </ToggleGroupPrimitive>
  );
}

/** A toggle on its own, or one of a `ToggleGroup`, whose size and variant it takes. */
function Toggle({
  className,
  variant = "default",
  size = "default",
  ...props
}: Styled<typeof TogglePrimitive> & VariantProps<typeof toggleVariants>) {
  const group = use(ToggleGroupContext);
  if (!group) {
    return (
      <TogglePrimitive
        className={cn(toggleVariants({ className, size, variant }))}
        {...props}
      />
    );
  }
  const drawn = {
    size: group.size || size,
    variant: group.variant || variant,
  };
  return (
    <TogglePrimitive
      className={cn(
        "shrink-0 focus:z-10 focus-visible:z-10 group-data-[spacing=0]/toggle-group:rounded-none group-data-vertical/toggle-group:data-[spacing=0]:data-[variant=outline]:border-t-0 group-data-horizontal/toggle-group:data-[spacing=0]:data-[variant=outline]:border-l-0 group-data-[spacing=0]/toggle-group:px-2 group-data-[spacing=0]/toggle-group:has-data-[icon=inline-end]:pr-1.5 group-data-[spacing=0]/toggle-group:has-data-[icon=inline-start]:pl-1.5 group-data-horizontal/toggle-group:data-[spacing=0]:last:rounded-r-md group-data-vertical/toggle-group:data-[spacing=0]:last:rounded-b-md group-data-vertical/toggle-group:data-[spacing=0]:data-[variant=outline]:first:border-t group-data-horizontal/toggle-group:data-[spacing=0]:data-[variant=outline]:first:border-l group-data-vertical/toggle-group:data-[spacing=0]:first:rounded-t-md group-data-horizontal/toggle-group:data-[spacing=0]:first:rounded-l-md",
        toggleVariants(drawn),
        className
      )}
      data-size={drawn.size}
      data-spacing={group.spacing}
      data-variant={drawn.variant}
      {...props}
    />
  );
}

export { Toggle, ToggleGroup, toggleVariants };
