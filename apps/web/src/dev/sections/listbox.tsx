import { MonitorIcon, SmartphoneIcon, TabletIcon } from "lucide-react";
import {
  Listbox,
  ListboxGroup,
  ListboxGroupLabel,
  ListboxItem,
  ListboxItemIcon,
  ListboxSeparator,
} from "../../components/ui/listbox.tsx";
import { FORCED, Specimen } from "../specimen.tsx";

const weights = ["Regular", "Medium", "Bold"];

export default () => (
  <>
    <Specimen name="One of a list">
      <Listbox aria-label="Screen" defaultValue="tablet">
        <ListboxItem value="desktop">
          <ListboxItemIcon>
            <MonitorIcon aria-hidden />
          </ListboxItemIcon>
          Desktop
        </ListboxItem>
        <ListboxItem value="tablet">
          <ListboxItemIcon>
            <TabletIcon aria-hidden />
          </ListboxItemIcon>
          Tablet
        </ListboxItem>
        <ListboxItem disabled value="phone">
          <ListboxItemIcon>
            <SmartphoneIcon aria-hidden />
          </ListboxItemIcon>
          Phone
        </ListboxItem>
        <ListboxItem value="any">Any width</ListboxItem>
      </Listbox>
    </Specimen>
    <Specimen name="More than one, in groups">
      <Listbox
        aria-label="Faces"
        defaultValue={["Archivo", "Newsreader"]}
        multiple
      >
        <ListboxGroup>
          <ListboxGroupLabel>Sans</ListboxGroupLabel>
          <ListboxItem value="Archivo">Archivo</ListboxItem>
          <ListboxItem value="Figtree">Figtree</ListboxItem>
        </ListboxGroup>
        <ListboxSeparator />
        <ListboxGroup>
          <ListboxGroupLabel>Serif</ListboxGroupLabel>
          <ListboxItem value="Newsreader">Newsreader</ListboxItem>
        </ListboxGroup>
      </Listbox>
    </Specimen>
    <Specimen name="From data">
      <Listbox aria-label="Weight" defaultValue="Medium" items={weights} />
    </Specimen>
    <Specimen name="Hover and focus">
      <Listbox aria-label="Weight">
        {FORCED.slice(0, 2).map(({ force, name }) => (
          <ListboxItem data-force={force} key={name} value={name}>
            {name}
          </ListboxItem>
        ))}
      </Listbox>
    </Specimen>
    <Specimen name="Focus kept on the list">
      <Listbox
        aria-label="Weight"
        data-force={FORCED[1].force}
        defaultValue="Regular"
        virtualFocus
      >
        {weights.map((weight) => (
          <ListboxItem
            key={weight}
            render={
              weight === "Medium" ? <div data-highlighted="" /> : undefined
            }
            value={weight}
          >
            {weight}
          </ListboxItem>
        ))}
      </Listbox>
    </Specimen>
    <Specimen className="w-72" name="In a row">
      <Listbox
        aria-label="Weight"
        defaultValue="Regular"
        items={weights}
        orientation="horizontal"
      />
    </Specimen>
    <Specimen name="Disabled">
      <Listbox
        aria-label="Weight"
        defaultValue="Bold"
        disabled
        items={weights}
      />
    </Specimen>
  </>
);
