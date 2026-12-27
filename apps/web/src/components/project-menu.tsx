/**
 * The project's button in the title row and its menu (ADR 0005), the same in the desktop app and
 * in a browser: the project's icon, name and chevron, opening a menu about this project only:
 * the project as a header (icon, name, path), then Project settings (Settings › Name and icon),
 * in the desktop app Edit connection… (Change folder… for a folder on this machine, ADR 0005),
 * which opens the project again from where it is now, Show in Finder where the folder is on this
 * machine, Copy path and, in a browser, Open in the desktop app. It opens no other project and
 * closes none: the desktop app does that from its tabs and start page.
 */
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Menu,
  MenuContent,
  MenuGroup,
  MenuItem,
  MenuSeparator,
  MenuTrigger,
} from "@/components/ui/menu";
import { toast } from "@/components/ui/toast";
import { openInApp, useOpensInApp } from "../lib/desktop-app.ts";
import { editOwnConnection } from "../lib/edit-connection.ts";
import { isMac } from "../lib/keys.ts";
import { platform } from "../platform.ts";
import { reportError, useProject } from "../state/project.ts";
import { CutPath } from "./cut-path.tsx";
import { ProjectIcon } from "./project-icon.tsx";
import { canAddRemoteProjects } from "./remote-project-dialog.tsx";

/** What the system's file manager is called where the editor runs. */
export const fileManager = () => {
  if (isMac) {
    return "Finder";
  }
  return navigator.userAgent.includes("Windows") ? "Explorer" : "Files";
};

const copyPath = (path: string) => {
  navigator.clipboard
    .writeText(path)
    .then(() => toast.success("Path copied"))
    .catch(reportError);
};

export const ProjectMenu = () => {
  const name = useProject((s) => s.info.name) ?? "";
  const icon = useProject((s) => s.info.icon);
  const repoPath = useProject((s) => s.info.repoPath) ?? "";
  const opensInApp = useOpensInApp();
  // The folder shows in the file manager only where it is on this machine: the desktop app hides
  // this machine's capabilities from a project over SSH.
  const show = platform().folders?.open;
  // Where the shell keeps the projects (ADR 0005): a project here, whose view the shell shows
  // this machine's folders, changes its folder; one on another machine its connection.
  let edit: string | null = null;
  if (canAddRemoteProjects()) {
    edit = show ? "Change folder…" : "Edit connection…";
  }
  return (
    <Menu>
      <MenuTrigger
        render={
          // As Figma's file name: a fill only under the pointer or open.
          <Button
            className="max-w-full gap-1.5 px-2 font-body-medium"
            size="lg"
            variant="ghost"
          />
        }
      >
        <ProjectIcon icon={icon} name={name} size={16} />
        <span className="truncate">{name}</span>
        <ChevronDown className="text-muted-foreground" />
      </MenuTrigger>
      <MenuContent align="start" className="w-70">
        <div className="flex items-center gap-2.5 px-2 py-1.5">
          <ProjectIcon icon={icon} name={name} size={24} />
          <div className="flex min-w-0 flex-col">
            <span className="truncate font-body-medium">{name}</span>
            <CutPath
              className="font-body-small text-muted-foreground"
              path={repoPath}
            />
          </div>
        </div>
        <MenuSeparator />
        <MenuGroup>
          <MenuItem
            onSelect={() =>
              useProject.getState().openSettings(true, "nameAndIcon")
            }
          >
            Project settings
          </MenuItem>
          {edit ? (
            <MenuItem
              onSelect={() => {
                editOwnConnection()
                  .then((refused) => {
                    if (refused) {
                      toast.error(refused);
                    }
                  })
                  .catch(reportError);
              }}
            >
              {edit}
            </MenuItem>
          ) : null}
          {show ? (
            <MenuItem
              onSelect={() => {
                show(repoPath).catch(reportError);
              }}
            >
              Show in {fileManager()}
            </MenuItem>
          ) : null}
          <MenuItem onSelect={() => copyPath(repoPath)}>Copy path</MenuItem>
          {opensInApp ? (
            <MenuItem onSelect={openInApp}>Open in the desktop app</MenuItem>
          ) : null}
        </MenuGroup>
      </MenuContent>
    </Menu>
  );
};
