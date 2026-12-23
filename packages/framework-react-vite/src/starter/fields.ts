import {
  CROSS_ICON,
  END_BUTTON,
  EYE_ICON,
  EYE_OFF_ICON,
  FIELD_BOX,
  FIELD_LABEL,
  fieldVariants,
  GROUP_LABEL,
  MINUS_ICON,
  PLUS_ICON,
  POINTING_LABEL,
} from "./kit.ts";

const INPUT = `import { cva, type VariantProps } from "class-variance-authority";
import type * as React from "react";
import { cn } from "@/lib/cn";
import { part, split } from "@/lib/parts";

/** The icon at the start of the field's box: an envelope in an email field. */
const InputIcon = part("InputIcon");

${fieldVariants("input")}

/** A text field, with an optional label above it and an icon at the start of its box. */
function Input({
  children,
  className,
  invalid,
  label,
  size = "md",
  ...props
}: Omit<React.ComponentProps<"input">, "size"> &
  VariantProps<typeof inputVariants> & { invalid?: boolean; label?: string }) {
  const [, icon] = split(children, InputIcon);
  const input = (
    <input
      aria-invalid={invalid || undefined}
      className={cn(inputVariants({ size }), icon.length > 0 && "ps-9")}
      data-slot="input"
      {...props}
    />
  );
  return (
    <label className={cn("flex min-w-0 flex-col gap-1.5", className)} data-slot="root">
      {label ? ${FIELD_LABEL}{label}</span> : null}
      {icon.length > 0 ? (
        <span className="relative flex min-w-0 flex-col">
          <span
            className="pointer-events-none absolute inset-y-0 start-3 flex items-center gap-1 text-muted-foreground data-disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0"
            data-disabled={props.disabled || undefined}
            data-slot="input-icon"
          >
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

export { Input, InputIcon, inputVariants };
`;

const TEXTAREA = `import type * as React from "react";
import { cn } from "@/lib/cn";

/** A text field of several lines, with an optional label above it. */
function Textarea({
  className,
  invalid,
  label,
  rows = 3,
  ...props
}: React.ComponentProps<"textarea"> & { invalid?: boolean; label?: string }) {
  return (
    <label className={cn("flex min-w-0 flex-col gap-1.5", className)} data-slot="root">
      {label ? ${FIELD_LABEL}{label}</span> : null}
      <textarea
        aria-invalid={invalid || undefined}
        className="${FIELD_BOX} min-h-16 resize-y py-2"
        data-slot="textarea"
        rows={rows}
        {...props}
      />
    </label>
  );
}

export { Textarea };
`;

const LABEL = `import { Label as LabelPrimitive } from "@ui-sdk/react/label";
import type * as React from "react";
import { cn } from "@/lib/cn";

/** The name of a control beside it, which it points at with \`htmlFor\`. */
function Label({
  children,
  className,
  disabled,
  required,
  ...props
}: Omit<React.ComponentProps<typeof LabelPrimitive>, "children" | "className"> & {
  children?: React.ReactNode;
  className?: string;
  disabled?: boolean;
  required?: boolean;
}) {
  return (
    <LabelPrimitive
      className={cn(
        "inline-flex items-center gap-1 font-medium text-foreground text-sm leading-tight data-disabled:opacity-50",
        className
      )}
      // biome-ignore lint/a11y/noLabelWithoutControl: the application gives it the control it names.
      render={<label data-disabled={disabled || undefined} data-slot="root" />}
      {...props}
    >
      {children}
      {required ? (
        <span aria-label="required" className="text-destructive" data-slot="label-required" role="img">
          *
        </span>
      ) : null}
    </LabelPrimitive>
  );
}

export { Label };
`;

const FIELD = `import {
  FieldDescription,
  FieldError,
  FieldLabel,
  Field as FieldPrimitive,
} from "@ui-sdk/react/field";
import type * as React from "react";
import { cn } from "@/lib/cn";

/**
 * A label, a description and an error around the control placed in it, which they name and
 * describe. The error shows while the field is \`invalid\`: left out, that is what the browser says
 * of the control.
 */
function Field({
  children,
  className,
  description,
  disabled,
  error,
  invalid,
  label,
  required,
}: {
  children?: React.ReactNode;
  className?: string;
  description?: string;
  disabled?: boolean;
  error?: string;
  invalid?: boolean;
  label?: string;
  required?: boolean;
}) {
  return (
    <FieldPrimitive
      className={cn("flex min-w-0 flex-col gap-1.5", className)}
      disabled={disabled}
      invalid={invalid}
      render={<div data-slot="root" />}
    >
      {label ? (
        <FieldLabel
          className="font-medium text-foreground text-sm leading-tight data-disabled:opacity-50"
          data-slot="field-label"
        >
          {label}
          {required ? (
            <span aria-label="required" className="ms-1 text-destructive" data-slot="field-required" role="img">
              *
            </span>
          ) : null}
        </FieldLabel>
      ) : null}
      <div className="flex min-w-0 flex-col gap-2" data-slot="field-content">
        {children}
      </div>
      {description ? (
        <FieldDescription className="text-muted-foreground text-sm" data-slot="field-description">
          {description}
        </FieldDescription>
      ) : null}
      {error ? (
        <FieldError className="text-destructive text-sm" data-slot="field-error">
          {error}
        </FieldError>
      ) : null}
    </FieldPrimitive>
  );
}

export { Field };
`;

const NUMBER_INPUT = `import {
  NumberInputControl,
  NumberInputDecrement,
  NumberInputIncrement,
  NumberInput as NumberInputPrimitive,
} from "@ui-sdk/react/number-input";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/cn";
import { useInField } from "@/lib/field";

${fieldVariants("numberInput")}

/** A number typed, or stepped by its two buttons and by the arrow keys. */
function NumberInput({
  "aria-label": ariaLabel,
  className,
  disabled,
  invalid,
  label,
  max,
  min,
  name,
  onValueChange,
  placeholder,
  size = "md",
  step = 1,
  value,
}: {
  /** What a field that no label names is called; its placeholder when not given. */
  "aria-label"?: string;
  className?: string;
  disabled?: boolean;
  invalid?: boolean;
  label?: string;
  max?: number;
  min?: number;
  name?: string;
  onValueChange?: (value: number | null) => void;
  placeholder?: string;
  step?: number;
  value?: number;
} & VariantProps<typeof numberInputVariants>) {
  const { id, labelId, labelledBy } = useInField(label);
  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", className)} data-slot="root">
      ${POINTING_LABEL}
      <NumberInputPrimitive
        className="relative flex min-w-0 flex-col"
        defaultValue={value ?? null}
        disabled={disabled}
        max={max}
        min={min}
        name={name}
        onValueChange={(next) => onValueChange?.(next)}
        step={step}
      >
        <NumberInputControl
          aria-invalid={invalid || undefined}
          aria-label={ariaLabel ?? (labelledBy ? undefined : placeholder || "Number")}
          aria-labelledby={labelledBy}
          className={cn(numberInputVariants({ size }), "pe-15 tabular-nums")}
          data-slot="number-input-control"
          id={id}
          placeholder={placeholder}
        />
        <NumberInputDecrement aria-label="Decrease" className="${END_BUTTON} end-7.5" data-slot="number-input-decrement">
          ${MINUS_ICON}
        </NumberInputDecrement>
        <NumberInputIncrement aria-label="Increase" className="${END_BUTTON} end-1.5" data-slot="number-input-increment">
          ${PLUS_ICON}
        </NumberInputIncrement>
      </NumberInputPrimitive>
    </div>
  );
}

export { NumberInput, numberInputVariants };
`;

const PASSWORD_INPUT = `import {
  PasswordInputControl,
  PasswordInput as PasswordInputPrimitive,
  PasswordInputToggle,
} from "@ui-sdk/react/password-input";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/cn";
import { useInField } from "@/lib/field";

${fieldVariants("passwordInput")}

/** A password, hidden until the button at its end shows it. */
function PasswordInput({
  "aria-label": ariaLabel,
  autoComplete,
  className,
  disabled,
  invalid,
  label,
  name,
  onValueChange,
  placeholder,
  size = "md",
  value,
  visible,
}: {
  /** What a field that no label names is called; "Password" when not given. */
  "aria-label"?: string;
  /** \`new-password\` where one is chosen, for the browser to offer one. */
  autoComplete?: "current-password" | "new-password";
  className?: string;
  disabled?: boolean;
  invalid?: boolean;
  label?: string;
  name?: string;
  onValueChange?: (value: string) => void;
  placeholder?: string;
  value?: string;
  visible?: boolean;
} & VariantProps<typeof passwordInputVariants>) {
  const { id, labelId, labelledBy } = useInField(label);
  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", className)} data-slot="root">
      ${POINTING_LABEL}
      <PasswordInputPrimitive
        autoComplete={autoComplete}
        className="relative flex min-w-0 flex-col"
        defaultValue={value}
        defaultVisible={visible}
        disabled={disabled}
        name={name}
        onValueChange={(next) => onValueChange?.(next)}
      >
        <PasswordInputControl
          aria-invalid={invalid || undefined}
          aria-label={ariaLabel ?? (labelledBy ? undefined : "Password")}
          aria-labelledby={labelledBy}
          className={cn(passwordInputVariants({ size }), "pe-9")}
          data-slot="password-input-control"
          id={id}
          placeholder={placeholder}
        />
        <PasswordInputToggle aria-label="Show password" className="${END_BUTTON} end-1.5" data-slot="password-input-toggle">
          {(state) =>
            state.visible ? (
          ${EYE_OFF_ICON}
            ) : (
          ${EYE_ICON}
            )
          }
        </PasswordInputToggle>
      </PasswordInputPrimitive>
    </div>
  );
}

export { PasswordInput, passwordInputVariants };
`;

const FILE_INPUT = `import {
  FileInputDropzone,
  FileInputItem,
  FileInputItemRemove,
  FileInputList,
  FileInput as FileInputPrimitive,
  FileInputTrigger,
} from "@ui-sdk/react/file-input";
import { cva, type VariantProps } from "class-variance-authority";
import { useState } from "react";
import { cn } from "@/lib/cn";
import { useInField } from "@/lib/field";
import { type Item, itemsOf } from "@/lib/items";

const fileInputVariants = cva(
  "group/files flex min-w-0 flex-col rounded-md border-input border-dashed transition-colors data-drag-accept:border-ring data-drag-accept:bg-accent data-drag-reject:border-destructive data-disabled:opacity-50",
  {
    defaultVariants: {
      variant: "dropzone",
    },
    variants: {
      variant: {
        button: "items-start",
        dropzone: "items-center gap-2 border px-4 py-6 data-invalid:border-destructive",
      },
    },
  }
);

const fileOf = (file: File | Item) =>
  file instanceof File ? file : new File([], typeof file === "string" ? file : file.label);

/** Files chosen with a button, or dropped where it is, with a list of them under it. */
function FileInput({
  accept,
  button = "Choose files",
  className,
  disabled,
  invalid,
  label,
  multiple,
  name,
  onValueChange,
  prompt = "Drop files here, or",
  value = [],
  variant = "dropzone",
}: {
  /** What may be chosen, as an input's \`accept\`: \`image/*,.pdf\`. */
  accept?: string;
  button?: string;
  className?: string;
  disabled?: boolean;
  invalid?: boolean;
  label?: string;
  multiple?: boolean;
  name?: string;
  onValueChange?: (value: File[]) => void;
  /** What the area says before its button. */
  prompt?: string;
  /** The files it starts with. A name alone is a file with nothing in it, to show one. */
  value?: readonly (File | Item)[] | string;
} & VariantProps<typeof fileInputVariants>) {
  const { id, invalid: refused, labelId } = useInField(label);
  const [files] = useState(() => (typeof value === "string" ? itemsOf(value) : value).map(fileOf));
  const wrong = invalid || refused ? "" : undefined;
  return (
    <FileInputPrimitive
      accept={accept}
      className={cn("flex min-w-0 flex-col gap-1.5", className)}
      defaultValue={files}
      disabled={disabled}
      multiple={multiple}
      name={name}
      onValueChange={(next) => onValueChange?.(next)}
      render={<div data-slot="root" />}
    >
      ${POINTING_LABEL}
      <FileInputDropzone
        className={fileInputVariants({ variant })}
        data-invalid={wrong}
        data-slot="file-input-dropzone"
      >
        {prompt && variant !== "button" ? (
          <span className="text-muted-foreground text-sm" data-slot="file-input-prompt">
            {prompt}
          </span>
        ) : null}
        <FileInputTrigger
          className={cn(
            "inline-flex h-9 max-w-full cursor-pointer items-center justify-center whitespace-nowrap rounded-md border border-input bg-transparent px-4 font-medium text-sm outline-none transition-[border-color,box-shadow] focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/35 disabled:cursor-not-allowed",
            variant === "button" && "data-invalid:border-destructive"
          )}
          data-invalid={wrong}
          data-slot="file-input-trigger"
          // Its label and what it says; in a Field, the Field names it so itself.
          render={<button aria-labelledby={label ? \`\${labelId} \${id}\` : undefined} id={id} type="button" />}
        >
          {button}
        </FileInputTrigger>
      </FileInputDropzone>
      <FileInputList className="flex min-w-0 flex-col gap-1 empty:hidden" data-slot="file-input-list">
        <FileInputItem
          className="flex min-w-0 items-center gap-2 rounded-sm bg-muted py-1 pr-1.5 pl-3 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/35 data-disabled:opacity-50"
          data-slot="file-input-item"
        >
          {(item) => (
            <>
              <span className="min-w-0 flex-1 truncate">{item.file.name}</span>
              <FileInputItemRemove
                className="grid size-6 flex-none cursor-pointer place-items-center rounded-sm text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed"
                data-slot="file-input-item-remove"
              >
                ${CROSS_ICON}
              </FileInputItemRemove>
            </>
          )}
        </FileInputItem>
      </FileInputList>
    </FileInputPrimitive>
  );
}

export { FileInput, fileInputVariants };
`;

const OTP_INPUT = `import {
  OTPInputGroup,
  OTPInput as OTPInputPrimitive,
  OTPInputSeparator,
  OTPInputSlot,
} from "@ui-sdk/react/otp-input";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/cn";
import { useInField } from "@/lib/field";

const otpInputSlotVariants = cva(
  "grid min-w-0 shrink place-items-center rounded-md border border-input text-base leading-none tabular-nums transition-[border-color,box-shadow] after:hidden after:h-[1.25em] after:w-px after:animate-[pulse_1s_step-end_infinite] after:bg-current data-active:border-ring data-active:ring-3 data-active:ring-ring/35 data-fake-caret:after:block data-disabled:opacity-50",
  {
    defaultVariants: {
      size: "md",
    },
    variants: {
      size: {
        lg: "h-11 w-11",
        md: "h-9 w-9",
        sm: "h-8 w-8",
      },
    },
  }
);

/** A code sent to a person, a box for each of its characters, in two halves when \`grouped\`. */
function OTPInput({
  "aria-label": ariaLabel,
  className,
  disabled,
  grouped = false,
  invalid,
  label,
  length = 6,
  name,
  onValueChange,
  pattern = "digits",
  size = "md",
  value,
}: {
  /** What a code that no label names is called; "One-time code" when not given. */
  "aria-label"?: string;
  className?: string;
  disabled?: boolean;
  grouped?: boolean;
  invalid?: boolean;
  label?: string;
  length?: number;
  name?: string;
  onValueChange?: (value: string) => void;
  pattern?: "alphanumeric" | "digits" | "letters";
  value?: string;
} & VariantProps<typeof otpInputSlotVariants>) {
  const { id, invalid: refused, labelId, labelledBy } = useInField(label);
  const half = grouped ? Math.ceil(length / 2) : length;
  const boxes = (from: number, to: number) => (
    <OTPInputGroup className="flex min-w-0 gap-1.5" data-slot="otp-input-group">
      {Array.from({ length: to - from }, (_, at) => from + at).map((index) => (
        <OTPInputSlot
          className={cn(otpInputSlotVariants({ size }), (invalid || refused) && "border-destructive")}
          data-slot="otp-input-slot"
          index={index}
          key={index}
        />
      ))}
    </OTPInputGroup>
  );
  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", className)} data-slot="root">
      ${POINTING_LABEL}
      <OTPInputPrimitive
        aria-invalid={invalid || undefined}
        aria-label={ariaLabel ?? (labelledBy ? undefined : "One-time code")}
        aria-labelledby={labelledBy}
        className="flex w-fit max-w-full items-center gap-2"
        defaultValue={value}
        disabled={disabled}
        id={id}
        maxLength={length}
        name={name}
        onValueChange={(next) => onValueChange?.(next)}
        pattern={pattern}
      >
        {boxes(0, half)}
        {half < length ? (
          <>
            <OTPInputSeparator className="flex text-muted-foreground" data-slot="otp-input-separator">
              ${MINUS_ICON}
            </OTPInputSeparator>
            {boxes(half, length)}
          </>
        ) : null}
      </OTPInputPrimitive>
    </div>
  );
}

export { OTPInput, otpInputSlotVariants };
`;

const TOKEN_INPUT = `import {
  fromText,
  TokenInputEditor,
  TokenInput as TokenInputPrimitive,
  type TokenInputProps,
  TokenInputToken,
  TokenInputTokenRemove,
  toText,
} from "@ui-sdk/react/token-input";
import { type CompositionEvent, type SyntheticEvent, useState } from "react";
import { cn } from "@/lib/cn";
import { useInField } from "@/lib/field";

/** Where the caret is drawn; on an empty line, which has none, where what ends the line is. */
const caretRect = (caret: Range) => {
  const { endContainer: node, endOffset: at } = caret;
  const [own] = caret.getClientRects();
  if (own) {
    return own;
  }
  if (node instanceof Text && at < node.length) {
    const next = caret.cloneRange();
    next.setEnd(node, at + 1);
    return next.getClientRects()[0];
  }
  const after = node instanceof Text ? node.nextSibling : node.childNodes[at];
  return after instanceof Element ? after.getBoundingClientRect() : undefined;
};

/** Scrolls a long text to its caret, which the browser does for the letters it writes itself alone. */
const keepCaretInView = ({ currentTarget: field }: SyntheticEvent) => {
  const selection = field.ownerDocument.getSelection();
  if (!(selection?.isCollapsed && field.contains(selection.anchorNode)) || field.scrollHeight <= field.clientHeight) {
    return;
  }
  const caret = caretRect(selection.getRangeAt(0));
  const box = field.getBoundingClientRect();
  if (caret && caret.top < box.top) {
    field.scrollTop -= box.top - caret.top;
  } else if (caret && caret.bottom > box.bottom) {
    field.scrollTop += caret.bottom - box.bottom;
  }
};

/** Puts the caret of an emptied text where it is anew: an input method writes at it only then. */
const placeCaretAnew = ({ currentTarget: field }: CompositionEvent<HTMLElement>) => {
  if (!field.firstChild) {
    field.ownerDocument.getSelection()?.collapse(field, 0);
  }
};

const drawToken: TokenInputProps["renderToken"] = (token) => (
  <TokenInputToken
    className="group/token my-0.5 inline-flex max-w-full items-center gap-0.5 whitespace-nowrap rounded-sm bg-secondary px-1.5 text-secondary-foreground leading-5 data-selected:bg-primary data-selected:text-primary-foreground"
    data-slot="token-input-token"
  >
    <span className="min-w-0 truncate">{token.label}</span>
    <TokenInputTokenRemove
      className="relative -me-1 inline-grid size-4 flex-none cursor-pointer place-items-center text-muted-foreground transition-colors after:absolute after:-inset-x-0.5 after:-inset-y-1 hover:text-foreground group-data-selected/token:text-inherit data-disabled:hidden [&_svg]:size-3"
      data-slot="token-input-token-remove"
    >
      ${CROSS_ICON}
    </TokenInputTokenRemove>
  </TokenInputToken>
);

/**
 * A text of several lines that holds tokens, each moved and deleted as one piece. A token in its
 * value is \`[@Ada Lovelace](person:ada)\`: its label, its kind and what it stands for.
 * Enter starts a new line; with Ctrl or Cmd it sends the form the input is in.
 */
function TokenInput({
  "aria-label": ariaLabel,
  className,
  disabled,
  invalid,
  label,
  name,
  onValueChange,
  placeholder,
  value = "",
}: {
  /** What a text that no label names is called; its placeholder when not given. */
  "aria-label"?: string;
  className?: string;
  disabled?: boolean;
  invalid?: boolean;
  label?: string;
  name?: string;
  onValueChange?: (value: string) => void;
  placeholder?: string;
  /** The text it starts with. */
  value?: string;
}) {
  const { describedBy, disabled: off, id, invalid: refused, labelId, labelledBy } = useInField(label);
  const [text] = useState(() => fromText(value));
  return (
    <div className={cn("flex min-w-[min(12rem,100%)] flex-col gap-1.5", className)} data-slot="root">
      ${GROUP_LABEL}
      <TokenInputPrimitive
        defaultValue={text}
        disabled={disabled ?? off}
        name={name}
        onValueChange={(next) => onValueChange?.(toText(next))}
        renderToken={drawToken}
        submitShortcut="mod+enter"
      >
        <TokenInputEditor
          aria-describedby={describedBy}
          aria-invalid={invalid || refused || undefined}
          aria-label={labelledBy ? undefined : (ariaLabel ?? (placeholder || "Text"))}
          aria-labelledby={labelledBy}
          className="${FIELD_BOX} max-h-60 min-h-16 cursor-text overflow-y-auto whitespace-pre-wrap break-words py-2 leading-normal data-empty:before:pointer-events-none data-empty:before:float-start data-empty:before:w-0 data-empty:before:whitespace-nowrap data-empty:before:text-muted-foreground data-disabled:cursor-not-allowed data-disabled:opacity-50 data-empty:before:content-[attr(aria-placeholder)]"
          data-slot="token-input-editor"
          id={id}
          onCompositionStart={placeCaretAnew}
          onSelect={keepCaretInView}
          placeholder={placeholder}
        />
      </TokenInputPrimitive>
    </div>
  );
}

export { TokenInput };
`;

/** The family's sources, by component. */
export const FIELDS_STARTERS: Readonly<Record<string, string>> = {
  Field: FIELD,
  FileInput: FILE_INPUT,
  Input: INPUT,
  Label: LABEL,
  NumberInput: NUMBER_INPUT,
  OTPInput: OTP_INPUT,
  PasswordInput: PASSWORD_INPUT,
  Textarea: TEXTAREA,
  TokenInput: TOKEN_INPUT,
};
