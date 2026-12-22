/** @jsxRuntime automatic */
// The runtime said here, not only in this package's tsconfig: the server runs this file under
// tsx in development with its own tsconfig, which tsx applies to its own files alone (ADR 0010).
import { Checkbox, CheckboxIndicator } from "@ui-sdk/react/checkbox";
import { Radio, RadioGroup, RadioIndicator } from "@ui-sdk/react/radio";
import { Switch, SwitchThumb } from "@ui-sdk/react/switch";
import { useId } from "react";
import { useComponentFrame } from "../../frame.ts";
import {
  bool,
  items,
  marksOf,
  type SystemComponentProps,
  type SystemComponentViews,
  str,
  tabStop,
} from "../views-kit.tsx";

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

/** The family's views, by the name an instance gives. */
export const CHOICES_VIEWS: SystemComponentViews = {
  Checkbox: SystemCheckbox,
  RadioGroup: SystemRadioGroup,
  Switch: SystemSwitch,
};
