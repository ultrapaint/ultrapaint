/**
 * Settings › Sources' groups (ADR 0028): the project file and who gets it, the project's code
 * with its applications and component folders, and the references agents read, each added by
 * Add source: its storage first, then its place, then what it is for.
 */

import type { Settings } from "@ultrapaint/contracts/settings";
import type {
  CodeSource,
  FolderReference,
  ProjectFile,
  ProjectFileState,
  Reference,
} from "@ultrapaint/contracts/sources";
import { folderName } from "@ultrapaint/shared/project-name";
import { Check, Copy, FolderOpen, FolderPlus, X } from "lucide-react";
import type * as React from "react";
import { useEffect, useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { IconButton } from "../components/icon-button.tsx";
import { fileManager } from "../components/project-menu.tsx";
import { platform } from "../platform.ts";
import { api } from "../state/connection.ts";
import { reportError, useProject } from "../state/project.ts";
import {
  type Choice,
  Group,
  OptionList,
  PathList,
  Row,
  Status,
} from "./settings-group.tsx";

const TRAILING_SLASH_RE = /[/\\]+$/;
const LAST_PART_RE = /[/\\][^/\\]*$/;

/** The folder a file is in. */
const folderOf = (path: string) =>
  path.slice(0, Math.max(path.search(LAST_PART_RE), 0)) || path;

/**
 * What each state of the project file says: who gets the project, and its status. `repository`
 * is the git repository's name, or none outside one.
 */
const FILE_STATES: Record<
  ProjectFileState,
  {
    line: (repository: string | undefined) => string;
    status: string;
    tone: "muted" | "success" | "warning";
  }
> = {
  changed: {
    line: (r) => `People who clone ${r} get the version before your changes.`,
    status: "Changes not committed",
    tone: "warning",
  },
  committed: {
    line: (r) => `Everyone who clones ${r} gets this project.`,
    status: "Committed",
    tone: "success",
  },
  local: {
    line: (r) =>
      r === undefined
        ? "It is in no git repository, so only this computer has it."
        : `Git ignores it in ${r}, so only this computer has it.`,
    status: "This computer only",
    tone: "muted",
  },
  unsaved: {
    line: () => "Ultrapaint writes it here on your first change.",
    status: "Not saved yet",
    tone: "muted",
  },
  untracked: {
    line: (r) => `Commit it so everyone who clones ${r} gets this project.`,
    status: "Not committed",
    tone: "warning",
  },
};

/**
 * The project file as the server finds it, read again after every save and whenever the window
 * comes back, as a commit made meanwhile changes its state.
 */
const useProjectFile = () => {
  const settings = useProject((s) => s.settings);
  const [file, setFile] = useState<ProjectFile | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a save (new settings) can change the file's state
  useEffect(() => {
    let current = true;
    const read = () => {
      api()
        .request("settings.projectFile", undefined)
        .then((found) => {
          if (current) {
            setFile(found);
          }
        })
        .catch(() => {
          // The row is left out: the rest of the page works without it.
          if (current) {
            setFile(null);
          }
        });
    };
    read();
    window.addEventListener("focus", read);
    return () => {
      current = false;
      window.removeEventListener("focus", read);
    };
  }, [settings]);
  return file;
};

/** Copies a path, saying so for a moment. */
const CopyPath = ({ path }: { path: string }) => {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    navigator.clipboard
      .writeText(path)
      .then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      })
      .catch(reportError);
  };
  return (
    <IconButton onClick={copy} tooltip="Copy the path">
      {copied ? <Check /> : <Copy />}
    </IconButton>
  );
};

/**
 * The project file's row: its name, a line on who gets the project, its folder and its state.
 * The desktop app shows it selected in its folder; a browser copies its path.
 */
export const ProjectFileRow = () => {
  const file = useProjectFile();
  const reveal = platform().folders?.reveal;
  if (!file) {
    return null;
  }
  const state = FILE_STATES[file.state];
  return (
    <Row
      description={state.line(file.repository)}
      layout="field"
      setting="project-file"
      title={folderName(file.path)}
    >
      <div className="flex min-w-0 items-start gap-2">
        <div className="flex min-w-0 flex-1 flex-col gap-1 py-1">
          <span className="select-text break-all font-body">
            {folderOf(file.path)}
          </span>
          <Status tone={state.tone}>{state.status}</Status>
        </div>
        {reveal && file.state !== "unsaved" ? (
          <Button
            onClick={() => reveal(file.path).catch(reportError)}
            size="sm"
            variant="outline"
          >
            <FolderOpen />
            Show in {fileManager()}
          </Button>
        ) : (
          <CopyPath path={file.path} />
        )}
      </div>
    </Row>
  );
};

/** A code source's name: the repository's for the repository itself, else its folder's. */
const codeName = (code: CodeSource, repoPath: string) =>
  folderName(code.path === "." ? repoPath : code.path);

const codeFolder = (code: CodeSource, repoPath: string) => {
  const root = repoPath.replace(TRAILING_SLASH_RE, "");
  return code.path === "." ? root : `${root}/${code.path}`;
};

/** Where a change to the code was made, for the reasons a refused save gives under it. */
export type CodeRow = "application" | "code" | "components";

/**
 * The project's code: each code source with its applications and the folders of its components,
 * each list kept or dropped one path at a time. Without code the project is its designs alone,
 * which the empty state says, with the repository to add back.
 */
export const CodeGroup = ({
  action,
  code,
  invalid,
  message,
  onAddRepository,
  onChange,
  onLeave,
  onRemove,
  repoPath,
}: {
  /** Over the group: Detect again. */
  action?: React.ReactNode;
  code: readonly CodeSource[];
  invalid: (row: CodeRow) => React.AriaAttributes;
  message: (row: CodeRow) => React.ReactNode;
  onAddRepository: () => void;
  onChange: (code: CodeSource[], at: CodeRow) => void;
  onLeave: () => void;
  onRemove: (index: number) => void;
  repoPath: string;
}) => {
  const note =
    "The applications agents build designs in. Without code, they design with Ultrapaint’s own components.";
  if (code.length === 0) {
    return (
      <Group action={action} message={message("code")} title="Code">
        <Row
          description="Agents design with Ultrapaint’s own components. Add the repository to build designs in your app."
          setting="code"
          title="No code"
        >
          <Button onClick={onAddRepository} size="sm" variant="outline">
            <FolderPlus />
            Add the repository
          </Button>
        </Row>
      </Group>
    );
  }
  const put = (index: number, patch: Partial<CodeSource>, at: CodeRow) =>
    onChange(
      code.map((c, i) => (i === index ? { ...c, ...patch } : c)),
      at
    );
  return (
    <>
      {code.map((source, index) => {
        const id = `settings-code-${index}`;
        const name = codeName(source, repoPath);
        return (
          <Group
            action={index === 0 ? action : undefined}
            key={source.path}
            message={index === code.length - 1 ? message("code") : undefined}
            note={index === 0 ? note : undefined}
            title={index === 0 ? "Code" : undefined}
          >
            <Row
              description={`Folder · ${codeFolder(source, repoPath)}`}
              setting={index === 0 ? "code" : undefined}
              title={name}
            >
              <IconButton
                label={`Remove ${name}`}
                onClick={() => onRemove(index)}
                size="icon-sm"
                tooltip="Remove from the project"
              >
                <X />
              </IconButton>
            </Row>
            <Row
              description="Where designs are built and previewed."
              htmlFor={`${id}-apps`}
              layout="field"
              message={index === 0 ? message("application") : undefined}
              title="Applications"
            >
              <PathList
                addLabel="Add an application"
                id={`${id}-apps`}
                invalid={invalid("application")}
                onChange={(apps) => put(index, { apps }, "application")}
                onLeave={onLeave}
                placeholder="apps/web"
                value={source.apps}
              />
            </Row>
            <Row
              description="Folders whose components agents may use."
              htmlFor={`${id}-components`}
              layout="field"
              message={index === 0 ? message("components") : undefined}
              setting={index === 0 ? "components" : undefined}
              title="Components"
            >
              <PathList
                addLabel="Add a folder"
                id={`${id}-components`}
                invalid={invalid("components")}
                onChange={(components) =>
                  put(index, { components }, "components")
                }
                onLeave={onLeave}
                placeholder="src/components"
                value={source.components}
              />
            </Row>
          </Group>
        );
      })}
    </>
  );
};

/** The project's code with `stylesheets` on its first code source (the repository's, made when none). */
export const withStylesheets = (
  code: readonly CodeSource[],
  stylesheets: string[]
): CodeSource[] => {
  const [first, ...rest] = code;
  // Without code there is no stylesheet to keep: the row asks for the repository first.
  return first === undefined ? [] : [{ ...first, stylesheets }, ...rest];
};

/**
 * The references: each folder with what it is for, on or off. One turned off is kept, and chats
 * started from then on are not told it.
 */
export const ReferencesGroup = ({
  message,
  onAdd,
  onChange,
  references,
}: {
  message: React.ReactNode;
  onAdd: () => void;
  onChange: (references: Reference[]) => void;
  references: readonly Reference[];
}) => (
  <Group
    action={
      <Button onClick={onAdd} size="sm" variant="ghost">
        <FolderPlus />
        Add source
      </Button>
    }
    message={message}
    note="What agents read before they design. Every one turned on is told to each chat."
    title="References"
  >
    {references.length === 0 ? (
      <Row
        description="A folder of screenshots, a brand kit, old mockups: what agents should look at, and what for."
        setting="references"
        title="No references yet"
      />
    ) : (
      references.map((reference, index) => {
        const name = folderName(reference.path);
        return (
          <Row
            description={
              <>
                {reference.purpose ? <p>{reference.purpose}</p> : null}
                <p className="break-all">Folder · {reference.path}</p>
              </>
            }
            key={reference.path}
            setting={index === 0 ? "references" : undefined}
            title={name}
          >
            <div className="flex items-center gap-2">
              <Switch
                aria-label={`Tell chats about ${name}`}
                checked={reference.enabled}
                onCheckedChange={(enabled) =>
                  onChange(
                    references.map((r, i) =>
                      i === index ? { ...r, enabled } : r
                    )
                  )
                }
              />
              <IconButton
                label={`Remove ${name}`}
                onClick={() =>
                  onChange(references.filter((_, i) => i !== index))
                }
                size="icon-sm"
                tooltip="Remove"
              >
                <X />
              </IconButton>
            </div>
          </Row>
        );
      })
    )}
  </Group>
);

type StorageProvider = "folder" | "github" | "mcp" | "s3";

const PROVIDERS: readonly Choice<StorageProvider>[] = [
  {
    description: "On this computer. Only you get it.",
    label: "Folder",
    value: "folder",
  },
  {
    description: "A repository, or a folder in it.",
    disabled: true,
    label: "GitHub",
    tag: "Later",
    value: "github",
  },
  {
    description: "A bucket, or a folder in one.",
    disabled: true,
    label: "S3-compatible",
    tag: "Later",
    value: "s3",
  },
  {
    description: "Tools from another app: tickets, docs, files.",
    disabled: true,
    label: "MCP server",
    tag: "Later",
    value: "mcp",
  },
];

/**
 * Add source: where the reference is kept (its storage), then the place in it, then what agents
 * should take from it. Saved as it is added; a refused one says why and stays open.
 */
export const AddSourceDialog = ({
  onAdd,
  onOpenChange,
  open,
}: {
  /** Saves the reference, answering what is wrong with it: nothing when it was saved. */
  onAdd: (reference: FolderReference) => Promise<readonly string[]>;
  onOpenChange: (open: boolean) => void;
  open: boolean;
}) => (
  <Dialog onOpenChange={onOpenChange} open={open}>
    <DialogContent className="gap-5 sm:max-w-lg">
      {open ? (
        <AddSourceForm onAdd={onAdd} onDone={() => onOpenChange(false)} />
      ) : null}
    </DialogContent>
  </Dialog>
);

/** Mounted with the dialog, so every open starts empty. */
const AddSourceForm = ({
  onAdd,
  onDone,
}: {
  onAdd: (reference: FolderReference) => Promise<readonly string[]>;
  onDone: () => void;
}) => {
  const [storage, setStorage] = useState<StorageProvider>("folder");
  const [path, setPath] = useState("");
  const [purpose, setPurpose] = useState("");
  const [problems, setProblems] = useState<readonly string[]>([]);
  const [busy, setBusy] = useState(false);
  const { pickFolder } = platform();
  const choose = () => {
    pickFolder?.({
      defaultPath: path || undefined,
      title: "A folder of references",
    })
      .then((picked) => {
        if (picked) {
          setPath(picked);
        }
      })
      .catch((error: Error) =>
        setProblems([`Couldn’t open the folder picker: ${error.message}`])
      );
  };
  const add = async () => {
    const folder = path.trim().replace(TRAILING_SLASH_RE, "");
    if (!folder) {
      setProblems(["Choose the folder agents should read."]);
      return;
    }
    setBusy(true);
    try {
      const refused = await onAdd({
        enabled: true,
        path: folder,
        purpose: purpose.trim(),
        storage: "folder",
      });
      setProblems(refused);
      if (refused.length === 0) {
        onDone();
      }
    } catch (error) {
      setProblems([(error as Error).message]);
    }
    setBusy(false);
  };
  return (
    <>
      <DialogHeader>
        <DialogTitle>Add a reference</DialogTitle>
        <DialogDescription>
          Something agents read before they design: where it is kept, then what
          it’s for.
        </DialogDescription>
      </DialogHeader>
      <div className="rounded-lg border">
        <OptionList
          aria-label="Storage"
          onChange={setStorage}
          options={PROVIDERS}
          value={storage}
        />
      </div>
      <Field>
        <FieldLabel htmlFor="add-source-folder">Folder</FieldLabel>
        <div className="flex gap-1">
          <Input
            id="add-source-folder"
            onChange={(e) => setPath(e.target.value)}
            placeholder="/Users/you/Design/moodboards"
            spellCheck={false}
            value={path}
          />
          {pickFolder ? (
            <Button onClick={choose} variant="outline">
              Choose…
            </Button>
          ) : null}
        </div>
        <FieldDescription className="font-body-small">
          Agents may read it and never change it.
        </FieldDescription>
      </Field>
      <Field>
        <FieldLabel htmlFor="add-source-purpose">What it’s for</FieldLabel>
        <Textarea
          id="add-source-purpose"
          onChange={(e) => setPurpose(e.target.value)}
          placeholder="Screens we like for the new onboarding: take the calm, not the colours."
          rows={3}
          value={purpose}
        />
        <FieldDescription className="font-body-small">
          Told to each chat with the folder.
        </FieldDescription>
      </Field>
      {problems.length > 0 ? (
        <Alert role="alert" variant="destructive">
          <AlertDescription>
            {problems.map((p) => (
              <p key={p}>{p}</p>
            ))}
          </AlertDescription>
        </Alert>
      ) : null}
      <DialogFooter>
        <Button onClick={onDone} variant="outline">
          Cancel
        </Button>
        <Button disabled={busy} onClick={add}>
          {busy ? <Spinner /> : null}
          Add reference
        </Button>
      </DialogFooter>
    </>
  );
};

/** The designs' count, as Designs' line says it. */
/** The settings with `reference` added, or put in place of the one at its folder. */
export const withReference = (
  settings: Settings,
  reference: Reference
): Settings => ({
  ...settings,
  references: [
    ...settings.references.filter((r) => r.path !== reference.path),
    reference,
  ],
});
