import {
  RatingItem as ItemPrimitive,
  Rating as RootPrimitive,
} from "@ui-sdk/react/rating";
import { type LucideIcon, StarIcon } from "lucide-react";
import { cn } from "@/lib/cn";
import type { Styled } from "./styled.ts";

/** A score of stars: `readOnly` shows one, and `step={0.5}` takes halves. */
function Rating({
  className,
  children = <RatingItem />,
  ...props
}: Styled<typeof RootPrimitive>) {
  return (
    <RootPrimitive
      className={cn(
        "inline-flex w-fit items-center data-disabled:opacity-50",
        className
      )}
      {...props}
    >
      {children}
    </RootPrimitive>
  );
}

/** One star, which `Rating` draws as many times as the score goes to: its outline, filled as far as the score. */
function RatingItem({
  className,
  icon: Icon = StarIcon,
  ...props
}: Omit<Styled<typeof ItemPrimitive>, "children"> & { icon?: LucideIcon }) {
  return (
    <ItemPrimitive
      className={cn(
        "relative flex size-control-sm shrink-0 cursor-pointer items-center justify-center rounded-sm text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring data-disabled:cursor-default data-readonly:cursor-default",
        className
      )}
      {...props}
    >
      <Icon aria-hidden className="size-4" />
      <span
        aria-hidden
        className="pointer-events-none absolute inset-y-1 start-1 w-[calc(var(--rating-fill,0)*--spacing(4))] overflow-hidden text-primary"
        data-name="rating-fill"
      >
        <Icon className="size-4 fill-current" />
      </span>
    </ItemPrimitive>
  );
}

export { Rating, RatingItem };
