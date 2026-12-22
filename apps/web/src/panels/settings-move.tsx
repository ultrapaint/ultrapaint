/**
 * Move… for the designs (ADR 0028): where they are kept (their storage), then the place in it.
 * The project file moves with them, so the project is wherever its designs are: in a repository,
 * everyone who clones it gets the project; in a folder outside one, or in the person's own
 * Ultrapaint folder, only this computer has it. The old designs folder is kept until the person
 * removes it.
 */

import type {
  DesignsMove,
  DesignsMoved,
  DesignsPlace,
} from "@ultrapaint/contracts/sources";
import { plural } from "@ultrapaint/shared/text";
import { Check, ChevronLeft, TriangleAlert } from "lucide-react";
import { useEffect, useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button, ButtonSpinner } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { ownProject } from "../lib/edit-connection.ts";
import { platform } from "../platform.ts";
import { api } from "../state/connection.ts";
import { reportError, useProject } from "../state/project.ts";
import { useUnsent } from "../state/unsent-forms.ts";
import { type Choice, OptionList, Status } from "./settings-group.tsx";

const TRAILING_SLASH_RE = /[/\\]+$/;
/** How long the folder's field rests before the move is planned again. */
const PLAN_AFTER_MS = 250;

type StorageProvider = "account" | "folder" | "github" | "s3";

const PROVIDERS: readonly Choice<StorageProvider>[] = [
  {
    description: "On this computer, or in a repository.",
    label: "Folder",
    value: "folder",
  },
  {
    description: "A repository, synced for you.",
    disabled: true,
    label: "GitHub",
    tag: "Later",
    value: "github",
  },
  {
    description: "A bucket, synced for you.",
    disabled: true,
    label: "S3-compatible",
    tag: "Later",
    value: "s3",
  },
  {
    description: "Saved on your account, for your team.",
    disabled: true,
    label: "Ultrapaint account",
    tag: "Later",
    value: "account",
  },
];

type PlaceKind = DesignsPlace["kind"];

const PLACES: readonly Choice<PlaceKind>[] = [
  {
    description: "In a repository to share the project, or anywhere else.",
    label: "A folder you choose",
    value: "folder",
  },
  {
    description: "Kept by Ultrapaint on this computer, for you alone.",
    label: "Your Ultrapaint folder",
    value: "yours",
  },
];

/** Who gets the project once its designs are there: its status, and the line under it. */
const sharing = (
  plan: DesignsMove,
  where: PlaceKind
): { line: string; status: string; tone: "muted" | "success" } => {
  if (plan.repository !== undefined) {
    return {
      line: `Everyone who clones ${plan.repository} gets this project once you commit it. Sources marked Only you stay yours.`,
      status: `In the ${plan.repository} repository`,
      tone: "success",
    };
  }
  return where === "yours"
    ? {
        line: "Only you have this project, on this computer.",
        status: "In your Ultrapaint folder",
        tone: "muted",
      }
    : {
        line: "It is in no git repository, so only this computer has it.",
        status: "Not in a repository",
        tone: "muted",
      };
};

/**
 * Move designs: the storage first, then the folder. Moving closes the project and opens it
 * again where its designs are now; the desktop app's tab follows it there.
 */
const MoveDesignsDialog = ({
  onOpenChange,
  open,
}: {
  onOpenChange: (open: boolean) => void;
  open: boolean;
}) => (
  <Dialog onOpenChange={onOpenChange} open={open}>
    <DialogContent className="gap-5 sm:max-w-lg">
      {open ? <MoveDesignsForm onDone={() => onOpenChange(false)} /> : null}
    </DialogContent>
  </Dialog>
);

/** Move… beside the designs' folder, with its dialog: only once the project is saved. */
export const MoveDesignsAction = ({ shown }: { shown: boolean }) => {
  const [open, setOpen] = useState(false);
  if (!shown) {
    return null;
  }
  return (
    <>
      <Button onClick={() => setOpen(true)} variant="outline">
        Move…
      </Button>
      <MoveDesignsDialog onOpenChange={setOpen} open={open} />
    </>
  );
};

/** The project's tab, in the desktop app, opened again at the folder the move left it in. */
const followInShell = async (moved: DesignsMoved) => {
  const { projects } = platform();
  const project = await ownProject();
  if (!(projects && project)) {
    return;
  }
  const place =
    "folder" in project.place
      ? { folder: moved.folder }
      : { ...project.place, path: moved.folder };
  const result = await projects.edit(project.id, place);
  if (result.problem) {
    reportError(
      new Error(
        `The designs moved, but the tab couldn’t follow them: ${result.problem}`
      )
    );
  }
};

/** Where the designs go: the person's own folder, or the folder typed, once there is one. */
const placeOf = (where: PlaceKind, folder: string): DesignsPlace | null => {
  if (where === "yours") {
    return { kind: "yours" };
  }
  return folder ? { kind: "folder", path: folder } : null;
};

/** What the server said of a place, kept with the place it was said of. */
interface Answer {
  readonly key: string;
  readonly plan?: DesignsMove;
  readonly problem?: string;
}

/** Mounted with the dialog, so every open starts at the storage. */
const MoveDesignsForm = ({ onDone }: { onDone: () => void }) => {
  const [step, setStep] = useState<"storage" | "place">("storage");
  const [where, setWhere] = useState<PlaceKind>("folder");
  const [path, setPath] = useState("");
  useUnsent(path !== "");
  const [answer, setAnswer] = useState<Answer | null>(null);
  const { folders, pickFolder } = platform();

  const folder = path.trim().replace(TRAILING_SLASH_RE, "");
  const place = placeOf(where, folder);
  const placeKey = place ? JSON.stringify(place) : "";
  // An answer about another place than the one in the field says nothing.
  const said = answer?.key === placeKey ? answer : null;
  const plan = said?.plan ?? null;
  const problem = said?.problem ?? null;

  // biome-ignore lint/correctness/useExhaustiveDependencies: the place, by its key
  useEffect(() => {
    if (step !== "place" || !place) {
      return;
    }
    let current = true;
    const timer = setTimeout(() => {
      api()
        .request("settings.planMove", { place })
        .then((planned) => {
          if (current) {
            setAnswer({ key: placeKey, plan: planned });
          }
        })
        .catch((error: Error) => {
          if (current) {
            setAnswer({ key: placeKey, problem: error.message });
          }
        });
    }, PLAN_AFTER_MS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [placeKey, step]);

  const setProblem = (message: string) =>
    setAnswer({ key: placeKey, ...(plan ? { plan } : {}), problem: message });

  const choose = () => {
    pickFolder?.({
      defaultPath: folder || undefined,
      title: "Where should the designs be saved?",
    })
      .then((picked) => {
        if (picked) {
          setPath(picked);
        }
      })
      .catch((error: Error) =>
        setProblem(`Couldn’t open the folder picker: ${error.message}`)
      );
  };

  const move = async () => {
    if (!place) {
      setProblem("Choose the folder the designs move to.");
      return;
    }
    try {
      const moved = await api().request("settings.moveDesigns", { place });
      onDone();
      // Settings' fields were filled from where the designs were: closed, none of them saves it back.
      useProject.getState().openSettings(false);
      toast(`Designs moved to ${moved.designsPath}`, {
        action:
          folders?.reveal && plan
            ? {
                label: "Show the old folder",
                onAction: () => folders.reveal(plan.from).catch(reportError),
              }
            : undefined,
        description: "The old folder is kept until you remove it.",
      });
      await followInShell(moved);
    } catch (error) {
      setProblem((error as Error).message);
    }
  };

  if (step === "storage") {
    return (
      <>
        <DialogHeader>
          <DialogTitle>Move designs</DialogTitle>
          <DialogDescription>
            Where should this project’s designs be saved? The project file moves
            with them.
          </DialogDescription>
        </DialogHeader>
        <div className="rounded-lg border">
          <OptionList
            aria-label="Storage"
            onChange={(storage) => {
              if (storage === "folder") {
                setStep("place");
              }
            }}
            options={PROVIDERS}
            value="folder"
          />
        </div>
        <DialogFooter>
          <Button onClick={onDone} variant="outline">
            Cancel
          </Button>
        </DialogFooter>
      </>
    );
  }

  const told = plan ? sharing(plan, where) : null;
  const refused = problem ?? plan?.problem ?? null;
  return (
    <>
      <DialogHeader>
        <div className="flex items-center gap-1">
          <Button
            aria-label="Back"
            onClick={() => setStep("storage")}
            size="icon-sm"
            variant="ghost"
          >
            <ChevronLeft />
          </Button>
          <DialogTitle>Move designs to a folder</DialogTitle>
        </div>
      </DialogHeader>
      <div className="rounded-lg border">
        <OptionList
          aria-label="Where"
          onChange={setWhere}
          options={PLACES}
          value={where}
        >
          {where === "folder" ? (
            <Field>
              <FieldLabel className="sr-only" htmlFor="move-designs-folder">
                Folder
              </FieldLabel>
              <div className="flex gap-1">
                <Input
                  id="move-designs-folder"
                  onChange={(e) => setPath(e.target.value)}
                  placeholder="/Users/you/code/storefront/docs/designs"
                  spellCheck={false}
                  value={path}
                />
                {pickFolder ? (
                  <Button onClick={choose} variant="outline">
                    Choose…
                  </Button>
                ) : null}
              </div>
            </Field>
          ) : null}
        </OptionList>
      </div>
      {told && !refused ? (
        <div className="flex flex-col gap-1">
          <Status tone={told.tone}>{told.status}</Status>
          <p className="text-pretty font-body-small text-muted-foreground">
            {told.line}
          </p>
        </div>
      ) : null}
      {plan?.dropsCode && !refused ? (
        <Alert>
          <TriangleAlert />
          <AlertDescription>
            The project’s folder changes, so its code sources leave it. Add them
            again in Sources once the designs have moved.
          </AlertDescription>
        </Alert>
      ) : null}
      {refused ? (
        <Alert role="alert" variant="destructive">
          <AlertDescription>{refused}</AlertDescription>
        </Alert>
      ) : null}
      {plan && !refused ? (
        <div className="flex items-start gap-3">
          <Check className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="font-body-semibold">
              Move the {plural(plan.designs, "design")}
            </span>
            <span className="break-all font-body-small text-muted-foreground">
              From {plan.from}. The old folder is kept until you remove it.
            </span>
          </div>
        </div>
      ) : null}
      <DialogFooter>
        <Button onClick={onDone} variant="outline">
          Cancel
        </Button>
        <Button
          disabled={!plan || refused !== null}
          onClick={move}
          pendingAnnouncement="Moving"
        >
          <ButtonSpinner />
          Move designs
        </Button>
      </DialogFooter>
    </>
  );
};
