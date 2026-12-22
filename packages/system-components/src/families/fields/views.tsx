/** @jsxRuntime automatic */
// The runtime said here, not only in this package's tsconfig: the server runs this file under
// tsx in development with its own tsconfig, which tsx applies to its own files alone (ADR 0010).
import {
  bool,
  FieldLabel,
  has,
  marksOf,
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

/** The family's views, by the name an instance gives. */
export const FIELDS_VIEWS: SystemComponentViews = {
  Input,
  Textarea,
};
