/**
 * A folder on another machine (PLAN-desktop D12): a host as `ssh` takes it, with the aliases of
 * the user's SSH configuration suggested, the folder there, and the command that runs the server
 * there when it is not `ultrapaint` on the login shell's PATH. Only a shell that reaches other
 * machines has it (the desktop app); it opens from the start page and from the tabs' + (ADR
 * 0107), and the project opens in a tab of its own.
 *
 * The same dialog edits a project's connection (ADR 0005), filled with what it has now: from its
 * failed splash, its project menu and Recent. Saved, a project open in a tab opens again there
 * from its new place ("Save and open"); one in Recent is only kept ("Save").
 */
import { CircleAlert } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { create } from "zustand";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import {
  type PlatformProject,
  platform,
  type ShellProjects,
} from "../platform.ts";
import { useUnsent } from "../state/unsent-forms.ts";

/** A project whose connection the dialog edits. */
interface Editing {
  /** Told once its place is kept, for the list that shows it to read it again. */
  readonly onSaved?: (() => void) | undefined;
  readonly project: PlatformProject;
  /** Whether it is open or failing in a tab, which saving opens again. */
  readonly reopens: boolean;
}

const useRemoteProject = create<{
  /** The project edited; none while a folder is added. */
  editing: Editing | null;
  shown: boolean;
}>(() => ({ editing: null, shown: false }));

/** Opens the dialog, where the shell reaches other machines. */
export const openRemoteProject = () =>
  useRemoteProject.setState({ editing: null, shown: true });

/** Opens the dialog on a project over SSH, filled with its connection (ADR 0005). */
export const editRemoteProject = (editing: Editing) =>
  useRemoteProject.setState({ editing, shown: true });

/** Closes the dialog, as its Cancel does. */
export const closeRemoteProject = () =>
  useRemoteProject.setState({ shown: false });

/** Whether the dialog is open: the tab strip covers the window while it is. */
export const useRemoteProjectShown = () => useRemoteProject((s) => s.shown);

/** Whether the shell opens folders on other machines. */
export const canAddRemoteProjects = () => platform().projects !== undefined;

const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/** The fields a project over SSH fills the dialog with; empty while a folder is added. */
const fieldsOf = (editing: Editing | null) => {
  const place = editing?.project.place;
  return place && "host" in place
    ? { command: place.command ?? "", host: place.host, path: place.path }
    : { command: "", host: "", path: "" };
};

const Form = ({
  editing,
  projects,
}: {
  editing: Editing | null;
  projects: ShellProjects;
}) => {
  const [host, setHost] = useState(() => fieldsOf(editing).host);
  const [path, setPath] = useState(() => fieldsOf(editing).path);
  const [command, setCommand] = useState(() => fieldsOf(editing).command);
  const [hosts, setHosts] = useState<readonly string[]>([]);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // Opened with a field left empty: the empty ones say so.
  const [tried, setTried] = useState(false);
  const suggestions = useId();
  const before = fieldsOf(editing);
  useUnsent(
    host !== before.host || path !== before.path || command !== before.command
  );

  useEffect(() => {
    projects
      .sshHosts()
      .then(setHosts)
      // No suggestions is no reason not to type a host.
      .catch(() => setHosts([]));
  }, [projects]);

  const add = async () => {
    if (host.trim() === "" || path.trim() === "") {
      setTried(true);
      return;
    }
    setBusy(true);
    setProblem(null);
    const fields = { command: command.trim(), host, path };
    try {
      if (editing) {
        const result = await projects.edit(editing.project.id, fields);
        if (result.problem) {
          setProblem(result.problem);
        } else if (result.saved) {
          // Kept, and opening again in its tab when it is open there.
          useRemoteProject.setState({ shown: false });
          editing.onSaved?.();
        }
        // Not saved, with no problem: the person would rather the agents there went on.
      } else {
        const result = await projects.addRemote(fields);
        if (result.problem) {
          setProblem(result.problem);
        } else {
          // Opened in a tab of its own, or saying why on its splash there.
          useRemoteProject.setState({ shown: false });
        }
      }
    } catch (error) {
      setProblem(messageOf(error));
    }
    setBusy(false);
  };

  const words = editing
    ? {
        busy: "Saving…",
        problem: "Couldn’t save the connection",
        submit: editing.reopens ? "Save and open" : "Save",
        title: "Edit connection",
      }
    : {
        busy: "Connecting…",
        problem: "Couldn’t open the folder",
        submit: "Open",
        title: "Open over SSH",
      };

  return (
    <form
      className="contents"
      onSubmit={(event) => {
        event.preventDefault();
        add();
      }}
    >
      <DialogHeader>
        <DialogTitle>{words.title}</DialogTitle>
        <DialogDescription>
          The editor runs on the other machine, with its Node.js and agents,
          through your ssh setup and keys.
        </DialogDescription>
      </DialogHeader>
      <FieldGroup className="gap-4">
        <Field>
          <FieldLabel htmlFor="remote-host">Host</FieldLabel>
          <Input
            aria-invalid={tried && host.trim() === ""}
            autoFocus
            disabled={busy}
            id="remote-host"
            list={suggestions}
            onChange={(e) => setHost(e.target.value)}
            placeholder="devbox, or user@host:port"
            spellCheck={false}
            value={host}
          />
          <datalist id={suggestions}>
            {hosts.map((alias) => (
              <option key={alias} value={alias} />
            ))}
          </datalist>
          <FieldDescription className="font-body-small">
            A Host from ~/.ssh/config, or user@host. Your key must be in your
            ssh agent or have no passphrase.
          </FieldDescription>
        </Field>
        <Field>
          <FieldLabel htmlFor="remote-path">Folder</FieldLabel>
          <Input
            aria-invalid={tried && path.trim() === ""}
            disabled={busy}
            id="remote-path"
            onChange={(e) => setPath(e.target.value)}
            placeholder="~/code/shop"
            spellCheck={false}
            value={path}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="remote-command">Command</FieldLabel>
          <Input
            disabled={busy}
            id="remote-command"
            onChange={(e) => setCommand(e.target.value)}
            placeholder="ultrapaint"
            spellCheck={false}
            value={command}
          />
          <FieldDescription className="font-body-small">
            What starts the editor there, when it isn’t ultrapaint on the PATH.
          </FieldDescription>
        </Field>
      </FieldGroup>
      {problem ? (
        <Alert variant="destructive">
          <CircleAlert />
          <AlertTitle>{words.problem}</AlertTitle>
          <AlertDescription className="max-h-40 overflow-y-auto whitespace-pre-wrap">
            {problem}
          </AlertDescription>
        </Alert>
      ) : null}
      <DialogFooter>
        <Button
          disabled={busy}
          onClick={closeRemoteProject}
          type="button"
          variant="outline"
        >
          Cancel
        </Button>
        <Button disabled={busy} type="submit">
          {busy ? <Spinner /> : null}
          {busy ? words.busy : words.submit}
        </Button>
      </DialogFooter>
    </form>
  );
};

/** The dialog, where the shell reaches other machines; nothing in a browser. */
export const RemoteProjectDialog = () => {
  const shown = useRemoteProject((s) => s.shown);
  const editing = useRemoteProject((s) => s.editing);
  const { projects } = platform();
  if (!projects) {
    return null;
  }
  return (
    <Dialog
      onOpenChange={(open) => {
        if (!open) {
          useRemoteProject.setState({ shown: false });
        }
      }}
      open={shown}
    >
      <DialogContent className="gap-5">
        {/* Mounted with the dialog: each opening starts from a fresh form. */}
        {shown ? <Form editing={editing} projects={projects} /> : null}
      </DialogContent>
    </Dialog>
  );
};
