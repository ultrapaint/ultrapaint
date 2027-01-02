/**
 * The prompts queued while the agent works (ADR 0019), on the composer's top edge: a line each,
 * with Send now, Edit and Remove. Send now puts it into the agent's turn, in place of a review
 * round, or starts a turn with it; Edit opens it in the composer, the whole queue waiting
 * meanwhile; a grip drags it to another place. Past three, the first two show and the rest fold.
 */
import {
  isBusy,
  isStopping,
  type QueuedPrompt,
  type Thread,
} from "@ultrapaint/contracts/threads";
import {
  ArrowUp,
  ChevronDown,
  GripVertical,
  Pencil,
  Undo2,
  X,
} from "lucide-react";
import {
  type DragEvent,
  type KeyboardEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/cn";
import { CutText } from "../components/cut-text.tsx";
import { IconButton } from "../components/icon-button.tsx";
import {
  PictureTile,
  pictureLabel,
  usePictureViewer,
} from "../components/pictures.tsx";
import { focusComposer } from "../lib/focus-composer.ts";
import { pastQuestion } from "../lib/thread-actions.ts";
import { api } from "../state/connection.ts";
import { reportError } from "../state/project.ts";
import {
  cancelQueuedEdit,
  editQueued,
  lostQueuedEdit,
  useQueuedEdit,
} from "../state/queued-edit.ts";

/** How many prompts show before the rest fold, and how many show then. */
const SHOWN = 3;
const FOLDED_TO = 2;

/**
 * Sends a queued prompt now: into the turn, past a question it waits on, in place of the review,
 * or as a turn of its own. Whether it went.
 */
export const sendNow = (threadId: string, id?: string) =>
  pastQuestion(threadId, () =>
    api().request("threads.sendQueued", { id, threadId })
  ).then(
    () => true,
    (error) => {
      reportError(error);
      return false;
    }
  );

/** What Send now does, said in its tooltip. */
const sendNowTip = (thread: Thread) => {
  if (thread.status === "reviewing") {
    return "Send now, stopping the review";
  }
  return isBusy(thread.status) ? "Send now, into the running turn" : "Send now";
};

/** The prompt's first picture, small, and how many more: it opens them large. A narrow panel keeps its line for the words. */
const Thumbs = ({ queued }: { queued: QueuedPrompt }) => {
  const pictures = queued.attachments.flatMap((a) =>
    a.kind === "image" ? [{ name: a.name, src: a.dataUrl }] : []
  );
  const { show, viewer } = usePictureViewer(pictures);
  if (pictures.length === 0) {
    return null;
  }
  const [first] = pictures;
  const more = pictures.length - 1;
  return (
    <span className="flex @max-[18rem]:hidden shrink-0 items-center gap-1 pr-1">
      {first ? (
        <PictureTile
          className="size-7 rounded-md"
          label={pictureLabel(pictures, 0)}
          onOpen={() => show(0)}
          picture={first}
        />
      ) : null}
      {more > 0 ? (
        <span className="font-body-small text-muted-foreground">+{more}</span>
      ) : null}
      {viewer}
    </span>
  );
};

/** A prompt's way out of the queue: the focus it held moves on, and `said` is announced. */
type Leave = (said: string, request: Promise<boolean>) => Promise<void>;

/** Opens the prompt in the composer, which takes the focus. */
const EditButton = ({
  queued,
  threadId,
}: {
  queued: QueuedPrompt;
  threadId: string;
}) => (
  <IconButton
    className="text-muted-foreground"
    label="Edit queued prompt"
    onClick={() => editQueued(threadId, queued.id).then(focusComposer)}
    size="icon-sm"
    tooltip="Edit in the composer"
  >
    <Pencil />
  </IconButton>
);

/** Edit, then Remove: what any queued prompt not being edited here offers. */
const EditAndRemove = ({
  leave,
  queued,
  threadId,
}: {
  leave: Leave;
  queued: QueuedPrompt;
  threadId: string;
}) => (
  <>
    <EditButton queued={queued} threadId={threadId} />
    <IconButton
      className="text-muted-foreground"
      label="Remove queued prompt"
      onClick={() =>
        leave(
          "Removed from the queue",
          api()
            .request("threads.unqueue", { id: queued.id, threadId })
            .then(() => true)
        )
      }
      size="icon-sm"
      tooltip="Remove from queue"
    >
      <X />
    </IconButton>
  </>
);

/** What is happening to a prompt, in a word before its actions; `tip` says the rest. */
const Note = ({ children, tip }: { children: string; tip: string }) => (
  <Tooltip>
    <TooltipTrigger
      render={
        <span className="shrink-0 px-1 font-body-small text-muted-foreground" />
      }
    >
      {children}
    </TooltipTrigger>
    <TooltipContent>{tip}</TooltipContent>
  </Tooltip>
);

/**
 * What follows a prompt on its line: its actions, or what is happening to it. Being edited here, Cancel; being
 * edited in a window that no longer has it open (closed, reloaded), Cancel lets the queue go on
 * and Edit takes it into this composer, so an edit never holds the queue out of reach.
 */
const Actions = ({
  canSend,
  editingHere,
  leave,
  queued,
  thread,
}: {
  canSend: boolean;
  editingHere: boolean;
  leave: Leave;
  queued: QueuedPrompt;
  thread: Thread;
}) => {
  if (editingHere || queued.editing) {
    return (
      <>
        <Note
          tip={
            editingHere
              ? "Open in the composer; the queue waits"
              : "Open in another window; the queue waits"
          }
        >
          Editing
        </Note>
        {editingHere ? null : (
          <EditButton queued={queued} threadId={thread.id} />
        )}
        <IconButton
          className="text-muted-foreground"
          label="Cancel editing the queued prompt"
          onClick={() =>
            (editingHere
              ? cancelQueuedEdit(thread.id)
              : api()
                  .request("threads.editQueued", {
                    edit: { action: "cancel" },
                    id: queued.id,
                    threadId: thread.id,
                  })
                  .catch(reportError)
            ).then(focusComposer)
          }
          size="icon-sm"
          tooltip="Cancel the edit"
        >
          <Undo2 />
        </IconButton>
      </>
    );
  }
  if (queued.steering) {
    return (
      <>
        <Note tip="The agent reads it at its next step">Sent</Note>
        <EditAndRemove leave={leave} queued={queued} threadId={thread.id} />
      </>
    );
  }
  return (
    <>
      {canSend ? (
        <IconButton
          className="text-muted-foreground"
          label="Send now"
          onClick={() => leave("Sent", sendNow(thread.id, queued.id))}
          size="icon-sm"
          tooltip={sendNowTip(thread)}
        >
          <ArrowUp />
        </IconButton>
      ) : null}
      <EditAndRemove leave={leave} queued={queued} threadId={thread.id} />
    </>
  );
};

/** What a row is called: its place, and whether it went. */
const rowName = (queued: QueuedPrompt, place: string) =>
  `Queued prompt ${place}, ${queued.steering ? "waiting to be read" : "not sent"}`;

export const QueuedPrompts = ({ thread }: { thread: Thread }) => {
  const queued = thread.queued ?? [];
  const edit = useQueuedEdit(thread.id);
  const [all, setAll] = useState(false);
  /** The prompt being dragged, while one is. */
  const [dragging, setDragging] = useState<string | null>(null);
  // The prompt being edited left the queue some other way, or its hold was let go once it had
  // been seen held (another window opened another edit, or cancelled this one): the composer
  // is told.
  const editedId = edit?.id;
  const edited = queued.find((q) => q.id === editedId);
  const held = edited?.editing === true;
  const seenHeld = useRef<string | null>(null);
  useEffect(() => {
    if (editedId === undefined) {
      seenHeld.current = null;
      return;
    }
    if (held) {
      seenHeld.current = editedId;
    }
    if (!edited || (seenHeld.current === editedId && !held)) {
      lostQueuedEdit(thread.id);
    }
  }, [edited, editedId, held, thread.id]);
  /** Said to a screen reader once a prompt went or moved: nothing else tells it. */
  const [said, setSaid] = useState("");
  const list = useRef<HTMLOListElement>(null);
  const status = (
    <span className="sr-only" role="status">
      {said}
    </span>
  );
  if (queued.length === 0) {
    return status;
  }
  const rowOf = (id: string | undefined) =>
    list.current?.querySelector<HTMLElement>(`[data-queued="${id}"]`) ?? null;
  /** The focus a prompt's row held goes to the next one's Edit, or to the composer after the last. */
  const leaveRow =
    (id: string): Leave =>
    async (words, request) => {
      const at = queued.findIndex((q) => q.id === id);
      const next = (queued[at + 1] ?? queued[at - 1])?.id;
      const done = await request.catch((error) => {
        reportError(error);
        return false;
      });
      if (!done) {
        return;
      }
      setSaid(words);
      const { activeElement } = document;
      if (
        activeElement !== document.body &&
        !rowOf(id)?.contains(activeElement)
      ) {
        return;
      }
      const button = rowOf(next)?.querySelector<HTMLElement>(
        "[aria-label='Edit queued prompt']"
      );
      if (button) {
        button.focus();
      } else {
        focusComposer();
      }
    };
  const canSend = !isStopping(thread.status);
  const folded = queued.length > SHOWN && !all;
  // The prompt being edited holds the whole queue, so the fold never hides it.
  const shown = queued
    .map((q, index) => ({ index, q }))
    .filter(
      ({ index, q }) =>
        !folded || index < FOLDED_TO || q.editing || q.id === editedId
    );
  const move = (id: string, before: string | null, place: number) =>
    api()
      .request("threads.moveQueued", { before, id, threadId: thread.id })
      .then(() => setSaid(`Moved to ${place} of ${queued.length}`))
      .catch(reportError);
  /**
   * A prompt let go on another: before it when dropped on its upper half, after it on its lower,
   * so the end of the queue can be reached too.
   */
  const dropOn = (e: DragEvent<HTMLLIElement>, index: number) => {
    const id = dragging;
    setDragging(null);
    const target = queued[index];
    if (id === null || !target || id === target.id) {
      return;
    }
    const box = e.currentTarget.getBoundingClientRect();
    const after = e.clientY > box.top + box.height / 2;
    const before = after ? (queued[index + 1]?.id ?? null) : target.id;
    if (before !== id) {
      const rest = queued.filter((q) => q.id !== id);
      const at = rest.findIndex((q) => q.id === before);
      move(id, before, (at === -1 ? rest.length : at) + 1);
    }
  };
  /** ⌥↑ and ⌥↓ on a grip move its prompt a place. */
  const onGripKey = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (!e.altKey || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) {
      return;
    }
    e.preventDefault();
    // A prompt moved by keys stays in view, past the fold too.
    setAll(true);
    const id = queued[index]?.id;
    if (id === undefined) {
      return;
    }
    if (e.key === "ArrowUp" && index > 0) {
      move(id, queued[index - 1]?.id ?? null, index);
    } else if (e.key === "ArrowDown" && index < queued.length - 1) {
      move(id, queued[index + 2]?.id ?? null, index + 2);
    }
  };
  return (
    <>
      {status}
      <section
        aria-label={
          queued.length === 1
            ? "1 queued prompt"
            : `${queued.length} queued prompts`
        }
        // Down behind the box, whose rounded corners would leave a gap between the two.
        className="mx-2 -mb-2 flex flex-col rounded-t-lg border p-1 pb-3"
      >
        <ol
          className="@container flex max-h-54 flex-col overflow-y-auto"
          ref={list}
        >
          {shown.map(({ index, q }) => {
            const editingHere = q.id === editedId;
            return (
              // biome-ignore lint/a11y/noNoninteractiveElementInteractions: the drop target of a drag; the grip is the row's control
              <li
                aria-label={rowName(q, `${index + 1} of ${queued.length}`)}
                className={cn(
                  "flex h-9 shrink-0 items-center gap-1 rounded-md font-body",
                  queued.length === 1 && "pl-2",
                  editingHere && "bg-accent",
                  dragging === q.id && "opacity-50"
                )}
                data-queued={q.id}
                key={q.id}
                onDragOver={(e) => {
                  if (dragging !== null) {
                    e.preventDefault();
                  }
                }}
                onDrop={(e) => dropOn(e, index)}
              >
                {/* One prompt has no other place to go to. */}
                {queued.length > 1 ? (
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <button
                          aria-label={`Move queued prompt ${index + 1} of ${queued.length}`}
                          className="flex size-6 shrink-0 cursor-grab items-center justify-center rounded-sm text-faint-foreground outline-none transition-colors duration-100 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                          draggable
                          onDragEnd={() => setDragging(null)}
                          onDragStart={(e) => {
                            e.dataTransfer.effectAllowed = "move";
                            e.dataTransfer.setData("text/plain", q.text);
                            setDragging(q.id);
                          }}
                          onKeyDown={(e) => onGripKey(e, index)}
                          type="button"
                        />
                      }
                    >
                      <GripVertical className="size-3.5" />
                    </TooltipTrigger>
                    <TooltipContent>Drag to reorder, or ⌥↑ ⌥↓</TooltipContent>
                  </Tooltip>
                ) : null}
                <Thumbs queued={q} />
                <CutText className="min-w-0 flex-1 truncate">{q.text}</CutText>
                <div className="flex shrink-0 items-center">
                  <Actions
                    canSend={canSend}
                    editingHere={editingHere}
                    leave={leaveRow(q.id)}
                    queued={q}
                    thread={thread}
                  />
                </div>
              </li>
            );
          })}
        </ol>
        {queued.length > SHOWN ? (
          <Button
            className="self-start px-1.5 text-muted-foreground"
            onClick={() => setAll((a) => !a)}
            size="sm"
            variant="ghost"
          >
            {all ? "Show fewer" : `Show all ${queued.length} queued`}
            <ChevronDown
              className={cn("transition-transform", all && "rotate-180")}
              data-icon="inline-end"
            />
          </Button>
        ) : null}
      </section>
    </>
  );
};
