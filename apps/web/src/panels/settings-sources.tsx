/**
 * Settings › Sources' groups (ADR 0028): the project file and who gets it, the project's code
 * with its applications and component folders, and the references agents read, each added by
 * Add source: its storage first, then its place, then what it is for.
 */

import type { Settings } from "@ultrapaint/contracts/settings";
import {
  type CodeSource,
  type CopyState,
  codeSourceName,
  GITHUB_REPOSITORY_RE,
  type GitReference,
  inRepository,
  isCopy,
  isKeyed,
  isYours,
  type KeyedReference,
  type KeyKeeping,
  MCP_NAME_RE,
  type McpReference,
  type ProjectFile,
  type ProjectFileState,
  type Reference,
  S3_KEYS,
  type S3Reference,
  type SecretEntry,
} from "@ultrapaint/contracts/sources";
import { folderName } from "@ultrapaint/shared/project-name";
import {
  Check,
  Copy,
  FolderOpen,
  FolderPlus,
  RefreshCw,
  X,
} from "lucide-react";
import type * as React from "react";
import { useEffect, useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, ButtonSpinner } from "@/components/ui/button";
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
import { relativeTime } from "../canvas/comments.tsx";
import { IconButton } from "../components/icon-button.tsx";
import { fileManager } from "../components/project-menu.tsx";
import { Segmented } from "../components/segmented.tsx";
import { platform } from "../platform.ts";
import { api } from "../state/connection.ts";
import { reportError, useProject } from "../state/project.ts";
import { useUnsent } from "../state/unsent-forms.ts";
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
  useUnsent(path !== "");
  const [problems, setProblems] = useState<readonly string[]>([]);
  const submit = async () => {
    const folder = path.trim().replace(TRAILING_SLASH_RE, "");
    if (!folder) {
      setProblems(["Choose a folder."]);
      return;
    }
    try {
      const refused = await onSubmit(folder);
      setProblems(refused);
      if (refused.length === 0) {
        onDone();
      }
    } catch (error) {
      setProblems([(error as Error).message]);
    }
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
        <Button onClick={submit} pendingAnnouncement="Working">
          <ButtonSpinner />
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

/** The key a reference is known by in the list: its folder, or its name. */
const referenceKey = (reference: Reference) =>
  reference.storage === "folder"
    ? `folder:${reference.path}`
    : `${reference.storage}:${reference.name}`;

/** Where a git reference is: `GitHub · acme/brand`, or the remote git clones. */
const gitWhere = (remote: string) => {
  const github: RegExpExecArray | null = GITHUB_RE.exec(remote);
  if (github) {
    return `GitHub · ${github[1]}`;
  }
  return GITHUB_REPOSITORY_RE.test(remote)
    ? `GitHub · ${remote}`
    : `Git · ${remote}`;
};

/** What a copy's row says of it: when it was copied, or that it is being, or never was. */
const copyLine = (copy: CopyState | undefined, refreshing: boolean) => {
  if (refreshing) {
    return "Copying…";
  }
  return copy?.at
    ? `Copied ${relativeTime(Date.parse(copy.at))}`
    : "Not copied yet";
};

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
  onRefresh,
  references,
  refreshing,
}: {
  message: React.ReactNode;
  onAdd: () => void;
  onChange: (references: Reference[]) => void;
  /** Saves a key of a server or a bucket, answering what is wrong: nothing when it was kept. */
  onKey: (
    index: number,
    entry: string,
    value: string
  ) => Promise<readonly string[]>;
  /** Makes the copy of a repository or a bucket again. */
  onRefresh: (name: string) => void;
  references: readonly Reference[];
  /** The names of the copies being made now. */
  refreshing: ReadonlySet<string>;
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
            onRefresh={() =>
              reference.storage === "folder"
                ? undefined
                : onRefresh(reference.name)
            }
            onRemove={() => onChange(references.filter((_, i) => i !== index))}
            reference={reference}
            refreshing={
              reference.storage !== "folder" && refreshing.has(reference.name)
            }
          />
        ))
      )}
      <Dialog
        onOpenChange={(open) => setAsked(open ? asked : null)}
        open={
          asked !== null &&
          askedReference !== undefined &&
          isKeyed(askedReference)
        }
      >
        <DialogContent className="gap-5 sm:max-w-lg">
          {asked && askedReference && isKeyed(askedReference) ? (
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
  const shared = reference.shared ? " · shared with the project" : "";
  if (reference.storage === "git") {
    return {
      hints: [],
      missing: undefined,
      name: reference.name,
      where: `${gitWhere(reference.remote)}${reference.path ? `/${reference.path}` : ""}${reference.ref ? ` · ${reference.ref}` : ""}${shared}`,
    };
  }
  const secrets = reference.secrets ?? [];
  return {
    hints: secrets.flatMap((entry) =>
      entry.hint ? [`${entry.name} ends in ${entry.hint}`] : []
    ),
    missing: secrets.find((entry) => entry.set === false),
    name: reference.name,
    where:
      reference.storage === "s3"
        ? `S3 · ${reference.bucket}${reference.prefix ? `/${reference.prefix.replace(TRAILING_SLASH_RE, "")}` : ""}${reference.profile ? ` · profile ${reference.profile}` : ""}${shared}`
        : `MCP server · ${serverWhere(reference)}${shared}`,
  };
};

/** What a reference's row says is wrong: a key it needs, or why its copy is old. */
const ReferenceMessage = ({
  copy,
  failed,
  missing,
  onAsk,
}: {
  copy: CopyState | undefined;
  failed: string | undefined;
  missing: ReturnType<typeof referenceFacts>["missing"];
  onAsk: (entry: string) => void;
}) => {
  if (missing) {
    return (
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
    );
  }
  if (!failed) {
    return null;
  }
  return (
    <RowMessage kind="notice">
      {copy?.at
        ? `${failed}. Chats read the copy from ${relativeTime(Date.parse(copy.at))}.`
        : `${failed}.`}
    </RowMessage>
  );
};

const ReferenceRow = ({
  first,
  onAsk,
  onEnabled,
  onRefresh,
  onRemove,
  reference,
  refreshing,
}: {
  first: boolean;
  onAsk: (entry: string) => void;
  onEnabled: (enabled: boolean) => void;
  onRefresh: () => void;
  onRemove: () => void;
  reference: Reference;
  refreshing: boolean;
}) => {
  const { hints, missing, name, where } = referenceFacts(reference);
  const copy = isCopy(reference) ? reference.copy : undefined;
  const failed = refreshing ? undefined : copy?.problem;
  return (
    <Row
      description={
        <>
          {reference.purpose ? <p>{reference.purpose}</p> : null}
          <p className="break-all">{where}</p>
          {hints.length > 0 ? <p>{hints.join(" · ")}</p> : null}
          {isCopy(reference) ? <p>{copyLine(copy, refreshing)}</p> : null}
        </>
      }
      message={
        <ReferenceMessage
          copy={copy}
          failed={failed}
          missing={missing}
          onAsk={onAsk}
        />
      }
      setting={first ? "references" : undefined}
      title={name}
    >
      <div className="flex items-center gap-2">
        {isCopy(reference) ? (
          <IconButton
            disabled={refreshing}
            label={`Refresh ${name}`}
            onClick={onRefresh}
            size="icon-sm"
            tooltip="Refresh"
          >
            {refreshing ? <Spinner /> : <RefreshCw />}
          </IconButton>
        ) : null}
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
  server: KeyedReference;
}) => {
  const [value, setValue] = useState("");
  useUnsent(value.trim() !== "");
  const [problems, setProblems] = useState<readonly string[]>([]);
  const submit = async () => {
    if (!value.trim()) {
      setProblems([`Paste your ${entry}.`]);
      return;
    }
    try {
      const refused = await onSubmit(
        server.storage === "mcp"
          ? sentKey(
              server.url === undefined ? "command" : "address",
              entry,
              value.trim()
            )
          : value.trim()
      );
      setProblems(refused);
      if (refused.length === 0) {
        onDone();
      }
    } catch (error) {
      setProblems([(error as Error).message]);
    }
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
          data-agent-secret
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
        <Button onClick={submit} pendingAnnouncement="Saving">
          <ButtonSpinner />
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
    description: "A bucket, or a folder in one.",
    label: "S3-compatible",
    value: "s3",
  },
  {
    description: "A repository, or a folder in it.",
    label: "GitHub",
    value: "github",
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

/** What sharing a reference keeps in the project, and what stays each person's. */
const SHARED_AS: Record<Exclude<StorageProvider, "folder">, string> = {
  github:
    "The repository is saved in the project. Each person reads it with their own sign-in.",
  mcp: "The server is saved in the project. Each person adds their own key.",
  s3: "The bucket is saved in the project. Each person adds their own keys.",
};

const audiencesOf = (
  storage: Exclude<StorageProvider, "folder">
): readonly Choice<Audience>[] => [
  { description: "Kept in your folder.", label: "Only me", value: "me" },
  {
    description: SHARED_AS[storage],
    label: "Everyone in this project",
    value: "everyone",
  },
];

/** How a bucket's keys are had: a profile of the person's, typed and kept, or variables. */
type S3Credentials = "env" | "key" | "profile";

/** The person's AWS profile first: the keys they already have, which nobody types. */
const S3_CREDENTIALS: { label: string; value: S3Credentials }[] = [
  { label: "AWS profile", value: "profile" },
  { label: "Access key", value: "key" },
  { label: "Environment", value: "env" },
];

/** The profile the AWS tools read when none is named. */
const DEFAULT_PROFILE = "default";

/** Slashes around a folder's path, which it is named without. */
const EDGE_SLASHES_RE = /^[/\\]+|[/\\]+$/g;

/** The repository the GitHub form describes, or what is missing from it. */
const repositoryOf = (form: {
  audience: Audience;
  folder: string;
  name: string;
  purpose: string;
  ref: string;
  remote: string;
}): GitReference | string => {
  const name = form.name.trim();
  const remote = form.remote.trim();
  if (!remote) {
    return "Give the repository: owner/name, or its address.";
  }
  if (!name) {
    return "Name the reference.";
  }
  const folder = form.folder.trim().replace(EDGE_SLASHES_RE, "");
  const ref = form.ref.trim();
  return {
    enabled: true,
    name,
    purpose: form.purpose.trim(),
    remote,
    shared: form.audience === "everyone",
    storage: "git",
    ...(folder && { path: folder }),
    ...(ref && { ref }),
  };
};

/** A bucket's key entries: variables of the editor's environment, typed keys, or none. */
const bucketSecrets = (
  credentials: S3Credentials,
  keyId: string,
  secret: string
): SecretEntry[] | undefined => {
  if (credentials === "env") {
    return S3_KEYS.map((key) => ({
      name: key,
      secret: { from: "env", name: key },
    }));
  }
  const [idName, secretName] = S3_KEYS;
  return credentials === "key" && keyId
    ? [
        { name: idName, value: keyId },
        { name: secretName, value: secret },
      ]
    : undefined;
};

/** The bucket the S3 form describes, or what is missing from it. */
const bucketOf = (form: {
  audience: Audience;
  bucket: string;
  credentials: S3Credentials;
  endpoint: string;
  folder: string;
  keyId: string;
  name: string;
  profile: string;
  purpose: string;
  secret: string;
}): S3Reference | string => {
  const name = form.name.trim();
  const bucket = form.bucket.trim();
  if (!bucket) {
    return "Give the bucket’s name.";
  }
  if (!name) {
    return "Name the reference.";
  }
  const shared = form.audience === "everyone";
  // A shared bucket takes each person's own keys: a profile or variables are one person's.
  const credentials = shared ? "key" : form.credentials;
  const keyId = form.keyId.trim();
  const secret = form.secret.trim();
  const profile = form.profile.trim() || DEFAULT_PROFILE;
  if (credentials === "key" && Boolean(keyId) !== Boolean(secret)) {
    return "Give the access key and its secret, or neither for a public bucket.";
  }
  const secrets = bucketSecrets(credentials, keyId, secret);
  const endpoint = form.endpoint.trim().replace(TRAILING_SLASH_RE, "");
  const folder = form.folder.trim().replace(EDGE_SLASHES_RE, "");
  return {
    bucket,
    enabled: true,
    name,
    purpose: form.purpose.trim(),
    shared,
    storage: "s3",
    ...(endpoint && { endpoint }),
    ...(folder && { prefix: `${folder}/` }),
    ...(credentials === "profile" && { profile }),
    ...(secrets && { secrets }),
  };
};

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

/** What a repository or a bucket is called in its row and in chats. */
const NameField = ({
  onChange,
  placeholder,
  value,
}: {
  onChange: (value: string) => void;
  placeholder: string;
  value: string;
}) => (
  <Field>
    <FieldLabel htmlFor="add-source-name">Name</FieldLabel>
    <Input
      id="add-source-name"
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      value={value}
    />
  </Field>
);

/** What Add source has been given, whichever storage it is for. */
interface SourceForm {
  audience: Audience;
  bucket: string;
  credentials: S3Credentials;
  endpoint: string;
  folder: string;
  key: string;
  keyId: string;
  keyName: string;
  kind: ServerKind;
  name: string;
  path: string;
  place: string;
  profile: string;
  purpose: string;
  ref: string;
  remote: string;
  secret: string;
}

const EMPTY_FORM: SourceForm = {
  audience: "me",
  bucket: "",
  credentials: "profile",
  endpoint: "",
  folder: "",
  key: "",
  keyId: "",
  keyName: "Authorization",
  kind: "address",
  name: "",
  path: "",
  place: "",
  profile: "",
  purpose: "",
  ref: "",
  remote: "",
  secret: "",
};

/** A setter for one field of the form. */
type SetField = <K extends keyof SourceForm>(
  field: K
) => (value: SourceForm[K]) => void;

interface FieldsProps {
  form: SourceForm;
  keeping: KeyKeeping | null;
  set: SetField;
}

/** How the purpose field asks what a reference is for, by its storage. */
const PURPOSE_OF: Record<
  StorageProvider,
  { description: string; label: string; placeholder: string }
> = {
  folder: {
    description: "Told to each chat with the folder.",
    label: "What it’s for",
    placeholder:
      "Screens we like for the new onboarding: take the calm, not the colours.",
  },
  github: {
    description:
      "Told to each chat with its copy, which agents read and never change.",
    label: "What it’s for",
    placeholder: "Our logos and brand guidelines: use them as they are.",
  },
  mcp: {
    description: "Told to every chat, with the server’s tools.",
    label: "When agents use it",
    placeholder: "Read the ticket a screen comes from before designing it.",
  },
  s3: {
    description:
      "Told to each chat with its copy, which agents read and never change.",
    label: "What it’s for",
    placeholder: "Product photos for the shop’s pages.",
  },
};

/** The fields of an MCP server: its name, where it is, and the person's key. */
const ServerFields = ({ form, keeping, set }: FieldsProps) => {
  const address = form.kind === "address";
  const chooseKind = (next: ServerKind) => {
    set("kind")(next);
    // The header most servers at an address read; a command names its own variable.
    if (next === "command" && form.keyName === "Authorization") {
      set("keyName")("");
    }
    if (next === "address" && form.keyName === "") {
      set("keyName")("Authorization");
    }
  };
  return (
    <>
      <Field>
        <FieldLabel htmlFor="add-source-name">Name</FieldLabel>
        <Input
          id="add-source-name"
          onChange={(e) => set("name")(e.target.value)}
          placeholder="tickets"
          spellCheck={false}
          value={form.name}
        />
        <FieldDescription className="font-body-small">
          Agents see its tools under this name.
        </FieldDescription>
      </Field>
      <Field>
        <FieldLabel htmlFor="add-source-kind">Server</FieldLabel>
        <div className="rounded-lg border">
          <OptionList
            aria-label="Server"
            id="add-source-kind"
            onChange={chooseKind}
            options={SERVER_KINDS}
            value={form.kind}
          />
        </div>
        <Input
          aria-label={address ? "Address" : "Command"}
          id="add-source-place"
          onChange={(e) => set("place")(e.target.value)}
          placeholder={
            address ? "https://mcp.tickets.example/v1" : "npx -y tickets-mcp"
          }
          spellCheck={false}
          value={form.place}
        />
      </Field>
      <Field>
        <FieldLabel htmlFor="add-source-key">Key</FieldLabel>
        <div className="flex gap-1">
          <Input
            aria-label={address ? "Header" : "Variable"}
            className="w-2/5"
            id="add-source-key-name"
            onChange={(e) => set("keyName")(e.target.value)}
            placeholder={address ? "Authorization" : "TICKETS_TOKEN"}
            spellCheck={false}
            value={form.keyName}
          />
          <Input
            autoComplete="off"
            data-agent-secret
            id="add-source-key"
            onChange={(e) => set("key")(e.target.value)}
            placeholder="Optional"
            spellCheck={false}
            type="password"
            value={form.key}
          />
        </div>
        <FieldDescription className="font-body-small">
          {address
            ? "Sent in that header; a bare token goes as Bearer <token>."
            : "Given to the command in that variable."}{" "}
          {keeping ? KEPT_IN[keeping] : null}
        </FieldDescription>
      </Field>
    </>
  );
};

/** The fields of a GitHub repository: which one, a folder and a branch of it, and its name. */
const RepositoryFields = ({ form, set }: FieldsProps) => (
  <>
    <Field>
      <FieldLabel htmlFor="add-source-repository">Repository</FieldLabel>
      <Input
        id="add-source-repository"
        onChange={(e) => set("remote")(e.target.value)}
        placeholder="acme/brand-kit"
        spellCheck={false}
        value={form.remote}
      />
      <FieldDescription className="font-body-small">
        Its owner and name on GitHub, or any address git clones. A private one
        is read with your GitHub CLI sign-in.
      </FieldDescription>
    </Field>
    <div className="grid grid-cols-2 gap-3">
      <Field>
        <FieldLabel htmlFor="add-source-path">Folder in it</FieldLabel>
        <Input
          id="add-source-path"
          onChange={(e) => set("folder")(e.target.value)}
          placeholder="All of it"
          spellCheck={false}
          value={form.folder}
        />
      </Field>
      <Field>
        <FieldLabel htmlFor="add-source-ref">Branch or tag</FieldLabel>
        <Input
          id="add-source-ref"
          onChange={(e) => set("ref")(e.target.value)}
          placeholder="Its default"
          spellCheck={false}
          value={form.ref}
        />
      </Field>
    </div>
    <NameField
      onChange={set("name")}
      placeholder="Brand kit"
      value={form.name}
    />
  </>
);

/** How a bucket's keys are had, past the access key: a profile, or variables. */
const OtherCredentials = ({ form, set }: FieldsProps) =>
  form.credentials === "profile" ? (
    <>
      <Input
        aria-label="AWS profile"
        id="add-source-profile"
        onChange={(e) => set("profile")(e.target.value)}
        placeholder={DEFAULT_PROFILE}
        spellCheck={false}
        value={form.profile}
      />
      <FieldDescription className="font-body-small">
        Read from your AWS configuration on this computer.
      </FieldDescription>
    </>
  ) : (
    <FieldDescription className="font-body-small">
      Read from AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY where Ultrapaint was
      started.
    </FieldDescription>
  );

/** The fields of a bucket: where it is, a folder of it, its keys, and its name. */
const BucketFields = (props: FieldsProps) => {
  const { form, keeping, set } = props;
  const shared = form.audience === "everyone";
  return (
    <>
      <Field>
        <FieldLabel htmlFor="add-source-endpoint">Endpoint</FieldLabel>
        <Input
          id="add-source-endpoint"
          onChange={(e) => set("endpoint")(e.target.value)}
          placeholder="https://storage.example.com"
          spellCheck={false}
          value={form.endpoint}
        />
        <FieldDescription className="font-body-small">
          Leave it empty for Amazon S3.
        </FieldDescription>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field>
          <FieldLabel htmlFor="add-source-bucket">Bucket</FieldLabel>
          <Input
            id="add-source-bucket"
            onChange={(e) => set("bucket")(e.target.value)}
            placeholder="brand-assets"
            spellCheck={false}
            value={form.bucket}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="add-source-prefix">Folder in it</FieldLabel>
          <Input
            id="add-source-prefix"
            onChange={(e) => set("folder")(e.target.value)}
            placeholder="All of it"
            spellCheck={false}
            value={form.folder}
          />
        </Field>
      </div>
      <Field>
        <FieldLabel
          htmlFor={shared ? "add-source-access-key" : "add-source-credentials"}
        >
          Credentials
        </FieldLabel>
        {shared ? null : (
          <Segmented
            aria-label="Credentials"
            id="add-source-credentials"
            onChange={set("credentials")}
            options={S3_CREDENTIALS}
            value={form.credentials}
          />
        )}
        {shared || form.credentials === "key" ? (
          <>
            <Input
              aria-label="Access key"
              autoComplete="off"
              data-agent-secret
              id="add-source-access-key"
              onChange={(e) => set("keyId")(e.target.value)}
              placeholder="Access key"
              spellCheck={false}
              value={form.keyId}
            />
            <Input
              aria-label="Secret"
              autoComplete="off"
              data-agent-secret
              id="add-source-secret"
              onChange={(e) => set("secret")(e.target.value)}
              placeholder="Secret"
              spellCheck={false}
              type="password"
              value={form.secret}
            />
            <FieldDescription className="font-body-small">
              {shared
                ? "Kept on this computer only. Everyone else in the project adds their own."
                : "Leave both empty for a public bucket."}{" "}
              {keeping ? KEPT_IN[keeping] : null}
            </FieldDescription>
          </>
        ) : (
          <OtherCredentials {...props} />
        )}
      </Field>
      <NameField
        onChange={set("name")}
        placeholder="Brand kit"
        value={form.name}
      />
    </>
  );
};

/** The reference the form describes for `storage`, or what is missing from it. */
const referenceOf = (
  storage: StorageProvider,
  form: SourceForm
): Reference | string => {
  switch (storage) {
    case "mcp":
      return serverOf(form);
    case "github":
      return repositoryOf(form);
    case "s3":
      return bucketOf(form);
    case "folder": {
      const chosen = form.path.trim().replace(TRAILING_SLASH_RE, "");
      if (!chosen) {
        return "Choose the folder agents should read.";
      }
      return {
        enabled: true,
        path: chosen,
        purpose: form.purpose.trim(),
        storage: "folder",
      };
    }
    default:
      return storage satisfies never;
  }
};

/** Mounted with the dialog, so every open starts empty. */
const AddSourceForm = ({
  onAdd,
  onDone,
}: {
  onAdd: (reference: Reference) => Promise<readonly string[]>;
  onDone: () => void;
}) => {
  const [storage, setStorage] = useState<StorageProvider>("folder");
  const [form, setForm] = useState<SourceForm>(EMPTY_FORM);
  useUnsent(form !== EMPTY_FORM);
  const [problems, setProblems] = useState<readonly string[]>([]);
  const keeping = useKeyKeeping();
  const set: SetField = (field) => (value) =>
    setForm((now) => ({ ...now, [field]: value }));
  const purpose = PURPOSE_OF[storage];
  const add = async () => {
    const reference = referenceOf(storage, form);
    if (typeof reference === "string") {
      setProblems([reference]);
      return;
    }
    try {
      const refused = await onAdd(reference);
      setProblems(refused);
      if (refused.length === 0) {
        onDone();
      }
    } catch (error) {
      setProblems([(error as Error).message]);
    }
  };
  const fields = { form, keeping, set };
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
      {storage === "mcp" ? <ServerFields {...fields} /> : null}
      {storage === "github" ? <RepositoryFields {...fields} /> : null}
      {storage === "s3" ? <BucketFields {...fields} /> : null}
      {storage === "folder" ? (
        <FolderField
          id="add-source-folder"
          label="Folder"
          onChange={set("path")}
          onProblem={(problem) => setProblems([problem])}
          placeholder="/Users/you/Design/moodboards"
          title="A folder of references"
          value={form.path}
        >
          <FieldDescription className="font-body-small">
            Agents may read it and never change it.
          </FieldDescription>
        </FolderField>
      ) : null}
      <Field>
        <FieldLabel htmlFor="add-source-purpose">{purpose.label}</FieldLabel>
        <Textarea
          id="add-source-purpose"
          onChange={(e) => set("purpose")(e.target.value)}
          placeholder={purpose.placeholder}
          rows={3}
          value={form.purpose}
        />
        <FieldDescription className="font-body-small">
          {purpose.description}
        </FieldDescription>
      </Field>
      {storage === "folder" ? null : (
        <Field>
          <FieldLabel>Who uses it</FieldLabel>
          <div className="rounded-lg border">
            <OptionList
              aria-label="Who uses it"
              onChange={set("audience")}
              options={audiencesOf(storage)}
              value={form.audience}
            />
          </div>
        </Field>
      )}
      <Problems problems={problems} />
      <DialogFooter>
        <Button onClick={onDone} variant="outline">
          Cancel
        </Button>
        <Button onClick={add} pendingAnnouncement="Adding">
          <ButtonSpinner />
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
    i === index && isKeyed(reference)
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
  isKeyed(reference)
    ? {
        ...reference,
        secrets: reference.secrets?.map(({ value: _, ...entry }) => entry),
      }
    : reference;
