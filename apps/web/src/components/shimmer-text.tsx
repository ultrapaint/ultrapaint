import { cn } from "@/lib/cn";

/**
 * Text with a light passing through it while `on`: something is in progress. The text stays muted
 * and a bright copy of it shows through a soft window that slides across, the copy sliding back as
 * far so it stands still: only transforms move, which the compositor runs without the page being
 * painted again each frame (ADR 0008). The span is a box of its own (a flex item, a `block`), so
 * the window is cut to it. Text only: it is drawn twice.
 */
export const ShimmerText = ({
  children,
  className,
  on = true,
}: {
  children: string;
  className?: string;
  on?: boolean;
}) =>
  on ? (
    <span
      className={cn(
        "relative overflow-hidden text-muted-foreground",
        className
      )}
    >
      {children}
      <span aria-hidden="true" className="shimmer-window">
        <span className="shimmer-light">{children}</span>
      </span>
    </span>
  ) : (
    <span className={className}>{children}</span>
  );
