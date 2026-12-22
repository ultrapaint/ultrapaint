/** @jsxRuntime automatic */
// The runtime said here, not only in this package's tsconfig: the server runs this file under
// tsx in development with its own tsconfig, which tsx applies to its own files alone (ADR 0010).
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
import { useOverlay, usePlacement } from "../../frame.ts";
import {
  anchoredProps,
  bool,
  Check,
  Chevron,
  InFrame,
  items,
  marksOf,
  named,
  type SystemComponentProps,
  type SystemComponentViews,
  str,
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

/** The family's views, by the name an instance gives. */
export const PICKERS_VIEWS: SystemComponentViews = {
  Select: SystemSelect,
};
