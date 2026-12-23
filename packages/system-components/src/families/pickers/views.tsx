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
import type { ComponentProps } from "react";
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
  rootOf,
  type SystemComponentProps,
  type SystemComponentViews,
  startKey,
  startsAt,
  str,
  useFieldLabel,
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

/** The family's views, by the name an instance gives. */
export const PICKERS_VIEWS: SystemComponentViews = {
  Autocomplete: SystemAutocomplete,
  Combobox: SystemCombobox,
  Listbox: SystemListbox,
  Select: SystemSelect,
};
