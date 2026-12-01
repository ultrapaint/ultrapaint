/**
 * Edit connection… (ADR 0182): where a project is, changed in place, keeping the project. One on
 * another machine is edited in the SSH dialog, filled with its host, folder and command; one here
 * has its folder chosen again with the system's folder picker. Only where the shell keeps the
 * projects (the desktop app): the failed splash, the project menu and Recent offer it there.
 */
import { editRemoteProject } from "../components/remote-project-dialog.tsx";
import { type PlatformProject, platform } from "../platform.ts";

/** What the action does to a project: its folder here, else its connection. */
const editAction = (project: PlatformProject) =>
  "folder" in project.place ? "Change folder" : "Edit connection";

/** What the action is called in a list or a menu, opening a picker or a dialog. */
export const editLabel = (project: PlatformProject) =>
  `${editAction(project)}…`;

/** What a button for the action is called, for a screen reader: "Edit connection of shop". */
export const editName = (project: PlatformProject) =>
  `${editAction(project)} of ${project.name}`;

/**
 * Edits a project's connection: opens the dialog for one over SSH, or the folder picker for one
 * here, whose folder is kept at once. Resolves to why the folder picked was refused (another
 * project's), or null. `reopens` says the project is open or failing in a tab, which a save opens
 * again; `onSaved` is told once the new place is kept.
 */
export const editConnection = async (
  project: PlatformProject,
  options: { readonly onSaved?: () => void; readonly reopens: boolean }
): Promise<string | null> => {
  const { pickFolder, projects } = platform();
  if (!projects) {
    return null;
  }
  const { place } = project;
  if (!("folder" in place)) {
    editRemoteProject({
      onSaved: options.onSaved,
      project,
      reopens: options.reopens,
    });
    return null;
  }
  const folder = await pickFolder?.({
    defaultPath: place.folder,
    title: `Where is ${project.name} now?`,
  });
  if (!folder) {
    return null;
  }
  const result = await projects.edit(project.id, { folder });
  if (result.saved) {
    options.onSaved?.();
  }
  return result.problem ?? null;
};

/** The project of the view this page is, as the shell lists it; null outside a project's view. */
export const ownProject = async (): Promise<PlatformProject | null> => {
  const { projectId, projects } = platform();
  const id = projectId?.current();
  if (!(projects && id)) {
    return null;
  }
  return (await projects.list()).find((p) => p.id === id) ?? null;
};

/**
 * Edits the connection of the project this view is, which a save opens again in its tab: from
 * its failed splash, or its project menu. Resolves as `editConnection` does.
 */
export const editOwnConnection = async (): Promise<string | null> => {
  const project = await ownProject();
  return project ? editConnection(project, { reopens: true }) : null;
};
