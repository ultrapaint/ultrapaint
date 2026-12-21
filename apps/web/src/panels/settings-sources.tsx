/**
 * Settings › Sources' groups (ADR 0028): the project file and who gets it, the project's code
 * with its applications and component folders, and the references agents read, each added by
 * Add source: its storage first, then its place, then what it is for.
 */

import type { Settings } from "@ultrapaint/contracts/settings";
import {
  type CodeSource,
  codeSourceName,
  inRepository,
  isYours,
  type KeyKeeping,
  MCP_NAME_RE,
  type McpReference,
  type ProjectFile,
  type ProjectFileState,
  type Reference,
} from "@ultrapaint/contracts/sources";
import { folderName } from "@ultrapaint/shared/project-name";
import { Check, Copy, FolderOpen, FolderPlus, X } from "lucide-react";
import type * as React from "react";
import { useEffect, useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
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
  RowMessage,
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
        ? "Move its designs to a repository to share it."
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

/** A code source's name: the repository's own is named after its folder, another by its own name. */
const codeName = (code: CodeSource, repoPath: string) =>
  inRepository(code)
    ? folderName(code.path === "." ? repoPath : code.path)
    : (codeSourceName(code) ?? code.path);

const inFolder = (folder: string, relative: string) => {
  const root = folder.replace(TRAILING_SLASH_RE, "");
  return relative === "." ? root : `${root}/${relative}`;
};

const GITHUB_RE =
  /^(?:[a-z][a-z0-9+.-]*:\/\/)?(?:[^@/]+@)?github\.com[:/](.+?)(?:\.git)?\/?$/i;

/** Where a code source is kept: the repository's folder, its remote, or the person's folder. */
const storageLine = (code: CodeSource, repoPath: string) => {
  if (code.remote !== undefined) {
    const github: RegExpExecArray | null = GITHUB_RE.exec(code.remote);
    return github ? `GitHub · ${github[1]}` : `Git · ${code.remote}`;
  }
  return `Folder · ${inFolder(code.folder ?? repoPath, code.path)}`;
};

const counted = (n: number, one: string, many: string) =>
  n === 0 ? null : `${n} ${n === 1 ? one : many}`;

/** What a code source holds, for a row that does not list it: "2 applications · 1 component folder". */
const holdsLine = (code: CodeSource) =>
  [
    counted(code.apps.length, "application", "applications"),
    counted(code.components.length, "component folder", "component folders"),
  ]
    .filter(Boolean)
    .join(" · ");

const CODE_NOTE =
  "The applications agents build designs in. Without code, they design with Ultrapaint’s own components.";

/** Where a change to the code was made, for the reasons a refused save gives under it. */
export type CodeRow = "application" | "code" | "components";

/** What a folder dialog asks: a clone made in a folder, or the person's clone of a code source. */
interface Placing {
  readonly index: number;
  readonly mode: "clone" | "locate";
}

/**
 * The project's code: each code source with its applications and the folders of its components,
 * each list kept or dropped one path at a time. A code source outside the repository is named,
 * kept in its storage, and, when it is not on this computer, cloned or located before it is
 * listed. Without code the project is its designs alone, which the empty state says, with the
 * repository to add back.
 */
export const CodeGroup = ({
  action,
  code,
  invalid,
  message,
  onAddCode,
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
  /** Adds the code in a folder, answering what is wrong with it: nothing when it was saved. */
  onAddCode: (folder: string) => Promise<readonly string[]>;
  onAddRepository: () => void;
  onChange: (code: CodeSource[], at: CodeRow, when?: "later" | "now") => void;
  onLeave: () => void;
  onRemove: (index: number) => void;
  repoPath: string;
}) => {
  const [adding, setAdding] = useState(false);
  const [placing, setPlacing] = useState<Placing | null>(null);
  const addCode = (
    <Button onClick={() => setAdding(true)} size="sm" variant="ghost">
      <FolderPlus />
      Add code
    </Button>
  );
  const dialogs = (
    <>
      <FolderDialog
        action="Add code"
        description="A folder of the repository, another repository, or a folder of yours. A git repository is added for everyone by its remote; any other folder is yours alone."
        id="add-code-folder"
        label="Folder"
        onOpenChange={setAdding}
        onSubmit={onAddCode}
        open={adding}
        placeholder="/Users/you/code/api"
        title="Add code"
      />
      <PlaceDialog
        code={code}
        onPlaced={(index, folder) =>
          onChange(
            code.map((c, i) => (i === index ? { ...c, folder } : c)),
            "code",
            "now"
          )
        }
        placing={placing}
        setPlacing={setPlacing}
      />
    </>
  );
  if (code.length === 0) {
    return (
      <Group action={addCode} message={message("code")} title="Code">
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
        {dialogs}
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
        const name = codeName(source, repoPath);
        return (
          <CodeSourceGroup
            action={
              index === 0 ? (
                <div className="flex items-center gap-1">
                  {action}
                  {addCode}
                </div>
              ) : undefined
            }
            first={index === 0}
            id={`settings-code-${index}`}
            invalid={invalid}
            key={
              inRepository(source)
                ? `repository:${source.path}`
                : `named:${name}`
            }
            last={index === code.length - 1}
            message={message}
            name={name}
            onLeave={onLeave}
            onPlace={(mode) => setPlacing({ index, mode })}
            onRemove={() => onRemove(index)}
            put={(patch, at) => put(index, patch, at)}
            repoPath={repoPath}
            source={source}
          />
        );
      })}
      {dialogs}
    </>
  );
};

/**
 * One code source's group: what it is and where it is kept, then its applications and component
 * folders; or, when it is not on this computer, what it holds and the ways to bring it here. The
 * first group carries the Code title, its note and the group's actions; the last, the reasons a
 * refused save gives.
 */
const CodeSourceGroup = ({
  action,
  first,
  id,
  invalid,
  last,
  message,
  name,
  onLeave,
  onPlace,
  onRemove,
  put,
  repoPath,
  source,
}: {
  action: React.ReactNode;
  first: boolean;
  id: string;
  invalid: (row: CodeRow) => React.AriaAttributes;
  last: boolean;
  message: (row: CodeRow) => React.ReactNode;
  name: string;
  onLeave: () => void;
  onPlace: (mode: Placing["mode"]) => void;
  onRemove: () => void;
  put: (patch: Partial<CodeSource>, at: CodeRow) => void;
  repoPath: string;
  source: CodeSource;
}) => {
  const title = codeTitle(source, name);
  const remove = (
    <IconButton
      label={`Remove ${name}`}
      onClick={onRemove}
      size="icon-sm"
      tooltip="Remove from the project"
    >
      <X />
    </IconButton>
  );
  const group = {
    action,
    message: last ? message("code") : undefined,
    note: first ? CODE_NOTE : undefined,
    title: first ? "Code" : undefined,
  };
  if (!inRepository(source) && source.folder === undefined) {
    return (
      <Group {...group}>
        <AbsentCode
          onPlace={onPlace}
          remove={remove}
          setting={first ? "code" : undefined}
          source={source}
          title={title}
        />
      </Group>
    );
  }
  return (
    <Group {...group}>
      <Row
        description={codeDescription(source, repoPath)}
        setting={first ? "code" : undefined}
        title={title}
      >
        {remove}
      </Row>
      <Row
        description="Where designs are built and previewed."
        htmlFor={`${id}-apps`}
        layout="field"
        message={first ? message("application") : undefined}
        title="Applications"
      >
        <PathList
          addLabel="Add an application"
          id={`${id}-apps`}
          invalid={invalid("application")}
          onChange={(apps) => put({ apps }, "application")}
          onLeave={onLeave}
          placeholder="apps/web"
          value={source.apps}
        />
      </Row>
      <Row
        description="Folders whose components agents may use."
        htmlFor={`${id}-components`}
        layout="field"
        message={first ? message("components") : undefined}
        setting={first ? "components" : undefined}
        title="Components"
      >
        <PathList
          addLabel="Add a folder"
          id={`${id}-components`}
          invalid={invalid("components")}
          onChange={(components) => put({ components }, "components")}
          onLeave={onLeave}
          placeholder="src/components"
          value={source.components}
        />
      </Row>
    </Group>
  );
};

/** A code source's title: its name, marked when it is the person's alone. */
const codeTitle = (source: CodeSource, name: string) =>
  isYours(source) ? (
    <span className="inline-flex items-center gap-2">
      {name}
      <Badge>Only you</Badge>
    </span>
  ) : (
    name
  );

/** Where a code source on this computer is kept, and for a clone, where the person has it. */
const codeDescription = (source: CodeSource, repoPath: string) =>
  source.remote !== undefined && source.folder !== undefined ? (
    <>
      <p className="break-all">{storageLine(source, repoPath)}</p>
      <p className="break-all">
        Clone · {inFolder(source.folder, source.path)}
      </p>
    </>
  ) : (
    storageLine(source, repoPath)
  );

/** A shared code source not on this computer: what it holds, where it is kept, Clone and Locate…. */
const AbsentCode = ({
  onPlace,
  remove,
  setting,
  source,
  title,
}: {
  onPlace: (mode: Placing["mode"]) => void;
  remove: React.ReactNode;
  setting: string | undefined;
  source: CodeSource;
  title: React.ReactNode;
}) => {
  const holds = holdsLine(source);
  return (
    <Row
      description={
        <>
          {holds ? <p>{holds}</p> : null}
          <p className="break-all">{storageLine(source, "")}</p>
          <Status tone="warning">Not on this computer</Status>
        </>
      }
      setting={setting}
      title={title}
    >
      <div className="flex items-center gap-2">
        <Button onClick={() => onPlace("clone")} size="sm" variant="outline">
          Clone
        </Button>
        <Button onClick={() => onPlace("locate")} size="sm" variant="ghost">
          Locate…
        </Button>
        {remove}
      </div>
    </Row>
  );
};

/**
 * Clone or Locate… for a code source not on this computer: a new clone in the folder chosen, or
 * the person's clone, checked against the code source's remote. Either is saved as theirs.
 */
const PlaceDialog = ({
  code,
  onPlaced,
  placing,
  setPlacing,
}: {
  code: readonly CodeSource[];
  onPlaced: (index: number, folder: string) => void;
  placing: Placing | null;
  setPlacing: (placing: Placing | null) => void;
}) => {
  const source = placing ? code[placing.index] : undefined;
  const remote = source?.remote ?? "";
  const name = source ? (codeSourceName(source) ?? "") : "";
  const place = async (folder: string) => {
    if (!placing) {
      return [];
    }
    const placed = await api().request(
      placing.mode === "clone" ? "settings.cloneCode" : "settings.locateCode",
      placing.mode === "clone" ? { into: folder, remote } : { folder, remote }
    );
    onPlaced(placing.index, placed);
    return [];
  };
  return placing?.mode === "locate" ? (
    <FolderDialog
      action="Use this clone"
      description={`Your clone of ${remote}. Kept for you alone; everyone else finds theirs.`}
      id="locate-code-folder"
      label="Your clone"
      onOpenChange={(open) => setPlacing(open ? placing : null)}
      onSubmit={place}
      open
      placeholder={`/Users/you/code/${name}`}
      title={`Locate ${name}`}
    />
  ) : (
    <FolderDialog
      action="Clone"
      description={`Git clones ${remote} into a new folder named ${name} there. Kept for you alone.`}
      id="clone-code-folder"
      label="Where to clone it"
      onOpenChange={(open) => setPlacing(open ? placing : null)}
      onSubmit={place}
      open={placing !== null}
      placeholder="/Users/you/code"
      title={`Clone ${name}`}
    />
  );
};

/** A dialog that asks for one folder, typed or chosen, and stays open on why it was refused. */
const FolderDialog = ({
  onOpenChange,
  open,
  ...form
}: FolderFormProps & {
  onOpenChange: (open: boolean) => void;
  open: boolean;
}) => (
  <Dialog onOpenChange={onOpenChange} open={open}>
    <DialogContent className="gap-5 sm:max-w-lg">
      {open ? (
        <FolderForm {...form} onDone={() => onOpenChange(false)} />
      ) : null}
    </DialogContent>
  </Dialog>
);

interface FolderFormProps {
  /** The button that submits it. */
  readonly action: string;
  readonly description: string;
  readonly id: string;
  readonly label: string;
  /** Takes the folder, answering what is wrong with it: nothing when it was taken. */
  readonly onSubmit: (folder: string) => Promise<readonly string[]>;
  readonly placeholder: string;
  readonly title: string;
}

/** Mounted with its dialog, so every open starts empty. */
const FolderForm = ({
  action,
  description,
  id,
  label,
  onDone,
  onSubmit,
  placeholder,
  title,
}: FolderFormProps & { onDone: () => void }) => {
  const [path, setPath] = useState("");
  const [problems, setProblems] = useState<readonly string[]>([]);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    const folder = path.trim().replace(TRAILING_SLASH_RE, "");
    if (!folder) {
      setProblems(["Choose a folder."]);
      return;
    }
    setBusy(true);
    try {
      const refused = await onSubmit(folder);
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
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
      </DialogHeader>
      <FolderField
        id={id}
        label={label}
        onChange={setPath}
        onProblem={(problem) => setProblems([problem])}
        placeholder={placeholder}
        title={title}
        value={path}
      />
      <Problems problems={problems} />
      <DialogFooter>
        <Button onClick={onDone} variant="outline">
          Cancel
        </Button>
        <Button disabled={busy} onClick={submit}>
          {busy ? <Spinner /> : null}
          {action}
        </Button>
      </DialogFooter>
    </>
  );
};

/** A folder's path, typed, or chosen where the shell has a folder picker. */
const FolderField = ({
  children,
  id,
  label,
  onChange,
  onProblem,
  placeholder,
  title,
  value,
}: {
  /** Under the field: what becomes of the folder. */
  children?: React.ReactNode;
  id: string;
  label: string;
  onChange: (path: string) => void;
  onProblem: (problem: string) => void;
  placeholder: string;
  /** The folder picker's title. */
  title: string;
  value: string;
}) => {
  const { pickFolder } = platform();
  const choose = () => {
    pickFolder?.({ defaultPath: value || undefined, title })
      .then((picked) => {
        if (picked) {
          onChange(picked);
        }
      })
      .catch((error: Error) =>
        onProblem(`Couldn’t open the folder picker: ${error.message}`)
      );
  };
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <div className="flex gap-1">
        <Input
          id={id}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          spellCheck={false}
          value={value}
        />
        {pickFolder ? (
          <Button onClick={choose} variant="outline">
            Choose…
          </Button>
        ) : null}
      </div>
      {children}
    </Field>
  );
};

/** Why a dialog's folder was refused. */
const Problems = ({ problems }: { problems: readonly string[] }) =>
  problems.length > 0 ? (
    <Alert role="alert" variant="destructive">
      <AlertDescription>
        {problems.map((p) => (
          <p key={p}>{p}</p>
        ))}
      </AlertDescription>
    </Alert>
  ) : null;

/** The key a reference is known by in the list: its folder, or its server's name. */
const referenceKey = (reference: Reference) =>
  reference.storage === "folder"
    ? `folder:${reference.path}`
    : `mcp:${reference.name}`;

/** Where an MCP server is: the host of its address, or its command. */
const serverWhere = (reference: McpReference) => {
  if (reference.url !== undefined) {
    try {
      return new URL(reference.url).host;
    } catch {
      // Not an address the browser parses: shown as it was written.
      return reference.url;
    }
  }
  return reference.command?.join(" ") ?? "";
};

/** Where this person's keys are kept, read once; none while it is not known. */
const useKeyKeeping = () => {
  const [keeping, setKeeping] = useState<KeyKeeping | null>(null);
  useEffect(() => {
    let current = true;
    api()
      .request("settings.keyKeeping", undefined)
      .then((found) => {
        if (current) {
          setKeeping(found);
        }
      })
      // Said only beside a key: the form works without it.
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, []);
  return keeping;
};

/** What a key's field says of where it goes. */
const KEPT_IN: Record<KeyKeeping, string> = {
  file: "Kept in a file in your Ultrapaint folder, which is not encrypted: this computer has no keychain Ultrapaint can use.",
  keychain: "Kept in this computer’s keychain.",
};

/** A key asked for, of one MCP server. */
interface KeyAsked {
  readonly entry: string;
  readonly index: number;
}

/**
 * The references: each folder or MCP server with what it is for, on or off. One turned off is
 * kept, and chats started from then on are not told it. A server that needs a key of this
 * person's says so, and takes it.
 */
export const ReferencesGroup = ({
  message,
  onAdd,
  onChange,
  onKey,
  references,
}: {
  message: React.ReactNode;
  onAdd: () => void;
  onChange: (references: Reference[]) => void;
  /** Saves a key of a server, answering what is wrong: nothing when it was kept. */
  onKey: (
    index: number,
    entry: string,
    value: string
  ) => Promise<readonly string[]>;
  references: readonly Reference[];
}) => {
  const [asked, setAsked] = useState<KeyAsked | null>(null);
  const keeping = useKeyKeeping();
  const askedReference = asked ? references[asked.index] : undefined;
  return (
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
          description="A folder of screenshots, a brand kit, old mockups, a server of tickets: what agents should look at, and what for."
          setting="references"
          title="No references yet"
        />
      ) : (
        references.map((reference, index) => (
          <ReferenceRow
            first={index === 0}
            key={referenceKey(reference)}
            onAsk={(entry) => setAsked({ entry, index })}
            onEnabled={(enabled) =>
              onChange(
                references.map((r, i) => (i === index ? { ...r, enabled } : r))
              )
            }
            onRemove={() => onChange(references.filter((_, i) => i !== index))}
            reference={reference}
          />
        ))
      )}
      <Dialog
        onOpenChange={(open) => setAsked(open ? asked : null)}
        open={asked !== null && askedReference?.storage === "mcp"}
      >
        <DialogContent className="gap-5 sm:max-w-lg">
          {asked && askedReference?.storage === "mcp" ? (
            <KeyForm
              entry={asked.entry}
              keeping={keeping}
              onDone={() => setAsked(null)}
              onSubmit={(value) => onKey(asked.index, asked.entry, value)}
              server={askedReference}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </Group>
  );
};

/** What a reference's row says: its name, where it is, and the key it still needs. */
const referenceFacts = (reference: Reference) => {
  if (reference.storage === "folder") {
    return {
      hints: [],
      missing: undefined,
      name: folderName(reference.path),
      where: `Folder · ${reference.path}`,
    };
  }
  const secrets = reference.secrets ?? [];
  return {
    hints: secrets.flatMap((entry) =>
      entry.hint ? [`${entry.name} ends in ${entry.hint}`] : []
    ),
    missing: secrets.find((entry) => entry.set === false),
    name: reference.name,
    where: `MCP server · ${serverWhere(reference)}${reference.shared ? " · shared with the project" : ""}`,
  };
};

const ReferenceRow = ({
  first,
  onAsk,
  onEnabled,
  onRemove,
  reference,
}: {
  first: boolean;
  onAsk: (entry: string) => void;
  onEnabled: (enabled: boolean) => void;
  onRemove: () => void;
  reference: Reference;
}) => {
  const { hints, missing, name, where } = referenceFacts(reference);
  return (
    <Row
      description={
        <>
          {reference.purpose ? <p>{reference.purpose}</p> : null}
          <p className="break-all">{where}</p>
          {hints.length > 0 ? <p>{hints.join(" · ")}</p> : null}
        </>
      }
      message={
        missing ? (
          <RowMessage kind="notice">
            <div className="flex flex-wrap items-center gap-2">
              <span>
                {missing.problem
                  ? `${missing.problem}.`
                  : `Needs your ${missing.name}.`}
              </span>
              <Button
                onClick={() => onAsk(missing.name)}
                size="sm"
                variant="outline"
              >
                Add your key
              </Button>
            </div>
          </RowMessage>
        ) : undefined
      }
      setting={first ? "references" : undefined}
      title={name}
    >
      <div className="flex items-center gap-2">
        <Switch
          aria-label={`Tell chats about ${name}`}
          checked={reference.enabled}
          onCheckedChange={onEnabled}
        />
        <IconButton
          label={`Remove ${name}`}
          onClick={onRemove}
          size="icon-sm"
          tooltip="Remove"
        >
          <X />
        </IconButton>
      </div>
    </Row>
  );
};

/** One key of an MCP server, typed; mounted with its dialog, so every open starts empty. */
const KeyForm = ({
  entry,
  keeping,
  onDone,
  onSubmit,
  server,
}: {
  entry: string;
  keeping: KeyKeeping | null;
  onDone: () => void;
  onSubmit: (value: string) => Promise<readonly string[]>;
  server: McpReference;
}) => {
  const [value, setValue] = useState("");
  const [problems, setProblems] = useState<readonly string[]>([]);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (!value.trim()) {
      setProblems([`Paste your ${entry}.`]);
      return;
    }
    setBusy(true);
    try {
      const refused = await onSubmit(
        sentKey(
          server.url === undefined ? "command" : "address",
          entry,
          value.trim()
        )
      );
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
        <DialogTitle>Your key for {server.name}</DialogTitle>
        <DialogDescription>
          {server.shared
            ? "Everyone in this project adds their own. Yours stays on this computer."
            : "It stays on this computer."}
        </DialogDescription>
      </DialogHeader>
      <Field>
        <FieldLabel htmlFor="mcp-key">{entry}</FieldLabel>
        <Input
          autoComplete="off"
          id="mcp-key"
          onChange={(e) => setValue(e.target.value)}
          spellCheck={false}
          type="password"
          value={value}
        />
        {keeping ? (
          <FieldDescription className="font-body-small">
            {KEPT_IN[keeping]}
          </FieldDescription>
        ) : null}
      </Field>
      <Problems problems={problems} />
      <DialogFooter>
        <Button onClick={onDone} variant="outline">
          Cancel
        </Button>
        <Button disabled={busy} onClick={submit}>
          {busy ? <Spinner /> : null}
          Keep it
        </Button>
      </DialogFooter>
    </>
  );
};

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
    label: "MCP server",
    value: "mcp",
  },
];

type ServerKind = "address" | "command";

const SERVER_KINDS: readonly Choice<ServerKind>[] = [
  {
    description: "A server on the web, such as https://mcp.tickets.example.",
    label: "Address",
    value: "address",
  },
  {
    description:
      "A program each chat’s agent starts, such as npx -y tickets-mcp.",
    label: "Command",
    value: "command",
  },
];

type Audience = "everyone" | "me";

const AUDIENCES: readonly Choice<Audience>[] = [
  { description: "Kept in your folder.", label: "Only me", value: "me" },
  {
    description:
      "The server is saved in the project. Each person adds their own key.",
    label: "Everyone in this project",
    value: "everyone",
  },
];

/** Spaces: between a command's words, and after a key's scheme (`Bearer …`). */
const SPACE_RE = /\s+/;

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
  onAdd: (reference: Reference) => Promise<readonly string[]>;
  onOpenChange: (open: boolean) => void;
  open: boolean;
}) => (
  <Dialog onOpenChange={onOpenChange} open={open}>
    <DialogContent className="max-h-[90vh] gap-5 overflow-y-auto sm:max-w-lg">
      {open ? (
        <AddSourceForm onAdd={onAdd} onDone={() => onOpenChange(false)} />
      ) : null}
    </DialogContent>
  </Dialog>
);

/** The MCP server the form describes, or what is missing from it. */
const serverOf = (form: {
  audience: Audience;
  key: string;
  keyName: string;
  kind: ServerKind;
  name: string;
  place: string;
  purpose: string;
}): McpReference | string => {
  const name = form.name.trim();
  const place = form.place.trim();
  if (!name) {
    return "Name the server.";
  }
  if (!MCP_NAME_RE.test(name)) {
    return "A server’s name is letters, digits, “.”, “_” or “-”, with no spaces.";
  }
  if (!place) {
    return form.kind === "address"
      ? "Give the server’s address."
      : "Give the command that starts the server.";
  }
  const keyName = form.keyName.trim();
  const key = form.key.trim();
  if (key && !keyName) {
    return form.kind === "address"
      ? "Name the header the key is sent in."
      : "Name the variable the key is given in.";
  }
  const [program, ...args] = place.split(SPACE_RE);
  const server: McpReference = {
    enabled: true,
    name,
    purpose: form.purpose.trim(),
    shared: form.audience === "everyone",
    storage: "mcp",
    ...(form.kind === "address"
      ? { url: place }
      : { command: [program ?? place, ...args] }),
    ...(keyName
      ? {
          secrets: [
            {
              name: keyName,
              value: key ? sentKey(form.kind, keyName, key) : "",
            },
          ],
        }
      : {}),
  };
  return server;
};

/** A key as it is sent: a bare token in `Authorization` goes as a bearer token. */
const sentKey = (kind: ServerKind, keyName: string, key: string) =>
  kind === "address" &&
  keyName.toLowerCase() === "authorization" &&
  !SPACE_RE.test(key)
    ? `Bearer ${key}`
    : key;

/** Mounted with the dialog, so every open starts empty. */
const AddSourceForm = ({
  onAdd,
  onDone,
}: {
  onAdd: (reference: Reference) => Promise<readonly string[]>;
  onDone: () => void;
}) => {
  const [storage, setStorage] = useState<StorageProvider>("folder");
  const [path, setPath] = useState("");
  const [purpose, setPurpose] = useState("");
  const [name, setName] = useState("");
  const [kind, setKind] = useState<ServerKind>("address");
  const [place, setPlace] = useState("");
  const [keyName, setKeyName] = useState("Authorization");
  const [key, setKey] = useState("");
  const [audience, setAudience] = useState<Audience>("me");
  const [problems, setProblems] = useState<readonly string[]>([]);
  const [busy, setBusy] = useState(false);
  const keeping = useKeyKeeping();
  const chooseKind = (next: ServerKind) => {
    setKind(next);
    // The header most servers at an address read; a command names its own variable.
    if (next === "command" && keyName === "Authorization") {
      setKeyName("");
    }
    if (next === "address" && keyName === "") {
      setKeyName("Authorization");
    }
  };
  const referenceOf = (): Reference | string => {
    if (storage === "mcp") {
      return serverOf({ audience, key, keyName, kind, name, place, purpose });
    }
    const folder = path.trim().replace(TRAILING_SLASH_RE, "");
    if (!folder) {
      return "Choose the folder agents should read.";
    }
    return {
      enabled: true,
      path: folder,
      purpose: purpose.trim(),
      storage: "folder",
    };
  };
  const add = async () => {
    const reference = referenceOf();
    if (typeof reference === "string") {
      setProblems([reference]);
      return;
    }
    setBusy(true);
    try {
      const refused = await onAdd(reference);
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
      {storage === "mcp" ? (
        <>
          <Field>
            <FieldLabel htmlFor="add-source-name">Name</FieldLabel>
            <Input
              id="add-source-name"
              onChange={(e) => setName(e.target.value)}
              placeholder="tickets"
              spellCheck={false}
              value={name}
            />
            <FieldDescription className="font-body-small">
              Agents see its tools under this name.
            </FieldDescription>
          </Field>
          <Field>
            <FieldLabel>Server</FieldLabel>
            <div className="rounded-lg border">
              <OptionList
                aria-label="Server"
                onChange={chooseKind}
                options={SERVER_KINDS}
                value={kind}
              />
            </div>
            <Input
              aria-label={kind === "address" ? "Address" : "Command"}
              onChange={(e) => setPlace(e.target.value)}
              placeholder={
                kind === "address"
                  ? "https://mcp.tickets.example/v1"
                  : "npx -y tickets-mcp"
              }
              spellCheck={false}
              value={place}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="add-source-key">Key</FieldLabel>
            <div className="flex gap-1">
              <Input
                aria-label={kind === "address" ? "Header" : "Variable"}
                className="w-2/5"
                onChange={(e) => setKeyName(e.target.value)}
                placeholder={
                  kind === "address" ? "Authorization" : "TICKETS_TOKEN"
                }
                spellCheck={false}
                value={keyName}
              />
              <Input
                autoComplete="off"
                id="add-source-key"
                onChange={(e) => setKey(e.target.value)}
                placeholder="Optional"
                spellCheck={false}
                type="password"
                value={key}
              />
            </div>
            <FieldDescription className="font-body-small">
              {kind === "address"
                ? "Sent in that header; a bare token goes as Bearer <token>."
                : "Given to the command in that variable."}{" "}
              {keeping ? KEPT_IN[keeping] : null}
            </FieldDescription>
          </Field>
        </>
      ) : (
        <FolderField
          id="add-source-folder"
          label="Folder"
          onChange={setPath}
          onProblem={(problem) => setProblems([problem])}
          placeholder="/Users/you/Design/moodboards"
          title="A folder of references"
          value={path}
        >
          <FieldDescription className="font-body-small">
            Agents may read it and never change it.
          </FieldDescription>
        </FolderField>
      )}
      <Field>
        <FieldLabel htmlFor="add-source-purpose">
          {storage === "mcp" ? "When agents use it" : "What it’s for"}
        </FieldLabel>
        <Textarea
          id="add-source-purpose"
          onChange={(e) => setPurpose(e.target.value)}
          placeholder={
            storage === "mcp"
              ? "Read the ticket a screen comes from before designing it."
              : "Screens we like for the new onboarding: take the calm, not the colours."
          }
          rows={3}
          value={purpose}
        />
        <FieldDescription className="font-body-small">
          {storage === "mcp"
            ? "Told to every chat, with the server’s tools."
            : "Told to each chat with the folder."}
        </FieldDescription>
      </Field>
      {storage === "mcp" ? (
        <Field>
          <FieldLabel>Who uses it</FieldLabel>
          <div className="rounded-lg border">
            <OptionList
              aria-label="Who uses it"
              onChange={setAudience}
              options={AUDIENCES}
              value={audience}
            />
          </div>
        </Field>
      ) : null}
      <Problems problems={problems} />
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

/** The settings with `reference` added, or put in place of the one known by the same key. */
export const withReference = (
  settings: Settings,
  reference: Reference
): Settings => ({
  ...settings,
  references: [
    ...settings.references.filter(
      (r) => referenceKey(r) !== referenceKey(reference)
    ),
    reference,
  ],
});

/** The references with a key given to one server's entry, to be kept in the person's store. */
export const withKey = (
  references: readonly Reference[],
  index: number,
  entry: string,
  value: string
): Reference[] =>
  references.map((reference, i) =>
    i === index && reference.storage === "mcp"
      ? {
          ...reference,
          secrets: (reference.secrets ?? []).map((e) =>
            e.name === entry ? { name: e.name, value } : e
          ),
        }
      : reference
  );

/** A reference as the editor may hold it after a save: each key's state, never a key typed. */
export const withoutKeys = (reference: Reference): Reference =>
  reference.storage === "mcp"
    ? {
        ...reference,
        secrets: reference.secrets?.map(({ value: _, ...entry }) => entry),
      }
    : reference;
