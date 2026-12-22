import {
  AlignCenterIcon,
  AlignLeftIcon,
  BoldIcon,
  ChevronDownIcon,
  ItalicIcon,
  LinkIcon,
} from "lucide-react";
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuTrigger,
} from "../../components/ui/menu.tsx";
import { Toggle } from "../../components/ui/toggle.tsx";
import {
  Toolbar,
  ToolbarButton,
  ToolbarGroup,
  ToolbarInput,
  ToolbarLink,
  ToolbarSeparator,
} from "../../components/ui/toolbar.tsx";
import { FORCED, Specimen } from "../specimen.tsx";

const align = (
  <ToolbarGroup aria-label="Align">
    <ToolbarButton aria-label="Left" size="icon">
      <AlignLeftIcon />
    </ToolbarButton>
    <ToolbarButton aria-label="Centre" size="icon">
      <AlignCenterIcon />
    </ToolbarButton>
  </ToolbarGroup>
);

export default () => (
  <>
    <Specimen
      className="w-fit"
      name="Buttons, toggles, a menu, a field and a link"
    >
      <Toolbar aria-label="Text">
        <Toggle aria-label="Bold" defaultPressed>
          <BoldIcon />
        </Toggle>
        <Toggle aria-label="Italic">
          <ItalicIcon />
        </Toggle>
        <ToolbarSeparator />
        {align}
        <ToolbarSeparator />
        <Menu>
          <ToolbarButton render={<MenuTrigger />}>
            Style
            <ChevronDownIcon />
          </ToolbarButton>
          <MenuContent>
            <MenuItem>Title</MenuItem>
            <MenuItem>Body</MenuItem>
          </MenuContent>
        </Menu>
        <ToolbarInput aria-label="Size" defaultValue="16" />
        <ToolbarLink aria-label="Open the link" href="#toolbar" size="icon">
          <LinkIcon />
        </ToolbarLink>
      </Toolbar>
    </Specimen>
    <Specimen className="w-16" name="Vertical">
      <Toolbar aria-label="Align" orientation="vertical">
        {align}
        <ToolbarSeparator />
        <ToolbarButton aria-label="Add a link" size="icon">
          <LinkIcon />
        </ToolbarButton>
      </Toolbar>
    </Specimen>
    {FORCED.map(({ force, name }) => (
      <Specimen className="w-28" key={name} name={name}>
        <Toolbar aria-label="Insert">
          <ToolbarButton data-force={force}>Link</ToolbarButton>
          <ToolbarInput
            aria-label="Size"
            className="w-12"
            data-force={force}
            defaultValue="16"
          />
        </Toolbar>
      </Specimen>
    ))}
    <Specimen className="w-28" name="Disabled">
      <Toolbar aria-label="Insert" disabled>
        <ToolbarButton>Link</ToolbarButton>
        <ToolbarInput aria-label="Size" className="w-12" defaultValue="16" />
      </Toolbar>
    </Specimen>
  </>
);
