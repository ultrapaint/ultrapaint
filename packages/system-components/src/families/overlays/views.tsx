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
  Drawer,
  DrawerBackdrop,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerHandle,
  DrawerTitle,
  DrawerTrigger,
} from "@ui-sdk/react/drawer";
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@ui-sdk/react/hover-card";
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
import {
  type ComponentType,
  type ReactElement,
  type ReactNode,
  useRef,
} from "react";
import { createPortal } from "react-dom";
import { useComponentFrame, useOverlay, usePlacement } from "../../frame.ts";
import {
  anchoredProps,
  Cross,
  has,
  InFrame,
  items,
  linkTo,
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

function SystemHoverCard(props: SystemComponentProps) {
  const { interactive: _, ...overlay } = useOverlay(props.open);
  const { content, popup, trigger } = usePlacement<HTMLAnchorElement>({
    align: "center",
    anyAxis: true,
    offset: 8,
    side: sideOf(props.side, "bottom"),
  });
  return (
    <HoverCard {...overlay}>
      <HoverCardTrigger
        ref={trigger}
        render={
          <a
            {...marksOf(props)}
            {...linkTo(str(props.href))}
            data-slot="trigger"
            data-system="trigger"
            onClickCapture={props.onClickCapture}
            style={props.style}
          />
        }
      >
        {props.slots?.trigger}
      </HoverCardTrigger>
      <InFrame>
        <HoverCardContent
          {...anchoredProps(props)}
          {...content}
          data-system-popup=""
          ref={popup}
          render={named("hover-card")}
        >
          <div data-slot="hover-card-content">{props.children}</div>
        </HoverCardContent>
      </InFrame>
    </HoverCard>
  );
}

/** The trigger of what lies over the page. */
const overPageTrigger = (props: SystemComponentProps, open: boolean) => (
  <span
    // Closed, the trigger is the instance on the page; open, what it opens is.
    {...(open ? {} : marksOf(props))}
    {...pressable}
    data-slot="trigger"
    data-system="trigger"
    onClickCapture={props.onClickCapture}
  />
);

/** What the content of one takes, `at` its part's name. */
const overPageProps = (
  props: SystemComponentProps,
  at: string,
  { interactive, open }: { interactive: boolean; open: boolean }
) =>
  ({
    ...specMarksOf(props),
    ...(open ? portalMarksOf(props) : {}),
    "data-system-portal": "",
    finalFocus: interactive ? undefined : "none",
    initialFocus: interactive ? undefined : "none",
    inline: true,
    render: named(at),
    style: props.style,
  }) as const;

interface TextPart {
  readonly children: ReactNode;
  readonly render: ReactElement;
}

/** Its header, the title and the description unless the design fills it, and its content. */
function OverPageBody({
  at,
  Description,
  props,
  Title,
}: {
  readonly at: string;
  readonly Description: ComponentType<TextPart>;
  readonly props: SystemComponentProps;
  readonly Title: ComponentType<TextPart>;
}) {
  const title = str(props.title);
  const description = str(props.description);
  const header = props.slots?.[`${at}-header`];
  return (
    <>
      {has(header) || title || description ? (
        <div data-slot={`${at}-header`}>
          {header ?? (
            <>
              {title && (
                <Title render={named(`${at}-title`, "h2")}>{title}</Title>
              )}
              {description && (
                <Description render={named(`${at}-description`, "p")}>
                  {description}
                </Description>
              )}
            </>
          )}
        </div>
      ) : null}
      {has(props.children) ? (
        <div data-slot={`${at}-content`}>{props.children}</div>
      ) : null}
    </>
  );
}

function SystemDialog(props: SystemComponentProps) {
  const { interactive, ...overlay } = useOverlay(props.open);
  const { open } = overlay;
  const trigger = props.slots?.trigger;
  const footer = props.slots?.["dialog-footer"];
  return (
    <Dialog
      {...overlay}
      // The backdrop is the frame's: the editor around it keeps working.
      modal={interactive ? "trap-focus" : false}
    >
      {has(trigger) && (
        <DialogTrigger render={overPageTrigger(props, open)}>
          {trigger}
        </DialogTrigger>
      )}
      <InFrame>
        <DialogBackdrop {...specMarksOf(props)} data-slot="dialog-backdrop" />
        <DialogContent
          {...overPageProps(props, "dialog", { interactive, open })}
          data-size={str(props.size, "md")}
        >
          <OverPageBody
            at="dialog"
            Description={DialogDescription}
            props={props}
            Title={DialogTitle}
          />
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
 * ui-sdk's Dialog in an alert's role, since its AlertDialog always blocks the page, and here that is
 * the editor: only an answer or Escape closes it, and the focus starts on its first answer, Cancel.
 */
function SystemAlertDialog(props: SystemComponentProps) {
  const { interactive, ...overlay } = useOverlay(props.open);
  const { open } = overlay;
  const firstAnswer = useRef<HTMLButtonElement>(null);
  const trigger = props.slots?.trigger;
  const cancel = str(props.cancel, "Cancel");
  return (
    <Dialog
      {...overlay}
      closeOnOutsidePress={false}
      modal={interactive ? "trap-focus" : false}
    >
      {has(trigger) && (
        <DialogTrigger render={overPageTrigger(props, open)}>
          {trigger}
        </DialogTrigger>
      )}
      <InFrame>
        <DialogBackdrop
          {...specMarksOf(props)}
          render={named("alert-dialog-backdrop")}
        />
        <DialogContent
          {...overPageProps(props, "alert-dialog", { interactive, open })}
          initialFocus={interactive ? () => firstAnswer.current : "none"}
          render={<div data-slot="alert-dialog" role="alertdialog" />}
        >
          <OverPageBody
            at="alert-dialog"
            Description={DialogDescription}
            props={props}
            Title={DialogTitle}
          />
          <div data-slot="alert-dialog-footer">
            {cancel && (
              <DialogClose
                ref={firstAnswer}
                render={named("alert-dialog-cancel", "button")}
              >
                {cancel}
              </DialogClose>
            )}
            <DialogClose
              ref={cancel ? undefined : firstAnswer}
              render={named("alert-dialog-action", "button")}
            >
              {str(props.action, "Continue")}
            </DialogClose>
          </div>
        </DialogContent>
      </InFrame>
    </Dialog>
  );
}

function SystemDrawer(props: SystemComponentProps) {
  const { interactive, ...overlay } = useOverlay(props.open);
  const { open } = overlay;
  const trigger = props.slots?.trigger;
  const footer = props.slots?.["drawer-footer"];
  return (
    <Drawer
      {...overlay}
      // Its other way to be dragged, a scroller's on a touch screen, is as large as the window.
      driver="pointer"
      modal={interactive ? "trap-focus" : false}
      side={sideOf(props.side, "bottom")}
    >
      {has(trigger) && (
        <DrawerTrigger render={overPageTrigger(props, open)}>
          {trigger}
        </DrawerTrigger>
      )}
      <InFrame>
        <DrawerBackdrop {...specMarksOf(props)} data-slot="drawer-backdrop" />
        <DrawerContent
          {...overPageProps(props, "drawer", { interactive, open })}
        >
          <DrawerHandle aria-label="Drag to close" data-slot="drawer-handle" />
          <OverPageBody
            at="drawer"
            Description={DrawerDescription}
            props={props}
            Title={DrawerTitle}
          />
          {has(footer) ? <div data-slot="drawer-footer">{footer}</div> : null}
          <DrawerClose aria-label="Close" data-slot="drawer-close">
            <Cross />
          </DrawerClose>
        </DrawerContent>
      </InFrame>
    </Drawer>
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
  AlertDialog: SystemAlertDialog,
  Dialog: SystemDialog,
  Drawer: SystemDrawer,
  HoverCard: SystemHoverCard,
  Menu: SystemMenu,
  Popover: SystemPopover,
  Toast,
  Tooltip: SystemTooltip,
};
