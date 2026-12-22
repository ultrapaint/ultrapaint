import {
  type AutocompletePrimitive,
  autocomplete,
} from "@ui-sdk/core/autocomplete";
import {
  AutocompleteArrow as ArrowPrimitive,
  AutocompleteClear as ClearPrimitive,
  AutocompleteContent as ContentPrimitive,
  createAutocompleteController as createController,
  AutocompleteEmpty as EmptyPrimitive,
  AutocompleteGroupLabel as GroupLabelPrimitive,
  AutocompleteGroup as GroupPrimitive,
  AutocompleteInput as InputPrimitive,
  AutocompleteItemIcon as ItemIconPrimitive,
  AutocompleteItem as ItemPrimitive,
  AutocompleteItems as ItemsPrimitive,
  AutocompleteItemText as ItemTextPrimitive,
  AutocompleteLabel as LabelPrimitive,
  AutocompleteList as ListPrimitive,
  Autocomplete as RootPrimitive,
  AutocompleteSeparator as SeparatorPrimitive,
  AutocompleteStatus as StatusPrimitive,
  AutocompleteTrigger as TriggerPrimitive,
} from "@ui-sdk/react/autocomplete";
import { PartAttributesProvider } from "@ui-sdk/react/primitive";
import { ChevronDownIcon, XIcon } from "lucide-react";
import { type ComponentProps, createContext, use, useId } from "react";
import { cn } from "@/lib/cn";
import { inputClass } from "./input.tsx";
import { labelClass } from "./label.tsx";
import {
  fieldBoxButtonClass,
  groupLabelClass,
  listNoteClass,
  listPopupClass,
  listSeparatorClass,
  popupArrowClass,
  popupListClass,
  rowClass,
  rowIconClass,
  rowIconGapClass,
  rowTextClass,
} from "./looks.ts";
import { overlayContainer, WINDOW_EDGE } from "./overlay-container.ts";
import { partsLook } from "./styled.ts";

const look = partsLook<AutocompletePrimitive>({
  arrow: popupArrowClass,
  clear: fieldBoxButtonClass,
  content: listPopupClass,
  empty: listNoteClass,
  "group-label": groupLabelClass,
  input: cn(
    inputClass,
    "in-data-[slot=input-group]:h-full in-data-[slot=input-group]:flex-1 in-data-[slot=input-group]:border-0! in-data-[slot=input-group]:bg-transparent! in-data-[slot=input-group]:ring-0!"
  ),
  item: cn(rowClass, rowIconGapClass),
  "item-icon": rowIconClass,
  "item-text": rowTextClass,
  label: labelClass,
  list: popupListClass,
  separator: listSeparatorClass,
  status: listNoteClass,
  trigger: fieldBoxButtonClass,
});

/** Marks the field's input, so its popup finds the box around it. */
const FieldContext = createContext("");

/** A text field that suggests what to type and takes any text. A choice from a list is `Combobox`. */
const Autocomplete = (props: ComponentProps<typeof RootPrimitive>) => (
  <FieldContext value={useId()}>
    <PartAttributesProvider attributes={look} primitive={autocomplete}>
      <RootPrimitive container={overlayContainer()} {...props} />
    </PartAttributesProvider>
  </FieldContext>
);

/** In an `InputGroup`, with a `Clear` or a `Trigger` beside it, the group draws the field's box. */
const AutocompleteInput = (props: ComponentProps<typeof InputPrimitive>) => (
  <InputPrimitive
    data-field={use(FieldContext)}
    data-name="input-group-control"
    {...props}
  />
);

const AutocompleteTrigger = ({
  children = <ChevronDownIcon aria-hidden />,
  ...props
}: ComponentProps<typeof TriggerPrimitive>) => (
  <TriggerPrimitive aria-label="Suggestions" {...props}>
    {children}
  </TriggerPrimitive>
);

const AutocompleteClear = ({
  children = <XIcon aria-hidden />,
  ...props
}: ComponentProps<typeof ClearPrimitive>) => (
  <ClearPrimitive aria-label="Clear" {...props}>
    {children}
  </ClearPrimitive>
);

/** As wide as the field: the box an `InputGroup` draws, or else the input. */
const AutocompleteContent = (
  props: ComponentProps<typeof ContentPrimitive>
) => {
  const input = `[data-field="${use(FieldContext)}"]`;
  return (
    <ContentPrimitive
      align="start"
      anchor={`[data-slot=input-group]:has(${input}), ${input}`}
      collisionPadding={WINDOW_EDGE}
      sideOffset={4}
      {...props}
    />
  );
};

const AutocompleteArrow = ArrowPrimitive;
const AutocompleteEmpty = EmptyPrimitive;
const AutocompleteGroup = GroupPrimitive;
const AutocompleteGroupLabel = GroupLabelPrimitive;
const AutocompleteItem = ItemPrimitive;
const AutocompleteItemIcon = ItemIconPrimitive;
const AutocompleteItems = ItemsPrimitive;
const AutocompleteItemText = ItemTextPrimitive;
const AutocompleteLabel = LabelPrimitive;
const AutocompleteList = ListPrimitive;
const AutocompleteSeparator = SeparatorPrimitive;
const AutocompleteStatus = StatusPrimitive;

/** Drives the field from outside it. */
const createAutocompleteController = createController;

export {
  Autocomplete,
  AutocompleteArrow,
  AutocompleteClear,
  AutocompleteContent,
  AutocompleteEmpty,
  AutocompleteGroup,
  AutocompleteGroupLabel,
  AutocompleteInput,
  AutocompleteItem,
  AutocompleteItemIcon,
  AutocompleteItems,
  AutocompleteItemText,
  AutocompleteLabel,
  AutocompleteList,
  AutocompleteSeparator,
  AutocompleteStatus,
  AutocompleteTrigger,
  createAutocompleteController,
};
