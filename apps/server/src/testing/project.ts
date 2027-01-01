/**
 * The server's services in-process, a project open on a fixture: what `server.ts` serves, built
 * by the same composition root with the tests' adapters. The agents are the ones a test plays
 * (`ScriptedAgents`). No
 * HTTP server and no socket: a test asks a service for what it wants, and calls the editor's MCP
 * tools as an agent's call reaches them, with `callTool`. The server says it listens on
 * `TEST_PORT`, so a thread's MCP address is known and its prompts reach the scripted agent.
 */
import { NodeServices } from "@effect/platform-node";
import { UltrapaintRpcs } from "@ultrapaint/contracts/rpc";
import { defaultSettings, type Settings } from "@ultrapaint/contracts/settings";
import {
  Context,
  Effect,
  FileSystem,
  Layer,
  Path,
  type Schema,
  Stream,
} from "effect";
import { McpSchema, type Tool, type Toolkit } from "effect/ai";
import { RpcTest } from "effect/rpc";
import { type Adapters, ApplicationLayer } from "../composition.ts";
import { ServerConfig, type StorageTarget } from "../config.ts";
import { EventBus } from "../events.ts";
import { ListenPort } from "../listen-port.ts";
import { OpenProject, ProjectManager } from "../project.ts";
import { RpcHandlers } from "../rpc-handlers.ts";
import { CodeEditor } from "../services/code-editor.ts";
import { DesignFiles } from "../services/design-files.ts";
import { DesignSkill } from "../services/design-skill.ts";
import { CallingThread } from "../services/mcp/access.ts";
import { rawTools } from "../services/mcp/raw-tools.ts";
import { ToolkitHandlers } from "../services/mcp/route.ts";
import { OutsideAgents } from "../services/outside-agents.ts";
import { PictureBrowser } from "../services/picture-browser.ts";
import { AgentSandbox } from "../services/threads/agent-sandbox.ts";
import { countFollows, makeFixture, TestEnv } from "./harness.ts";
import { ScriptedAgents } from "./scripted-agents.ts";

/** The port a test's server says it listens on: nothing does, and no scripted agent connects. */
export const TEST_PORT = 1;

/**
 * The tests' adapters: agents the test plays, no sandbox, and the designs' changes the journal
 * and the test tell of (`DesignFiles.report`), no watcher.
 */
export const TestAdapters = {
  agents: Layer.mergeAll(ScriptedAgents.layer, AgentSandbox.layerTest),
  codeEditor: CodeEditor.layerTest,
  designFiles: DesignFiles.layerTest,
  // A machine with no agent on it: nothing a test does runs a person's agent.
  outsideAgents: OutsideAgents.layerTest({}),
  // No browser: a test that draws without an editor gives its own.
  pictureBrowser: PictureBrowser.layerTest,
} satisfies Adapters<ScriptedAgents | AgentSandbox>;

/** The project the test opened: its folder, its home, and the settings it was opened with. */
export class ProjectFixture extends Context.Service<
  ProjectFixture,
  {
    readonly home: string;
    readonly repo: string;
    /** Puts the settings with these changed in force, as saving them does. */
    readonly reopen: (changes: Partial<Settings>) => Effect.Effect<void>;
    readonly settings: Settings;
  }
>()("ultrapaint/server/testing/ProjectFixture") {}

export interface ProjectTestOptions {
  /** The file system every service is given, changed by the test: a write made to fail. */
  readonly fileSystem?: (fs: FileSystem.FileSystem) => FileSystem.FileSystem;
  /** Files written into the fixture before the project opens, by their path in it. */
  readonly files?: Readonly<Record<string, string>>;
  /** A git repository with the fixture committed; a plain folder without. */
  readonly git?: boolean;
  /** Whether the server runs the editor's MCP server, which the tasks and briefing tell of. */
  readonly mcp?: boolean;
  /** The browser that draws pictures while no editor is open; none by default. */
  readonly pictureBrowser?: Adapters<unknown>["pictureBrowser"];
  /** Whether the server was started for a command (`ServerConfig.quiet`). */
  readonly quiet?: boolean;
  /** Settings the project is opened with, over the fixture's own. */
  readonly settings?: Partial<Settings>;
  /**
   * Files written into the state directory (the home, as `managed` keeps it) before the server
   * starts, by their path in it: what an earlier version of the server left there.
   */
  readonly state?: Readonly<Record<string, string>>;
  /**
   * Where the settings are kept: a home directory's file (`managed`, the default), or nowhere,
   * an unsaved session started in the fixture: one that never saves (`ephemeral`, as
   * `--ephemeral` runs), or one that saves into the folder on the first change (`saveOnChange`,
   * as a folder with no configuration runs, ADR 0007). The project is opened either way, with
   * nothing saved. `file` keeps them in `ultrapaint.config.json` in the fixture, with the state
   * beside it, as a project the desktop app opens runs.
   */
  readonly storage?: "managed" | "ephemeral" | "file" | "saveOnChange";
  /**
   * Whether the designs directory is watched, as the server watches it: for the one test of a
   * file written by hand that the watcher must see. Without, a test tells `DesignFiles` itself.
   */
  readonly watch?: boolean;
  /** The built editor the server serves (`--web-dist`), so it names the editor's address. */
  readonly webDist?: string;
}

const storageOf = (
  storage: NonNullable<ProjectTestOptions["storage"]>,
  home: string,
  repo: string
): StorageTarget => {
  if (storage === "managed") {
    return { home, mode: "managed" };
  }
  if (storage === "file") {
    return {
      configPath: `${repo}/ultrapaint.config.json`,
      mode: "file",
      stateDir: `${repo}/.ultrapaint`,
    };
  }
  return storage === "saveOnChange"
    ? { mode: "ephemeral", saveOnChange: true }
    : { mode: "ephemeral" };
};

/**
 * Every service of the server, with a project open on a fresh fixture (`makeFixture`: a designs
 * package with a Home page, and a file of the application's code in `ui/`) and the editor's MCP
 * tools' handlers. Build one per test, or per group that shares it.
 */
export const ProjectTest = (options: ProjectTestOptions = {}) =>
  Layer.unwrap(
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const home = yield* fs.realPath(yield* fs.makeTempDirectoryScoped());
      const repo = yield* makeFixture({ git: options.git ?? false });
      const writeUnder = (
        dir: string,
        files: Readonly<Record<string, string>>
      ) =>
        Effect.forEach(
          Object.entries(files),
          ([file, content]) =>
            Effect.andThen(
              fs.makeDirectory(path.dirname(path.join(dir, file)), {
                recursive: true,
              }),
              fs.writeFileString(path.join(dir, file), content)
            ),
          { discard: true }
        );
      yield* writeUnder(repo, options.files ?? {});
      yield* writeUnder(home, options.state ?? {});
      const settings: Settings = {
        ...defaultSettings(repo),
        designsDir: "designs",
        ...options.settings,
      };
      const opened = Layer.effect(
        ProjectFixture,
        Effect.gen(function* () {
          const project = yield* ProjectManager;
          if (options.storage === "file") {
            // Saved, as a project the desktop app opens has its file.
            yield* Effect.orDie(project.set(settings));
          } else {
            yield* project.apply(settings, "the test's settings");
          }
          return ProjectFixture.of({
            home,
            reopen: (changes) =>
              project.apply({ ...settings, ...changes }, "the test's settings"),
            repo,
            settings,
          });
        })
      );
      const listening = Layer.effectDiscard(
        Effect.flatMap(ListenPort, (port) => port.listening(TEST_PORT))
      );
      return Layer.mergeAll(opened, listening).pipe(
        Layer.provideMerge(ToolkitHandlers),
        Layer.provideMerge(
          ApplicationLayer({
            ...TestAdapters,
            ...(options.watch && { designFiles: DesignFiles.layer }),
            ...(options.pictureBrowser && {
              pictureBrowser: options.pictureBrowser,
            }),
          })
        ),
        Layer.provideMerge(
          ServerConfig.layerTest({
            cwd: repo,
            machine: { home },
            mcp: options.mcp ?? true,
            quiet: options.quiet ?? false,
            storage: storageOf(options.storage ?? "managed", home, repo),
            userDir: home,
            webDist: options.webDist,
          })
        )
      );
    })
  ).pipe(
    Layer.provideMerge(DesignSkill.layerTest),
    Layer.provideMerge(
      options.fileSystem
        ? Layer.effect(
            FileSystem.FileSystem,
            Effect.map(FileSystem.FileSystem, options.fileSystem)
          ).pipe(Layer.provideMerge(NodeServices.layer))
        : NodeServices.layer
    )
  );

/**
 * The editor's requests in-process: the RPC handlers, which only route, over a project of the
 * test's own, called through an in-memory client with no socket and no port. It gives the socket
 * harness's `TestEnv`, so a test of what the services do is written as the editor asks for it;
 * what only the wire does (schema rejection, the origin and token guards, event streaming over a
 * socket, health) stays on `TestServer`.
 */
export const ProjectRpc = (options: ProjectTestOptions = {}) =>
  Layer.effect(
    TestEnv,
    Effect.gen(function* () {
      const { home, repo, settings } = yield* ProjectFixture;
      const client = yield* RpcTest.makeClient(UltrapaintRpcs);
      const { followed } = yield* EventBus;
      const follows = yield* countFollows(followed);
      // No socket, so no editor is connected.
      const editors = Effect.succeed(0);
      return { client, editors, follows, home, port: 0, repo, settings };
    })
  ).pipe(Layer.provide(RpcHandlers), Layer.provideMerge(ProjectTest(options)));

/**
 * A file of the project written past the editor (by an agent, by hand) heard of, as the watch
 * of the designs would hear of it: a `ProjectTest` has no watcher, and the test tells
 * `DesignFiles` of the file as it is on disk now (`rel` from the project's folder; gone is
 * told as gone).
 */
export const heardOf = Effect.fnUntraced(function* (rel: string) {
  const { repo } = yield* ProjectFixture;
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const abs = path.join(repo, rel);
  const content = (yield* fs.exists(abs))
    ? yield* fs.readFileString(abs)
    : null;
  const project = yield* OpenProject;
  yield* project.service(DesignFiles)((files) => files.report(rel, content));
});

/**
 * A test's own project, its services asked for directly: each test builds its world
 * (docs/TESTING.md rule 3). A `layer(ProjectTest())` shared by several tests is shared state.
 */
export const withProject =
  (options: ProjectTestOptions = {}) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    effect.pipe(Effect.provide(ProjectTest(options)), Effect.scoped);

/** A test's own project, asked through `ProjectRpc`: each test builds its world. */
export const inAProject =
  (options: ProjectTestOptions = {}) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    effect.pipe(Effect.provide(ProjectRpc(options)), Effect.scoped);

/**
 * One of the editor's MCP tools, called as an agent's call reaches its handler: the parameters
 * decoded, the handler run, its answer or its failure back. `thread` is the calling thread, as
 * the token an agent connects with says; without one the call is an agent's from outside the
 * editor.
 */
export const callTool = <
  Tools extends Record<string, Tool.Any>,
  Name extends keyof Tools & string,
>(
  toolkit: Toolkit.Toolkit<Tools>,
  name: Name,
  parameters: Tool.ParametersEncoded<Tools[Name]>,
  thread?: string
) =>
  Effect.gen(function* () {
    const handlers = yield* toolkit;
    // The handler takes JSON as an agent's call carries it; a tool's encoded parameters are that
    // JSON, typed by the tool.
    const results = yield* handlers.handle(name, parameters as Schema.Json);
    const last = yield* Stream.runLast(results);
    if (last._tag === "None" || last.value.isFailure) {
      return yield* Effect.die(new Error(`${name} gave no answer`));
    }
    // A tool fails in the error channel (its failure mode is "error"), so what it gives is its
    // success.
    return last.value.result as Tool.Success<Tools[Name]>;
  }).pipe(Effect.provideService(CallingThread, thread));

/**
 * One of the editor's tools that answer by hand (`get_screenshot`, `ask_user`), called as an
 * agent's call reaches it: its parameters decoded, its answer back as the agent gets it, a
 * picture, a sentence or a form. `request` is what the agent's client said of itself with the
 * call: by default it speaks the stateless revision and shows no form.
 */
export const callRawTool = <T extends Tool.Any>(
  tool: T,
  parameters: Tool.ParametersEncoded<T>,
  options: {
    readonly request?: Partial<McpSchema.McpRequestContext["Service"]>;
    readonly thread?: string;
  } = {}
) =>
  Effect.gen(function* () {
    const all = yield* rawTools;
    const found = all.find((raw) => raw.tool.name === tool.name);
    if (found === undefined) {
      return yield* Effect.die(
        new Error(`${tool.name} is no tool answered by hand`)
      );
    }
    return yield* found.handle(parameters);
  }).pipe(
    Effect.provideService(CallingThread, options.thread),
    Effect.provideService(McpSchema.McpRequestContext, {
      clientCapabilities: {},
      clientId: 0,
      protocolVersion: "2026-07-28",
      ...options.request,
    })
  );
