/** @jsxRuntime automatic */
// The runtime said here, not only in this package's tsconfig: the server runs this file under
// tsx in development with its own tsconfig, which tsx applies to its own files alone (ADR 0010).
/**
 * The system components, drawn (ADR 0015): ui-sdk's behaviour, every part marked with its `data-slot`
 * for the look (`look.ts`, then the project's looks) to style. The renderer gives each one the
 * props of its instance, its children (the default slot) and the nodes of its other slots
 * (`slots`), and the node's marks and box (`data-ed-*`, `style`), which go on the element that is
 * the instance on the page.
 *
 * An overlay is its trigger in the page's flow and its popup in the frame's body: drawn open, the
 * popup carries the node's marks too, so it can be pointed at and measured; its parts are marked
 * for the looks (`data-ed-p`) as they are not inside the instance's element.
 */
import { Avatar, AvatarFallback, AvatarImage } from "@ui-sdk/react/avatar";
import { Checkbox, CheckboxIndicator } from "@ui-sdk/react/checkbox";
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
import { Radio, RadioGroup, RadioIndicator } from "@ui-sdk/react/radio";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectItemIndicator,
  SelectLabel,
  SelectList,
  SelectTrigger,
  SelectValue,
} from "@ui-sdk/react/select";
import { Separator } from "@ui-sdk/react/separator";
import { Switch, SwitchThumb } from "@ui-sdk/react/switch";
import { Tabs, TabsIndicator, TabsList, TabsTab } from "@ui-sdk/react/tabs";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-sdk/react/tooltip";
import {
  type CSSProperties,
  createElement,
  type ReactNode,
  useId,
} from "react";
import { createPortal } from "react-dom";
import { useComponentFrame, useOverlay, usePlacement } from "./frame.ts";

/** An item of a Select or a Menu: its label, and the picture a template may show (ADR 0015). */
interface ListItem {
  readonly image?: string | undefined;
  readonly label: string;
}

/** What the renderer gives a system component besides its instance's props. */
interface SystemComponentProps {
  readonly children?: ReactNode;
  /** Draws an item of a Select or a Menu from the look's template; its label alone without one. */
  readonly drawItem?: ((item: ListItem) => ReactNode) | undefined;
  readonly onClickCapture?: (event: {
    preventDefault: () => void;
    stopPropagation: () => void;
  }) => void;
  /** The nodes of each named slot. */
  readonly slots?: Readonly<Record<string, ReactNode>>;
  readonly style?: CSSProperties;
  readonly [prop: string]: unknown;
}

/** The marks of the node (`data-*`), its box and a link's handler: what the instance's element carries. */
const marksOf = (props: SystemComponentProps) => {
  const marks: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(props)) {
    if (key.startsWith("data-") && value !== undefined) {
      marks[key] = value;
    }
  }
  return marks;
};

/**
 * The marks a portalled part carries: the node's (so it is pointed at and measured as the
 * instance), and the component's for the looks as a portal (`data-ed-p`), not as its root.
 */
const portalMarksOf = (props: SystemComponentProps) => {
  const { "data-ed-c": component, ...marks } = marksOf(props);
  return component === undefined ? marks : { ...marks, "data-ed-p": component };
};

const str = (value: unknown, fallback = ""): string => {
  if (typeof value === "string") {
    return value;
  }
  return typeof value === "number" ? String(value) : fallback;
};
const bool = (value: unknown) => value === true;
/**
 * A list prop: an array of labels or of `{ label, image }`, or a string of comma-separated items
 * as a person might type it.
 */
const items = (value: unknown): ListItem[] => {
  if (Array.isArray(value)) {
    return value
      .map((item): ListItem => {
        if (typeof item === "object" && item !== null && "label" in item) {
          const { image, label } = item as Record<string, unknown>;
          return {
            label: str(label),
            ...(typeof image === "string" && image !== "" && { image }),
          };
        }
        return { label: str(item) };
      })
      .filter((item) => item.label !== "");
  }
  if (typeof value === "string") {
    return value
      .split(",")
      .map((item) => ({ label: item.trim() }))
      .filter((item) => item.label !== "");
  }
  return [];
};
/**
 * The element a ui-sdk part renders, under the catalogue's name for it. The part marks its element
 * with ui-sdk's own name (`select-content`) over any it is given, but not over its `render`'s.
 */
const named = (slot: string, tag: "button" | "div" | "span" = "div") =>
  createElement(tag, { "data-slot": slot });
/**
 * What a control or a trigger drawn as a `<span>` says of itself. ui-sdk adds it once it runs, and
 * the markup at rest never does (ADR 0010).
 */
const pressable = { role: "button", tabIndex: 0 } as const;
const tabStop = (disabled: boolean) => ({ tabIndex: disabled ? -1 : 0 });
/** Whether a slot was given anything to draw. */
const has = (node: ReactNode) =>
  node !== undefined && node !== null && node !== false;

/** The marks the looks find a portal by: the component as a portal, its variant props, a pinned state. */
const specMarksOf = (props: SystemComponentProps) => ({
  "data-ed-p": props["data-ed-c"],
  "data-ed-state": props["data-ed-state"],
  "data-ed-v": props["data-ed-v"],
});

/** Its children in the frame's body, where popups go; nothing without a frame (markup at rest). */
const InFrame = ({ children }: { readonly children: ReactNode }) => {
  const { container } = useComponentFrame();
  return container ? createPortal(children, container) : null;
};

/** What a popup beside its trigger carries: the marks of a portal, painted in the frame itself. */
const anchoredProps = (props: SystemComponentProps) => ({
  ...portalMarksOf(props),
  // The boundary is already kept in from the frame's edges.
  collisionPadding: 0,
  "data-system-portal": "",
  inline: true,
});

/* ---------------- Inline ---------------- */

function Button(props: SystemComponentProps) {
  const loading = bool(props.loading);
  return (
    <button
      type="button"
      {...marksOf(props)}
      data-loading={loading || undefined}
      data-size={str(props.size, "md")}
      data-slot="root"
      data-system="button"
      data-variant={str(props.variant, "primary")}
      disabled={bool(props.disabled) || loading}
      onClickCapture={props.onClickCapture}
      style={props.style}
    >
      {loading && <span aria-hidden data-slot="button-spinner" />}
      {props.children}
    </button>
  );
}

function Badge(props: SystemComponentProps) {
  return (
    <span
      {...marksOf(props)}
      data-slot="root"
      data-system="badge"
      data-variant={str(props.variant, "default")}
      onClickCapture={props.onClickCapture}
      style={props.style}
    >
      {props.children}
    </span>
  );
}

/** The button's spinner on its own. */
function Spinner(props: SystemComponentProps) {
  return (
    <span
      aria-label="Loading"
      role="status"
      {...marksOf(props)}
      data-size={str(props.size, "md")}
      data-slot="root"
      data-system="spinner"
      onClickCapture={props.onClickCapture}
      style={props.style}
    />
  );
}

function SystemAvatar(props: SystemComponentProps) {
  const src = str(props.src);
  const { container } = useComponentFrame();
  return (
    <Avatar
      {...marksOf(props)}
      data-size={str(props.size, "md")}
      data-system="avatar"
      onClickCapture={props.onClickCapture}
      render={named("root", "span")}
      style={props.style}
    >
      {/* At rest, outside a frame, nothing loads the picture: the fallback stands for it. */}
      {src !== "" && container && (
        <AvatarImage data-slot="avatar-image" src={src} />
      )}
      <AvatarFallback data-slot="avatar-fallback">
        {str(props.fallback, "AL")}
      </AvatarFallback>
    </Avatar>
  );
}

function Card(props: SystemComponentProps) {
  const title = str(props.title);
  const description = str(props.description);
  const header = props.slots?.["card-header"];
  const footer = props.slots?.["card-footer"];
  return (
    <div
      {...marksOf(props)}
      data-slot="root"
      data-system="card"
      onClickCapture={props.onClickCapture}
      style={props.style}
    >
      {has(header) || title || description ? (
        <div data-slot="card-header">
          {header ?? (
            <>
              {title && <div data-slot="card-title">{title}</div>}
              {description && (
                <div data-slot="card-description">{description}</div>
              )}
            </>
          )}
        </div>
      ) : null}
      {has(props.children) ? (
        <div data-slot="card-content">{props.children}</div>
      ) : null}
      {has(footer) ? <div data-slot="card-footer">{footer}</div> : null}
    </div>
  );
}

function SystemSeparator(props: SystemComponentProps) {
  const orientation =
    str(props.orientation, "horizontal") === "vertical"
      ? "vertical"
      : "horizontal";
  return (
    <Separator
      {...marksOf(props)}
      data-system="separator"
      orientation={orientation}
      render={named("root")}
      style={props.style}
    />
  );
}

const Label = ({ text }: { readonly text: string }) =>
  text ? <span data-slot="field-label">{text}</span> : null;

/**
 * A text field. Its icon (`input-icon`) is drawn over the start of the input's own box, which
 * keeps its border and its states, the text starting after it.
 */
function Input(props: SystemComponentProps) {
  const icon = props.slots?.["input-icon"];
  const disabled = bool(props.disabled);
  const input = (
    <input
      aria-invalid={bool(props.invalid) || undefined}
      data-size={str(props.size, "md")}
      data-slot="input"
      defaultValue={str(props.value)}
      disabled={disabled}
      key={str(props.value)}
      placeholder={str(props.placeholder)}
      type={str(props.type, "text")}
    />
  );
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: the input is inside the label, drawn from a variable
    <label
      {...marksOf(props)}
      data-slot="root"
      data-system="field"
      onClickCapture={props.onClickCapture}
      style={props.style}
    >
      <Label text={str(props.label)} />
      {has(icon) ? (
        <span data-system="input-box">
          <span data-disabled={disabled || undefined} data-slot="input-icon">
            {icon}
          </span>
          {input}
        </span>
      ) : (
        input
      )}
    </label>
  );
}

function Textarea(props: SystemComponentProps) {
  const rows = typeof props.rows === "number" ? props.rows : 3;
  return (
    <label
      {...marksOf(props)}
      data-slot="root"
      data-system="field"
      onClickCapture={props.onClickCapture}
      style={props.style}
    >
      <Label text={str(props.label)} />
      <textarea
        aria-invalid={bool(props.invalid) || undefined}
        data-slot="textarea"
        defaultValue={str(props.value)}
        disabled={bool(props.disabled)}
        key={str(props.value)}
        placeholder={str(props.placeholder)}
        rows={rows}
      />
    </label>
  );
}

function SystemCheckbox(props: SystemComponentProps) {
  const checked = bool(props.checked);
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: ui-sdk's control, inside the label, is a span with its role and an input
    <label
      {...marksOf(props)}
      data-slot="root"
      data-system="check"
      onClickCapture={props.onClickCapture}
      style={props.style}
    >
      <Checkbox
        data-slot="checkbox"
        defaultChecked={checked}
        disabled={bool(props.disabled)}
        key={String(checked)}
        render={<span {...tabStop(bool(props.disabled))} />}
      >
        <CheckboxIndicator data-slot="checkbox-indicator">
          <svg aria-hidden viewBox="0 0 16 16">
            <path
              d="m3.5 8.5 3 3 6-7"
              fill="none"
              stroke="currentColor"
              style={{ strokeWidth: "var(--icon-stroke, 2)" }}
            />
          </svg>
        </CheckboxIndicator>
      </Checkbox>
      {str(props.label) && (
        <span data-slot="field-label">{str(props.label)}</span>
      )}
    </label>
  );
}

function SystemSwitch(props: SystemComponentProps) {
  const checked = bool(props.checked);
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: ui-sdk's control, inside the label, is a span with its role and an input
    <label
      {...marksOf(props)}
      data-slot="root"
      data-system="check"
      onClickCapture={props.onClickCapture}
      style={props.style}
    >
      <Switch
        data-slot="switch"
        defaultChecked={checked}
        disabled={bool(props.disabled)}
        key={String(checked)}
        render={<span {...tabStop(bool(props.disabled))} />}
      >
        <SwitchThumb data-slot="switch-thumb" />
      </Switch>
      {str(props.label) && (
        <span data-slot="field-label">{str(props.label)}</span>
      )}
    </label>
  );
}

/**
 * One choice among its items, each a circle and its label. Designed, the design's option is the
 * selected one; running, it is where the user starts, and a click or the arrow keys choose.
 */
function SystemRadioGroup(props: SystemComponentProps) {
  const labels = items(props.items).map((item) => item.label);
  const designed = str(props.value);
  const { interactive } = useComponentFrame();
  const disabled = bool(props.disabled);
  const orientation =
    str(props.orientation, "vertical") === "horizontal"
      ? "horizontal"
      : "vertical";
  const label = str(props.label);
  const labelId = useId();
  return (
    <div
      {...marksOf(props)}
      data-disabled={disabled || undefined}
      data-orientation={orientation}
      data-slot="root"
      data-system="field"
      onClickCapture={props.onClickCapture}
      style={props.style}
    >
      {label && (
        <span data-slot="field-label" id={labelId}>
          {label}
        </span>
      )}
      <RadioGroup
        aria-labelledby={label ? labelId : undefined}
        data-orientation={orientation}
        data-slot="radio-group"
        disabled={disabled}
        key={interactive ? `run:${designed}` : "designed"}
        {...(interactive
          ? { defaultValue: designed || undefined }
          : { value: designed || null })}
      >
        {labels.map((option) => (
          // biome-ignore lint/a11y/noLabelWithoutControl: ui-sdk's radio, inside the label, is a span with its role and an input
          <label
            data-disabled={disabled || undefined}
            data-slot="radio-item"
            key={option}
          >
            <Radio data-slot="radio" render={<span />} value={option}>
              <RadioIndicator data-slot="radio-indicator" />
            </Radio>
            <span data-slot="radio-label">{option}</span>
          </label>
        ))}
      </RadioGroup>
    </div>
  );
}

function SystemTabs(props: SystemComponentProps) {
  const labels = items(props.items).map((item) => item.label);
  const designed = str(props.value) || labels[0] || "";
  const { interactive } = useComponentFrame();
  return (
    <Tabs
      {...marksOf(props)}
      activation="manual"
      data-system="tabs"
      // Designed, the design's tab is selected; running, it is where the user starts.
      key={interactive ? `run:${designed}` : "designed"}
      render={named("root")}
      {...(interactive ? { defaultValue: designed } : { value: designed })}
      onClickCapture={props.onClickCapture}
      style={props.style}
    >
      <TabsList data-slot="tabs-list">
        {labels.map((label) => (
          <TabsTab key={label} render={named("tab", "button")} value={label}>
            {label}
          </TabsTab>
        ))}
        <TabsIndicator data-slot="tabs-indicator" />
      </TabsList>
      {/* The children are the designed tab's panel: what another tab shows is not drawn. */}
      <div data-slot="tab-panel">{props.children}</div>
    </Tabs>
  );
}

/* ---------------- Anchored ---------------- */

const SELECT_PLACE = { align: "center", offset: 6, side: "bottom" } as const;

function SystemSelect(props: SystemComponentProps) {
  const options = items(props.items);
  const { drawItem } = props;
  const { interactive, ...overlay } = useOverlay(props.open);
  const { content, popup, trigger } = usePlacement(SELECT_PLACE);
  const value = str(props.value);
  return (
    <Select
      key={interactive ? `run:${value}` : "designed"}
      {...(interactive
        ? { defaultValue: value || null }
        : { value: value || null })}
      {...overlay}
      disabled={bool(props.disabled)}
      modal={interactive ? "pointer" : false}
    >
      <div
        {...marksOf(props)}
        data-slot="root"
        data-system="field"
        onClickCapture={props.onClickCapture}
        style={props.style}
      >
        {str(props.label) && (
          <SelectLabel render={named("field-label")}>
            {str(props.label)}
          </SelectLabel>
        )}
        <SelectTrigger data-slot="select-trigger" ref={trigger}>
          <SelectValue
            data-slot="select-value"
            placeholder={str(props.placeholder, "Choose…")}
          />
          <span aria-hidden data-slot="select-icon">
            <Chevron />
          </span>
        </SelectTrigger>
      </div>
      <InFrame>
        <SelectContent
          {...anchoredProps(props)}
          {...content}
          // Laid over the trigger, the popup would cover what the design draws: it opens below.
          alignItemWithTrigger={false}
          data-system-popup=""
          ref={popup}
          render={named("select-popup")}
        >
          <SelectList>
            {options.map((option) => (
              <SelectItem
                key={option.label}
                label={option.label}
                // Designed, the list shows as it opens: at the item that is picked.
                render={
                  <div
                    data-highlighted={
                      !interactive && option.label === value ? "" : undefined
                    }
                    data-slot="select-item"
                  />
                }
                value={option.label}
              >
                <SelectItemIndicator data-slot="select-item-indicator">
                  <Check />
                </SelectItemIndicator>
                <div>{drawItem ? drawItem(option) : option.label}</div>
              </SelectItem>
            ))}
          </SelectList>
        </SelectContent>
      </InFrame>
    </Select>
  );
}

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

/* ---------------- Blocking ---------------- */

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

/* ---------------- Icons ---------------- */

/**
 * A glyph's stroke follows the look's icons (ADR 0007): `--icon-stroke` is Lucide's on its 24px
 * grid, these are drawn on 16, a little lighter.
 */
const GLYPH_STROKE = { strokeWidth: "calc(var(--icon-stroke, 2) * 0.75)" };

const Chevron = () => (
  <svg aria-hidden viewBox="0 0 16 16">
    <path
      d="m4 6 4 4 4-4"
      fill="none"
      stroke="currentColor"
      style={GLYPH_STROKE}
    />
  </svg>
);
const Check = () => (
  <svg aria-hidden viewBox="0 0 16 16">
    <path
      d="m3.5 8.5 3 3 6-7"
      fill="none"
      stroke="currentColor"
      style={{ strokeWidth: "calc(var(--icon-stroke, 2) * 0.875)" }}
    />
  </svg>
);
const Cross = () => (
  <svg aria-hidden viewBox="0 0 16 16">
    <path
      d="m4 4 8 8M12 4l-8 8"
      fill="none"
      stroke="currentColor"
      style={GLYPH_STROKE}
    />
  </svg>
);

/** Every system component's component, by the name its instances give. */
export const SYSTEM_COMPONENT_VIEWS: Readonly<
  Record<string, (props: SystemComponentProps) => ReactNode>
> = {
  Avatar: SystemAvatar,
  Badge,
  Button,
  Card,
  Checkbox: SystemCheckbox,
  Dialog: SystemDialog,
  Input,
  Menu: SystemMenu,
  Popover: SystemPopover,
  RadioGroup: SystemRadioGroup,
  Select: SystemSelect,
  Separator: SystemSeparator,
  Spinner,
  Switch: SystemSwitch,
  Tabs: SystemTabs,
  Textarea,
  Toast,
  Tooltip: SystemTooltip,
};
