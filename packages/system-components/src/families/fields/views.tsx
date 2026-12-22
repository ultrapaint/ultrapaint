/** @jsxRuntime automatic */
// The runtime said here, not only in this package's tsconfig: the server runs this file under
// tsx in development with its own tsconfig, which tsx applies to its own files alone (ADR 0010).
import {
  FieldDescription,
  FieldError,
  Field as FieldPrimitive,
  FieldLabel as FieldPrimitiveLabel,
} from "@ui-sdk/react/field";
import { Label as LabelPrimitive } from "@ui-sdk/react/label";
import {
  bool,
  FieldLabel,
  has,
  marksOf,
  named,
  rootOf,
  type SystemComponentProps,
  type SystemComponentViews,
  str,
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

/** The family's views, by the name an instance gives. */
export const FIELDS_VIEWS: SystemComponentViews = {
  Field,
  Input,
  Label,
  Textarea,
};
