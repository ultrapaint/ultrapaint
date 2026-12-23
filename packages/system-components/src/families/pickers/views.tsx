/** @jsxRuntime automatic */
// The runtime said here, not only in this package's tsconfig: the server runs this file under
// tsx in development with its own tsconfig, which tsx applies to its own files alone (ADR 0010).
import {
  Autocomplete,
  AutocompleteContent,
  AutocompleteInput,
  AutocompleteItem,
  AutocompleteList,
} from "@ui-sdk/react/autocomplete";
import {
  ColorPicker,
  ColorPickerArea,
  ColorPickerAreaThumb,
  ColorPickerEyeDropper,
  ColorPickerInput,
  ColorPickerSlider,
  ColorPickerSliderThumb,
  ColorPickerSwatch,
  ColorPickerSwatches,
  ColorPickerSwatchItem,
  type ColorPickerSwatchItemState,
} from "@ui-sdk/react/color-picker";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxItemIndicator,
  ComboboxList,
  ComboboxTrigger,
} from "@ui-sdk/react/combobox";
import {
  Listbox,
  ListboxItem,
  ListboxItemIndicator,
  type ListboxItemState,
} from "@ui-sdk/react/listbox";
import { Popover, PopoverContent, PopoverTrigger } from "@ui-sdk/react/popover";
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
import { type ComponentProps, type CSSProperties, useId } from "react";
import { useComponentFrame, useOverlay, usePlacement } from "../../frame.ts";
import {
  anchoredProps,
  bool,
  Check,
  Chevron,
  InFrame,
  items,
  labelsOf,
  marksOf,
  named,
  optionsOf,
  Pipette,
  rootOf,
  type SystemComponentProps,
  type SystemComponentViews,
  startKey,
  startsAt,
  str,
  useDisabled,
  useFieldLabel,
  useInvalid,
} from "../views-kit.tsx";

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

const LIST_PLACE = { align: "start", offset: 6, side: "bottom" } as const;

/**
 * A field whose list opens under it, and what both kinds share. Designed, the list shows every item
 * the design gives it; running, only those that match what is typed.
 */
const useListField = (props: SystemComponentProps, fallback: string) => {
  const { interactive, ...overlay } = useOverlay(props.open);
  const { content, popup, trigger } =
    usePlacement<HTMLInputElement>(LIST_PLACE);
  const placeholder = str(props.placeholder);
  const { id, nameProps, pointing } = useFieldLabel(
    props,
    placeholder || fallback
  );
  return {
    content: {
      ...anchoredProps(props),
      ...content,
      "data-system-popup": "",
      ref: popup,
    },
    input: {
      ...nameProps,
      "aria-invalid": bool(props.invalid) || undefined,
      placeholder,
      ref: trigger,
      render: <input id={id} />,
    },
    interactive,
    label: pointing,
    list: {
      ...overlay,
      disabled: bool(props.disabled),
      ...(interactive ? {} : { filter: false as const }),
    },
    options: optionsOf(props.items),
  };
};

/** What marks the item a designed list opens at: the one that is picked. */
const openedAt = (picked: boolean) => ({
  "data-highlighted": picked ? "" : undefined,
});

function SystemCombobox(props: SystemComponentProps) {
  const { drawItem } = props;
  const { content, input, interactive, label, list, options } = useListField(
    props,
    "Search"
  );
  const value = str(props.value);
  return (
    <Combobox
      key={startKey(interactive, value)}
      {...startsAt(interactive, value || null)}
      {...list}
    >
      <div {...rootOf(props, "field")}>
        {label}
        <div data-system="end-box">
          <ComboboxInput {...input} data-slot="combobox-input" />
          <ComboboxTrigger aria-label="Show the list">
            <Chevron />
          </ComboboxTrigger>
        </div>
      </div>
      <InFrame>
        <ComboboxContent {...content} render={named("combobox-popup")}>
          <ComboboxList>
            {options.map((option) => (
              <ComboboxItem
                key={option.label}
                label={option.label}
                render={
                  <div
                    {...openedAt(!interactive && option.label === value)}
                    data-slot="combobox-item"
                  />
                }
                value={option.label}
              >
                <ComboboxItemIndicator>
                  <Check />
                </ComboboxItemIndicator>
                <div>{drawItem ? drawItem(option) : option.label}</div>
              </ComboboxItem>
            ))}
          </ComboboxList>
          <ComboboxEmpty>{str(props.empty, "No results")}</ComboboxEmpty>
        </ComboboxContent>
      </InFrame>
    </Combobox>
  );
}

function SystemAutocomplete(props: SystemComponentProps) {
  const { drawItem } = props;
  const { content, input, interactive, label, list, options } = useListField(
    props,
    "Search"
  );
  const value = str(props.value);
  return (
    <Autocomplete
      key={startKey(interactive, value)}
      {...startsAt(interactive, value)}
      {...list}
    >
      <div {...rootOf(props, "field")}>
        {label}
        <AutocompleteInput {...input} data-slot="autocomplete-input" />
      </div>
      <InFrame>
        <AutocompleteContent {...content} render={named("autocomplete-popup")}>
          <AutocompleteList>
            {options.map((option) => (
              <AutocompleteItem
                key={option.label}
                label={option.label}
                value={option.label}
              >
                <div>{drawItem ? drawItem(option) : option.label}</div>
              </AutocompleteItem>
            ))}
          </AutocompleteList>
        </AutocompleteContent>
      </InFrame>
    </Autocomplete>
  );
}

/** An item with the state a look draws a picked one in, as the other choices give it. */
const drawListboxItem = (
  item: ComponentProps<"div">,
  state: ListboxItemState
) => <div {...item} data-checked={state.selected ? "" : undefined} />;

function SystemListbox(props: SystemComponentProps) {
  const { drawItem } = props;
  const { interactive } = useComponentFrame();
  const { label, nameProps } = useFieldLabel(props, "Options");
  const options = optionsOf(props.items);
  const multiple = bool(props.multiple);
  const picked = labelsOf(props.value);
  const shared = {
    ...nameProps,
    children: options.map((option) => (
      <ListboxItem
        key={option.label}
        label={option.label}
        render={drawListboxItem}
        value={option.label}
      >
        <ListboxItemIndicator>
          <Check />
        </ListboxItemIndicator>
        <div>{drawItem ? drawItem(option) : option.label}</div>
      </ListboxItem>
    )),
    disabled: bool(props.disabled),
    // The list itself keeps the focus, whose ring is drawn around it.
    virtualFocus: true,
  };
  const key = startKey(interactive, `${multiple}:${picked.join("\n")}`);
  return (
    <div {...rootOf(props, "field")}>
      {label}
      {multiple ? (
        <Listbox
          {...shared}
          {...startsAt(interactive, picked)}
          key={key}
          multiple
        />
      ) : (
        <Listbox
          {...shared}
          {...startsAt(interactive, picked[0] ?? null)}
          key={key}
        />
      )}
    </div>
  );
}

/** A swatch with the state a look draws a picked one in, as the other choices give it. */
const drawSwatch = (
  swatch: ComponentProps<"button">,
  state: ColorPickerSwatchItemState
) => (
  <button
    {...swatch}
    data-checked={state.selected ? "" : undefined}
    type="button"
  />
);

const COLOR_PLACE = { align: "start", offset: 6, side: "bottom" } as const;

/** What a colour is picked with, in the popup its field opens. */
const ColorPanel = ({
  alpha,
  swatches,
}: {
  readonly alpha: boolean;
  readonly swatches: readonly string[];
}) => (
  <>
    <ColorPickerArea>
      <ColorPickerAreaThumb />
    </ColorPickerArea>
    <ColorPickerSlider channel="hue">
      <ColorPickerSliderThumb />
    </ColorPickerSlider>
    {alpha ? (
      <ColorPickerSlider channel="alpha">
        <ColorPickerSliderThumb />
      </ColorPickerSlider>
    ) : null}
    <div data-system="color-picker-row">
      <ColorPickerInput aria-label="Color value" />
      <ColorPickerEyeDropper aria-label="Pick a color from the screen">
        <Pipette />
      </ColorPickerEyeDropper>
    </div>
    {swatches.length > 0 && (
      <ColorPickerSwatches aria-label="Swatches">
        {swatches.map((color) => (
          <ColorPickerSwatchItem
            key={color}
            render={drawSwatch}
            value={color}
          />
        ))}
      </ColorPickerSwatches>
    )}
  </>
);

function SystemColorPicker(props: SystemComponentProps) {
  const { interactive, ...overlay } = useOverlay(props.open);
  const { content, popup, trigger } = usePlacement(COLOR_PLACE);
  const value = str(props.value) || "#000000";
  const { describedBy, id, label, labelledBy, nameProps } = useFieldLabel(
    props,
    "Color"
  );
  const groupId = useId();
  const invalid = useInvalid(props);
  const disabled = useDisabled(props);
  return (
    <ColorPicker
      {...startsAt(interactive, value)}
      {...nameProps}
      disabled={disabled}
      key={startKey(interactive, value)}
      // The popup is inside it: a link's press is the trigger's, not one in the popup.
      render={
        <div
          {...rootOf(props, "field")}
          id={groupId}
          onClickCapture={undefined}
        />
      }
    >
      {(state) => (
        <Popover {...overlay} modal={false}>
          {label}
          <PopoverTrigger
            disabled={disabled}
            ref={trigger}
            render={
              <button
                aria-describedby={describedBy}
                aria-label={labelledBy ? undefined : `Color ${state.value}`}
                aria-labelledby={labelledBy && `${labelledBy} ${id}`}
                data-invalid={invalid ? "" : undefined}
                data-slot="color-picker-trigger"
                id={id}
                onClickCapture={props.onClickCapture}
                type="button"
              />
            }
          >
            <ColorPickerSwatch />
            <span data-slot="color-picker-value">{state.value}</span>
          </PopoverTrigger>
          <InFrame>
            <PopoverContent
              {...anchoredProps(props)}
              {...content}
              {...nameProps}
              data-system-popup=""
              finalFocus={interactive ? undefined : "none"}
              ref={popup}
              render={named("color-picker-popup")}
              // Drawn in the frame's body, away from the root ui-sdk writes the colour on.
              style={{ "--color-picker-color": state.value } as CSSProperties}
            >
              <ColorPanel
                alpha={bool(props.alpha)}
                swatches={labelsOf(props.swatches)}
              />
            </PopoverContent>
          </InFrame>
        </Popover>
      )}
    </ColorPicker>
  );
}

/** The family's views, by the name an instance gives. */
export const PICKERS_VIEWS: SystemComponentViews = {
  Autocomplete: SystemAutocomplete,
  ColorPicker: SystemColorPicker,
  Combobox: SystemCombobox,
  Listbox: SystemListbox,
  Select: SystemSelect,
};
