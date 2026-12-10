/**
 * Where a prompt is written: the composer with its chips, slash commands and attachments, and the
 * prompts queued while the agent works.
 */
import { RequestError } from "@ultrapaint/client-runtime/connection";
import type { Page } from "@ultrapaint/contracts/pages";
import { parseCommand } from "@ultrapaint/contracts/tasks";
import {
  type FollowUp,
  isStopping,
  type PromptAttachment,
  type Thread,
} from "@ultrapaint/contracts/threads";
import {
  AppWindow,
  ArrowUp,
  BookText,
  Camera,
  Check,
  CircleAlert,
  Component,
  FilePlus,
  FileText,
  ListPlus,
  Palette,
  Paperclip,
  SquareDashedMousePointer,
  Type,
  Workflow,
} from "lucide-react";
import {
  type ChangeEvent,
  type ClipboardEvent,
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Kbd } from "@/components/ui/kbd";
import { Spinner } from "@/components/ui/spinner";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/cn";
import { frameOf } from "../canvas/editor-frame.ts";
import { frameIdOf } from "../canvas/presentation.tsx";
import { ChipTag } from "../components/chip.tsx";
import { composerBox, composerText } from "../components/composer-style.ts";
import { FileDropBox, FilesInput } from "../components/file-drop.tsx";
import { ImageThumb } from "../components/image-thumb.tsx";
import { useSelectedChip } from "../lib/add-to-chat.ts";
import { type StartFrom, takesForMore } from "../lib/ask-variations.ts";
import { pastedImages, sizeLabel } from "../lib/attach-files.ts";
import { boardChipLabel } from "../lib/board-chip.ts";
import {
  sendRounds,
  sendsRounds,
  useChatStart,
  useRoundCount,
} from "../lib/chat-rounds.ts";
import type { ImageChip } from "../lib/file-chips.ts";
import { chordLabel } from "../lib/keys.ts";
import { threadView } from "../lib/thread-view.ts";
import {
  addChip,
  attachFiles,
  attachmentsOf,
  type Chip,
  chipKey,
  clearChips,
  pageChip,
  removeChip,
  useChips,
} from "../state/attachments.ts";
import { api } from "../state/connection.ts";
import { showSetup } from "../state/design-system-setup.ts";
import { setDraft, useDraft } from "../state/drafts.ts";
import { useEditor, type Workspace } from "../state/editor.ts";
import { useRequest } from "../state/panels.ts";
import { reportError, useProject } from "../state/project.ts";
import {
  cancelQueuedEdit,
  clearedAside,
  editQueued,
  saveQueuedEdit,
  useQueuedEdit,
} from "../state/queued-edit.ts";
import {
  alternateChord,
  isAlternateSendKey,
  isComposing,
  isSendKey,
  otherFollowUp,
  useSendKey,
} from "../state/send-key.ts";
import { useSlashCommands } from "../state/slash-commands.ts";
import { useSync } from "../state/sync.ts";
import { ComposerTray } from "./composer-tray.tsx";
import { ModelPicker } from "./thread-pickers.tsx";
import {
  AnswerButtons,
  AnswerField,
  OpenQuestion,
  onAnswerKey,
  SendKeyHint,
  StopButton,
  useAnswering,
} from "./thread-questions.tsx";
import { sendNow } from "./thread-queue.tsx";

/**
 * What a prompt carries, from the composer's chips, and a screenshot when one was asked for. A
 * screenshot that can't be taken stops the prompt, which would otherwise go without what its chip
 * promised.
 */
const collectAttachments = async (
  chips: readonly Chip[],
  shotOf: { frameId: string; name: string } | null
): Promise<PromptAttachment[]> => {
  const attachments = attachmentsOf(chips);
  if (!shotOf) {
    return attachments;
  }
  const dataUrl = (await frameOf(shotOf.frameId).screenshot())?.dataUrl;
  if (!dataUrl) {
    throw new Error(`The screenshot of ${shotOf.name} couldn’t be taken`);
  }
  return [
    ...attachments,
    { dataUrl, kind: "image", name: `${shotOf.name} screenshot` },
  ];
};

/** `/sync` with no source asks where the sync stands, which the editor shows: its Sync view. */
const opensSync = (text: string) => {
  const parsed = parseCommand(text);
  return (
    parsed?._tag === "Request" &&
    parsed.request._tag === "Sync" &&
    parsed.request.source === undefined
  );
};

/** In the presentation the whole canvas is one frame; on the canvas every page has its own. */
const shotFrameOf = (
  workspace: Workspace,
  canvas: string | null,
  page: Page | undefined
) =>
  workspace === "presentation" && canvas !== null
    ? frameIdOf(canvas)
    : (page?.id ?? "");

const COMMAND_QUERY_RE = /^\/([\w-]*)$/;

/**
 * The commands a prompt may start with: the editor's, read once for every composer, then the
 * ones the thread's agent says its session has (`create_plan`), which go to it as typed.
 */
const useCommands = (thread: Thread) => {
  const commands = useSlashCommands((s) => s.commands);
  useEffect(() => {
    if (!useSlashCommands.getState().loaded) {
      useSlashCommands.getState().load();
    }
  }, []);
  const { agentCommands } = thread;
  return useMemo(() => {
    const own = new Set(commands.map((c) => c.name));
    return [
      ...commands,
      ...(agentCommands ?? []).filter((c) => !own.has(c.name)),
    ];
  }, [commands, agentCommands]);
};

export const Composer = ({ thread }: { thread: Thread }) => {
  // The draft is the thread's, kept while the chat is closed or another one is open.
  const text = useDraft(thread.id);
  const setText = (next: string | ((current: string) => string)) =>
    setDraft(thread.id, next);
  const field = useRef<HTMLTextAreaElement>(null);
  /** Counts the drafts written in from elsewhere (a starter, a task), each placed for typing on. */
  const [placed, setPlaced] = useState(0);
  const sendKey = useSendKey((s) => s.sendKey);
  // A draft asked for, as the composer mounts or while it is on screen (a starter, a thread
  // started elsewhere): it lands with the caret at its end, to be added to.
  useRequest({ draft: thread.id }, (draft) => {
    setText(draft);
    setPlaced((n) => n + 1);
  });
  useEffect(() => {
    const el = field.current;
    if (placed === 0 || !el) {
      return;
    }
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, [placed]);
  const chips = useChips(thread.id);
  const [attachShot, setAttachShot] = useState(false);
  const [busy, setBusy] = useState(false);
  /** How the last prompt was sent, the other follow-up or not: Try again sends it the same way. */
  const lastAlternate = useRef(false);
  /** Why the last send didn't go, said over the composer until the next one. */
  const [failed, setFailed] = useState<string | null>(null);
  const selection = useEditor((s) => s.selection);
  const activePage = useEditor((s) => s.activePage);
  const pages = useProject((s) => s.pages);
  const page = pages.find((p) => p.id === (selection?.frame ?? activePage));
  // Only what is attached goes with a prompt, never the selection alone (ADR 0019): Attach
  // offers it.
  const selectedChip = useSelectedChip();
  const edit = useQueuedEdit(thread.id);
  const editing = edit !== undefined;
  const followUp = useSendKey((s) => s.followUp);
  // Pictures show as themselves, over the chips of the places the prompt is about and its files.
  const images = chips.filter(isImage);
  const tags = chips.filter((chip) => !isImage(chip));
  const workspace = useEditor((s) => s.workspace);
  const canvas = useEditor((s) => s.canvas);
  const shotFrame = shotFrameOf(workspace, canvas, page);
  const { busy: running, unresponsive } = threadView(thread);
  // A turn being stopped takes nothing more: what is sent then waits in the queue.
  const stopping = isStopping(thread.status);
  const answering = useAnswering(thread.id);
  const menu = useCommandMenu(thread, text, setText, answering === null);
  // At Different or Fresh a prompt is rounds of variations on what it attaches (ADR 0021); an
  // edited queued prompt stays a prompt.
  const start = useChatStart(thread);
  const asRounds = !editing && sendsRounds(start, text);
  const chipRounds = useRoundCount(chips);
  const roundCount = asRounds ? chipRounds : 0;

  // While the agent works, what is sent goes into its turn or waits in the thread's queue, as the
  // send key does, or the other way with `alternate` (ADR 0019). A queued prompt being edited is
  // updated instead. One prompt at a time: a screenshot to attach can take a while, and Enter
  // again meanwhile must not send it twice. Send with nothing typed puts the caret in the
  // prompt, where what is missing goes.
  const send = async (alternate = false) => {
    const sent = text;
    // The edit open as Update is pressed: the one saved, whatever opens while it goes.
    const editedId = edit?.id;
    lastAlternate.current = alternate;
    if (busy) {
      return;
    }
    if (asRounds) {
      await sendAsRounds(sent);
      return;
    }
    if (!sent.trim()) {
      field.current?.focus();
      return;
    }
    // Where the sync stands is the editor's to show: the Sync view opens rather than a turn.
    if (!editing && opensSync(sent)) {
      setText("");
      showSetup();
      useSync.getState().load();
      return;
    }
    setBusy(true);
    setFailed(null);
    const sentChips = chips;
    try {
      const attachments = await collectAttachments(
        chips,
        // A screenshot asked for is the draft's: an edited queued prompt keeps what it had.
        attachShot && page && editedId === undefined
          ? { frameId: shotFrame, name: page.name }
          : null
      );
      await sendOrUpdate(sent, attachments, sentChips, alternate, editedId);
    } catch (error) {
      failedWith(error);
    }
    setBusy(false);
  };

  // The prompt as rounds, its words what should vary (they may be left to the agent); with
  // nothing to vary attached, the caret goes back to the prompt. Cleared once every round went.
  const sendAsRounds = async (sent: string) => {
    if (roundCount === 0) {
      field.current?.focus();
      return;
    }
    setBusy(true);
    setFailed(null);
    const sentChips = chips;
    try {
      const shot = await collectAttachments(
        [],
        attachShot && page ? { frameId: shotFrame, name: page.name } : null
      );
      if (await sendRounds(thread, start, sent, sentChips, shot)) {
        setText((current) => (current === sent ? "" : current));
        clearChips(thread.id, sentChips);
        setAttachShot(false);
      }
    } catch (error) {
      failedWith(error);
    }
    setBusy(false);
  };

  // A folder that is no longer one is the editor's to say; any other failure is this prompt's,
  // said over the composer with the draft kept to try again.
  const failedWith = (error: unknown) => {
    if (error instanceof RequestError && error.code === "not_configured") {
      reportError(error);
    } else {
      setFailed(error instanceof Error ? error.message : String(error));
    }
  };

  /** The prompt on its way: the queued prompt being edited updated, or sent. */
  const sendOrUpdate = async (
    sent: string,
    attachments: PromptAttachment[],
    sentChips: readonly Chip[],
    alternate: boolean,
    editedId: string | undefined
  ) => {
    if (editedId !== undefined) {
      // The draft set aside comes back once the prompt is updated.
      await saveQueuedEdit(thread.id, editedId, sent, attachments);
      return;
    }
    await api().request("threads.prompt", {
      attachments,
      ...(running && {
        followUp: followUpOf(
          stopping,
          alternate ? otherFollowUp(followUp) : followUp
        ),
      }),
      text: sent,
      threadId: thread.id,
    });
    // A queued prompt opened for editing while it went has the composer: what was sent is
    // taken off the draft set aside for it instead.
    if (clearedAside(thread.id, sent, sentChips)) {
      return;
    }
    // What was typed while it went is the next prompt, and stays.
    setText((current) => (current === sent ? "" : current));
    clearChips(thread.id, sentChips);
  };

  const onTextChange = (e: ChangeEvent<HTMLTextAreaElement>) => {
    setText(e.target.value);
    menu.reset();
  };
  const onTextKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (answering) {
      onAnswerKey(e, answering, thread.id, sendKey, running);
      return;
    }
    if (menu.onKey(e)) {
      e.preventDefault();
      return;
    }
    const empty = text.trim() === "" && chips.length === 0;
    if (onQueueKey(e, thread, editing, empty)) {
      e.preventDefault();
      return;
    }
    if (running && !editing && isAlternateSendKey(e, sendKey)) {
      e.preventDefault();
      send(true);
      return;
    }
    if (isSendKey(e, sendKey)) {
      e.preventDefault();
      send();
    }
  };
  // An image on the clipboard is attached rather than pasted as text.
  const onPaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const pasted = pastedImages(e.clipboardData);
    if (pasted.length > 0) {
      e.preventDefault();
      attachFiles(thread.id, pasted);
    }
  };
  const cancel = () =>
    api().request("threads.cancel", { threadId: thread.id }).catch(reportError);
  const forceStop = () =>
    api()
      .request("threads.forceStop", { threadId: thread.id })
      .catch(reportError);

  const showShot = Boolean(page && attachShot);

  return (
    <div className="flex flex-col gap-2 px-2 pb-2">
      {/* Over the composer, so the composer stays where it is when it comes and goes. */}
      {failed ? (
        <SendFailed
          busy={busy}
          message={failed}
          onRetry={() => send(lastAlternate.current)}
        />
      ) : null}
      {unresponsive ? <NotResponding onForceStop={forceStop} /> : null}
      <div className="flex flex-col" data-composer-stack>
        <FileDropBox
          className={cn(composerBox, "relative z-1")}
          data-composer
          hint="Drop to attach"
          onFiles={(dropped) => attachFiles(thread.id, dropped)}
        >
          {/* An agent's question is the composer's own top: answered below it, sent from its bar. */}
          <OpenQuestion answering={answering} threadId={thread.id} />
          {images.length > 0 ? (
            <div className="flex flex-wrap gap-2 px-3 pt-2">
              {images.map((chip) => (
                <ImageThumb
                  chip={chip}
                  key={chipKey(chip)}
                  onRemove={() => removeChip(thread.id, chipKey(chip))}
                />
              ))}
            </div>
          ) : null}
          {tags.length > 0 || showShot ? (
            <div className="flex flex-wrap gap-1 px-3 pt-2">
              {tags.map((chip) => (
                <AttachmentChip
                  chip={chip}
                  key={chipKey(chip)}
                  onRemove={() => removeChip(thread.id, chipKey(chip))}
                />
              ))}
              {showShot && page ? (
                <ChipTag
                  icon={<Camera />}
                  name={`Screenshot of ${page.name}`}
                  onRemove={() => setAttachShot(false)}
                  tip={`Screenshot of ${page.name}`}
                />
              ) : null}
            </div>
          ) : null}
          <CommandList menu={menu} />
          {answering ? (
            <AnswerField answering={answering} onKeyDown={onTextKeyDown} />
          ) : (
            // The commands' list is the prompt's: the arrows move through it while the caret stays.
            <textarea
              aria-activedescendant={menu.activeId}
              aria-autocomplete="list"
              aria-controls={menu.id}
              aria-expanded={menu.offered.length > 0}
              aria-label="Prompt"
              className={composerText}
              onChange={onTextChange}
              onKeyDown={onTextKeyDown}
              onPaste={onPaste}
              placeholder={placeholderOf(
                running,
                followUpOf(stopping, followUp),
                editing
              )}
              ref={field}
              role="combobox"
              value={text}
            />
          )}
          {/* Attach at the start; the pickers of how it is done, then Send, at the end. */}
          <div className="@container flex min-w-0 items-center gap-1 p-2 pt-0">
            <AttachMenu
              attachShot={attachShot}
              onAttachShot={setAttachShot}
              page={page}
              selectedChip={selectedChip}
              threadId={thread.id}
            />
            <div className="min-w-1 flex-1" />
            <ModelPicker thread={thread} />
            <div className="flex shrink-0 items-center gap-1">
              {answering ? (
                <AnswerButtons
                  answering={answering}
                  onStop={cancel}
                  running={running}
                  threadId={thread.id}
                />
              ) : (
                <SendButtons
                  busy={busy}
                  canSend={asRounds || Boolean(text.trim())}
                  editing={editing}
                  onSend={send}
                  onStop={cancel}
                  rounds={asRounds ? { count: roundCount, start } : undefined}
                  running={running}
                  stopping={stopping}
                />
              )}
            </div>
          </div>
        </FileDropBox>
        <ComposerTray field={field} thread={thread} />
      </div>
    </div>
  );
};

type CommandMenu = ReturnType<typeof useCommandMenu>;

/**
 * The slash commands offered as the prompt is typed: a `/` at the start offers the commands, the
 * server's and the agent's, until the name is typed or Escape closes the list for that query. The
 * list is the prompt's (a combobox): the arrows move through it while the caret stays.
 */
const useCommandMenu = (
  thread: Thread,
  text: string,
  setText: (text: string) => void,
  open: boolean
) => {
  const commands = useCommands(thread);
  const [index, setIndex] = useState(0);
  /** The query Escape closed the list on; it opens again once the query changes. */
  const [closedFor, setClosedFor] = useState<string | null>(null);
  const id = useId();
  const match: RegExpExecArray | null = COMMAND_QUERY_RE.exec(text);
  const query = match?.[1];
  const offered =
    query === undefined || query === closedFor || !open
      ? []
      : commands.filter((c) => c.name.startsWith(query.toLowerCase()));
  const complete = (name: string) => setText(`/${name} `);
  const optionId = (i: number) => `${id}-${i}`;
  const shown = offered.length > 0;
  /** The list's keys: arrows move through it, Tab or Enter picks, Escape closes it. Whether it took one. */
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (!shown) {
      return false;
    }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      const step = e.key === "ArrowDown" ? 1 : -1;
      setIndex((i) => (i + step + offered.length) % offered.length);
    } else if (
      (e.key === "Tab" || e.key === "Enter") &&
      !(e.metaKey || e.ctrlKey)
    ) {
      complete((offered[index] ?? offered[0])?.name ?? "");
    } else if (e.key === "Escape") {
      e.stopPropagation();
      setClosedFor(query ?? null);
    } else {
      return false;
    }
    return true;
  };
  return {
    /** The option the arrows are on, for the prompt to say. */
    activeId: shown ? optionId(index) : undefined,
    complete,
    id,
    index,
    offered,
    onKey,
    optionId,
    reset: () => setIndex(0),
  };
};

/** The commands offered, over the prompt, the one the arrows are on filled. */
const CommandList = ({ menu }: { menu: CommandMenu }) =>
  menu.offered.length > 0 ? (
    <div
      className="mx-1 mt-1 flex max-h-56 flex-col overflow-y-auto border-b pb-1"
      id={menu.id}
      role="listbox"
    >
      {menu.offered.map((command, i) => (
        <button
          aria-selected={i === menu.index}
          className={cn(
            "flex flex-col items-start rounded-md px-2 py-1.5 text-left hover:bg-accent",
            i === menu.index && "bg-accent"
          )}
          id={menu.optionId(i)}
          key={command.name}
          onClick={() => menu.complete(command.name)}
          onMouseDown={(e) => e.preventDefault()}
          role="option"
          tabIndex={-1}
          type="button"
        >
          <span className="text-foreground">
            /{command.name}
            {command.argument ? (
              <span className="ml-1.5 text-muted-foreground">
                {command.argument}
              </span>
            ) : null}
          </span>
          <span className="font-body-small text-muted-foreground">
            {command.description}
          </span>
        </button>
      ))}
    </div>
  ) : null;

/**
 * Attach, at the composer's start: what there is to attach (the selection, the page shown, its screenshot),
 * each drawn only when there is one, then pictures or files from disk.
 */
const AttachMenu = ({
  attachShot,
  onAttachShot,
  page,
  selectedChip,
  threadId,
}: {
  attachShot: boolean;
  onAttachShot: (on: boolean) => void;
  page: Page | undefined;
  selectedChip: Chip | null;
  threadId: string;
}) => {
  const picker = useRef<HTMLInputElement>(null);
  return (
    <>
      <DropdownMenu>
        <Tooltip>
          <TooltipTrigger
            render={
              <DropdownMenuTrigger
                render={
                  <Button
                    aria-label="Attach"
                    className="text-muted-foreground"
                    size="icon"
                    variant="ghost"
                  />
                }
              />
            }
          >
            <Paperclip />
          </TooltipTrigger>
          <TooltipContent>Attach</TooltipContent>
        </Tooltip>
        <DropdownMenuContent align="start" className="w-72" side="top">
          {selectedChip || page ? (
            <>
              <DropdownMenuGroup>
                {selectedChip ? (
                  <DropdownMenuItem
                    onClick={() => addChip(threadId, selectedChip)}
                  >
                    <SquareDashedMousePointer />
                    <span className="truncate">
                      {attachLabel(selectedChip)}
                    </span>
                  </DropdownMenuItem>
                ) : null}
                {page ? (
                  <>
                    <DropdownMenuItem
                      onClick={() => addChip(threadId, pageChip(page))}
                    >
                      <AppWindow />
                      <span className="truncate">
                        Attach the page {page.name}
                      </span>
                    </DropdownMenuItem>
                    <DropdownMenuCheckboxItem
                      checked={attachShot}
                      onCheckedChange={onAttachShot}
                    >
                      <Camera />
                      Attach a screenshot of the page
                    </DropdownMenuCheckboxItem>
                  </>
                ) : null}
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
            </>
          ) : null}
          <DropdownMenuItem onClick={() => picker.current?.click()}>
            <FilePlus />
            Attach pictures or files…
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <FilesInput
        onFiles={(picked) => attachFiles(threadId, picked)}
        ref={picker}
      />
    </>
  );
};

/**
 * Why a prompt didn't go, over the composer on a red tint, as a setting's error is said: its icon,
 * the reason in full in red, and Try again under it on the reason's edge, the draft kept to send
 * again.
 */
const SendFailed = ({
  busy,
  message,
  onRetry,
}: {
  busy: boolean;
  message: string;
  onRetry: () => void;
}) => (
  <div
    className="flex gap-2 rounded-lg bg-destructive/10 px-3 py-2 font-body-small text-destructive"
    role="alert"
  >
    <CircleAlert aria-hidden className="mt-0.5 size-3.5 shrink-0" />
    <div className="flex min-w-0 flex-col items-start gap-2">
      <p className="wrap-anywhere">{message}</p>
      {/* An action's label is the foreground's, so hovering it only fills it. */}
      <Button
        className="text-foreground"
        disabled={busy}
        onClick={onRetry}
        size="sm"
        variant="outline"
      >
        Try again
      </Button>
    </div>
  </div>
);

/**
 * Over the composer while a stop goes unconfirmed (ADR 0002): the agent was asked to stop 10
 * seconds ago and is still on its turn. Force stop ends its process and the turn; the next prompt
 * reopens the conversation.
 */
const NotResponding = ({ onForceStop }: { onForceStop: () => void }) => (
  <div
    className="flex gap-2 rounded-lg bg-muted px-3 py-2 font-body-small"
    role="status"
  >
    <CircleAlert aria-hidden className="mt-0.5 size-3.5 shrink-0" />
    <div className="flex min-w-0 flex-col items-start gap-2">
      <p>The agent isn't responding.</p>
      <Button onClick={onForceStop} size="sm" variant="outline">
        Force stop
      </Button>
    </div>
  </div>
);

/**
 * The queue's keys in the composer (ADR 0019): Escape lets an edit go; in an empty composer ⌥↑
 * edits the last queued prompt and ⌘⇧↵ sends the first one now. Whether it took the key.
 */
const onQueueKey = (
  e: KeyboardEvent<HTMLTextAreaElement>,
  thread: Thread,
  editing: boolean,
  empty: boolean
) => {
  // A key that confirms an input method's composition is the text's, not the queue's.
  if (isComposing(e)) {
    return false;
  }
  if (editing) {
    if (e.key !== "Escape") {
      return false;
    }
    cancelQueuedEdit(thread.id);
    return true;
  }
  const queue = thread.queued ?? [];
  const last = queue.at(-1);
  if (!(empty && last)) {
    return false;
  }
  if (e.altKey && e.key === "ArrowUp") {
    editQueued(thread.id, last.id);
    return true;
  }
  if (e.key === "Enter" && e.shiftKey && (e.metaKey || e.ctrlKey)) {
    sendNow(thread.id);
    return true;
  }
  return false;
};

/** Where a follow-up goes: nowhere into a turn that is being stopped. */
const followUpOf = (stopping: boolean, followUp: FollowUp): FollowUp =>
  stopping ? "queue" : followUp;

/** The thread's header names its agent, so the prompt's placeholder says what to write. */
const placeholderOf = (
  running: boolean,
  followUp: FollowUp,
  editing: boolean
) => {
  if (editing) {
    return "Edit the queued prompt…";
  }
  if (running) {
    return followUp === "steer" ? "Steer the agent…" : "Queue a follow-up…";
  }
  return "Describe a change, or type / for commands…";
};

/** Whether ⌘ or Ctrl is held: a send button's click with it does the other follow-up. */
const useModifierHeld = () => {
  const [held, setHeld] = useState(false);
  useEffect(() => {
    const update = (e: globalThis.KeyboardEvent) =>
      setHeld(e.metaKey || e.ctrlKey);
    const release = () => setHeld(false);
    window.addEventListener("keydown", update);
    window.addEventListener("keyup", update);
    window.addEventListener("blur", release);
    return () => {
      window.removeEventListener("keydown", update);
      window.removeEventListener("keyup", update);
      window.removeEventListener("blur", release);
    };
  }, []);
  return held;
};

/**
 * What Send makes at Different or Fresh (ADR 0021): "Make 3 different variations of each", in
 * this chat or a new one; what to attach while there is nothing to vary.
 */
const roundsLabelOf = ({ count, start }: RoundsToSend) => {
  if (count === 0) {
    return "Attach a page or a container to vary";
  }
  const takes = takesForMore();
  const of = count > 1 ? " of each" : "";
  const fresh = start.distance === "fresh";
  return `Make ${takes} ${fresh ? "fresh" : "different"} variations${of} ${fresh ? "in a new chat" : "in this chat"}`;
};

/** The rounds a prompt is sent as: how many things it varies, and where they start from. */
interface RoundsToSend {
  readonly count: number;
  readonly start: StartFrom;
}

/**
 * Send; while the agent works, Stop, and beside it Send now or Queue once there is something to
 * send (ADR 0019): what the send key does, the other a ⌘-click or the other chord away, the label
 * turning while ⌘ is held. Update while a queued prompt is being edited. One button at the
 * composer's corner in each case, so the pickers keep their width. Send is never drawn off: with
 * nothing typed it puts the caret in the prompt, and while a prompt goes (its screenshot taken,
 * the request on its way) it spins.
 */
const SendButtons = ({
  busy,
  canSend,
  editing,
  onSend,
  onStop,
  rounds,
  running,
  stopping,
}: {
  busy: boolean;
  canSend: boolean;
  editing: boolean;
  onSend: (alternate: boolean) => void;
  onStop: () => void;
  /** Set while Send makes rounds of variations rather than sending the prompt. */
  rounds: RoundsToSend | undefined;
  running: boolean;
  /** The turn is being stopped: Queue is all there is. */
  stopping: boolean;
}) => {
  const followUp = useSendKey((s) => s.followUp);
  const sendKey = useSendKey((s) => s.sendKey);
  const held = useModifierHeld();
  const following = running && !editing && !stopping && rounds === undefined;
  const now = following && held ? otherFollowUp(followUp) : followUp;
  const nothingToVary = rounds?.count === 0;
  const { icon: resting, label } = sendLookOf({
    editing,
    following,
    now,
    rounds,
    running,
  });
  const icon = busy ? <Spinner /> : resting;
  return (
    <>
      {running ? <StopButton onStop={onStop} /> : null}
      {running && !(canSend || busy || editing) ? null : (
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                aria-busy={busy}
                aria-label={label}
                // Disabled while there is nothing to vary, and still focusable to say what to attach.
                disabled={nothingToVary}
                focusableWhenDisabled={nothingToVary}
                onClick={(e) => onSend(following && (e.metaKey || e.ctrlKey))}
                size="icon"
              />
            }
          >
            {icon}
          </TooltipTrigger>
          <TooltipContent>
            {label} {nothingToVary ? null : <SendKeyHint />}
            {following ? (
              <span className="block text-muted-foreground">
                {otherFollowUp(followUp) === "steer" ? "Send now" : "Queue"}{" "}
                <Kbd>{chordLabel(alternateChord(sendKey))}</Kbd>
              </span>
            ) : null}
          </TooltipContent>
        </Tooltip>
      )}
    </>
  );
};

/** What Send says and shows: the rounds it makes, the edit it updates, or how the prompt goes. */
const sendLookOf = ({
  editing,
  following,
  now,
  rounds,
  running,
}: {
  editing: boolean;
  following: boolean;
  now: FollowUp;
  rounds: RoundsToSend | undefined;
  running: boolean;
}): { icon: ReactNode; label: string } => {
  if (rounds) {
    return { icon: <ArrowUp />, label: roundsLabelOf(rounds) };
  }
  if (editing) {
    return { icon: <Check />, label: "Update queued prompt" };
  }
  if (following) {
    return now === "steer"
      ? { icon: <ArrowUp />, label: "Send now" }
      : { icon: <ListPlus />, label: "Queue" };
  }
  if (running) {
    return { icon: <ListPlus />, label: "Queue" };
  }
  return { icon: <ArrowUp />, label: "Send" };
};

const chipTitle = (chip: Chip) => {
  if (chip.kind === "board") {
    return `${boardChipLabel(chip)} · ${chip.file}`;
  }
  if (chip.kind === "image") {
    return chip.name;
  }
  if (chip.kind === "text") {
    return `${chip.name} · ${sizeLabel(chip.size)}`;
  }
  return chip.kind === "node" ? `${chip.name} · ${chip.file}` : chip.file;
};

/** The + menu's entry that attaches what is selected, or picked on a board. */
const attachLabel = (chip: Chip | null) => {
  if (chip?.kind === "board") {
    return `Attach ${boardChipLabel(chip)}`;
  }
  return chip ? `Attach ${chip.name}` : "Attach the selection";
};

/** A board's chip's icon: a palette for tokens, type for a text style, a component, a page of text. */
const BoardIcon = ({ chip }: { chip: Chip & { kind: "board" } }) => {
  switch (chip.pick) {
    case "textStyle":
      return <Type />;
    case "guideline":
      return <BookText />;
    case "pattern":
      return <Workflow />;
    case "systemComponent":
    case "appComponent":
      return <Component />;
    default:
      return <Palette />;
  }
};

/** The icon a chip leads with: a page, a component, an element, a board's pick, a file. */
const ChipIcon = ({ chip, component }: { chip: Chip; component: boolean }) => {
  if (chip.kind === "board") {
    return <BoardIcon chip={chip} />;
  }
  if (chip.kind === "text") {
    return <FileText />;
  }
  if (chip.kind === "page") {
    return <AppWindow />;
  }
  return component ? <Component /> : <SquareDashedMousePointer />;
};

const isImage = (chip: Chip): chip is ImageChip => chip.kind === "image";

/**
 * An attachment of the next prompt: a raised tag with its icon, an element, a component, a page
 * or a board's pick, its whole name and file in its tooltip.
 */
const AttachmentChip = ({
  chip,
  onRemove,
}: {
  chip: Chip;
  onRemove: () => void;
}) => {
  const component =
    (chip.kind === "node" && chip.component) ||
    (chip.kind === "board" &&
      (chip.pick === "systemComponent" || chip.pick === "appComponent"));
  return (
    <ChipTag
      icon={<ChipIcon chip={chip} component={component} />}
      name={chip.kind === "board" ? boardChipLabel(chip) : chip.name}
      onRemove={onRemove}
      tip={chipTitle(chip)}
    />
  );
};
