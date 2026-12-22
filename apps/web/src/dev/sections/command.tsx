import { FilePlusIcon, ImageIcon, SettingsIcon } from "lucide-react";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandGroupLabel,
  CommandInput,
  CommandItem,
  CommandItemIcon,
  CommandItemText,
  CommandList,
  CommandPage,
  CommandSeparator,
  CommandShortcut,
  CommandStatus,
} from "../../components/ui/command.tsx";
import { Specimen } from "../specimen.tsx";

/** Command has no surface of its own: a dialog gives it this one. */
const SURFACE = "rounded-lg bg-popover shadow-overlay ring-1 ring-border";

const data = [
  {
    items: [
      { label: "Duplicate page", shortcut: "mod+d", value: "duplicate" },
      { label: "Rename page", value: "rename" },
      { disabled: true, label: "Delete page", value: "delete" },
    ],
    label: "Page",
    type: "group" as const,
  },
  { type: "separator" as const },
  { label: "Keyboard shortcuts", value: "shortcuts" },
];

const search = (
  <CommandInput aria-label="Search commands" placeholder="Search commands" />
);

export default () => (
  <>
    <Specimen className="w-80" name="Groups, icons and shortcuts">
      <Command className={SURFACE}>
        {search}
        <CommandEmpty>No command by that name</CommandEmpty>
        <CommandList>
          <CommandGroup>
            <CommandGroupLabel>Add</CommandGroupLabel>
            <CommandItem shortcut="mod+n" value="page">
              <CommandItemIcon>
                <FilePlusIcon aria-hidden />
              </CommandItemIcon>
              <CommandItemText>New page</CommandItemText>
              <CommandShortcut />
            </CommandItem>
            <CommandItem value="picture">
              <CommandItemIcon>
                <ImageIcon aria-hidden />
              </CommandItemIcon>
              <CommandItemText>Add a picture</CommandItemText>
            </CommandItem>
          </CommandGroup>
          <CommandSeparator />
          <CommandGroup>
            <CommandGroupLabel>Project</CommandGroupLabel>
            <CommandItem shortcut="mod+," value="settings">
              <CommandItemIcon>
                <SettingsIcon aria-hidden />
              </CommandItemIcon>
              <CommandItemText>Settings</CommandItemText>
              <CommandShortcut />
            </CommandItem>
            <CommandItem disabled value="publish">
              <CommandItemText>Publish</CommandItemText>
            </CommandItem>
          </CommandGroup>
        </CommandList>
      </Command>
    </Specimen>
    <Specimen className="w-72" name="Its list from data">
      <Command className={SURFACE} items={data}>
        {search}
        <CommandList />
      </Command>
    </Specimen>
    <Specimen className="w-72" name="A command that opens a page of others">
      <Command className={SURFACE}>
        {search}
        <CommandList>
          <CommandPage>
            <CommandItem page="theme" value="theme">
              Change the theme
            </CommandItem>
          </CommandPage>
          <CommandPage value="theme">
            <CommandItem value="light">Light</CommandItem>
            <CommandItem value="dark">Dark</CommandItem>
          </CommandPage>
        </CommandList>
      </Command>
    </Specimen>
    <Specimen className="w-72" name="Nothing found">
      <Command className={SURFACE} defaultQuery="Prnt">
        {search}
        <CommandEmpty>No command by that name</CommandEmpty>
        <CommandList>
          <CommandItem value="duplicate">Duplicate page</CommandItem>
        </CommandList>
      </Command>
    </Specimen>
    <Specimen className="w-72" name="Loading">
      <Command className={SURFACE} status="loading">
        {search}
        <CommandStatus>Looking for commands…</CommandStatus>
        <CommandList />
      </Command>
    </Specimen>
  </>
);
