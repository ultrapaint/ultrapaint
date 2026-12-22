import {
  PaginationEllipsis as EllipsisPrimitive,
  PaginationFirst as FirstPrimitive,
  PaginationItem as ItemPrimitive,
  PaginationLast as LastPrimitive,
  PaginationLink as LinkPrimitive,
  PaginationList as ListPrimitive,
  PaginationNext as NextPrimitive,
  PaginationPrevious as PreviousPrimitive,
  Pagination as RootPrimitive,
} from "@ui-sdk/react/pagination";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  ChevronsLeftIcon,
  ChevronsRightIcon,
  EllipsisIcon,
} from "lucide-react";
import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";
import { buttonVariants } from "./button.tsx";
import type { Styled } from "./styled.ts";

/** Named by `aria-label`, as a page may hold more than one. */
function Pagination({ className, ...props }: Styled<typeof RootPrimitive>) {
  return (
    <RootPrimitive
      className={cn("flex w-full justify-center", className)}
      {...props}
    />
  );
}

/** Its child is a function of the pages to draw: a number each, and a string for each gap. */
function PaginationList({
  className,
  ...props
}: Omit<ComponentProps<typeof ListPrimitive>, "className"> & {
  className?: string;
}) {
  return (
    <ListPrimitive
      className={cn("flex items-center gap-1", className)}
      {...props}
    />
  );
}

const PaginationItem = ItemPrimitive;

function PaginationLink({ className, ...props }: Styled<typeof LinkPrimitive>) {
  return (
    <LinkPrimitive
      className={cn(
        buttonVariants({ variant: "ghost" }),
        "min-w-control cursor-pointer px-2 text-muted-foreground tabular-nums data-current:bg-accent data-current:text-foreground",
        className
      )}
      {...props}
    />
  );
}

const stepClass = cn(
  buttonVariants({ size: "icon", variant: "ghost" }),
  "cursor-pointer data-disabled:pointer-events-none"
);

function PaginationPrevious({
  className,
  children = <ChevronLeftIcon aria-hidden />,
  ...props
}: Styled<typeof PreviousPrimitive>) {
  return (
    <PreviousPrimitive
      aria-label="Previous page"
      className={cn(stepClass, className)}
      {...props}
    >
      {children}
    </PreviousPrimitive>
  );
}

function PaginationNext({
  className,
  children = <ChevronRightIcon aria-hidden />,
  ...props
}: Styled<typeof NextPrimitive>) {
  return (
    <NextPrimitive
      aria-label="Next page"
      className={cn(stepClass, className)}
      {...props}
    >
      {children}
    </NextPrimitive>
  );
}

function PaginationFirst({
  className,
  children = <ChevronsLeftIcon aria-hidden />,
  ...props
}: Styled<typeof FirstPrimitive>) {
  return (
    <FirstPrimitive
      aria-label="First page"
      className={cn(stepClass, className)}
      {...props}
    >
      {children}
    </FirstPrimitive>
  );
}

function PaginationLast({
  className,
  children = <ChevronsRightIcon aria-hidden />,
  ...props
}: Styled<typeof LastPrimitive>) {
  return (
    <LastPrimitive
      aria-label="Last page"
      className={cn(stepClass, className)}
      {...props}
    >
      {children}
    </LastPrimitive>
  );
}

function PaginationEllipsis({
  className,
  ...props
}: Omit<Styled<typeof EllipsisPrimitive>, "children">) {
  return (
    <EllipsisPrimitive
      className={cn(
        "flex size-control items-center justify-center text-muted-foreground in-data-disabled:opacity-50",
        className
      )}
      {...props}
    >
      <EllipsisIcon className="size-4" />
    </EllipsisPrimitive>
  );
}

export {
  Pagination,
  PaginationEllipsis,
  PaginationFirst,
  PaginationItem,
  PaginationLast,
  PaginationLink,
  PaginationList,
  PaginationNext,
  PaginationPrevious,
};
