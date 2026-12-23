/** @jsxRuntime automatic */
// The runtime said here, not only in this package's tsconfig: the server runs this file under
// tsx in development with its own tsconfig, which tsx applies to its own files alone (ADR 0010).
import { Checkbox, CheckboxIndicator } from "@ui-sdk/react/checkbox";
import { Radio, RadioGroup, RadioIndicator } from "@ui-sdk/react/radio";
import { Rating, RatingItem } from "@ui-sdk/react/rating";
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@ui-sdk/react/segmented-control";
import {
  Slider,
  SliderControl,
  SliderIndicator,
  SliderThumb,
  SliderTrack,
  SliderValue,
} from "@ui-sdk/react/slider";
import { Switch, SwitchThumb } from "@ui-sdk/react/switch";
import { Toggle, ToggleGroup } from "@ui-sdk/react/toggle";
import { useId } from "react";
import { useComponentFrame } from "../../frame.ts";
import {
  bool,
  items,
  labelsOf,
  marksOf,
  named,
  num,
  orientationOf,
  rootOf,
  type SystemComponentProps,
  type SystemComponentViews,
  startKey,
  startsAt,
  str,
  tabStop,
  useDisabled,
  useFieldLabel,
  useFocusMark,
  wrongByItself,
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
        render={wrongByItself(
          props,
          <span {...tabStop(bool(props.disabled))} />
        )}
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
        render={wrongByItself(
          props,
          <span {...tabStop(bool(props.disabled))} />
        )}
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
 * Focuses the option a press chooses. When its words are pressed, ui-sdk focuses the group's tab
 * stop before it checks the option, and the stop is then still on the one chosen until now.
 */
const focusPressed = (
  _value: string | null,
  { event, reason }: { event?: Event; reason: string }
) => {
  if (reason === "item-press" && event?.target instanceof Element) {
    event.target
      .closest("label")
      ?.querySelector<HTMLElement>('[role="radio"]')
      ?.focus();
  }
};

/**
 * One choice among its items, each a circle and its label. Designed, the design's option is the
 * selected one; running, it is where the user starts, and a click or the arrow keys choose.
 */
function SystemRadioGroup(props: SystemComponentProps) {
  const labels = items(props.items).map((item) => item.label);
  const designed = str(props.value);
  const { interactive } = useComponentFrame();
  const disabled = bool(props.disabled);
  const invalid = bool(props.invalid);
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
      data-invalid={invalid ? "" : undefined}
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
        aria-invalid={invalid || undefined}
        aria-labelledby={label ? labelId : undefined}
        data-orientation={orientation}
        data-slot="radio-group"
        disabled={disabled}
        key={interactive ? `run:${designed}` : "designed"}
        {...(interactive
          ? {
              defaultValue: designed || undefined,
              onValueChange: focusPressed,
            }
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

/** A button that stays on. Its press is its own: a link on the instance goes with it. */
function SystemToggle(props: SystemComponentProps) {
  const pressed = bool(props.pressed);
  return (
    <Toggle
      defaultPressed={pressed}
      disabled={useDisabled(props)}
      key={String(pressed)}
      render={<button {...rootOf(props, "toggle")} type="button" />}
    >
      {props.children}
    </Toggle>
  );
}

function SystemToggleGroup(props: SystemComponentProps) {
  const { interactive } = useComponentFrame();
  const multiple = bool(props.multiple);
  const options = labelsOf(props.items);
  const designed = labelsOf(props.value).filter((v) => options.includes(v));
  const value = multiple ? designed : designed.slice(0, 1);
  const { label, nameProps } = useFieldLabel(props, "Options");
  return (
    <div {...rootOf(props, "field")}>
      {label}
      <ToggleGroup
        {...nameProps}
        {...startsAt(interactive, value)}
        disabled={useDisabled(props)}
        key={startKey(interactive, value.join())}
        multiple={multiple}
        orientation={orientationOf(props)}
      >
        {options.map((option) => (
          <Toggle
            key={option}
            render={named("toggle-group-item", "button")}
            value={option}
          >
            {option}
          </Toggle>
        ))}
      </ToggleGroup>
    </div>
  );
}

function SystemSegmentedControl(props: SystemComponentProps) {
  const { interactive } = useComponentFrame();
  const labels = labelsOf(props.items);
  const asked = str(props.value);
  const designed = labels.includes(asked) ? asked : (labels[0] ?? "");
  const { label, nameProps } = useFieldLabel(props, "Options");
  return (
    <div {...rootOf(props, "field")}>
      {label}
      <SegmentedControl
        {...nameProps}
        {...startsAt(interactive, designed)}
        disabled={bool(props.disabled)}
        key={startKey(interactive, designed)}
      >
        {labels.map((option) => (
          <SegmentedControlItem key={option} value={option}>
            {option}
          </SegmentedControlItem>
        ))}
      </SegmentedControl>
    </div>
  );
}

/** A slider's label and value over its track; its thumb holds the input that takes the keys. */
function SystemSlider(props: SystemComponentProps) {
  const { interactive } = useComponentFrame();
  const min = num(props.min, 0);
  const value = num(props.value, min);
  const { label, nameProps } = useFieldLabel(props, "Value");
  return (
    <Slider
      {...startsAt(interactive, value)}
      disabled={bool(props.disabled)}
      key={startKey(interactive, String(value))}
      max={num(props.max, 100)}
      min={min}
      render={<div {...rootOf(props, "field")} />}
      step={num(props.step, 1)}
      // The thumb stays inside the track at both of its ends.
      thumbAlignment="edge"
    >
      {(str(props.label) || bool(props.showValue)) && (
        <div data-system="field-head">
          {label}
          {bool(props.showValue) && <SliderValue />}
        </div>
      )}
      <SliderControl>
        <SliderTrack>
          <SliderIndicator />
        </SliderTrack>
        <SliderThumb {...nameProps} render={<div {...useFocusMark()} />} />
      </SliderControl>
    </Slider>
  );
}

/** A star, drawn on 24. */
const STAR =
  "m12 2.5 2.9 6 6.6.9-4.8 4.6 1.2 6.5-5.9-3.2-5.9 3.2 1.2-6.5L2.5 9.4l6.6-.9z";
const Star = ({ filled = false }: { readonly filled?: boolean }) => (
  <svg aria-hidden viewBox="0 0 24 24">
    <path
      d={STAR}
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeLinejoin="round"
      style={{ strokeWidth: "var(--icon-stroke, 2)" }}
    />
  </svg>
);

/** A star filled from its start as far as the score reaches it (ui-sdk's `--rating-fill`). */
function RatingStar() {
  return (
    <RatingItem render={<span {...useFocusMark()} />}>
      <Star />
      <span data-slot="rating-fill">
        <Star filled />
      </span>
    </RatingItem>
  );
}

/** The most stars a rating draws, whatever its `max` says. */
const MOST_STARS = 20;

function SystemRating(props: SystemComponentProps) {
  const { interactive } = useComponentFrame();
  const readOnly = bool(props.readOnly);
  const step = bool(props.halves) ? 0.5 : 1;
  const given = num(props.value, 0);
  // A score that is shown is drawn as it is (an average); one to be given is one a person can give.
  const value = readOnly ? given : Math.round(given / step) * step;
  const { id, label, labelledBy, nameProps } = useFieldLabel(props, "Rating");
  return (
    <div {...rootOf(props, "field")}>
      {label}
      <Rating
        // Read-only, it is a picture that ui-sdk names by its score: read after its label.
        {...(readOnly
          ? {
              render: (
                <div
                  aria-labelledby={labelledBy && `${labelledBy} ${id}`}
                  role="img"
                />
              ),
            }
          : nameProps)}
        id={id}
        {...startsAt(interactive, value || null)}
        disabled={bool(props.disabled)}
        key={startKey(interactive, String(value))}
        max={Math.min(num(props.max, 5), MOST_STARS)}
        readOnly={readOnly}
        step={step}
      >
        <RatingStar />
      </Rating>
    </div>
  );
}

/** The family's views, by the name an instance gives. */
export const CHOICES_VIEWS: SystemComponentViews = {
  Checkbox: SystemCheckbox,
  RadioGroup: SystemRadioGroup,
  Rating: SystemRating,
  SegmentedControl: SystemSegmentedControl,
  Slider: SystemSlider,
  Switch: SystemSwitch,
  Toggle: SystemToggle,
  ToggleGroup: SystemToggleGroup,
};
