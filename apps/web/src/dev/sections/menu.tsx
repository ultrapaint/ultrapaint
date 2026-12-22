import { CopyIcon, PencilIcon, Trash2Icon } from "lucide-react";
import { Button } from "../../components/ui/button.tsx";
import {
  Menu,
  MenuCheckboxItem,
  MenuContent,
  MenuContextTrigger,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuShortcut,
  MenuSub,
  MenuSubContent,
  MenuSubTrigger,
  MenuTrigger,
} from "../../components/ui/menu.tsx";
import { Specimen } from "../specimen.tsx";

const noop = () => undefined;

export default () => (
  <>
    <Specimen name="Items">
      <Menu>
        <MenuTrigger render={<Button variant="outline" />}>Page</MenuTrigger>
        <MenuContent>
          <MenuItem onSelect={noop}>
            <PencilIcon />
            Rename
            <MenuShortcut>F2</MenuShortcut>
          </MenuItem>
          <MenuItem disabled>
            <CopyIcon />
            Duplicate
          </MenuItem>
          <MenuSub>
            <MenuSubTrigger inset>Move to</MenuSubTrigger>
            <MenuSubContent>
              <MenuItem>Checkout</MenuItem>
              <MenuItem>Marketing</MenuItem>
            </MenuSubContent>
          </MenuSub>
          <MenuSeparator />
          <MenuItem variant="destructive">
            <Trash2Icon />
            Delete
          </MenuItem>
        </MenuContent>
      </Menu>
    </Specimen>
    <Specimen name="Marks">
      <Menu>
        <MenuTrigger render={<Button variant="outline" />}>View</MenuTrigger>
        <MenuContent>
          <MenuCheckboxItem defaultChecked>Grid</MenuCheckboxItem>
          <MenuCheckboxItem>Rulers</MenuCheckboxItem>
          <MenuSeparator />
          <MenuGroup>
            <MenuGroupLabel inset>Zoom</MenuGroupLabel>
            <MenuRadioGroup defaultValue="fit">
              <MenuRadioItem value="fit">Fit</MenuRadioItem>
              <MenuRadioItem value="100">100%</MenuRadioItem>
            </MenuRadioGroup>
          </MenuGroup>
        </MenuContent>
      </Menu>
    </Specimen>
    <Specimen name="From a right click">
      <Menu>
        <MenuContextTrigger
          className="flex h-20 w-full items-center justify-center rounded-lg border font-body text-muted-foreground"
          render={<div />}
        >
          Right-click here
        </MenuContextTrigger>
        <MenuContent>
          <MenuItem>Paste</MenuItem>
          <MenuItem>Select all</MenuItem>
        </MenuContent>
      </Menu>
    </Specimen>
  </>
);
