import { Button } from "../../components/ui/button.tsx";
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuTrigger,
} from "../../components/ui/menu.tsx";
import { Menubar } from "../../components/ui/menubar.tsx";
import { Specimen } from "../specimen.tsx";

const menus = [
  { items: ["New page", "Open…"], name: "File" },
  { items: ["Undo", "Redo"], name: "Edit" },
  { items: ["Zoom in", "Zoom out"], name: "View" },
];

const bar = (disabled?: boolean) => (
  <Menubar aria-label="Editor" disabled={disabled}>
    {menus.map(({ items, name }) => (
      <Menu key={name}>
        <MenuTrigger render={<Button variant="ghost" />}>{name}</MenuTrigger>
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
    <Specimen name="Disabled">{bar(true)}</Specimen>
  </>
);
