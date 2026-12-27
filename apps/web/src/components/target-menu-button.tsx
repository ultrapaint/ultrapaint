import { MoreHorizontal } from "lucide-react";
import type { ComponentProps, MouseEvent } from "react";
import { cn } from "@/lib/cn";
import {
  type MenuTarget,
  showMenu,
  useContextMenu,
} from "../state/context-menu.ts";
import { ownFrameOf } from "../state/frame-ref.ts";
import { IconButton } from "./icon-button.tsx";

/** What a target's menu is of, to tell whether the menu open is this button's. */
const menuKey = (target: MenuTarget): string | null => {
  if (target.kind === "node") {
    return `${target.frame}#${target.nodeId}`;
  }
  // A view's menu is its page's (ADR 0011).
  return target.kind === "page" ? `page:${ownFrameOf(target.pageId)}` : null;
};

/**
 * The ⋯ of a page or an element, wherever it is listed or named: the menu a right-click there
 * opens, for a pointer that does not right-click (ADR 0016). `onOpen` selects what the menu is
 * about to touch first.
 */
export const TargetMenuButton = ({
  className,
  name,
  onOpen,
  target,
  ...props
}: {
  /** What the menu acts on, for its accessible name. */
  name: string;
  onOpen?: () => void;
  target: MenuTarget;
} & Pick<
  ComponentProps<typeof IconButton>,
  "className" | "size" | "tabIndex"
>) => {
  const key = menuKey(target);
  const open = useContextMenu(
    (s) => s.open && s.request !== null && menuKey(s.request.target) === key
  );
  return (
    <IconButton
      size="icon-sm"
      {...props}
      aria-expanded={open}
      aria-haspopup="menu"
      className={cn("shrink-0 text-muted-foreground", className)}
      label={`Actions for ${name}`}
      onClick={(e: MouseEvent<HTMLElement>) => {
        e.stopPropagation();
        onOpen?.();
        showMenu(target, e.currentTarget);
      }}
      // On the canvas a press beside a name moves what it names.
      onPointerDown={(e) => e.stopPropagation()}
      tooltip="Actions"
      variant="ghost"
    >
      <MoreHorizontal />
    </IconButton>
  );
};

/** Shown while the pointer is over its row or the focus is in it: a list at rest is its names. */
export const ROW_MENU =
  "in-aria-selected:opacity-100 opacity-0 pointer-coarse:opacity-100 group-focus-within:opacity-100 group-hover:opacity-100 aria-expanded:opacity-100";
