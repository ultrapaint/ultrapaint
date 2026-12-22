import {
  TriggerMenu,
  TriggerMenuContent,
  TriggerMenuEmpty,
  TriggerMenuHint,
  TriggerMenuInput,
  TriggerMenuList,
  TriggerMenuStatus,
} from "../../components/ui/trigger-menu.tsx";
import { FORCED, Specimen } from "../specimen.tsx";

const pages = [
  {
    items: [
      { label: "Checkout", value: "checkout" },
      { label: "Pricing", value: "pricing" },
    ],
    label: "Pages",
    type: "group" as const,
  },
  { type: "separator" as const },
  { disabled: true, label: "Library", value: "library" },
];

const triggers = [{ char: "@", items: pages, type: "page" }];

export default () => (
  <>
    <Specimen className="w-72" name="Opens at the caret on @">
      <TriggerMenu triggers={triggers}>
        <TriggerMenuInput
          aria-label="Message"
          placeholder="Type @ to name a page"
        />
        <TriggerMenuHint />
        <TriggerMenuStatus />
        <TriggerMenuContent>
          <TriggerMenuEmpty>No page by that name</TriggerMenuEmpty>
          <TriggerMenuList />
        </TriggerMenuContent>
      </TriggerMenu>
    </Specimen>
    {FORCED.slice(0, 2).map(({ force, name }) => (
      <Specimen className="w-72" key={name} name={name}>
        <TriggerMenu triggers={triggers}>
          <TriggerMenuInput
            aria-label="Message"
            data-force={force}
            placeholder="Type @ to name a page"
          />
        </TriggerMenu>
      </Specimen>
    ))}
    <Specimen className="w-72" name="Disabled">
      <TriggerMenu triggers={triggers}>
        <TriggerMenuInput
          aria-label="Message"
          disabled
          placeholder="Type @ to name a page"
        />
      </TriggerMenu>
    </Specimen>
    <Specimen className="w-72" name="Invalid">
      <TriggerMenu triggers={triggers}>
        <TriggerMenuInput
          aria-invalid
          aria-label="Message"
          placeholder="Type @ to name a page"
        />
      </TriggerMenu>
    </Specimen>
  </>
);
