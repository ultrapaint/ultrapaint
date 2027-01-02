import { Schema } from "effect";
import { Rpc, RpcGroup } from "effect/rpc";
import { CanvasId, FileId } from "./base.ts";
import {
  Comment,
  CommentList,
  CreateCommentInput,
  ReplyInput,
  UpdateCommentInput,
} from "./comments.ts";
import {
  ComponentChange,
  ComponentEntry,
  ComponentList,
} from "./components.ts";
import {
  DesignFinding,
  DesignSystem,
  DesignSystemState,
} from "./design-system.ts";
import { DesignSystemEditInput } from "./design-system-edit.ts";
import {
  DefineMode,
  DesignSystemSetup,
  MappingChange,
  RestoreEntry,
  SetupStepId,
  UsageInventory,
  UsageMapping,
} from "./design-system-setup.ts";
import {
  AppliedChanges,
  ApplyInput,
  CrossAlign,
  DesignNode,
  DocumentChange,
  DocumentState,
} from "./document.ts";
import { UndoResult, UndoState } from "./edit.ts";
import {
  AgentFailure,
  BadRequest,
  CommandFailed,
  Conflict,
  ForbiddenPath,
  NotConfigured,
  NotFound,
  Stale,
} from "./errors.ts";
import { GitCommitInput, GitCommitResult, GitStatus } from "./git.ts";
import {
  ImplementationChanges,
  ImplementationItem,
  ImplementationList,
  ImplementationTarget,
} from "./implementation.ts";
import { OutsideAgentConnected, OutsideAgents } from "./outside-agents.ts";
import {
  Canvas,
  CanvasLayout,
  FrameLayout,
  OtherPng,
  Page,
  PageCompanion,
  PageCompanions,
  PageList,
  PagePngsProgress,
  PagePngsRedrawn,
  PlaceInput,
  SavedAnimation,
  UploadAssetInput,
} from "./pages.ts";
import { PatternList } from "./patterns.ts";
import { LogLine, ProjectInfo } from "./project.ts";
import { ReviewSettings } from "./review.ts";
import { ScreenshotRequest, ScreenshotResult } from "./screenshots.ts";
import {
  PersistInput,
  PersistResult,
  SavedOnChange,
  Settings,
  SettingsValidation,
  UserProfile,
} from "./settings.ts";
import {
  CreateDesignsInput,
  CreateDesignsResult,
  ScaffoldInput,
  ScaffoldResult,
  SetupSuggestions,
} from "./setup.ts";
import { SkillInstallFolder, SkillList } from "./skills.ts";
import {
  FileDiff,
  History,
  HistoryPoint,
  PageChange,
  PendingEdits,
  PointView,
} from "./snapshots.ts";
import {
  CodeSource,
  CopyState,
  DesignsMove,
  DesignsMoved,
  DesignsPlace,
  KeyKeeping,
  ProjectFile,
} from "./sources.ts";
import {
  SyncPlan,
  TokenComparison,
  TokenDecision,
  TokenMatchInput,
  TokenSourceKind,
} from "./sync.ts";
import { TaskRequest } from "./tasks.ts";
import {
  AgentConfig,
  AgentEdited,
  AgentEvent,
  AgentFocus,
  AgentOptions,
  AgentTerminalOutput,
  Answers,
  BuiltInAgentId,
  ChatDefaults,
  McpConnection,
  PromptInput,
  QueuedEdit,
  QueuedPrompt,
  SandboxStatus,
  SlashCommand,
  Thread,
  ThreadItem,
  ThreadPurpose,
  ThreadStreamItem,
} from "./threads.ts";
import {
  DocumentVariations,
  VariationRound,
  VariationsList,
  VariationTarget,
} from "./variations.ts";

const PagesError = Schema.Union([
  NotConfigured,
  NotFound,
  Conflict,
  ForbiddenPath,
  BadRequest,
  // Page changes go through the edit journal, which reports files changed behind its back.
  Stale,
]);
const EditError = Schema.Union([
  NotConfigured,
  NotFound,
  ForbiddenPath,
  Stale,
  Conflict,
  BadRequest,
]);
const ThreadError = Schema.Union([
  NotConfigured,
  NotFound,
  Conflict,
  ForbiddenPath,
  AgentFailure,
]);
const GitError = Schema.Union([NotConfigured, ForbiddenPath, CommandFailed]);
/** Writing to git with the project's git setting off is a BadRequest. */
const GitWriteError = Schema.Union([
  NotConfigured,
  ForbiddenPath,
  CommandFailed,
  BadRequest,
]);
const HistoryError = Schema.Union([NotConfigured, NotFound, ForbiddenPath]);
/** A step out of order, or a snapshot that cannot be taken or put back, is a BadRequest. */
const SetupError = Schema.Union([
  NotConfigured,
  BadRequest,
  CommandFailed,
  ForbiddenPath,
  NotFound,
]);
const SetupStepRef = { step: SetupStepId };

const ThreadRef = { threadId: FileId };
/**
 * The id the editor made for a request that changes a thread (ADR 0019): the server answers a
 * request it has already handled with the result it gave the first time, so one sent again acts
 * once.
 */
const Command = { commandId: Schema.optional(Schema.String) };

/** Where a node sits, as design-document's `ParentPlace` says it. */
const ParentPlace = Schema.Struct({
  across: Schema.optional(CrossAlign),
  hugs: Schema.optional(Schema.Boolean),
  parent: Schema.Literals(["row", "column", "group", "block", "free"]),
  tall: Schema.optional(Schema.Boolean),
  wraps: Schema.optional(Schema.Boolean),
});

/**
 * What a node's code is written as (`code.write`): JSX with the application's components, or
 * HTML that needs nothing of it (ADR 0010).
 */
export const CodeFormat = Schema.Literals(["tsx", "html"]);
export type CodeFormat = typeof CodeFormat.Type;

/** Every request the editor can make. Tags are the method names the editor already uses. */
/** A node selected in the editor: the reference the tools take (`/vibe#c_1`), and its name. */
export const SelectedNode = Schema.Struct({
  name: Schema.String,
  ref: Schema.String,
});
export type SelectedNode = typeof SelectedNode.Type;

const requestRpcs = [
  Rpc.make("settings.set", { payload: Settings, success: SettingsValidation }),
  // Only while nothing is saved: writes the configuration file and keeps saving from then on.
  Rpc.make("settings.persist", {
    error: Schema.Union([BadRequest, Conflict]),
    payload: PersistInput,
    success: PersistResult,
  }),

  // The project's settings file and who gets the project from it, as git sees it now (ADR 0028).
  Rpc.make("settings.projectFile", {
    success: Schema.NullOr(ProjectFile),
  }),
  // Where this person's keys are kept: the keychain, or files that are not encrypted (ADR 0028).
  Rpc.make("settings.keyKeeping", { success: KeyKeeping }),
  // Refresh: the copy of a git or S3 reference made again, and what it is now (ADR 0028).
  Rpc.make("settings.refreshReference", {
    error: BadRequest,
    payload: { name: Schema.String },
    success: CopyState,
  }),

  // Move…: what a move of the designs to a place would do, and the move (ADR 0028).
  Rpc.make("settings.planMove", {
    error: BadRequest,
    payload: { place: DesignsPlace },
    success: DesignsMove,
  }),
  Rpc.make("settings.moveDesigns", {
    error: Schema.Union([BadRequest, Conflict]),
    payload: { place: DesignsPlace },
    success: DesignsMoved,
  }),

  // A folder as a code source of the project, its applications detected, to add (ADR 0028).
  Rpc.make("settings.codeSource", {
    error: BadRequest,
    payload: { folder: Schema.String },
    success: CodeSource,
  }),
  // A shared code source cloned into a folder of the person's choosing: the clone's folder.
  Rpc.make("settings.cloneCode", {
    error: BadRequest,
    payload: { into: Schema.String, remote: Schema.String },
    success: Schema.String,
  }),
  // A clone the person has, checked against the code source's remote: its top folder.
  Rpc.make("settings.locateCode", {
    error: BadRequest,
    payload: { folder: Schema.String, remote: Schema.String },
    success: Schema.String,
  }),

  // A configuration file still under its earlier name takes the current one; returns its path.
  Rpc.make("settings.renameConfig", {
    error: Schema.Union([BadRequest, Conflict]),
    success: Schema.String,
  }),

  // First-run setup: what the repository looks like, and a designs directory to start in.
  Rpc.make("setup.detect", {
    error: BadRequest,
    payload: { repoPath: Schema.String },
    success: SetupSuggestions,
  }),
  /** A new application where the repository has none, Figma's tokens its theme when imported. */
  Rpc.make("setup.scaffold", {
    error: Schema.Union([BadRequest, ForbiddenPath]),
    payload: ScaffoldInput,
    success: ScaffoldResult,
  }),
  Rpc.make("setup.createDesigns", {
    error: Schema.Union([BadRequest, ForbiddenPath]),
    payload: CreateDesignsInput,
    success: CreateDesignsResult,
  }),

  Rpc.make("project.info", { success: ProjectInfo }),
  /**
   * The images of the project offered as its icon (ADR 0005): its favicons and app icons where
   * they are kept, each by its path from the project's folder.
   */
  Rpc.make("project.images", {
    error: NotConfigured,
    success: Schema.Array(Schema.String),
  }),
  Rpc.make("logs.recent", { success: Schema.Array(LogLine) }),

  Rpc.make("pages.list", { error: NotConfigured, success: PageList }),
  /** A page named as typed, its file that name made safe, serving a URL when one is given. */
  Rpc.make("pages.create", {
    error: PagesError,
    payload: {
      canvas: CanvasId,
      name: Schema.String,
      route: Schema.optional(Schema.String),
      template: Schema.optional(Schema.String),
    },
    success: Page,
  }),
  /** Renames the page: its file and its states' move, its URL stays. */
  Rpc.make("pages.rename", {
    error: PagesError,
    payload: { id: Schema.String, name: Schema.String },
    success: Page,
  }),
  /** The URL the page serves in the presentation from now on; null takes it off. */
  Rpc.make("pages.setRoute", {
    error: PagesError,
    payload: { id: Schema.String, route: Schema.NullOr(Schema.String) },
    success: Page,
  }),
  Rpc.make("pages.duplicate", {
    error: PagesError,
    payload: { id: Schema.String },
    success: Page,
  }),
  /** Deletes the pages, and their states with a base page: one undo step. */
  Rpc.make("pages.delete", {
    error: PagesError,
    payload: { ids: Schema.Array(Schema.String) },
  }),
  /** The pages' briefs and PNGs as they are (ADR 0009). */
  Rpc.make("pages.companions", { error: PagesError, success: PageCompanions }),
  /**
   * Draws every page's PNG that is not up to date again (ADR 0009), saying how far it is with
   * `pagePngs`. A PNG Ultrapaint did not save stays unless `replace` names it as it still is.
   */
  Rpc.make("pages.redrawPngs", {
    error: PagesError,
    payload: { replace: Schema.Array(OtherPng) },
    success: PagePngsRedrawn,
  }),
  /**
   * Removes the briefs, or the PNGs, the editor wrote of the pages, and no file it did not:
   * for a setting turned off. Answers with how many went, and how many could not be removed.
   */
  Rpc.make("pages.removeCompanions", {
    error: PagesError,
    payload: { kind: PageCompanion },
    success: Schema.Struct({ left: Schema.Number, removed: Schema.Number }),
  }),
  /**
   * The page drawn again in a state (ADR 0017): a copy of it in the file of the state
   * (`orders@empty.page.json`), with its frame beside the page's, the state listed in the
   * canvas's `states`.
   */
  Rpc.make("pages.createState", {
    error: PagesError,
    payload: { id: Schema.String, state: Schema.String },
    success: Page,
  }),
  /**
   * Pages copied, or moved, into another canvas with the same URLs, their frames where they
   * were. The target is a canvas, or one to create with that name. Refused when the target has a
   * page of the same file, or serving one of the URLs, already.
   */
  Rpc.make("pages.copyTo", {
    error: PagesError,
    payload: {
      ids: Schema.Array(Schema.String),
      move: Schema.Boolean,
      target: Schema.Union([
        Schema.Struct({ canvas: CanvasId }),
        Schema.Struct({ name: Schema.String }),
      ]),
    },
    success: Schema.Array(Page),
  }),

  Rpc.make("canvases.create", {
    error: PagesError,
    payload: { name: Schema.String },
    success: Canvas,
  }),
  /** What the canvas is called; its directory, and every link into it, stay. */
  Rpc.make("canvases.rename", {
    error: PagesError,
    payload: { id: CanvasId, name: Schema.String },
    success: Canvas,
  }),
  /** A copy of everything the canvas holds, pages, layout and own assets, under a new name. */
  Rpc.make("canvases.duplicate", {
    error: PagesError,
    payload: { id: CanvasId, name: Schema.String },
    success: Canvas,
  }),
  /** The canvas's pages, layout and comments; the last canvas stays. */
  Rpc.make("canvases.delete", {
    error: PagesError,
    payload: { id: CanvasId },
  }),
  Rpc.make("canvases.reorder", {
    error: PagesError,
    payload: { order: Schema.Array(Schema.String) },
  }),
  Rpc.make("canvas.get", {
    error: PagesError,
    payload: { canvas: CanvasId },
    success: CanvasLayout,
  }),
  /**
   * Saves where the pages' frames sit; the canvas's nodes change through `documents.apply`, and
   * pages and nodes moved or sized together through `canvas.place`.
   */
  Rpc.make("canvas.set", {
    error: PagesError,
    payload: {
      canvas: CanvasId,
      frames: Schema.Record(Schema.String, FrameLayout),
    },
  }),
  /**
   * Saves pages' frames and nodes of the canvas placed together, over what is saved, all of them or
   * none: one undo step (ADR 0024). A page or a node gone meanwhile is left out; answered with what
   * changed in the canvas's document, as `documents.apply` does.
   */
  Rpc.make("canvas.place", {
    error: EditError,
    payload: PlaceInput,
    success: Schema.Struct({ changes: Schema.Array(DocumentChange) }),
  }),
  /**
   * Saves the canvas's saved animations as the editor has them, in their order, over the ones
   * saved: one undo step, named by `label`, when anything changed (ADR 0012).
   */
  Rpc.make("canvas.setAnimations", {
    error: PagesError,
    payload: {
      animations: Schema.Array(SavedAnimation),
      canvas: CanvasId,
      label: Schema.String,
    },
  }),
  /** Saves an image into the shared assets; the node that shows it is inserted separately. */
  Rpc.make("assets.upload", {
    error: EditError,
    payload: UploadAssetInput,
    success: Schema.Struct({
      /** What an image node's `src` holds: `assets/<file>`. */
      src: Schema.String,
    }),
  }),

  /** Every document of a canvas: its pages and its loose nodes. */
  Rpc.make("documents.list", {
    error: PagesError,
    payload: { canvas: CanvasId },
    success: Schema.Array(DocumentState),
  }),
  Rpc.make("documents.get", {
    error: PagesError,
    payload: { doc: Schema.String },
    success: DocumentState,
  }),
  /**
   * Operations on one or several documents, as one undo step; answered with what changed in
   * each, as the event says it (ADR 0015).
   */
  Rpc.make("documents.apply", {
    error: EditError,
    payload: ApplyInput,
    success: AppliedChanges,
  }),

  Rpc.make("designSystem.get", {
    error: NotConfigured,
    success: DesignSystemState,
  }),
  /**
   * The design system changed by the editor's operations (ADR 0016), in order, as one undo
   * step, with the documents' edits or the component's look change it carries made after them
   * in the same step; the code follows the values with `codeTokens: auto`. Returns the files
   * written, and what changed in each document edited, as `documents.apply` does.
   */
  Rpc.make("designSystem.edit", {
    error: Schema.Union([BadRequest, NotConfigured]),
    payload: DesignSystemEditInput,
    success: Schema.Struct({
      changes: Schema.optional(Schema.Array(DocumentChange)),
      files: Schema.Array(Schema.String),
    }),
  }),
  /**
   * A whole design system saved, with DESIGN.md when given: a look chosen on the look page (ADR
   * 0062). What the format's linter says comes back; an error of its refuses the write.
   */
  Rpc.make("designSystem.write", {
    error: EditError,
    payload: Schema.Struct({
      designSystem: DesignSystem,
      document: Schema.optional(Schema.String),
    }),
    success: Schema.Struct({ findings: Schema.Array(DesignFinding) }),
  }),
  /** Runs the fixed-rule scan and saves what it finds, without an agent. */
  Rpc.make("designSystem.detect", {
    error: EditError,
    success: DesignSystem,
  }),
  /**
   * Puts DESIGN.md at the root of the repository (ADR 0014): the designs directory's moved
   * there, or a first one written from the design system. One undo step.
   */
  Rpc.make("designSystem.placeDocument", {
    error: EditError,
    success: Schema.Struct({ path: Schema.String }),
  }),
  /** One `##` section of DESIGN.md given its text, or added in the format's order; one undo step. */
  Rpc.make("designSystem.setSection", {
    error: EditError,
    payload: { name: Schema.String, text: Schema.String },
  }),

  /** The design-system setup's steps (ADR 0007). */
  Rpc.make("dsSetup.get", { error: NotConfigured, success: DesignSystemSetup }),
  /** What the Inventory step found; null before it has run. */
  Rpc.make("dsSetup.inventory", {
    error: NotConfigured,
    success: Schema.NullOr(UsageInventory),
  }),
  /**
   * Starts a step once the ones before it are done: the inventory runs there and then; a step an
   * agent does gets a thread, returned for the editor to open with the step's task written in
   * its composer.
   */
  Rpc.make("dsSetup.start", {
    error: Schema.Union([SetupError, ThreadError]),
    payload: { ...SetupStepRef, mode: Schema.optional(DefineMode) },
    success: Schema.Struct({
      setup: DesignSystemSetup,
      /** What the step's thread is first asked, for the editor to write in its composer. */
      task: Schema.NullOr(TaskRequest),
      threadId: Schema.NullOr(Schema.String),
    }),
  }),
  /** Stops a step: its thread's turn is cancelled and what it did so far is kept. */
  Rpc.make("dsSetup.stop", {
    error: SetupError,
    payload: SetupStepRef,
    success: DesignSystemSetup,
  }),
  /** Takes a stopped step, or one in review, up again in its thread. */
  Rpc.make("dsSetup.resume", {
    error: SetupError,
    payload: SetupStepRef,
    success: DesignSystemSetup,
  }),
  /** The user goes on past a step. */
  Rpc.make("dsSetup.complete", {
    error: SetupError,
    payload: SetupStepRef,
    success: DesignSystemSetup,
  }),
  /** The code read against the saved design system, by Map and Verify; null before Map. */
  Rpc.make("dsSetup.audit", {
    error: NotConfigured,
    success: Schema.NullOr(UsageInventory),
  }),
  /** What each value off the system becomes; null before Map. */
  Rpc.make("dsSetup.mapping", {
    error: NotConfigured,
    success: Schema.NullOr(UsageMapping),
  }),
  /** The user's decisions on the mapping; what could not be taken says why. */
  Rpc.make("dsSetup.setMapping", {
    error: SetupError,
    payload: { changes: Schema.Array(MappingChange) },
    success: Schema.Struct({
      mapping: UsageMapping,
      problems: Schema.Array(Schema.String),
    }),
  }),
  /** The files reverting a batch of Migrate would put back. */
  Rpc.make("dsSetup.batchPreview", {
    error: SetupError,
    payload: { batchId: Schema.String },
    success: Schema.Array(RestoreEntry),
  }),
  /** Puts back what a batch of Migrate changed, and takes it back to todo. */
  Rpc.make("dsSetup.revertBatch", {
    error: SetupError,
    payload: { batchId: Schema.String },
    success: DesignSystemSetup,
  }),
  /** The files redoing a step would put back, before anything is. */
  Rpc.make("dsSetup.redoPreview", {
    error: SetupError,
    payload: SetupStepRef,
    success: Schema.Array(RestoreEntry),
  }),
  /**
   * Puts back every file this step and the later ones changed, as it was when this step began,
   * and takes them back to todo.
   */
  Rpc.make("dsSetup.redo", {
    error: SetupError,
    payload: SetupStepRef,
    success: DesignSystemSetup,
  }),

  /** The design-system sync's plan for the project as it is now (ADR 0013). */
  Rpc.make("sync.plan", { error: NotConfigured, success: SyncPlan }),
  /**
   * A source's tokens against the design system's: the newest Figma import's, DESIGN.md's front
   * matter (ADR 0014) or the code's (ADR 0013); null when there is no such source to compare.
   */
  Rpc.make("sync.tokens", {
    error: Schema.Union([BadRequest, NotConfigured]),
    payload: { source: TokenSourceKind },
    success: Schema.NullOr(TokenComparison),
  }),
  /** What a source's tokens are in the design system, as the user matched them in Sync. */
  Rpc.make("sync.match", {
    error: Schema.Union([BadRequest, NotConfigured]),
    payload: {
      entries: Schema.Array(TokenMatchInput),
      source: TokenSourceKind,
    },
    success: Schema.Struct({
      problems: Schema.Array(Schema.String),
      saved: Schema.Number,
      unmatched: Schema.Number,
    }),
  }),
  /**
   * What a source changed, and the conflicts given to it, taken into the design system. For the
   * code, what the design system changed, and the conflicts given to it, are written to the
   * code too (the export); `only` keeps to one direction, and `tokens`, when it names any, to
   * those tokens (by name, or `name@theme`).
   */
  Rpc.make("sync.apply", {
    error: Schema.Union([BadRequest, NotConfigured]),
    payload: {
      decisions: Schema.Array(TokenDecision),
      only: Schema.optional(Schema.Literals(["export", "import"])),
      source: TokenSourceKind,
      tokens: Schema.optional(Schema.Array(Schema.String)),
    },
    success: Schema.Struct({
      files: Schema.Array(Schema.String),
      written: Schema.Number,
    }),
  }),

  /** The design skills agents are told, built-in and the project's own, with what is off. */
  Rpc.make("skills.list", {
    error: NotConfigured,
    success: SkillList,
  }),

  /**
   * Saves the design skill into the repository, for agents outside the tool: its `SKILL.md` and
   * `references/` in `<into>/ultrapaint/`, replacing a copy there. Answers with that folder.
   */
  Rpc.make("skills.install", {
    error: Schema.Union([BadRequest, NotConfigured]),
    payload: { into: SkillInstallFolder },
    success: Schema.String,
  }),

  /** Thumbnails of the Library drawn earlier, under the key of what they were drawn from. */
  Rpc.make("thumbnails.get", {
    error: NotConfigured,
    payload: { key: Schema.String },
    success: Schema.Record(Schema.String, Schema.String),
  }),
  Rpc.make("thumbnails.put", {
    error: Schema.Union([NotConfigured, BadRequest]),
    payload: {
      /** PNG data URL. */
      dataUrl: Schema.String,
      key: Schema.String,
      name: Schema.String,
    },
  }),

  /** An editor's answer to a `screenshot` event, or the picture page's to one it was served. */
  Rpc.make("screenshots.deliver", { payload: ScreenshotResult }),
  /**
   * The pictures the server's browser is to draw, for its picture page (ADR 0008): asked only
   * while no editor is open. It answers each with `screenshots.deliver`.
   */
  Rpc.make("pictures.serve", { stream: true, success: ScreenshotRequest }),

  Rpc.make("comments.list", {
    error: PagesError,
    payload: { canvas: CanvasId },
    success: CommentList,
  }),
  Rpc.make("comments.create", {
    error: PagesError,
    payload: CreateCommentInput,
    success: Comment,
  }),
  Rpc.make("comments.update", {
    error: PagesError,
    payload: UpdateCommentInput,
    success: Comment,
  }),
  Rpc.make("comments.delete", {
    error: PagesError,
    payload: { canvas: CanvasId, id: Schema.String },
  }),
  Rpc.make("comments.reply", {
    error: PagesError,
    payload: ReplyInput,
    success: Comment,
  }),
  Rpc.make("comments.deleteReply", {
    error: PagesError,
    payload: {
      canvas: CanvasId,
      id: Schema.String,
      replyId: Schema.String,
    },
    success: Comment,
  }),

  /**
   * A thing's variations (ADR 0021): those of every document of a canvas and every component;
   * a new one made by hand from the one in use, one put in use, renamed, deleted, or the whole
   * set cleared. Each change is one undo step, answered with the document's variations.
   */
  Rpc.make("variations.list", {
    error: EditError,
    payload: { canvas: CanvasId },
    success: VariationsList,
  }),
  Rpc.make("variations.add", {
    error: EditError,
    payload: VariationTarget,
    success: DocumentVariations,
  }),
  Rpc.make("variations.use", {
    error: EditError,
    payload: { ...VariationTarget.fields, variation: Schema.String },
    success: DocumentVariations,
  }),
  /** A preview made of several variations put in use, as a variation of its own (ADR 0021). */
  Rpc.make("variations.useTree", {
    error: EditError,
    payload: {
      ...VariationTarget.fields,
      name: Schema.String.check(Schema.isMinLength(1)),
      tree: DesignNode,
    },
    success: DocumentVariations,
  }),
  Rpc.make("variations.rename", {
    error: EditError,
    payload: {
      ...VariationTarget.fields,
      name: Schema.String.check(Schema.isMinLength(1)),
      variation: Schema.String,
    },
    success: DocumentVariations,
  }),
  Rpc.make("variations.remove", {
    error: EditError,
    payload: { ...VariationTarget.fields, variation: Schema.String },
    success: DocumentVariations,
  }),
  Rpc.make("variations.clear", {
    error: EditError,
    payload: VariationTarget,
    success: DocumentVariations,
  }),

  Rpc.make("edit.undo", {
    error: EditError,
    success: Schema.NullOr(UndoResult),
  }),
  Rpc.make("edit.redo", {
    error: EditError,
    success: Schema.NullOr(UndoResult),
  }),
  Rpc.make("edit.state", { error: NotConfigured, success: UndoState }),

  Rpc.make("agents.list", { success: Schema.Array(AgentConfig) }),
  /** The options each agent's sessions offer, for the agents that have run here before. */
  Rpc.make("agents.options", { success: Schema.Array(AgentOptions) }),
  /** Whether this computer can confine agents at all, whatever the person chose (ADR 0002). */
  Rpc.make("agents.sandbox", { success: SandboxStatus }),
  /** What an agent's sessions offer, starting one to ask when it has not answered this run. */
  Rpc.make("agents.discover", {
    error: ThreadError,
    payload: { agentId: Schema.String },
    success: AgentOptions,
  }),
  /**
   * The person signed the agent in, maybe with another account: the review tries again the
   * models the agent's account refused (UP-222).
   */
  Rpc.make("agents.signedIn", { payload: { agentId: Schema.String } }),
  /** The user's own profile: the name comments are signed with when git has none. */
  Rpc.make("profile.get", { success: UserProfile }),
  Rpc.make("profile.set", {
    error: BadRequest,
    payload: UserProfile,
    success: UserProfile,
  }),
  Rpc.make("chat.defaults", { success: ChatDefaults }),
  Rpc.make("chat.setDefaults", { payload: ChatDefaults }),
  /** The commands a prompt may start with, `/init`, which the server expands. */
  Rpc.make("commands.list", { success: Schema.Array(SlashCommand) }),
  /** What an agent outside the editor needs to reach the editor's own MCP server. */
  Rpc.make("mcp.connection", { success: McpConnection }),
  /**
   * Whether each outside agent lists Ultrapaint, as the agent itself answers on the server's
   * machine, and whether the `ultrapaint` command is on its PATH (ADR 0003).
   */
  Rpc.make("mcp.outsideAgents", { success: OutsideAgents }),
  /** Runs an outside agent's own registration line, then asks it again (ADR 0003). */
  Rpc.make("mcp.connectAgent", {
    error: CommandFailed,
    payload: { agentId: BuiltInAgentId },
    success: OutsideAgentConnected,
  }),
  /**
   * What is selected in the editor, as it changes: each node by the reference agents' tools take
   * and its name, for an agent outside the editor asked about "what I've selected" (ADR 0003).
   */
  Rpc.make("editor.select", {
    payload: { nodes: Schema.Array(SelectedNode) },
  }),
  Rpc.make("threads.list", { success: Schema.Array(Thread) }),
  Rpc.make("threads.create", {
    error: ThreadError,
    /** Without an agent, the chat's default one. */
    payload: {
      agentId: Schema.optional(Schema.String),
      /** The chat the person started it from, which gets a line linking to it (ADR 0021). */
      from: Schema.optional(Schema.String),
      /** `design` when absent (ADR 0017). */
      purpose: Schema.optional(ThreadPurpose),
      title: Schema.optional(Schema.String),
    },
    success: Thread,
  }),
  Rpc.make("threads.items", {
    payload: ThreadRef,
    success: Schema.Array(ThreadItem),
  }),
  /**
   * A thread as it changes (ADR 0019): the events after `afterSequence` when the server still
   * holds them all and they are of this `run` of the server's, else a snapshot; then
   * `synchronized`, and each change as it happens. Ends when the thread is deleted.
   */
  Rpc.make("threads.follow", {
    error: ThreadError,
    payload: {
      ...ThreadRef,
      afterSequence: Schema.optional(Schema.Int),
      run: Schema.optional(Schema.String),
    },
    stream: true,
    success: ThreadStreamItem,
  }),
  /**
   * Sends a prompt; while the agent works, it waits in the thread's queue, or goes into the turn
   * with `followUp: "steer"` (ADR 0019).
   */
  Rpc.make("threads.prompt", {
    error: ThreadError,
    payload: { ...PromptInput.fields, ...Command },
  }),
  /** Takes a queued prompt off the queue: it is never sent. */
  Rpc.make("threads.unqueue", {
    error: ThreadError,
    payload: { id: Schema.String, threadId: FileId, ...Command },
    success: Schema.NullOr(QueuedPrompt),
  }),
  /**
   * Sends a queued prompt now (ADR 0019): into the turn the agent works on, in place of a review
   * round under way, or as a turn of its own. Without an id, the first one.
   */
  Rpc.make("threads.sendQueued", {
    error: ThreadError,
    payload: {
      id: Schema.optional(Schema.String),
      threadId: FileId,
      ...Command,
    },
  }),
  /**
   * A queued prompt edited in the composer (ADR 0019): the queue waits from `start` until it is
   * saved or let go. The prompt as it is now; null when it is no longer queued.
   */
  Rpc.make("threads.editQueued", {
    error: ThreadError,
    payload: {
      edit: QueuedEdit,
      id: Schema.String,
      threadId: FileId,
      ...Command,
    },
    success: Schema.NullOr(QueuedPrompt),
  }),
  /** Moves a queued prompt before another, or to the end with `before: null` (ADR 0019). */
  Rpc.make("threads.moveQueued", {
    error: ThreadError,
    payload: {
      before: Schema.NullOr(Schema.String),
      id: Schema.String,
      threadId: FileId,
      ...Command,
    },
  }),
  Rpc.make("threads.cancel", {
    error: ThreadError,
    payload: { ...ThreadRef, ...Command },
  }),
  /** Ends a turn whose agent did not confirm its stop, and the agent's process (ADR 0002). */
  Rpc.make("threads.forceStop", { error: ThreadError, payload: ThreadRef }),
  Rpc.make("threads.delete", { payload: ThreadRef }),
  /**
   * The user's answers to a question card: back to the agent that waits for them, or as the
   * next prompt.
   */
  Rpc.make("threads.answer", {
    error: ThreadError,
    payload: {
      ...ThreadRef,
      ...Command,
      answers: Answers,
      itemId: Schema.String,
    },
  }),
  /** The user will not answer a card the agent waits on; the agent hears that they declined. */
  Rpc.make("threads.decline", {
    error: ThreadError,
    payload: { ...ThreadRef, ...Command, itemId: Schema.String },
  }),
  /** The user's pick on a permission card; an "always" the agent offers is the agent's to keep. */
  Rpc.make("threads.permission", {
    error: ThreadError,
    payload: {
      ...ThreadRef,
      ...Command,
      optionId: Schema.String,
      requestId: Schema.String,
    },
  }),
  /** The agent the thread's next prompt goes to. Its session ends; the transcript stays. */
  Rpc.make("threads.setAgent", {
    error: ThreadError,
    payload: { ...ThreadRef, agentId: Schema.String },
  }),
  Rpc.make("threads.setMode", {
    error: ThreadError,
    payload: { ...ThreadRef, modeId: Schema.String },
  }),
  /** The design's own review settings from the composer's Review chip; null goes back to the project's. */
  Rpc.make("threads.setReview", {
    error: ThreadError,
    payload: { ...ThreadRef, review: Schema.NullOr(ReviewSettings) },
  }),
  /** The designer settles a chat from the list, or brings it back (ADR 0019). */
  Rpc.make("threads.settle", {
    error: ThreadError,
    payload: { ...ThreadRef, settled: Schema.Boolean },
  }),
  /**
   * The designer's own title for a chat (ADR 0019), kept from the titles its agent's session
   * suggests; an empty one is refused.
   */
  Rpc.make("threads.rename", {
    error: Schema.Union([NotFound, BadRequest]),
    payload: { ...ThreadRef, title: Schema.String },
  }),
  /** The chat's own design skills from the composer's Skill picker; null goes back to the project's. */
  Rpc.make("threads.setSkills", {
    error: ThreadError,
    payload: {
      ...ThreadRef,
      skills: Schema.NullOr(Schema.Array(Schema.String)),
    },
  }),
  Rpc.make("threads.setConfigOption", {
    error: ThreadError,
    payload: { ...ThreadRef, optionId: Schema.String, value: Schema.String },
  }),

  Rpc.make("git.status", { error: GitError, success: GitStatus }),

  /**
   * A file of the repository opened in the person's code editor (ADR 0016), at the line of `at`
   * when given: a dotted path into its keys (`colors.primary`, `shadow.card`).
   */
  Rpc.make("files.open", {
    error: Schema.Union([NotConfigured, BadRequest, ForbiddenPath, NotFound]),
    payload: { at: Schema.optional(Schema.String), path: Schema.String },
  }),

  Rpc.make("git.diff", {
    error: GitError,
    payload: { path: Schema.String },
    success: FileDiff,
  }),
  Rpc.make("git.commit", {
    error: GitWriteError,
    payload: GitCommitInput,
    success: GitCommitResult,
  }),
  /** The open project's history: its points, newest first, and the edits not in one yet. */
  Rpc.make("history.get", { error: NotConfigured, success: History }),
  /**
   * A point named, which makes it a version: the one given, or the designs as they are now (the
   * edits not in a point yet closed into one first).
   */
  Rpc.make("history.save", {
    error: HistoryError,
    payload: { id: Schema.optional(Schema.String), name: Schema.String },
    success: HistoryPoint,
  }),
  /** A point's name changed; null takes it out of the versions. */
  Rpc.make("history.rename", {
    error: HistoryError,
    payload: { id: Schema.String, name: Schema.NullOr(Schema.String) },
  }),
  /**
   * The designs put back as the point kept them: the edits not in a point yet closed into one
   * first, then one undo step, then a point that says so.
   */
  Rpc.make("history.restore", {
    error: EditError,
    payload: { id: Schema.String },
  }),
  /** The pages the point changed, as they were before it and after it. */
  Rpc.make("history.compare", {
    error: HistoryError,
    payload: { id: Schema.String },
    success: Schema.Array(PageChange),
  }),
  /** The point to look at, without touching a file. */
  Rpc.make("history.view", {
    error: HistoryError,
    payload: { id: Schema.String },
    success: PointView,
  }),

  /**
   * A node of a design as code, everything under it included (the inspector's Code tab, an
   * element's Copy as code): its look in the classes of the project's style system (ADR 0013).
   * `format` is what it is written as: JSX with the repository's components (`tsx`, when left
   * out), the imports they need above it unless `imports` is false; or HTML on its own (`html`,
   * ADR 0010), each component's instance as the markup the canvas draws for it. `language` is the
   * format written. `place` is where the node sits, and where it sits instead from a breakpoint up
   * (design-document's `parentPlaceOf`); `component` names a page's function in JSX. An
   * instance's children are laid out as the slots they fill say (ADR 0001).
   * `canvas` is the one the node is in: a link to one of its pages is written as the URL the page
   * serves, and as the page's file when it serves none. Left out, a link is written as it is.
   */
  Rpc.make("code.write", {
    error: NotConfigured,
    payload: {
      canvas: Schema.optional(CanvasId),
      component: Schema.optional(Schema.String),
      format: Schema.optional(CodeFormat),
      imports: Schema.optional(Schema.Boolean),
      node: DesignNode,
      place: Schema.optional(
        Schema.Struct({
          ...ParentPlace.fields,
          at: Schema.optional(Schema.Record(Schema.String, ParentPlace)),
        })
      ),
    },
    success: Schema.Struct({ code: Schema.String, language: CodeFormat }),
  }),

  /** The components of the designs directory (ADR 0015), each read or with its problem. */
  Rpc.make("components.list", { error: NotConfigured, success: ComponentList }),
  /**
   * A change to an app component's properties or slots (ADR 0001), or to a system component's
   * look or one part's style in it (ADR 0016), made on its file as it is now; a rename follows
   * into its variants and its instances' props. One undo step.
   */
  Rpc.make("components.change", {
    error: EditError,
    payload: { change: ComponentChange, name: Schema.String },
    success: ComponentEntry,
  }),
  /**
   * A system component's look taken over (ADR 0015): its file started from its default
   * look, keeping the behaviour notes one there was had.
   */
  Rpc.make("components.fromDefault", {
    error: EditError,
    payload: { name: Schema.String },
    success: ComponentEntry,
  }),
  /** A component's file removed: a system component is drawn in its default look again. */
  Rpc.make("components.remove", {
    error: EditError,
    payload: { name: Schema.String },
  }),
  /** The patterns (ADR 0014): every file of `patterns/`, the pattern when it reads. */
  Rpc.make("patterns.list", { error: NotConfigured, success: PatternList }),
  /** A pattern's file removed, by its name. One undo step. */
  Rpc.make("patterns.remove", {
    error: EditError,
    payload: { name: Schema.String },
  }),
  /**
   * Nodes of a page made an app component (ADR 0015): they become its tree, and an instance of it
   * takes their place. One undo step.
   */
  Rpc.make("components.makeApp", {
    error: EditError,
    payload: {
      id: Schema.String,
      name: Schema.String,
      nodeIds: Schema.Array(Schema.String).check(Schema.isMinLength(1)),
    },
    success: ComponentEntry,
  }),

  /**
   * A new app component, its tree an empty column, placed nowhere yet (ADR 0016): the Library's
   * + New. One undo step.
   */
  Rpc.make("components.create", {
    error: EditError,
    payload: { name: Schema.String },
    success: ComponentEntry,
  }),

  /** Every page and component, with whether it is ready, implemented, or changed since (ADR 0017). */
  Rpc.make("implementation.list", {
    error: NotConfigured,
    success: ImplementationList,
  }),
  Rpc.make("implementation.setReady", {
    error: EditError,
    payload: { ready: Schema.Boolean, target: ImplementationTarget },
    success: ImplementationItem,
  }),
  /** Several designs marked ready, or not, in one undo step; one implemented already is left. */
  Rpc.make("implementation.setReadyAll", {
    error: EditError,
    payload: {
      ready: Schema.Boolean,
      targets: Schema.Array(ImplementationTarget),
    },
    success: Schema.Struct({ changed: Schema.Number }),
  }),
  /** The design marked implemented by these files, as it is now: one undo step. */
  Rpc.make("implementation.mark", {
    error: EditError,
    payload: {
      files: Schema.Array(Schema.String),
      target: ImplementationTarget,
    },
    success: ImplementationItem,
  }),
  /**
   * An agent's judgement that no code draws a page taken back (ADR 0017): it is a draft again.
   * Only an agent keeps a page as an exploration, through `handoff`; the editor takes it back.
   */
  Rpc.make("implementation.unmarkExploration", {
    error: EditError,
    payload: { target: ImplementationTarget },
    success: ImplementationItem,
  }),
  /** The binding taken off: the design is a draft again. */
  Rpc.make("implementation.unbind", {
    error: EditError,
    payload: { target: ImplementationTarget },
  }),
  /** What changed in the design since it was implemented. */
  Rpc.make("implementation.changes", {
    error: EditError,
    payload: { target: ImplementationTarget },
    success: ImplementationChanges,
  }),
] as const;

/** Everything the server pushes. Each is a stream that stays open for the life of the socket. */
const eventSchemas = {
  agent: AgentEvent,
  "agent.edited": AgentEdited,
  "agent.focus": AgentFocus,
  "agent.terminal": AgentTerminalOutput,
  canvas: Schema.Struct({ canvas: Schema.String, layout: CanvasLayout }),
  comments: Schema.Struct({ canvas: Schema.String, list: CommentList }),
  /** A component's file changed (ADR 0015). */
  components: ComponentList,
  designSystem: DesignSystemState,
  /**
   * A document changed: an edit, an undo, an agent, a branch switch. What changed when it can be
   * said, else the whole document (ADR 0015).
   */
  document: DocumentChange,
  /** A step of the design-system setup changed. */
  dsSetup: DesignSystemSetup,
  /** The mapping changed: the rules, the agent, the user, or a redo that dropped it. */
  dsSetupMapping: Schema.NullOr(UsageMapping),
  "edit.state": UndoState,
  "file.changed": Schema.Struct({ file: Schema.String, hash: Schema.String }),
  git: GitStatus,
  /** The history's points, newest first: one made, named or renamed. */
  history: Schema.Array(HistoryPoint),
  /** The person's edits not in a point yet: one more made, or closed into a point. */
  "history.pending": Schema.NullOr(PendingEdits),
  /** A binding, a design or a bound file changed (ADR 0017). */
  implementation: ImplementationList,
  log: LogLine,
  /** Some of the pages' PNGs changed, or how far a Redraw all is, null when none runs (ADR 0009). */
  pagePngs: Schema.Struct({ redrawing: Schema.NullOr(PagePngsProgress) }),
  pages: PageList,
  /** A pattern's file changed (ADR 0014). */
  patterns: PatternList,
  project: ProjectInfo,
  /** An agent wants a picture of a node: an editor that can draw it answers with `screenshots.deliver`. */
  screenshot: ScreenshotRequest,
  /**
   * An unsaved session's settings written into its folder on the first change, or refused, which
   * the editor says once (ADR 0007).
   */
  "settings.savedOnChange": SavedOnChange,
  /** The skills changed: one turned on or off, or the design skill saved into the repository. */
  skills: SkillList,
  /** The sync's plan, worked out again because something it reads changed. */
  syncPlan: SyncPlan,
  /** The agents' rounds of takes changed: one began, a take came in or failed (ADR 0021). */
  variationRounds: Schema.Array(VariationRound),
  /** A document's variations changed: a change, an undo, an agent, a checkout (ADR 0021). */
  variations: DocumentVariations,
} as const;

export type EventName = keyof typeof eventSchemas;
export type EventPayload<E extends EventName> =
  (typeof eventSchemas)[E]["Type"];
export const eventNames = Object.keys(eventSchemas) as EventName[];

/** An event's streaming RPC, `events.<name>`, which stays open for the life of the socket. */
const eventRpc = <E extends EventName>(name: E) =>
  Rpc.make(`events.${name}`, { stream: true, success: eventSchemas[name] });

/** One streaming RPC per event, derived from `eventSchemas`: an event is declared once. */
const eventRpcs = eventNames.map(eventRpc) as readonly {
  readonly [E in EventName]: ReturnType<typeof eventRpc<E>>;
}[EventName][];

export class UltrapaintRpcs extends RpcGroup.make(
  ...requestRpcs,
  ...eventRpcs
) {}

type UltrapaintRpc = RpcGroup.Rpcs<typeof UltrapaintRpcs>;

/** The streaming RPCs other than the events: followed for as long as the page asks. */
export type StreamName = "threads.follow" | "pictures.serve";
export type StreamInput<M extends StreamName> = Rpc.Payload<
  Rpc.ExtractTag<UltrapaintRpc, M>
>;
export type StreamItem<M extends StreamName> = M extends "threads.follow"
  ? ThreadStreamItem
  : M extends "pictures.serve"
    ? ScreenshotRequest
    : never;

/**
 * The requests that change a thread and take a `commandId` (ADR 0019): the editor makes one
 * for each, and sends a request the connection dropped under it again with the same.
 */
export const commandRequests = [
  "threads.answer",
  "threads.cancel",
  "threads.decline",
  "threads.editQueued",
  "threads.moveQueued",
  "threads.permission",
  "threads.prompt",
  "threads.sendQueued",
  "threads.unqueue",
] as const;

export type RequestName = Exclude<
  UltrapaintRpc["_tag"],
  `events.${string}` | StreamName
>;
// Distributive on purpose: callers pass unions such as `"edit.undo" | "edit.redo"`.
export type RequestInput<M extends RequestName> = M extends RequestName
  ? Rpc.Payload<Rpc.ExtractTag<UltrapaintRpc, M>>
  : never;
export type RequestOutput<M extends RequestName> = M extends RequestName
  ? Rpc.Success<Rpc.ExtractTag<UltrapaintRpc, M>>
  : never;
