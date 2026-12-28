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
  ArrowUp,
  Camera,
  Check,
  CircleAlert,
  ListPlus,
  Paperclip,
} from "lucide-react";
import {
  type KeyboardEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import {
  Menu,
  MenuCheckboxItem,
  MenuContent,
  MenuGroup,
  MenuItem,
  MenuSeparator,
  MenuTrigger,
} from "@/components/ui/menu";
import { Spinner } from "@/components/ui/spinner";
import { createTokenInputController } from "@/components/ui/token-input";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/cn";
import { frameOf } from "../canvas/editor-frame.ts";
import { frameIdOf } from "../canvas/presentation.tsx";
import { ChipTag } from "../components/chip.tsx";
import { composerBox } from "../components/composer-style.ts";
import { FileDropBox, useFilePicker } from "../components/file-drop.tsx";
import { ImageThumb } from "../components/image-thumb.tsx";
import { WorkDots } from "../components/work-dots.tsx";
import { useSelectedChip } from "../lib/add-to-chat.ts";
import { holdingQuestionOf, waitsForPerson } from "../lib/answers.ts";
import { boardChipLabel } from "../lib/board-chip.ts";
import type { ImageChip } from "../lib/file-chips.ts";
import { facesDeclared } from "../lib/fonts.ts";
import { chordLabel } from "../lib/keys.ts";
import { pickByNumber } from "../lib/pick-by-number.ts";
import { pastQuestion } from "../lib/thread-actions.ts";
import { threadView } from "../lib/thread-view.ts";
import { useAgents } from "../state/agents.ts";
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
import { AttachmentChip } from "./prompt-chip.tsx";
import { PromptText, usePromptValue } from "./prompt-text.tsx";
import { ChangedReview } from "./review-level.tsx";
import { ModelPicker } from "./thread-pickers.tsx";
import { SendKeyHint, StopButton } from "./thread-questions.tsx";
import { QueuedPrompts, sendNow } from "./thread-queue.tsx";
import { ChangedSkills } from "./thread-skills.tsx";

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
  // The picture waits for the faces the page has: one just declared is not among them yet.
  await facesDeclared();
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
  const [field] = useState(createTokenInputController);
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
    if (placed > 0) {
      field.focus({ at: "end" });
    }
  }, [placed, field]);
  const chips = useChips(thread.id);
  const commands = useCommands(thread);
  const prompt = usePromptValue(thread.id, text, chips, commands);
  const [attachShot, setAttachShot] = useState(false);
  const [busy, setBusy] = useState(false);
  /** How the last prompt was sent, the other follow-up or not: Try again sends it the same way. */
  const lastAlternate = useRef(false);
  /** How many went from here: each sends one ring through the box. */
  const [sends, setSends] = useState(0);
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
  const preferred = useSendKey((s) => s.followUp);
  // Pictures show as themselves, over the chips of the places the prompt is about and its files;
  // a place named in the text is there already.
  const images = chips.filter(isImage);
  const tags = chips.filter(
    (chip) => !(isImage(chip) || prompt.named.has(chipKey(chip)))
  );
  const workspace = useEditor((s) => s.workspace);
  const canvas = useEditor((s) => s.canvas);
  const shotFrame = shotFrameOf(workspace, canvas, page);
  const { busy: running, unresponsive } = threadView(thread);
  // A turn being stopped takes nothing more: what is sent then waits in the queue.
  const stopping = isStopping(thread.status);
  // The agent holds its turn for an answer: what is sent goes into the turn, and lets it go on.
  const asked = useAgents(
    (s) => holdingQuestionOf(s.items[thread.id] ?? []) !== null
  );
  // A permission holds the turn too, but what is typed is no answer to it.
  const waiting = useAgents((s) => waitsForPerson(s.items[thread.id] ?? []));
  const followUp = asked ? "steer" : preferred;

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
    if (!sent.trim()) {
      field.focus();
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
    setSends((n) => n + 1);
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
    const way = followUpOf(
      stopping,
      alternate ? otherFollowUp(followUp) : followUp
    );
    const request = () =>
      api().request("threads.prompt", {
        attachments,
        ...(running && { followUp: way }),
        text: sent,
        threadId: thread.id,
      });
    await (way === "steer" ? pastQuestion(thread.id, request) : request());
    // A queued prompt opened for editing while it went has the composer: what was sent is
    // taken off the draft set aside for it instead.
    if (clearedAside(thread.id, sent, sentChips)) {
      return;
    }
    // What was typed while it went is the next prompt, and stays.
    setText((current) => (current === sent ? "" : current));
    clearChips(thread.id, sentChips);
  };

  const onPromptKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    // The menu at the caret took it (the arrows, Enter, Escape), or the text did: not the canvas's.
    // It takes ⌘↵ too and does nothing with it, which sends.
    if (e.defaultPrevented && !isModEnter(e)) {
      e.stopPropagation();
      return;
    }
    const empty = text.trim() === "" && chips.length === 0;
    if (
      onQueueKey(e, thread, editing, empty) ||
      (empty && !editing && pickByNumber(e, thread.id))
    ) {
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
  const cancel = () =>
    api().request("threads.cancel", { threadId: thread.id }).catch(reportError);
  const attach = (files: File[]) => attachFiles(thread.id, files);
  const forceStop = () =>
    api()
      .request("threads.forceStop", { threadId: thread.id })
      .catch(reportError);

  const picker = useFilePicker();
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
        {/* What is sent next, on the box it goes back to when it is edited. */}
        <QueuedPrompts thread={thread} />
        <FileDropBox
          className={cn(composerBox, "relative z-1")}
          data-composer
          hint="Drop to attach"
          onFiles={attach}
          picker={picker}
        >
          <ComposerDots
            sends={sends}
            typing={text.trim() !== ""}
            working={running && !waiting && !stopping}
          />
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
          <PromptText
            chips={chips}
            commands={commands}
            controller={field}
            onFiles={attach}
            onKeyDown={onPromptKeyDown}
            placeholder={placeholderOf(
              running,
              followUpOf(stopping, followUp),
              editing,
              waiting && !stopping
            )}
            prompt={prompt}
          />
          {/* Attach at the start, with what this chat does otherwise than the project; the pickers of how it is done, then Send, at the end. */}
          <div className="@container flex min-w-0 items-center gap-0.5 p-2 pt-0">
            <AttachMenu
              attachShot={attachShot}
              onAttachShot={setAttachShot}
              onPickFiles={() => picker.open()}
              page={page}
              selectedChip={selectedChip}
              threadId={thread.id}
            />
            <ChangedSkills thread={thread} />
            <ChangedReview thread={thread} />
            <div className="min-w-1 flex-1" />
            <ModelPicker thread={thread} />
            <div className="flex shrink-0 items-center gap-1">
              <SendButtons
                busy={busy}
                canSend={Boolean(text.trim())}
                editing={editing}
                followUp={followUp}
                onSend={send}
                onStop={cancel}
                running={running}
                stopping={stopping}
              />
            </div>
          </div>
        </FileDropBox>
      </div>
    </div>
  );
};

/**
 * The agent's dots behind the message box (ADR 0019): a ring out of Send as a message goes, then
 * the wave while the agent works, faint behind the row of controls, whose names are read over it.
 * They leave while the person types, and at rest there are none.
 */
const ComposerDots = ({
  sends,
  typing,
  working,
}: {
  sends: number;
  typing: boolean;
  working: boolean;
}) => (
  <span
    aria-hidden="true"
    className="pointer-events-none absolute inset-0 -z-1 overflow-hidden rounded-[inherit] text-working"
  >
    <span
      className={cn(
        "absolute inset-0 transition-opacity duration-500 [mask-image:linear-gradient(to_top,rgb(0_0_0/0.25)_2.25rem,#000_3.25rem,transparent_90%)]",
        working && !typing ? "opacity-80" : "opacity-0"
      )}
    >
      {working ? <WorkDots moment="work" /> : null}
    </span>
    {sends > 0 ? (
      <WorkDots
        className="[--ring-x:calc(100%-1.5rem)] [--ring-y:calc(100%-1.5rem)]"
        key={sends}
        moment="send"
      />
    ) : null}
  </span>
);

/**
 * Attach, at the composer's start: what there is to attach (the selection, the page shown, its screenshot),
 * each drawn only when there is one, then pictures or files from disk.
 */
const AttachMenu = ({
  attachShot,
  onAttachShot,
  onPickFiles,
  page,
  selectedChip,
  threadId,
}: {
  attachShot: boolean;
  onAttachShot: (on: boolean) => void;
  onPickFiles: () => void;
  page: Page | undefined;
  selectedChip: Chip | null;
  threadId: string;
}) => (
  <Menu>
    <Tooltip>
      <TooltipTrigger
        render={
          <MenuTrigger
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
    <MenuContent align="start" className="w-72" side="top">
      {selectedChip || page ? (
        <>
          <MenuGroup>
            {selectedChip ? (
              <MenuItem onSelect={() => addChip(threadId, selectedChip)}>
                <span className="truncate">{attachLabel(selectedChip)}</span>
              </MenuItem>
            ) : null}
            {page ? (
              <>
                <MenuItem onSelect={() => addChip(threadId, pageChip(page))}>
                  <span className="truncate">Attach the page {page.name}</span>
                </MenuItem>
                <MenuCheckboxItem
                  checked={attachShot}
                  onCheckedChange={onAttachShot}
                >
                  Attach a screenshot of the page
                </MenuCheckboxItem>
              </>
            ) : null}
          </MenuGroup>
          <MenuSeparator />
        </>
      ) : null}
      <MenuItem onSelect={onPickFiles}>Attach pictures or files…</MenuItem>
    </MenuContent>
  </Menu>
);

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

const isModEnter = (e: KeyboardEvent<HTMLElement>) =>
  e.key === "Enter" && (e.metaKey || e.ctrlKey);

/**
 * The queue's keys in the composer (ADR 0019): Escape lets an edit go; in an empty composer ⌥↑
 * edits the last queued prompt and ⌘⇧↵ sends the first one now. Whether it took the key.
 */
const onQueueKey = (
  e: KeyboardEvent<HTMLElement>,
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
  editing: boolean,
  waiting: boolean
) => {
  if (editing) {
    return "Edit the queued prompt…";
  }
  if (waiting) {
    return followUp === "steer"
      ? "Answer above, or say something else…"
      : "Answer above, or queue a follow-up…";
  }
  if (running) {
    return followUp === "steer" ? "Steer the agent…" : "Queue a follow-up…";
  }
  return "Describe a change, or type @, # or /…";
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
  followUp,
  onSend,
  onStop,
  running,
  stopping,
}: {
  busy: boolean;
  canSend: boolean;
  editing: boolean;
  /** Where what is sent goes while the agent works, unless ⌘ is held. */
  followUp: FollowUp;
  onSend: (alternate: boolean) => void;
  onStop: () => void;
  running: boolean;
  /** The turn is being stopped: Queue is all there is. */
  stopping: boolean;
}) => {
  const sendKey = useSendKey((s) => s.sendKey);
  const held = useModifierHeld();
  const following = running && !editing && !stopping;
  const now = following && held ? otherFollowUp(followUp) : followUp;
  let label = "Send";
  let icon = <ArrowUp />;
  if (editing) {
    label = "Update queued prompt";
    icon = <Check />;
  } else if (following) {
    label = now === "steer" ? "Send now" : "Queue";
    icon = now === "steer" ? <ArrowUp /> : <ListPlus />;
  } else if (running) {
    label = "Queue";
    icon = <ListPlus />;
  }
  if (busy) {
    icon = <Spinner />;
  }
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
                onClick={(e) => onSend(following && (e.metaKey || e.ctrlKey))}
                size="icon"
              />
            }
          >
            {icon}
          </TooltipTrigger>
          <TooltipContent>
            {label} <SendKeyHint />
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

/** The + menu's entry that attaches what is selected, or picked on a board. */
const attachLabel = (chip: Chip | null) => {
  if (chip?.kind === "board") {
    return `Attach ${boardChipLabel(chip)}`;
  }
  return chip ? `Attach ${chip.name}` : "Attach the selection";
};

const isImage = (chip: Chip): chip is ImageChip => chip.kind === "image";
