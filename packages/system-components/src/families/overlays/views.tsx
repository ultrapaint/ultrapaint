/** @jsxRuntime automatic */
// The runtime said here, not only in this package's tsconfig: the server runs this file under
// tsx in development with its own tsconfig, which tsx applies to its own files alone (ADR 0010).
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@ui-sdk/react/dialog";
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuSeparator,
  MenuTrigger,
} from "@ui-sdk/react/menu";
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from "@ui-sdk/react/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-sdk/react/tooltip";
import { createPortal } from "react-dom";
import { useComponentFrame, useOverlay, usePlacement } from "../../frame.ts";
import {
  anchoredProps,
  Cross,
  has,
  InFrame,
  items,
  marksOf,
  named,
  portalMarksOf,
  pressable,
  type SystemComponentProps,
  type SystemComponentViews,
  specMarksOf,
  str,
} from "../views-kit.tsx";

function SystemMenu(props: SystemComponentProps) {
  const entries = items(props.items);
  const { drawItem } = props;
  const { interactive, ...overlay } = useOverlay(props.open);
  const { content, popup, trigger } = usePlacement({
    align: str(props.align, "start") as "start" | "center" | "end",
    offset: 6,
    side: "bottom",
  });
  return (
    <Menu {...overlay} modal={interactive ? "pointer" : false}>
      <MenuTrigger
        ref={trigger}
        render={
          <span
            {...marksOf(props)}
            {...pressable}
            data-slot="root"
            data-system="trigger"
            onClickCapture={props.onClickCapture}
            style={props.style}
          />
        }
      >
        {props.children}
      </MenuTrigger>
      <InFrame>
        <MenuContent
          {...anchoredProps(props)}
          {...content}
          data-system-popup=""
          finalFocus={interactive ? undefined : "none"}
          ref={popup}
          render={named("menu-popup")}
        >
          {entries.map((entry, i) =>
            entry.label === "-" ? (
              // biome-ignore lint/suspicious/noArrayIndexKey: separators have no other name
              <MenuSeparator data-slot="menu-separator" key={`-${i}`} />
            ) : (
              <MenuItem
                data-slot="menu-item"
                key={entry.label}
                label={entry.label}
              >
                {drawItem ? drawItem(entry) : entry.label}
              </MenuItem>
            )
          )}
        </MenuContent>
      </InFrame>
    </Menu>
  );
}

const SIDES = new Set(["top", "bottom", "left", "right"]);
const sideOf = (value: unknown, fallback: "top" | "bottom") => {
  const side = str(value, fallback);
  return (SIDES.has(side) ? side : fallback) as
    | "top"
    | "bottom"
    | "left"
    | "right";
};

function SystemPopover(props: SystemComponentProps) {
  const { interactive, ...overlay } = useOverlay(props.open);
  const { content, popup, trigger } = usePlacement({
    align: "center",
    anyAxis: true,
    offset: 8,
    side: sideOf(props.side, "bottom"),
  });
  const title = str(props.title);
  return (
    <Popover {...overlay} modal={false}>
      <PopoverTrigger
        ref={trigger}
        render={
          <span
            {...marksOf(props)}
            {...pressable}
            data-slot="trigger"
            data-system="trigger"
            onClickCapture={props.onClickCapture}
            style={props.style}
          />
        }
      >
        {props.slots?.trigger}
      </PopoverTrigger>
      <InFrame>
        <PopoverContent
          {...anchoredProps(props)}
          {...content}
          data-system-popup=""
          finalFocus={interactive ? undefined : "none"}
          ref={popup}
          render={named("popover")}
        >
          {title && (
            <PopoverTitle data-slot="popover-title">{title}</PopoverTitle>
          )}
          <div data-slot="popover-content">{props.children}</div>
        </PopoverContent>
      </InFrame>
    </Popover>
  );
}

function SystemTooltip(props: SystemComponentProps) {
  const { interactive: _, ...overlay } = useOverlay(props.open);
  const { content, popup, trigger } = usePlacement({
    align: "center",
    anyAxis: true,
    offset: 8,
    side: sideOf(props.side, "top"),
  });
  return (
    <Tooltip {...overlay} delay={300}>
      <TooltipTrigger
        ref={trigger}
        render={
          <span
            {...marksOf(props)}
            data-slot="root"
            data-system="trigger"
            onClickCapture={props.onClickCapture}
            style={props.style}
          />
        }
      >
        {props.children}
      </TooltipTrigger>
      <InFrame>
        <TooltipContent
          {...anchoredProps(props)}
          {...content}
          ref={popup}
          render={named("tooltip")}
        >
          {str(props.content, "A helpful hint")}
        </TooltipContent>
      </InFrame>
    </Tooltip>
  );
}

function SystemDialog(props: SystemComponentProps) {
  const { interactive, ...overlay } = useOverlay(props.open);
  const title = str(props.title);
  const description = str(props.description);
  const trigger = props.slots?.trigger;
  const header = props.slots?.["dialog-header"];
  const footer = props.slots?.["dialog-footer"];
  const marks = marksOf(props);
  const { open } = overlay;
  return (
    <Dialog
      {...overlay}
      // The backdrop is the frame's: the editor around it keeps working.
      modal={interactive ? "trap-focus" : false}
    >
      {has(trigger) && (
        <DialogTrigger
          render={
            <span
              // Closed, the trigger is the instance on the page; open, the dialog is.
              {...(open ? {} : marks)}
              {...pressable}
              data-slot="trigger"
              data-system="trigger"
              onClickCapture={props.onClickCapture}
            />
          }
        >
          {trigger}
        </DialogTrigger>
      )}
      <InFrame>
        <DialogBackdrop {...specMarksOf(props)} data-slot="dialog-backdrop" />
        <DialogContent
          {...specMarksOf(props)}
          {...(open ? portalMarksOf(props) : {})}
          data-size={str(props.size, "md")}
          data-system-portal=""
          finalFocus={interactive ? undefined : "none"}
          initialFocus={interactive ? undefined : "none"}
          inline
          render={named("dialog")}
          style={props.style}
        >
          {has(header) || title || description ? (
            <div data-slot="dialog-header">
              {header ?? (
                <>
                  {title && (
                    <DialogTitle data-slot="dialog-title">{title}</DialogTitle>
                  )}
                  {description && (
                    <DialogDescription data-slot="dialog-description">
                      {description}
                    </DialogDescription>
                  )}
                </>
              )}
            </div>
          ) : null}
          {has(props.children) ? (
            <div data-slot="dialog-content">{props.children}</div>
          ) : null}
          {has(footer) ? <div data-slot="dialog-footer">{footer}</div> : null}
          <DialogClose aria-label="Close" data-slot="dialog-close">
            <Cross />
          </DialogClose>
        </DialogContent>
      </InFrame>
    </Dialog>
  );
}

/**
 * A notification in the frame's corner. It has no trigger: a design shows it (`open`), as the
 * state of a page after something happened.
 */
function Toast(props: SystemComponentProps) {
  const { container } = useComponentFrame();
  const { open } = useOverlay(props.open);
  if (!(open && container)) {
    return null;
  }
  return createPortal(
    <div data-system-toasts="">
      <div
        {...marksOf(props)}
        data-slot="root"
        data-system="toast"
        data-variant={str(props.variant, "default")}
        onClickCapture={props.onClickCapture}
        role="status"
        style={props.style}
      >
        <div data-slot="toast-title">{str(props.title)}</div>
        {str(props.description) && (
          <div data-slot="toast-description">{str(props.description)}</div>
        )}
        {has(props.children) ? (
          <div data-slot="toast-action">{props.children}</div>
        ) : null}
      </div>
    </div>,
    container
  );
}

/** The family's views, by the name an instance gives. */
export const OVERLAYS_VIEWS: SystemComponentViews = {
  Dialog: SystemDialog,
  Menu: SystemMenu,
  Popover: SystemPopover,
  Toast,
  Tooltip: SystemTooltip,
};
