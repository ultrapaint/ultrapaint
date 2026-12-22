/**
 * Add to chat: the element, or what is picked on a board, goes to the open thread's composer as a
 * chip, or to a new thread when the chat shows the list or one is asked for. The chat opens on
 * it; nothing is sent. Taking it back out removes the chip. Only what is added goes with a
 * prompt: the selection alone never does (ADR 0019).
 */
import type { BoardAttachment, Thread } from "@ultrapaint/contracts/threads";
import { useMemo } from "react";
import { useVectorEdit } from "../canvas/vector-edit.ts";
import { selectedPointsText } from "../canvas/vector-edit-model.ts";
import { useAgents } from "../state/agents.ts";
import {
  addChip,
  type Chip,
  canvasOfFile,
  chipOfSelection,
  nodeChip,
  nodeKey,
  removeChip,
  useAttachments,
} from "../state/attachments.ts";
import { boardOpen, pickOf, useBoard } from "../state/board.ts";
import { useComponents } from "../state/components.ts";
import { useDesignSystem } from "../state/design-system.ts";
import { nodeIn, useDocuments } from "../state/documents.ts";
import { type Selection, useEditor } from "../state/editor.ts";
import { useIsolation } from "../state/isolation.ts";
import { showLeftPanel } from "../state/panels.ts";
import { usePatterns } from "../state/patterns.ts";
import { useProject } from "../state/project.ts";
import {
  type BoardFacts,
  boardChipOf,
  designSystemChips,
} from "./board-chip.ts";
import { isAttached } from "./chat-link.ts";
import { textChip } from "./file-chips.ts";
import { reveal } from "./reveal.ts";
import { createThread } from "./start-thread.ts";

type AgentsState = ReturnType<typeof useAgents.getState>;

/** The thread open in the chat, if one is: the one an element added now goes to. */
const openThreadOf = ({
  current,
  threads,
  view,
}: AgentsState): Thread | null =>
  view === "thread" ? (threads.find((t) => t.id === current) ?? null) : null;

const openThread = () => openThreadOf(useAgents.getState());

/** Whether every one of `targets` is attached to thread `open`'s next prompt. */
const allIn = (
  byThread: Record<string, readonly Chip[]>,
  open: string | null,
  targets: readonly Selection[]
) => targets.length > 0 && targets.every((t) => isAttached(byThread, open, t));

const listOf = (selection: Selection | readonly Selection[]) =>
  Array.isArray(selection) ? selection : [selection as Selection];

export const addToChat = (
  selection: Selection | readonly Selection[],
  options: { readonly newThread?: boolean } = {}
) =>
  addChipsToChat(
    [
      ...listOf(selection).flatMap((s) => {
        const chip = chipOfSelection(s);
        return chip ? [chip] : [];
      }),
      ...pointsChipOf(listOf(selection)),
    ],
    options
  );

/**
 * The points selected in the vector being edited, as a text chip beside the vector's, when that
 * vector is among what is added: "round these corners" is about exactly them (ADR 0027).
 */
const pointsChipOf = (selection: readonly Selection[]) => {
  const { layers, selected, target } = useVectorEdit.getState();
  const editing =
    target !== null &&
    selection.some(
      (s) => s.frame === target.frame && s.nodeId === target.nodeId
    );
  const text = editing ? selectedPointsText(layers, selected) : "";
  return text === ""
    ? []
    : [
        textChip(
          "Selected points",
          `Points selected in edit mode, by path and index in the path's \`d\`, in the view box:\n${text}\n`
        ),
      ];
};

/** Chips to the open thread's composer, or a new thread's; a board's pick goes this way. */
export const addChipsToChat = async (
  chips: readonly Chip[],
  { newThread = false }: { readonly newThread?: boolean } = {}
) => {
  if (chips.length === 0) {
    return;
  }
  const thread = (newThread ? null : openThread()) ?? (await createThread());
  if (!thread) {
    return;
  }
  for (const chip of chips) {
    addChip(thread.id, chip);
  }
  await showLeftPanel({ chat: thread.id });
};

/** What a board's chips say, as the stores have it now; null before the project's settings are read. */
const useBoardFacts = (): BoardFacts | null => {
  const ds = useDesignSystem((s) => s.designSystem);
  const document = useDesignSystem((s) => s.document);
  const catalogue = useComponents((s) => s.catalogue);
  const components = useComponents((s) => s.components);
  const designsDir = useProject((s) => s.settings?.designsDir);
  const editedOn = useIsolation((s) => s.isolated?.frame ?? null);
  const patterns = usePatterns((s) => s.entries);
  return useMemo(
    () =>
      designsDir === undefined
        ? null
        : {
            catalogue,
            components,
            designsDir,
            document,
            ds,
            editedOn,
            patterns,
          },
    [ds, document, catalogue, components, designsDir, editedOn, patterns]
  );
};

/**
 * The chip of what is picked on the board view open; null on the page canvas and where a board
 * has nothing to tell.
 */
export const useBoardChip = (): BoardAttachment | null => {
  const open = useBoard((s) => boardOpen(s.open));
  const pick = useBoard(pickOf);
  const facts = useBoardFacts();
  return useMemo(
    () => (open && facts ? boardChipOf(open, pick, facts) : null),
    [open, pick, facts]
  );
};

/** The chips of the design system's components, text styles and tokens; null before it is known. */
export const useDesignSystemChips = () => {
  const facts = useBoardFacts();
  return useMemo(() => (facts ? designSystemChips(facts) : null), [facts]);
};

/**
 * The chip of what is selected, as the composer's Attach offers it: the element selected on the
 * canvas, or else what is picked on a board. Null when nothing is.
 */
export const useSelectedChip = (): Chip | null => {
  const selection = useEditor((s) => s.selection);
  const selectedNode = useDocuments((s) =>
    selection
      ? nodeIn(
          s.docs,
          useEditor.getState().canvas,
          selection.frame,
          selection.nodeId
        )
      : null
  );
  const boardChip = useBoardChip();
  return (
    (selection && selectedNode ? nodeChip(selection, selectedNode) : null) ??
    boardChip
  );
};

/** Takes elements back out of the open thread's composer. */
export const removeFromChat = (selection: Selection | readonly Selection[]) => {
  const thread = openThread();
  if (!thread) {
    return;
  }
  for (const s of listOf(selection)) {
    removeChip(thread.id, nodeKey(s.frame, s.nodeId));
  }
};

/**
 * Whether every one of `targets` is attached to the open thread's next prompt (ADR 0019): then
 * the chat button and S-click take them out; else they add the rest. Nothing is in a chat while
 * none is open.
 */
export const useInChat = (targets: readonly Selection[]) => {
  const open = useAgents((s) => openThreadOf(s)?.id ?? null);
  return useAttachments((s) => allIn(s.byThread, open, targets));
};

/**
 * Adds `targets` to the open chat, or to a new one when none is open, or takes them back out once
 * every one of them is in it: what the chat button and S-click do (ADR 0019).
 */
export const toggleInChat = (targets: Selection | readonly Selection[]) => {
  const list = listOf(targets);
  const open = openThread()?.id ?? null;
  return allIn(useAttachments.getState().byThread, open, list)
    ? removeFromChat(list)
    : addToChat(list);
};

/**
 * Brings a thread's scope into view on the canvas, selected: its page, or its node, on whichever
 * canvas it is.
 */
export const showScope = (thread: Thread) => {
  const { scope } = thread;
  if (!scope) {
    return;
  }
  const page = useProject.getState().pages.find((p) => p.file === scope.file);
  if (scope.nodeId === undefined) {
    return page ? reveal({ page: page.id }) : undefined;
  }
  if (page) {
    return reveal({ frame: page.id, nodeId: scope.nodeId });
  }
  // A node beside the pages: the scope names its canvas's own file.
  const canvas = canvasOfFile(scope.file);
  return canvas === null ? undefined : reveal({ canvas, nodeId: scope.nodeId });
};
