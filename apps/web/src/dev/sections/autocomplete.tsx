import { FileIcon } from "lucide-react";
import {
  Autocomplete,
  AutocompleteArrow,
  AutocompleteClear,
  AutocompleteContent,
  AutocompleteEmpty,
  AutocompleteInput,
  AutocompleteItem,
  AutocompleteItemIcon,
  AutocompleteItemText,
  AutocompleteLabel,
  AutocompleteList,
  AutocompleteStatus,
  AutocompleteTrigger,
} from "../../components/ui/autocomplete.tsx";
import {
  InputGroup,
  InputGroupAddon,
} from "../../components/ui/input-group.tsx";
import { FORCED, Specimen } from "../specimen.tsx";

const pages = ["Checkout", "Checkout, paid", "Contact", "Pricing"];

const input = <AutocompleteInput aria-label="Page" placeholder="Page name" />;

const suggested = [
  {
    items: ["Checkout", "Pricing"],
    label: "Recent",
    type: "group" as const,
  },
  { type: "separator" as const },
  { items: ["Contact"], label: "Drafts", type: "group" as const },
];

export default () => (
  <>
    <Specimen name="Suggests as it is typed in">
      <Autocomplete>
        <AutocompleteLabel>Page</AutocompleteLabel>
        <AutocompleteInput placeholder="Page name" />
        <AutocompleteContent>
          <AutocompleteEmpty>No page by that name</AutocompleteEmpty>
          <AutocompleteList>
            {pages.map((page) => (
              <AutocompleteItem
                disabled={page === "Contact"}
                key={page}
                value={page}
              >
                {page !== "Pricing" && (
                  <AutocompleteItemIcon>
                    <FileIcon aria-hidden />
                  </AutocompleteItemIcon>
                )}
                <AutocompleteItemText>{page}</AutocompleteItemText>
              </AutocompleteItem>
            ))}
          </AutocompleteList>
        </AutocompleteContent>
      </Autocomplete>
    </Specimen>
    <Specimen name="Cleared and opened from the field, its list from data">
      <Autocomplete defaultValue="Pricing" items={suggested}>
        <InputGroup>
          {input}
          <InputGroupAddon align="inline-end" className="gap-0 py-0 pr-0.5">
            <AutocompleteClear />
            <AutocompleteTrigger />
          </InputGroupAddon>
        </InputGroup>
        <AutocompleteContent>
          <AutocompleteList />
        </AutocompleteContent>
      </Autocomplete>
    </Specimen>
    <Specimen name="With an arrow">
      <Autocomplete items={pages}>
        <InputGroup>
          {input}
          <InputGroupAddon align="inline-end" className="py-0 pr-0.5">
            <AutocompleteTrigger />
          </InputGroupAddon>
        </InputGroup>
        <AutocompleteContent sideOffset={8}>
          <AutocompleteArrow />
          <AutocompleteList />
        </AutocompleteContent>
      </Autocomplete>
    </Specimen>
    <Specimen name="Loading">
      <Autocomplete status="loading">
        <InputGroup>
          {input}
          <InputGroupAddon align="inline-end" className="py-0 pr-0.5">
            <AutocompleteTrigger />
          </InputGroupAddon>
        </InputGroup>
        <AutocompleteContent>
          <AutocompleteStatus>Looking for pages…</AutocompleteStatus>
          <AutocompleteList />
        </AutocompleteContent>
      </Autocomplete>
    </Specimen>
    {FORCED.slice(0, 2).map(({ force, name }) => (
      <Specimen key={name} name={name}>
        <Autocomplete items={pages}>
          <AutocompleteInput
            aria-label="Page"
            data-force={force}
            placeholder="Page name"
          />
        </Autocomplete>
      </Specimen>
    ))}
    <Specimen name="Disabled">
      <Autocomplete disabled items={pages}>
        {input}
      </Autocomplete>
    </Specimen>
    <Specimen name="Invalid">
      <Autocomplete defaultValue="Pricing" items={pages}>
        <AutocompleteInput aria-invalid aria-label="Page" />
      </Autocomplete>
    </Specimen>
  </>
);
