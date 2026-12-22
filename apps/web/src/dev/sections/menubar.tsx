import { Button } from "../../components/ui/button.tsx";
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuTrigger,
} from "../../components/ui/menu.tsx";
import { Menubar } from "../../components/ui/menubar.tsx";
import { FORCED, Specimen } from "../specimen.tsx";

const menus = [
  { items: ["New page", "Open…"], name: "File" },
  { items: ["Undo", "Redo"], name: "Edit" },
  { items: ["Zoom in", "Zoom out"], name: "View" },
];

const bar = ({
  disabled,
  force,
}: {
  disabled?: boolean;
  force?: string;
} = {}) => (
  <Menubar aria-label="Editor" disabled={disabled}>
    {menus.map(({ items, name }, index) => (
      <Menu key={name}>
        <MenuTrigger
          data-force={index === 0 ? force : undefined}
          render={<Button variant="ghost" />}
        >
          {name}
        </MenuTrigger>
        <MenuContent>
          {items.map((item) => (
            <MenuItem key={item}>{item}</MenuItem>
          ))}
        </MenuContent>
      </Menu>
    ))}
  </Menubar>
);

export default () => (
  <>
    <Specimen name="Its menus open from their names">{bar()}</Specimen>
    {FORCED.map(({ force, name }) => (
      <Specimen key={name} name={name}>
        {bar({ force })}
      </Specimen>
    ))}
    <Specimen name="Disabled">{bar({ disabled: true })}</Specimen>
  </>
);
