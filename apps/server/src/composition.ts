/**
 * The composition root: what the server is made of, each service on the ones below it, in one
 * place. `server.ts` serves the application layer with the server's adapters; the tests build
 * the same layers with their own (`testing/project.ts`, `testing/threads.ts`).
 *
 * The adapters are the seams that have a second one for tests: how an agent is started and
 * confined (`AgentLauncher`, `AgentSandbox`), how the designs' changes are heard
 * (`DesignFiles`: a watch of the directory, or only what a test tells it), and the browser or
 * window that draws pictures while no editor is open (`PictureBrowser`).
 */
import type { Settings } from "@ultrapaint/contracts/settings";
import type { FileSystem, Path } from "effect";
import { Layer } from "effect";
import type { ChildProcessSpawner } from "effect/process";
import { AppLog } from "./app-log.ts";
import type { ServerConfig } from "./config.ts";
import { EventBus } from "./events.ts";
import { ListenPort } from "./listen-port.ts";
import {
  type OpenProject,
  ProjectManager,
  type ProjectRequirements,
} from "./project.ts";
import { BuildBrowser } from "./services/build-browser.ts";
import { CanvasFiles } from "./services/canvas-files.ts";
import { CodeEditor } from "./services/code-editor.ts";
import { CodeSide } from "./services/code-side.ts";
import { CodeSources } from "./services/code-sources.ts";
import { CommentsService } from "./services/comments.ts";
import { ComponentService } from "./services/components.ts";
import { DesignFiles } from "./services/design-files.ts";
import { DesignMd } from "./services/design-md.ts";
import { DesignSystemService } from "./services/design-system.ts";
import { DesignSystemSetupService } from "./services/design-system-setup.ts";
import { DesignSystemSyncService } from "./services/design-system-sync.ts";
import { DesignTargets } from "./services/design-targets.ts";
import { DocumentService } from "./services/documents.ts";
import { EditService } from "./services/edit.ts";
import { EditorSelection } from "./services/editor-selection.ts";
import { FigmaBaseline } from "./services/figma-baseline.ts";
import { FigmaImportService } from "./services/figma-import.ts";
import { FontFaces } from "./services/font-faces.ts";
import { GitService } from "./services/git.ts";
import { GivenPictures } from "./services/given-pictures.ts";
import { History } from "./services/history.ts";
import { ImplementationService } from "./services/implementation.ts";
import { McpAccess } from "./services/mcp/access.ts";
import { ReferenceGateway } from "./services/mcp/reference-gateway.ts";
import { OutsideAgents } from "./services/outside-agents.ts";
import { PageBriefs } from "./services/page-briefs.ts";
import { PagePngs } from "./services/page-pngs.ts";
import { PageVariants } from "./services/page-variants.ts";
import { PagesService } from "./services/pages.ts";
import { PatternService } from "./services/patterns.ts";
import { PictureBrowser } from "./services/picture-browser.ts";
import { ProfileService } from "./services/profile.ts";
import { ProjectImages } from "./services/project-images.ts";
import { ProjectPaths } from "./services/project-paths.ts";
import { ReferenceCopies } from "./services/reference-copies.ts";
import { RemoteFiles } from "./services/remote-files.ts";
import { ReviewLoop } from "./services/review/review-loop.ts";
import { Screenshots } from "./services/screenshots.ts";
import { SecretStore } from "./services/secret-store.ts";
import { SettingsService } from "./services/settings.ts";
import { SetupService } from "./services/setup.ts";
import { SetupSteps } from "./services/setup-steps.ts";
import { SkillsService } from "./services/skills.ts";
import { SnapshotStore } from "./services/snapshot-store.ts";
import { SourcePages } from "./services/source-pages.ts";
import { Storage } from "./services/storage.ts";
import { ProjectStyleSystem } from "./services/style-system.ts";
import { AgentConfigs } from "./services/threads/agent-configs.ts";
import { AgentDiscovery } from "./services/threads/agent-discovery.ts";
import { AgentLauncher } from "./services/threads/agent-launcher.ts";
import { AgentSandbox } from "./services/threads/agent-sandbox.ts";
import { ProjectBriefing } from "./services/threads/briefing.ts";
import { ChatPreferences } from "./services/threads/chat-preferences.ts";
import { SlashCommands } from "./services/threads/commands.ts";
import { SentPictures } from "./services/threads/sent-pictures.ts";
import { AgentTasks } from "./services/threads/tasks.ts";
import { ThreadSessions } from "./services/threads/thread-session.ts";
import { ThreadStore } from "./services/threads/thread-store.ts";
import { Thumbnails } from "./services/thumbnails.ts";
import { VariationRounds } from "./services/variation-rounds.ts";
import { VariationsService } from "./services/variations.ts";
import { WorkingTree } from "./services/working-tree.ts";

/**
 * What the agents' adapters are built on: the server's own services, the project, and its
 * settings, whose references the agents read (ADR 0028).
 */
type AgentRequirements = ProjectRequirements | OpenProject | SettingsService;

/** What the designs' changes are heard with. */
type DesignFilesLayer = Layer.Layer<
  DesignFiles,
  never,
  ProjectPaths | ProjectRequirements
>;

/**
 * The adapters the application is built with. `agents` gives `AgentLauncher` and
 * `AgentSandbox`, and whatever else its adapter offers a test (the agents it plays);
 * `designFiles` hears of the designs' changes.
 */
export interface Adapters<Agents> {
  readonly agents: Layer.Layer<Agents, never, AgentRequirements>;
  /** The person's code editor, which a file of the repository is opened in (ADR 0016). */
  readonly codeEditor: Layer.Layer<CodeEditor>;
  readonly designFiles: DesignFilesLayer;
  /** The agents outside the editor, asked and connected by their own commands (ADR 0003). */
  readonly outsideAgents: Layer.Layer<
    OutsideAgents,
    never,
    ServerConfig | ChildProcessSpawner.ChildProcessSpawner
  >;
  /** The browser that draws pictures while no editor is open (ADR 0008). */
  readonly pictureBrowser: PictureBrowserLayer;
}

/** What the browser that draws pictures is built on. */
type PictureBrowserLayer = Layer.Layer<
  PictureBrowser,
  never,
  | AppLog
  | ChildProcessSpawner.ChildProcessSpawner
  | FileSystem.FileSystem
  | ListenPort
  | Path.Path
  | ServerConfig
>;

/** The server's adapters: the sandboxed agent process, and a watch of the designs. */
export const ServerAdapters = {
  agents: AgentLauncher.layer.pipe(Layer.provideMerge(AgentSandbox.layer)),
  codeEditor: CodeEditor.layer,
  designFiles: DesignFiles.layer,
  outsideAgents: OutsideAgents.layer,
  pictureBrowser: PictureBrowser.layer,
} satisfies Adapters<AgentLauncher | AgentSandbox>;

/** The services of the project the settings describe. */
export const projectLayer = (
  settings: Settings,
  designFiles: DesignFilesLayer
) =>
  // Pictures of the pages, drawn from the documents as they change; and what a design target
  // names, with its behaviour notes in a component's file or in comments (ADR 0017).
  // Figma's import maps a frame's components to the catalogue's.
  Layer.mergeAll(
    PagePngs.layer,
    PageBriefs.layer,
    DesignTargets.layer,
    FigmaImportService.layer,
    // The pictures agents were given, which a point is read against (ADR 0008).
    GivenPictures.layer,
    // The designs' history, the project's own whether git is there or not (ADR 0018).
    History.layer
  ).pipe(
    // The link to the code reads the pages, their documents and the design system (ADR 0017).
    Layer.provideMerge(ImplementationService.layer),
    // The Code tab writes a node with the design system's classes and the components' slots.
    Layer.provideMerge(
      Layer.mergeAll(
        DesignSystemService.layer,
        SkillsService.layer,
        // The patterns: how the product behaves, one file each (ADR 0014).
        PatternService.layer
      )
    ),
    // The components: a system component's look as the design says it, an app component's tree
    // (ADR 0015).
    Layer.provideMerge(ComponentService.layer),
    // An agent's rounds of takes on a thing, in working copies the canvas never draws.
    Layer.provideMerge(VariationRounds.layer),
    // A thing's variations, kept beside its document and put in it (ADR 0021).
    Layer.provideMerge(VariationsService.layer),
    // Page variants from before them, read as variations and folded in once (ADR 0021).
    Layer.provideMerge(PageVariants.layer),
    Layer.provideMerge(DocumentService.layer),
    // The design system's sides: DESIGN.md mirrors it with the code's tokens and the
    // components' classes; Figma's baseline waits for it.
    Layer.provideMerge(Layer.mergeAll(DesignMd.layer, FigmaBaseline.layer)),
    Layer.provideMerge(
      Layer.mergeAll(
        CodeSide.layer,
        PagesService.layer,
        Thumbnails.layer,
        WorkingTree.layer
      )
    ),
    // A page renamed, moved or deleted takes its comments along, in the same undo step.
    Layer.provideMerge(CommentsService.layer),
    // Comments are signed with git's user name as it is when each is made.
    Layer.provideMerge(GitService.layer),
    // The canvases' layouts as their files were read and written last, the project's own.
    Layer.provideMerge(CanvasFiles.layer),
    // One journal for every change the editor makes, documents and canvas included.
    Layer.provideMerge(EditService.layer),
    // The designs' changes, the journal's own and everyone else's, heard of once.
    Layer.provideMerge(designFiles),
    Layer.provideMerge(ProjectStyleSystem.layer),
    // The project's images, its icon's among them (ADR 0005), and its design system's faces
    // (ADR 0013).
    Layer.provideMerge(Layer.mergeAll(ProjectImages.layer, FontFaces.layer)),
    Layer.provideMerge(ProjectPaths.layer(settings))
  );

/**
 * The services every other one is built on: the settings, the storage, the log and the events,
 * and the port the server listens on. None of them needs a project. Pictures are drawn by an
 * open editor, else by `pictureBrowser`.
 */
export const foundation = (pictureBrowser: PictureBrowserLayer) =>
  ProfileService.layer.pipe(
    // What the editor has selected, which the agents outside it may ask for (ADR 0003).
    Layer.provideMerge(EditorSelection.layer),
    // Each thread's source page, which its session keeps and the tools read (UP-171).
    Layer.provideMerge(SourcePages.layer),
    // The pictures sent with chats' prompts, which their transcripts show (ADR 0019).
    Layer.provideMerge(SentPictures.layer),
    Layer.provideMerge(SnapshotStore.layer),
    Layer.provideMerge(Screenshots.layer),
    Layer.provideMerge(pictureBrowser),
    // The browser a build check reads the build in, as it runs (ADR 0017).
    Layer.provideMerge(BuildBrowser.layer),
    // Images and web fonts from the web, for the editor's pictures (ADR 0008, ADR 0008).
    Layer.provideMerge(RemoteFiles.layer),
    Layer.provideMerge(SettingsService.layer),
    // The copies of git and S3 references chats read (ADR 0028).
    Layer.provideMerge(ReferenceCopies.layer),
    // The person's keys: the keychain, or files of their folder (ADR 0028).
    Layer.provideMerge(SecretStore.layer),
    // Code sources outside the repository: what a folder is as one, Clone and Locate… (ADR 0028).
    Layer.provideMerge(CodeSources.layer),
    Layer.provideMerge(SetupService.layer),
    Layer.provideMerge(Storage.layer),
    Layer.provideMerge(AppLog.layer),
    Layer.provideMerge(EventBus.layer),
    Layer.provideMerge(ListenPort.layer)
  );

/**
 * The agent threads, on what they are given: the briefing, the slash commands, the launcher
 * and its sandbox, the pictures the editor draws, and the project. The server gives them its own; a test of threads may give
 * stand-ins.
 */
export const ThreadsLayer = ThreadSessions.layer.pipe(
  // A design turn's review runs the review models through the same launcher (ADR 0020).
  Layer.provideMerge(ReviewLoop.layer),
  Layer.provideMerge(AgentDiscovery.layer),
  Layer.provideMerge(
    Layer.mergeAll(
      ThreadStore.layer,
      AgentConfigs.layer,
      ChatPreferences.layer,
      McpAccess.layer,
      // The project's MCP servers at an address, reached through the editor (ADR 0028).
      ReferenceGateway.layer
    )
  )
);

/** Application services, with the adapters given. Each is built once and shared by every route. */
export const ApplicationLayer = <Agents>(adapters: Adapters<Agents>) =>
  SetupSteps.layer.pipe(
    // A step of the setup starts with its thread, so its runner sits above the threads.
    Layer.provideMerge(ThreadsLayer),
    // The briefing says what the sandbox allows, so it is built on it.
    Layer.provideMerge(
      Layer.mergeAll(ProjectBriefing.layer, SlashCommands.layer)
    ),
    // The handoff tool asks for tasks too; the tasks read the setup and the sync's plan, and
    // the sync reads the setup.
    Layer.provideMerge(AgentTasks.layer),
    Layer.provideMerge(DesignSystemSyncService.layer),
    Layer.provideMerge(DesignSystemSetupService.layer),
    Layer.provideMerge(adapters.agents),
    Layer.provideMerge(adapters.codeEditor),
    Layer.provideMerge(adapters.outsideAgents),
    Layer.provideMerge(
      ProjectManager.layer((settings) =>
        projectLayer(settings, adapters.designFiles)
      )
    ),
    Layer.provideMerge(foundation(adapters.pictureBrowser))
  );
