/**
 * A turn that failed (ADR 0019), at the foot of the transcript: that the agent stopped, what it
 * said, and the way on. Go on asks the agent to continue what it had begun; Try again sends the
 * prompt it never answered once more, or opens it in the composer when it had attachments: its
 * pictures come back with it, the rest the transcript only names.
 */
import type { Thread, ThreadItem } from "@ultrapaint/contracts/threads";
import { CircleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { toast } from "@/components/ui/toast";
import { readDataUrl } from "../lib/attach-files.ts";
import { imageChip } from "../lib/file-chips.ts";
import { focusComposer } from "../lib/focus-composer.ts";
import { sentPictureUrl } from "../lib/sent-attachment.ts";
import { splitTurns } from "../lib/thread-turns.ts";
import { addChip, useAttachments } from "../state/attachments.ts";
import { api } from "../state/connection.ts";
import { setDraft } from "../state/drafts.ts";
import { reportError } from "../state/project.ts";

/** The longest an agent's words stay in view; past it, or on more lines, they fold. */
const SHORT_ERROR = 200;

const isWork = (item: ThreadItem) =>
  item.kind === "agent" || item.kind === "tool" || item.kind === "plan";

type PromptItem = Extract<ThreadItem, { kind: "user" }>;

type NextStep =
  | { readonly kind: "send"; readonly label: string; readonly text: string }
  | {
      readonly kind: "draft";
      readonly label: string;
      readonly prompt: PromptItem;
    };

/** What can be done after a failed turn, or nothing when no prompt of the person's began it. */
export const afterFailure = (items: readonly ThreadItem[]): NextStep | null => {
  const turn = splitTurns(items).at(-1);
  if (turn?.items.some(isWork)) {
    return {
      kind: "send",
      label: "Go on",
      text: "Go on from where you stopped.",
    };
  }
  const prompt = turn?.prompt;
  if (!prompt) {
    return null;
  }
  return prompt.attachments.length > 0
    ? { kind: "draft", label: "Edit and send again", prompt }
    : { kind: "send", label: "Try again", text: prompt.text };
};

/** The prompt's kept pictures, in the composer again as they were sent; how many are gone is said. */
const bringBackPictures = async (threadId: string, prompt: PromptItem) => {
  const read = await Promise.allSettled(
    (prompt.pictures ?? []).map(async ({ attachment, file }) => {
      const answer = await fetch(sentPictureUrl(threadId, file));
      if (!answer.ok) {
        throw new Error(`The picture ${file} is gone`);
      }
      const dataUrl = await readDataUrl(await answer.blob());
      return imageChip(prompt.attachments[attachment] ?? "Picture", dataUrl);
    })
  );
  const held = new Set(
    (useAttachments.getState().byThread[threadId] ?? []).flatMap((c) =>
      c.kind === "image" ? [c.dataUrl] : []
    )
  );
  for (const one of read) {
    // Pressed twice, a picture comes back once.
    if (one.status === "fulfilled" && !held.has(one.value.dataUrl)) {
      held.add(one.value.dataUrl);
      addChip(threadId, one.value);
    }
  }
  const gone = read.filter((one) => one.status === "rejected").length;
  if (gone > 0) {
    toast.error(
      `${gone} ${gone === 1 ? "picture" : "pictures"} could not be brought back. Attach ${gone === 1 ? "it" : "them"} again.`
    );
  }
};

export const TurnFailed = ({
  items,
  thread,
}: {
  items: readonly ThreadItem[];
  thread: Thread;
}) => {
  const error = thread.error?.trim() ?? "";
  const short = error.length <= SHORT_ERROR && !error.includes("\n");
  const next = afterFailure(items);
  const act = async () => {
    if (next?.kind === "draft") {
      // What the person has typed since is theirs: it stays.
      setDraft(thread.id, (current) => current || next.prompt.text);
      focusComposer();
      await bringBackPictures(thread.id, next.prompt);
      return;
    }
    if (!next) {
      return;
    }
    try {
      await api().request("threads.prompt", {
        attachments: [],
        text: next.text,
        threadId: thread.id,
      });
      // The notice goes as the agent starts, and the focus it held with it.
      focusComposer();
    } catch (failure) {
      reportError(failure);
    }
  };
  return (
    <Collapsible
      className="flex gap-2 rounded-lg border p-3 font-body"
      role="alert"
    >
      <CircleAlert className="mt-0.75 size-3.5 shrink-0 text-destructive" />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className="font-body-semibold text-foreground">The agent stopped</p>
        {short && error ? (
          <p className="wrap-anywhere select-text text-muted-foreground">
            {error}
          </p>
        ) : null}
        <div className="mt-2 flex flex-wrap gap-2">
          {next ? (
            <Button
              onClick={act}
              pendingAnnouncement="Sending"
              variant="outline"
            >
              {next.label}
            </Button>
          ) : null}
          {short ? null : (
            <CollapsibleTrigger render={<Button variant="outline" />}>
              Details
            </CollapsibleTrigger>
          )}
        </div>
        {short ? null : (
          <CollapsiblePanel>
            <p className="wrap-anywhere mt-2 max-h-48 select-text overflow-y-auto whitespace-pre-wrap text-muted-foreground">
              {error}
            </p>
          </CollapsiblePanel>
        )}
      </div>
    </Collapsible>
  );
};
