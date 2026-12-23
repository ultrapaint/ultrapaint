/** @jsxRuntime automatic */
// The runtime said here, not only in this package's tsconfig: the server runs this file under
// tsx in development with its own tsconfig, which tsx applies to its own files alone (ADR 0010).
import {
  FieldDescription,
  FieldError,
  Field as FieldPrimitive,
  FieldLabel as FieldPrimitiveLabel,
} from "@ui-sdk/react/field";
import {
  FileInput,
  FileInputDropzone,
  type FileInputDropzoneState,
  FileInputItem,
  FileInputItemRemove,
  type FileInputItemState,
  FileInputList,
  FileInputTrigger,
} from "@ui-sdk/react/file-input";
import { Label as LabelPrimitive } from "@ui-sdk/react/label";
import {
  NumberInput,
  NumberInputControl,
  NumberInputDecrement,
  NumberInputIncrement,
} from "@ui-sdk/react/number-input";
import {
  OTPInput,
  OTPInputGroup,
  OTPInputSeparator,
  OTPInputSlot,
  type OTPInputSlotState,
} from "@ui-sdk/react/otp-input";
import {
  PasswordInput,
  PasswordInputControl,
  PasswordInputToggle,
} from "@ui-sdk/react/password-input";
import {
  fromText,
  type Token,
  TokenInput,
  TokenInputEditor,
  TokenInputToken,
  TokenInputTokenRemove,
} from "@ui-sdk/react/token-input";
import {
  type ComponentProps,
  type CompositionEvent,
  type RefObject,
  useEffect,
  useMemo,
  useRef,
} from "react";
import { useComponentFrame, zoomOf } from "../../frame.ts";
import {
  bool,
  Cross,
  Eye,
  EyeOff,
  FieldLabel,
  has,
  labelsOf,
  Minus,
  marksOf,
  named,
  num,
  Plus,
  rootOf,
  type SystemComponentProps,
  type SystemComponentViews,
  startKey,
  startsAt,
  str,
  useAtRest,
  useDisabled,
  useFieldLabel,
  useInvalid,
} from "../views-kit.tsx";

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
      <FieldLabel text={str(props.label)} />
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
      <FieldLabel text={str(props.label)} />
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

/** The mark of what must be filled in, which is read as the word in the control's name. */
const Required = ({ slot }: { readonly slot: string }) => (
  <span aria-label="required" data-slot={slot} role="img">
    *
  </span>
);

function Label(props: SystemComponentProps) {
  return (
    <LabelPrimitive
      render={
        // biome-ignore lint/a11y/noLabelWithoutControl: a design places it beside the control it names
        <label
          {...rootOf(props, "label")}
          data-disabled={bool(props.disabled) || undefined}
        />
      }
    >
      {props.children}
      {bool(props.required) && <Required slot="label-required" />}
    </LabelPrimitive>
  );
}

/**
 * A label, a description and an error around whatever control the design puts in it: ui-sdk finds
 * the control, names and describes it, and passes on that it is disabled or wrong.
 */
function Field(props: SystemComponentProps) {
  const label = str(props.label);
  const description = str(props.description);
  const error = str(props.error);
  return (
    <FieldPrimitive
      disabled={bool(props.disabled)}
      invalid={bool(props.invalid)}
      render={<div {...rootOf(props, "field")} />}
    >
      {label && (
        <FieldPrimitiveLabel>
          {label}
          {bool(props.required) && <Required slot="field-required" />}
        </FieldPrimitiveLabel>
      )}
      <div data-slot="field-content">{props.children}</div>
      {description && <FieldDescription>{description}</FieldDescription>}
      {error && <FieldError render={named("field-error")}>{error}</FieldError>}
    </FieldPrimitive>
  );
}

/** A number prop, or nothing when it is not one. */
const numberOf = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) ? value : undefined;

/** The box holds the value and keeps its border and states; its buttons lie over its end. */
const EndBox = <div data-system="end-box" />;

function SystemNumberInput(props: SystemComponentProps) {
  const { interactive } = useComponentFrame();
  const value = numberOf(props.value) ?? null;
  const { id, nameProps, pointing } = useFieldLabel(
    props,
    str(props.placeholder) || "Number"
  );
  return (
    <div {...rootOf(props, "field")}>
      {pointing}
      <NumberInput
        {...startsAt(interactive, value)}
        disabled={bool(props.disabled)}
        key={startKey(interactive, String(value))}
        max={numberOf(props.max)}
        min={numberOf(props.min)}
        render={EndBox}
        step={num(props.step, 1)}
      >
        <NumberInputControl
          {...nameProps}
          aria-invalid={bool(props.invalid) || undefined}
          placeholder={str(props.placeholder)}
          render={<input id={id} />}
        />
        <NumberInputDecrement aria-label="Decrease">
          <Minus />
        </NumberInputDecrement>
        <NumberInputIncrement aria-label="Increase">
          <Plus />
        </NumberInputIncrement>
      </NumberInput>
    </div>
  );
}

function SystemPasswordInput(props: SystemComponentProps) {
  const { interactive } = useComponentFrame();
  const value = str(props.value);
  const visible = bool(props.visible);
  const { id, nameProps, pointing } = useFieldLabel(props, "Password");
  return (
    <div {...rootOf(props, "field")}>
      {pointing}
      <PasswordInput
        {...startsAt(interactive, value)}
        {...(interactive ? { defaultVisible: visible } : { visible })}
        disabled={bool(props.disabled)}
        key={startKey(interactive, `${visible}:${value}`)}
        render={EndBox}
      >
        <PasswordInputControl
          {...nameProps}
          aria-invalid={bool(props.invalid) || undefined}
          placeholder={str(props.placeholder)}
          render={<input id={id} />}
        />
        <PasswordInputToggle aria-label="Show password">
          {(state) => (state.visible ? <EyeOff /> : <Eye />)}
        </PasswordInputToggle>
      </PasswordInput>
    </div>
  );
}

/** The longest code drawn, past any a person is sent: a `length` typed wrong stops there. */
const LONGEST_CODE = 32;
const PATTERNS = ["digits", "letters", "alphanumeric"] as const;

/** A character's box, drawn as the one with the focus while the next character goes there. */
const drawCodeSlot = (
  slot: ComponentProps<"div">,
  state: OTPInputSlotState
) => (
  <div
    {...slot}
    data-focus-visible={state.active && state.focused ? "" : undefined}
  />
);

function SystemOTPInput(props: SystemComponentProps) {
  const { interactive } = useComponentFrame();
  const length = Math.min(
    Math.max(Math.round(num(props.length, 6)), 1),
    LONGEST_CODE
  );
  const pattern = PATTERNS.find((p) => p === props.pattern) ?? "digits";
  const value = str(props.value).slice(0, length);
  const { id, nameProps, pointing } = useFieldLabel(props, "One-time code");
  const slots = Array.from({ length }, (_, at) => at);
  const half = bool(props.grouped) ? Math.ceil(length / 2) : length;
  const second = slots.slice(half);
  const invalid = useInvalid(props);
  return (
    <div {...rootOf(props, "field")} data-invalid={invalid ? "" : undefined}>
      {pointing}
      <OTPInput
        {...nameProps}
        {...startsAt(interactive, value)}
        aria-invalid={invalid || undefined}
        disabled={bool(props.disabled)}
        id={id}
        key={startKey(interactive, `${pattern}:${length}:${value}`)}
        maxLength={length}
        pattern={pattern}
      >
        <OTPInputGroup>
          {slots.slice(0, half).map((index) => (
            <OTPInputSlot index={index} key={index} render={drawCodeSlot} />
          ))}
        </OTPInputGroup>
        {second.length > 0 && (
          <>
            <OTPInputSeparator>
              <Minus />
            </OTPInputSeparator>
            <OTPInputGroup>
              {second.map((index) => (
                <OTPInputSlot index={index} key={index} render={drawCodeSlot} />
              ))}
            </OTPInputGroup>
          </>
        )}
      </OTPInput>
    </div>
  );
}

/** Its area, drawn as ready while files it takes are over it, and as wrong while they are not. */
const drawDropzone = (
  zone: ComponentProps<"div">,
  state: FileInputDropzoneState
) => (
  <div
    {...zone}
    data-highlighted={state.dragAccept ? "" : undefined}
    data-invalid={state.dragReject ? "" : undefined}
  />
);
const drawFileName = (state: FileInputItemState) => (
  <>
    <span>{state.file.name}</span>
    <FileInputItemRemove>
      <Cross />
    </FileInputItemRemove>
  </>
);

function SystemFileInput(props: SystemComponentProps) {
  const { interactive } = useComponentFrame();
  const names = labelsOf(props.value).join("\n");
  // The design has names alone: each is a file with nothing in it, the same one until they change.
  const files = useMemo(
    () =>
      names
        .split("\n")
        .filter(Boolean)
        .map((name) => new File([], name, { lastModified: 0 })),
    [names]
  );
  const { id, labelledBy, pointing } = useFieldLabel(props, "File");
  const invalid = useInvalid(props);
  const prompt = str(props.prompt, "Drop files here, or");
  return (
    <FileInput
      {...startsAt(interactive, files)}
      accept={str(props.accept) || undefined}
      disabled={bool(props.disabled)}
      key={startKey(interactive, names)}
      multiple={bool(props.multiple)}
      render={
        <div
          {...rootOf(props, "field")}
          data-invalid={invalid ? "" : undefined}
        />
      }
    >
      {pointing}
      <FileInputDropzone render={drawDropzone}>
        {prompt && props.variant !== "button" && (
          <span data-slot="file-input-prompt">{prompt}</span>
        )}
        <FileInputTrigger
          render={
            <button
              // In a Field, the Field names it so itself.
              aria-labelledby={
                str(props.label) ? `${labelledBy} ${id}` : undefined
              }
              id={id}
              type="button"
            />
          }
        >
          {str(props.button, "Choose files")}
        </FileInputTrigger>
      </FileInputDropzone>
      <FileInputList>
        <FileInputItem>{drawFileName}</FileInputItem>
      </FileInputList>
    </FileInput>
  );
}

const drawToken = (token: Token) => (
  <TokenInputToken>
    <span data-system="token-input-name">{token.label}</span>
    <TokenInputTokenRemove>
      <Cross />
    </TokenInputTokenRemove>
  </TokenInputToken>
);

/** The place of a caret in the page: the browser says where the text's own is only from its root. */
const caretOf = (field: HTMLElement): Range | undefined => {
  const root = field.getRootNode();
  const [place] =
    root instanceof ShadowRoot
      ? (field.ownerDocument
          .getSelection()
          ?.getComposedRanges?.({ shadowRoots: [root] }) ?? [])
      : [];
  if (!(place?.collapsed && field.contains(place.startContainer))) {
    return;
  }
  const range = field.ownerDocument.createRange();
  range.setStart(place.startContainer, place.startOffset);
  return range;
};

/** Where a caret is drawn; on an empty line, which has none, where what ends the line is. */
const caretRect = (caret: Range): DOMRect | undefined => {
  const { startContainer: node, startOffset: at } = caret;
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

/**
 * Scrolls a long text to its caret, in a frame the camera scales. Chrome does it for the letters it
 * writes itself, not for a new line, a paste or a token, which ui-sdk writes.
 */
const useCaretInView = (
  editor: RefObject<HTMLDivElement | null>,
  runs: boolean
) => {
  useEffect(() => {
    const page = editor.current?.ownerDocument;
    if (!(runs && page)) {
      return;
    }
    const follow = () => {
      // The one there is now: the editor starts again when its text is designed anew.
      const field = editor.current;
      const range = field && caretOf(field);
      const caret = range && caretRect(range);
      if (!caret || field.scrollHeight <= field.clientHeight) {
        return;
      }
      const box = field.getBoundingClientRect();
      const zoom = zoomOf(field);
      if (caret.top < box.top) {
        field.scrollTop -= (box.top - caret.top) / zoom;
      } else if (caret.bottom > box.bottom) {
        field.scrollTop += (caret.bottom - box.bottom) / zoom;
      }
    };
    page.addEventListener("selectionchange", follow);
    return () => page.removeEventListener("selectionchange", follow);
  }, [editor, runs]);
};

/**
 * An emptied text keeps a caret that Chrome no longer composes at: the first thing an input method
 * writes there would stay beside what replaces it. Put where it is anew, it does.
 */
const placeCaretAnew = ({ currentTarget }: CompositionEvent<HTMLElement>) => {
  if (!currentTarget.firstChild) {
    currentTarget.ownerDocument.getSelection()?.collapse(currentTarget, 0);
  }
};

function SystemTokenInput(props: SystemComponentProps) {
  const { interactive } = useComponentFrame();
  const atRest = useAtRest();
  const editor = useRef<HTMLDivElement>(null);
  const text = str(props.value);
  const value = useMemo(() => fromText(text), [text]);
  const placeholder = str(props.placeholder) || undefined;
  const { describedBy, id, label, nameProps } = useFieldLabel(
    props,
    str(props.placeholder) || "Text"
  );
  const disabled = useDisabled(props);
  const invalid = useInvalid(props);
  useCaretInView(editor, interactive);
  const says = {
    ...nameProps,
    "aria-describedby": describedBy,
    "aria-invalid": invalid || undefined,
    id,
  };
  return (
    <div {...rootOf(props, "field")}>
      {label}
      {atRest ? (
        // ui-sdk writes a token's own parts once it runs: at rest they are written here.
        // biome-ignore lint/a11y/useSemanticElements: no text area holds tokens
        <div
          {...says}
          aria-disabled={disabled || undefined}
          aria-multiline
          aria-placeholder={placeholder}
          contentEditable={!disabled}
          data-disabled={disabled ? "" : undefined}
          data-empty={text ? undefined : ""}
          data-slot="token-input-editor"
          role="textbox"
          suppressContentEditableWarning
          tabIndex={disabled ? undefined : 0}
        >
          {value.map((part, at) =>
            typeof part === "string" ? (
              part
            ) : (
              <span
                contentEditable={false}
                data-slot="token-input-token"
                // biome-ignore lint/suspicious/noArrayIndexKey: it is drawn once, and two may say the same
                key={at}
                suppressContentEditableWarning
              >
                <span data-system="token-input-name">{part.label}</span>
                <span
                  aria-hidden
                  data-disabled={disabled ? "" : undefined}
                  data-slot="token-input-token-remove"
                >
                  <Cross />
                </span>
              </span>
            )
          )}
        </div>
      ) : (
        <TokenInput
          {...startsAt(interactive, value)}
          disabled={disabled}
          key={startKey(interactive, text)}
          renderToken={drawToken}
        >
          <TokenInputEditor
            {...says}
            onCompositionStart={placeCaretAnew}
            placeholder={placeholder}
            ref={editor}
          />
        </TokenInput>
      )}
    </div>
  );
}

/** The family's views, by the name an instance gives. */
export const FIELDS_VIEWS: SystemComponentViews = {
  Field,
  FileInput: SystemFileInput,
  Input,
  Label,
  NumberInput: SystemNumberInput,
  OTPInput: SystemOTPInput,
  PasswordInput: SystemPasswordInput,
  Textarea,
  TokenInput: SystemTokenInput,
};
