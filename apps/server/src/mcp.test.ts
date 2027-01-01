import { createHash } from "node:crypto";
import path from "node:path";
import { assert, describe } from "@effect/vitest";
import { emptySystemComponent } from "@ultrapaint/contracts/testing/components";
import { defaultLookOf } from "@ultrapaint/system-components/defaults";
import {
  type Context,
  Effect,
  Fiber,
  FileSystem,
  type Layer,
  Option,
  Queue,
  Ref,
  type Scope,
  Stream,
} from "effect";
import { McpSchema } from "effect/ai";
import { TestClock } from "effect/testing";
import { EventBus } from "./events.ts";
import { readPngText } from "./png-text.ts";
import {
  OpenProject,
  ProjectManager,
  type ProjectServices,
} from "./project.ts";
import { canvasText } from "./services/canvas-files.ts";
import { CommentsService } from "./services/comments.ts";
import { DesignSkill } from "./services/design-skill.ts";
import { DesignSystemService } from "./services/design-system.ts";
import { EditService } from "./services/edit.ts";
import { EditorSelection } from "./services/editor-selection.ts";
import { AskUser } from "./services/mcp/ask-user.ts";
import { EditorTools } from "./services/mcp/route.ts";
import { GetScreenshot } from "./services/mcp/screenshot.ts";
import { SKILLS_EXTENSION } from "./services/mcp/skill-manifest.ts";
import { PagesService } from "./services/pages.ts";
import { Screenshots } from "./services/screenshots.ts";
import { ThreadSessions } from "./services/threads/thread-session.ts";
import { ThreadStore } from "./services/threads/thread-store.ts";
import { FIGMA_REFERENCE } from "./skills/index.ts";
import {
  subscribed,
  TestEnv,
  TestServer,
  waitForThread,
} from "./testing/harness.ts";
import {
  askMcp,
  callMcp,
  initializeLegacy,
  toolCaller,
} from "./testing/mcp.ts";
import { aPicturePage, aServersBrowser, TINY_PNG } from "./testing/pictures.ts";
import {
  callRawTool,
  callTool,
  ProjectFixture,
  ProjectTest,
  type ProjectTestOptions,
} from "./testing/project.ts";
import { slowIt as it } from "./testing/slow-it.ts";

/** A file of the design skill a resource names by its URI. */
const SKILL_URI_RE = /`(skill:\/\/ultrapaint\/[^`]+\.md)`/g;

/** A `SKILL.md`'s front matter: its name, and its description as a JSON string. */
const FRONT_MATTER_RE = /^---\nname: (.+)\ndescription: (".*")\n---\n/;

/** A file of a skill as its manifest lists it. */
interface ManifestFile {
  readonly digest: string;
  readonly size: number;
  readonly uri: string;
}

/** A skill as `skills/list` and `skills/get` give it. */
interface ListedSkill {
  readonly frontmatter: Record<string, unknown>;
  readonly resources: readonly ManifestFile[];
  readonly uri: string;
}

/** What the Skills extension's answers carry, as these tests read them. */
interface SkillsResult {
  readonly capabilities?: { readonly extensions?: Record<string, unknown> };
  readonly contents?: readonly { readonly text: string }[];
  readonly resources?: readonly { readonly uri: string }[];
  readonly skill?: ListedSkill;
  readonly skills?: readonly ListedSkill[];
}

/** The Skills extension asked over the wire, its answers read as the tests below read them. */
/** What `list_pages` says of the test server's project: its one page. */
const HOME_ALONE = [
  'canvas "" (Designs), files in designs/',
  "  Home: home.page.json; /home",
].join("\n");

const askSkills =
  (port: number, token: string) =>
  (method: string, params?: Record<string, unknown>) =>
    Effect.map(askMcp(port, token)(method, params), (answer) => ({
      error: answer.error,
      result: answer.result as SkillsResult | undefined,
    }));

/** The project's own token, the server's settings in force. */
const outsideAgent = Effect.gen(function* () {
  const { client, port, settings } = yield* TestEnv;
  yield* client["settings.set"](settings);
  const { token } = yield* client["mcp.connection"]();
  return askSkills(port, token);
});

/** The design skill as `skills/list` lists it. */
const listedSkill = Effect.gen(function* () {
  const ask = yield* outsideAgent;
  const [skill] = (yield* ask("skills/list")).result?.skills ?? [];
  assert.isDefined(skill);
  return { ask, skill: skill as ListedSkill };
});

/**
 * What only the wire does, on a server of its own over a socket (docs/TESTING.md rules 1 and 3):
 * the token gate, the protocol revisions, what `tools/list` carries. The real clock: what is
 * under test is the server's IO, which a test clock does not drive.
 */
const onAServer = <A, E>(
  name: string,
  body: () => Effect.Effect<
    A,
    E,
    Layer.Success<typeof TestServer> | Scope.Scope
  >,
  timeout = 60_000
) =>
  // real clock: the editor's MCP server over a real socket.
  it.live(
    name,
    () => body().pipe(Effect.provide(TestServer), Effect.scoped),
    timeout
  );

/**
 * What a tool does, on a project of the test's own, called in-process as an agent's call reaches
 * its handler (`callTool`, `callRawTool`).
 */
const toolTest =
  (options: ProjectTestOptions = {}) =>
  <A, E>(
    name: string,
    body: () => Effect.Effect<
      A,
      E,
      Layer.Success<ReturnType<typeof ProjectTest>> | Scope.Scope
    >,
    timeout?: number
  ) =>
    it.effect(
      name,
      () => body().pipe(Effect.provide(ProjectTest(options)), Effect.scoped),
      timeout
    );
const inAProject = toolTest();

/** An editor tool, called by an agent outside the editor, or by `thread`'s. */
const tool = <Name extends keyof typeof EditorTools.tools & string>(
  name: Name,
  parameters: Parameters<typeof callTool<typeof EditorTools.tools, Name>>[2],
  thread?: string
) => callTool(EditorTools, name, parameters, thread);

/** Why a tool refused, in the words the agent reads. */
const refusal = <Name extends keyof typeof EditorTools.tools & string>(
  name: Name,
  parameters: Parameters<typeof callTool<typeof EditorTools.tools, Name>>[2]
) => Effect.map(Effect.flip(tool(name, parameters)), (f) => f.message);

/** The text of a tool's answer given by hand. */
const textOf = (answer: McpSchema.CallToolResult | McpSchema.InputRequired) =>
  answer instanceof McpSchema.InputRequired
    ? ""
    : answer.content.map((c) => (c.type === "text" ? c.text : "")).join("");

/** What a fill in a card's body, whose height follows its content, is told as. */
const FILL_IN_CARD =
  /^t_\w+: Fill height takes the room the component leaves, and it leaves none/;

/** A heading set in a text style, as an agent puts it in. */
const HEADING = {
  role: "heading",
  text: "Pricing",
  textStyle: "Heading xl",
  type: "text",
};

/** The id of a styled heading put at the top of /home, with no size of its own: no warning. */
const styledHeading = Effect.gen(function* () {
  const { created, warnings } = yield* tool("apply_operations", {
    ops: [inserted(HEADING)],
    route: "/home",
  });
  assert.isUndefined(warnings);
  return created[0] ?? "";
});

/** A styled text given both a size and a line height of its own, as `apply_operations` warns of it. */
const BOTH_OVERRIDE =
  /: lineHeight and size override its text style Heading xl\. Set them to null/;

/** A text node an agent inserts at the top of a page. */
const inserted = (node: Record<string, unknown>) => ({
  node,
  op: "insert",
  parent: null,
});

/** The ids of a page's top nodes and their texts, as `read_page` gives them. */
const topTexts = (route: string) =>
  Effect.map(tool("read_page", { full: true, route }), ({ document }) =>
    (
      document as { root: { children: { id: string; text?: string }[] } }
    ).root.children.map((c) => [c.id, c.text])
  );

/** A page made through the tools, to work on. */
const pageAt = (name: string, route: string) =>
  tool("create_page", { name, route });

/** A service of the project the tools work on. */
const inProject = <I extends ProjectServices, S, A, E>(
  key: Context.Key<I, S>,
  f: (service: S) => Effect.Effect<A, E>
) => Effect.flatMap(OpenProject, (p) => p.use(Effect.flatMap(key, f)));

/** The frames the root canvas saves. */
const framesNow = inProject(PagesService, (p) =>
  Effect.map(p.readCanvas(""), (layout) => layout.frames)
);

/** The root canvas's `canvas.json` as it is on disk. */
const canvasJson = Effect.gen(function* () {
  const { repo } = yield* ProjectFixture;
  const fs = yield* FileSystem.FileSystem;
  return yield* fs.readFileString(path.join(repo, "designs", "canvas.json"));
});

/** The undo journal's state: what an undo would take back. */
const journal = inProject(EditService, (e) => e.state);

describe("the editor's MCP server, over the wire", () => {
  onAServer("turns away a caller without a token", () =>
    Effect.gen(function* () {
      const { port } = yield* TestEnv;
      const response = yield* callMcp(port, undefined, {
        method: "tools/list",
      });
      assert.strictEqual(response.status, 403);
    })
  );

  onAServer("turns away a token that belongs to no session", () =>
    Effect.gen(function* () {
      const { port } = yield* TestEnv;
      const response = yield* callMcp(port, "mcp_made_up", {
        method: "tools/list",
      });
      assert.strictEqual(response.status, 403);
    })
  );

  onAServer(
    "turns away a caller without a token however the path is spelled",
    () =>
      Effect.gen(function* () {
        const { client, port } = yield* TestEnv;
        const { token } = yield* client["mcp.connection"]();
        for (const spelled of [
          "/MCP",
          "//mcp",
          "/%6dcp",
          "/mcp/",
          "/Mcp?x=1",
        ]) {
          const refused = yield* callMcp(
            port,
            undefined,
            { method: "tools/list" },
            {},
            spelled
          );
          assert.strictEqual(refused.status, 403, spelled);
          // The same spelling with the token reaches the tools: the router does route it.
          const answered = yield* callMcp(
            port,
            token,
            { method: "tools/list" },
            {},
            spelled
          );
          assert.strictEqual(answered.status, 200, spelled);
        }
      })
  );

  onAServer(
    "speaks 2026-07-28 without a handshake, and the revision Codex asks for without its flag",
    () =>
      Effect.gen(function* () {
        const { client, port } = yield* TestEnv;
        const { token } = yield* client["mcp.connection"]();
        const discovered = yield* callMcp(port, token, {
          method: "server/discover",
        }).pipe(
          Effect.flatMap((response) =>
            Effect.promise(
              () =>
                response.json() as Promise<{
                  result: { supportedVersions: string[] };
                }>
            )
          )
        );
        assert.deepStrictEqual(discovered.result.supportedVersions, [
          "2026-07-28",
          "2025-11-25",
          "2025-06-18",
        ]);
        const legacy = yield* initializeLegacy(port, token, "2025-06-18");
        assert.strictEqual(legacy.result.protocolVersion, "2025-06-18");
        // A revision no longer offered is answered with the newest of the older ones.
        const old = yield* initializeLegacy(port, token, "2025-03-26");
        assert.strictEqual(old.result.protocolVersion, "2025-11-25");
      })
  );

  onAServer(
    "asks for the user's answers with a form, and takes them on the call that brings them",
    () =>
      Effect.gen(function* () {
        const { client, port } = yield* TestEnv;
        const { token } = yield* client["mcp.connection"]();
        const ask = (retry: Record<string, unknown> = {}) =>
          callMcp(
            port,
            token,
            {
              method: "tools/call",
              params: {
                arguments: { questions: QUESTIONS },
                name: "ask_user",
                ...retry,
              },
            },
            FORMS
          ).pipe(
            Effect.flatMap((response) =>
              Effect.promise(
                () =>
                  response.json() as Promise<{
                    result: {
                      content?: readonly { readonly text: string }[];
                      inputRequests?: Record<string, { method: string }>;
                      requestState?: string;
                      resultType: string;
                    };
                  }>
              )
            )
          );
        const first = yield* ask();
        assert.strictEqual(first.result.resultType, "input_required");
        assert.strictEqual(
          first.result.inputRequests?.answers?.method,
          "elicitation/create"
        );
        const second = yield* ask({
          inputResponses: {
            answers: { action: "accept", content: { plan: "pro" } },
          },
          requestState: first.result.requestState,
        });
        assert.strictEqual(second.result.resultType, "complete");
        assert.include(
          second.result.content?.[0]?.text ?? "",
          "1. Which plan? — Pro [pro]"
        );
      })
  );

  onAServer(
    "tells an agent what the editor has selected, as the editor last said (ADR 0003)",
    () =>
      Effect.gen(function* () {
        const { client, port, settings } = yield* TestEnv;
        yield* client["settings.set"](settings);
        const { token } = yield* client["mcp.connection"]();
        const call = toolCaller(port, token);
        const before = yield* call("get_context", {});
        assert.deepStrictEqual(before.result.structuredContent.selection, []);
        const nodes = [{ name: "Header", ref: "/home#c_1" }];
        yield* client["editor.select"]({ nodes });
        const after = yield* call("get_context", {});
        assert.deepStrictEqual(after.result.structuredContent.selection, nodes);
      })
  );

  onAServer(
    "answers a thread's agent with the token its session was given, as that thread",
    () =>
      Effect.gen(function* () {
        const { client, port, settings } = yield* TestEnv;
        yield* client["settings.set"](settings);
        const thread = yield* client["threads.create"]({ agentId: "fake" });
        // The agent reports the MCP server it was handed, token and all.
        yield* client["threads.prompt"]({
          attachments: [],
          text: "mcp",
          threadId: thread.id,
        });
        const { items } = yield* waitForThread(
          thread.id,
          (_, all) => all.at(-1)?.kind === "turn_end"
        );
        const said = items
          .map((i) => (i.kind === "agent" ? i.text : ""))
          .find((t) => t.startsWith("mcp:"));
        const [url, token = ""] = (said ?? "").slice("mcp:".length).split("|");
        assert.include(url ?? "", `127.0.0.1:${port}/mcp`);
        assert.isTrue(token.startsWith("mcp_"));

        const listed = yield* callMcp(port, token, { method: "tools/list" });
        assert.strictEqual(listed.status, 200);
        const pages = yield* toolCaller(port, token)("list_pages", {});
        assert.strictEqual(pages.result.content[0]?.text, HOME_ALONE);
        // The token says which thread calls: the canvas shows that thread's agent at work.
        const focused = yield* subscribed(
          Stream.runHead(client["events.agent.focus"]())
        );
        yield* toolCaller(port, token)("focus", { route: "/home" });
        const event = yield* Fiber.join(focused);
        assert.strictEqual(
          Option.getOrNull(event)?.threadId,
          thread.id,
          "the focus is the thread's"
        );
      }),
    30_000
  );

  onAServer(
    "lets an agent outside the editor in with the project's token",
    () =>
      Effect.gen(function* () {
        const { client, port, settings } = yield* TestEnv;
        yield* client["settings.set"](settings);
        const connection = yield* client["mcp.connection"]();
        assert.isTrue(connection.enabled);
        assert.include(connection.url, `127.0.0.1:${port}/mcp`);
        const pages = yield* toolCaller(port, connection.token)(
          "list_pages",
          {}
        );
        assert.strictEqual(pages.result.content[0]?.text, HOME_ALONE);
      })
  );

  onAServer(
    "serves the design skill's files as resources by their paths, worded with their URIs, and a project's own by its name",
    () =>
      Effect.gen(function* () {
        const { client, port, repo, settings } = yield* TestEnv;
        yield* client["settings.set"](settings);
        const { token } = yield* client["mcp.connection"]();
        const fs = yield* FileSystem.FileSystem;
        const json = (body: {
          method: string;
          params?: Record<string, unknown>;
        }) =>
          callMcp(port, token, body).pipe(
            Effect.flatMap((response) =>
              Effect.promise(
                () =>
                  response.json() as Promise<{
                    error?: unknown;
                    result?: {
                      contents?: { text: string; uri: string }[];
                      resources?: { name: string; uri: string }[];
                    };
                  }>
              )
            )
          );
        const listed = yield* json({ method: "resources/list" });
        assert.includeMembers(
          (listed.result?.resources ?? []).map((r) => r.uri),
          Object.keys((yield* DesignSkill).files).map(
            (file) => `skill://ultrapaint/${file}`
          )
        );
        const read = (uri: string) =>
          Effect.map(
            json({ method: "resources/read", params: { uri } }),
            (answer) => answer.result?.contents?.[0]?.text
          );
        const core = (yield* read("skill://ultrapaint/SKILL.md")) ?? "";
        assert.include(core, "# Ultrapaint");
        // An MCP client may be on another machine: the files it is sent to are resources too.
        assert.notInclude(core, "`references/");
        assert.notInclude(core, ".cache");
        const named = [
          ...new Set([...core.matchAll(SKILL_URI_RE)].map((m) => m[1] ?? "")),
        ];
        assert.isNotEmpty(named);
        for (const uri of named) {
          const text = yield* read(uri);
          assert.isDefined(text, `${uri} is not served`);
          assert.notInclude(text, "`references/", uri);
        }
        assert.strictEqual(yield* read("skill://ultrapaint/ultrapaint"), core);

        yield* fs.makeDirectory(path.join(repo, ".claude/skills/voice"), {
          recursive: true,
        });
        yield* fs.writeFileString(
          path.join(repo, ".claude/skills/voice/SKILL.md"),
          "# Voice\n\nPlain words.\n"
        );
        // A project's own skill is read once the settings turn it on (ADR 0022).
        assert.isUndefined(yield* read("skill://ultrapaint/voice"));
        const voiceOn = { enabled: [".claude/skills/voice/SKILL.md"] };
        yield* client["settings.set"]({ ...settings, skills: voiceOn });
        assert.include(yield* read("skill://ultrapaint/voice"), "Plain words.");

        // With the project's copy chosen, its files are read under skill://ultrapaint/ultrapaint,
        // the editor's own references with them (ADR 0022).
        const copy = path.join(repo, ".agents/skills/ultrapaint");
        yield* fs.makeDirectory(path.join(copy, "references/kinds"), {
          recursive: true,
        });
        yield* fs.writeFileString(
          path.join(copy, "SKILL.md"),
          '---\nname: ultrapaint\ndescription: "Interface design rules."\n---\n\n# Ultrapaint\n\nSketch first, then open `references/kinds/sketch.md`.\n'
        );
        yield* fs.writeFileString(
          path.join(copy, "references/kinds/sketch.md"),
          "# Sketching\n\nThree layouts.\n"
        );
        yield* client["settings.set"]({
          ...settings,
          skills: { ...voiceOn, designSkill: "project" },
        });
        const refused = yield* json({
          method: "resources/read",
          params: { uri: "skill://ultrapaint/SKILL.md" },
        });
        assert.include(
          JSON.stringify(refused.error),
          "read skill://ultrapaint/ultrapaint"
        );
        assert.include(
          yield* read("skill://ultrapaint/ultrapaint"),
          "Sketch first, then open `skill://ultrapaint/ultrapaint/references/kinds/sketch.md`."
        );
        assert.include(
          yield* read(
            "skill://ultrapaint/ultrapaint/references/kinds/sketch.md"
          ),
          "Three layouts."
        );
        assert.include(
          yield* read(`skill://ultrapaint/ultrapaint/${FIGMA_REFERENCE}`),
          "# Importing from Figma"
        );
        assert.include(
          yield* read(`skill://ultrapaint/${FIGMA_REFERENCE}`),
          "# Importing from Figma"
        );

        // Turned off, the design skill is not read.
        yield* client["settings.set"]({
          ...settings,
          skills: { ...voiceOn, disabled: ["ultrapaint"] },
        });
        assert.isUndefined(yield* read("skill://ultrapaint/SKILL.md"));
      })
  );

  onAServer(
    "declares the Skills extension on the stateless revision and on a session's (ADR 0003)",
    () =>
      Effect.gen(function* () {
        const { client, port } = yield* TestEnv;
        const ask = yield* outsideAgent;
        const discovered = yield* ask("server/discover");
        assert.deepStrictEqual(
          discovered.result?.capabilities?.extensions?.[SKILLS_EXTENSION],
          { directoryRead: true }
        );
        const { token } = yield* client["mcp.connection"]();
        const legacy = yield* initializeLegacy(port, token, "2025-11-25");
        assert.property(
          (legacy.result.capabilities as { extensions: object }).extensions,
          SKILLS_EXTENSION
        );
      })
  );

  onAServer(
    "lists one skill, the design skill, by its name and description, its manifest every file (ADR 0003)",
    () =>
      Effect.gen(function* () {
        const { ask, skill } = yield* listedSkill;
        assert.strictEqual(skill.uri, "skill://ultrapaint/SKILL.md");
        assert.deepStrictEqual(skill.frontmatter, {
          description: (yield* DesignSkill).description,
          name: "ultrapaint",
        });
        assert.deepStrictEqual(
          (yield* ask("skills/get", { uri: skill.uri })).result?.skill,
          skill
        );
        assert.sameMembers(
          skill.resources.map((file) => file.uri),
          Object.keys((yield* DesignSkill).files).map(
            (file) => `skill://ultrapaint/${file}`
          )
        );
      })
  );

  onAServer(
    "reads each file of the design skill as its manifest says, the core's front matter as its listing (ADR 0003)",
    () =>
      Effect.gen(function* () {
        const { ask, skill } = yield* listedSkill;
        // The bytes read are the bytes the manifest describes, or a client discards the skill.
        for (const file of skill.resources) {
          const read = yield* ask("resources/read", { uri: file.uri });
          const bytes = new TextEncoder().encode(
            read.result?.contents?.[0]?.text ?? ""
          );
          assert.strictEqual(bytes.byteLength, file.size, file.uri);
          assert.strictEqual(
            `sha256:${createHash("sha256").update(bytes).digest("hex")}`,
            file.digest,
            file.uri
          );
        }
        const core = yield* ask("resources/read", { uri: skill.uri });
        // Typed by hand: the linter otherwise takes the match for non-null.
        const front: RegExpExecArray | null = FRONT_MATTER_RE.exec(
          core.result?.contents?.[0]?.text ?? ""
        );
        assert.strictEqual(front?.[1], skill.frontmatter.name);
        assert.strictEqual(
          JSON.parse(front?.[2] ?? "null"),
          skill.frontmatter.description
        );
      })
  );

  onAServer(
    "lists no skill to an editor thread, whose briefing names the files it still reads (ADR 0003)",
    () =>
      Effect.gen(function* () {
        const { client, port, settings } = yield* TestEnv;
        yield* client["settings.set"](settings);
        const thread = yield* client["threads.create"]({ agentId: "fake" });
        yield* client["threads.prompt"]({
          attachments: [],
          text: "mcp",
          threadId: thread.id,
        });
        const { items } = yield* waitForThread(
          thread.id,
          (_, all) => all.at(-1)?.kind === "turn_end"
        );
        const said = items
          .map((i) => (i.kind === "agent" ? i.text : ""))
          .find((t) => t.startsWith("mcp:"));
        const [, token = ""] = (said ?? "").slice("mcp:".length).split("|");
        const ask = askSkills(port, token);
        assert.deepStrictEqual((yield* ask("skills/list")).result?.skills, []);
        assert.isDefined(
          (yield* ask("skills/get", { uri: "skill://ultrapaint/SKILL.md" }))
            .error
        );
        const read = yield* ask("resources/read", {
          uri: "skill://ultrapaint/SKILL.md",
        });
        assert.include(read.result?.contents?.[0]?.text, "# Ultrapaint");
      })
  );

  onAServer(
    "neither lists nor reads the design skill once the settings turn it off (ADR 0022, ADR 0003)",
    () =>
      Effect.gen(function* () {
        const { client, port, settings } = yield* TestEnv;
        yield* client["settings.set"]({
          ...settings,
          skills: { disabled: ["ultrapaint"] },
        });
        const { token } = yield* client["mcp.connection"]();
        const ask = askSkills(port, token);
        assert.deepStrictEqual((yield* ask("skills/list")).result?.skills, []);
        assert.notInclude(
          ((yield* ask("resources/list")).result?.resources ?? []).map(
            (resource) => resource.uri
          ),
          "skill://ultrapaint/SKILL.md"
        );
        const read = yield* ask("resources/read", {
          uri: "skill://ultrapaint/SKILL.md",
        });
        assert.include(read.error?.message, "turned off");
      })
  );

  onAServer(
    "tells an agent outside the editor where the Figma matching rules are, with a Figma task only",
    () =>
      Effect.gen(function* () {
        const { client, port, settings } = yield* TestEnv;
        yield* client["settings.set"](settings);
        const { token } = yield* client["mcp.connection"]();
        const prompt = (name: string, argument?: string) =>
          callMcp(port, token, {
            method: "prompts/get",
            params: { arguments: argument ? { argument } : {}, name },
          }).pipe(
            Effect.flatMap((response) =>
              Effect.promise(
                () =>
                  response.json() as Promise<{
                    result: { messages?: { content: { text: string } }[] };
                  }>
              )
            ),
            Effect.map((got) => got.result.messages?.[0]?.content.text ?? "")
          );
        const rules = "`skill://ultrapaint/references/system/figma.md`";
        assert.include(yield* prompt("import-figma"), rules);
        assert.include(yield* prompt("sync", "figma"), rules);
        assert.notInclude(yield* prompt("sync", "design"), rules);
        assert.notInclude(yield* prompt("implement", "/home"), rules);
      })
  );

  onAServer(
    "offers the tasks as prompts, their argument completed from the project",
    () =>
      Effect.gen(function* () {
        const { client, port, settings } = yield* TestEnv;
        yield* client["settings.set"](settings);
        const { token } = yield* client["mcp.connection"]();
        const json = (body: {
          method: string;
          params?: Record<string, unknown>;
        }) =>
          callMcp(port, token, body).pipe(
            Effect.flatMap((response) =>
              Effect.promise(
                () =>
                  response.json() as Promise<{
                    result: {
                      completion?: { values: string[] };
                      messages?: { content: { text: string } }[];
                      prompts?: { name: string }[];
                    };
                  }>
              )
            )
          );
        const listed = yield* json({ method: "prompts/list" });
        assert.includeMembers(
          (listed.result.prompts ?? []).map((p) => p.name),
          ["implement", "update-from-code", "redraw", "sync"]
        );
        const pagesOrCanvases = yield* json({
          method: "completion/complete",
          params: {
            argument: { name: "argument", value: "" },
            ref: { name: "update-from-code", type: "ref/prompt" },
          },
        });
        assert.includeMembers(pagesOrCanvases.result.completion?.values ?? [], [
          '""',
          "home.page.json",
        ]);
        // A component is brought up to date from its code too (ADR 0017).
        yield* client["components.fromDefault"]({ name: "Button" });
        const components = yield* json({
          method: "completion/complete",
          params: {
            argument: { name: "argument", value: "component:" },
            ref: { name: "update-from-code", type: "ref/prompt" },
          },
        });
        assert.deepStrictEqual(components.result.completion?.values, [
          "component:Button",
        ]);
        const completed = yield* json({
          method: "completion/complete",
          params: {
            argument: { name: "argument", value: "/h" },
            ref: { name: "implement", type: "ref/prompt" },
          },
        });
        assert.deepStrictEqual(completed.result.completion?.values, ["/home"]);
        const got = yield* json({
          method: "prompts/get",
          params: { arguments: { argument: "/home" }, name: "implement" },
        });
        const text = got.result.messages?.[0]?.content.text ?? "";
        assert.include(text, "Implement the page Home");
        // Worded for an agent with the tools: it marks the design implemented through them.
        assert.include(text, 'handoff with action "mark"');
      })
  );

  onAServer(
    "gives the Implement task's pictures as images after its text, as a prompt and through handoff",
    () =>
      Effect.gen(function* () {
        const { client, port, settings } = yield* TestEnv;
        yield* client["settings.set"](settings);
        const { token } = yield* client["mcp.connection"]();
        // The test is the editor: it draws every picture asked.
        yield* subscribed(
          client["events.screenshot"]().pipe(
            Stream.runForEach(({ requestId }) =>
              client["screenshots.deliver"]({
                dataUrl: `data:image/png;base64,${TINY_PNG}`,
                requestId,
              })
            )
          )
        );
        const ask = askMcp(port, token);
        const image = { data: TINY_PNG, mimeType: "image/png", type: "image" };
        const prompt = (yield* ask("prompts/get", {
          arguments: { argument: "/home" },
          name: "implement",
        })).result as {
          messages: { content: Partial<typeof image & { text: string }> }[];
        };
        const [first, ...pictures] = prompt.messages;
        assert.deepStrictEqual(
          pictures.map((message) => message.content),
          [image]
        );
        const read = (yield* ask("tools/call", {
          arguments: { action: "read", target: "/home" },
          name: "handoff",
        })).result as { content: Partial<typeof image & { text: string }>[] };
        assert.deepStrictEqual(read.content.slice(1), [image]);
        // One text, whichever way it is asked for.
        assert.include(first?.content.text ?? "", "Implement the page Home");
        assert.strictEqual(read.content[0]?.text, first?.content.text);
      })
  );

  onAServer(
    "sends an outline, the list of pages and the format as text once, with no copy beside it",
    () =>
      Effect.gen(function* () {
        const { client, port } = yield* TestEnv;
        const { token } = yield* client["mcp.connection"]();
        const ask = askMcp(port, token);
        const listed = (yield* ask("tools/list", {})).result as {
          tools: { name: string; outputSchema?: unknown }[];
        };
        const asked = {
          get_document_format: {},
          list_pages: {},
          read_page: { route: "/home" },
        };
        for (const [name, parameters] of Object.entries(asked)) {
          const definition = listed.tools.find((one) => one.name === name);
          assert.isDefined(definition, name);
          assert.notProperty(definition, "outputSchema", name);
          const { result } = yield* ask("tools/call", {
            arguments: parameters,
            name,
          });
          const answer = result as {
            content: { text: string; type: string }[];
          };
          assert.lengthOf(answer.content, 1, name);
          assert.notProperty(answer, "structuredContent", name);
          assert.isFalse(answer.content[0]?.text.startsWith("{"), name);
        }
      })
  );

  onAServer(
    "keeps what an agent reads of the tools under its budget, and says no more than it needs",
    () =>
      Effect.gen(function* () {
        const { client, port } = yield* TestEnv;
        const { token } = yield* client["mcp.connection"]();
        const listed = yield* callMcp(port, token, {
          method: "tools/list",
        }).pipe(
          Effect.flatMap((response) =>
            Effect.promise(
              () =>
                response.json() as Promise<{
                  result: {
                    tools: {
                      description: string;
                      inputSchema: unknown;
                      name: string;
                    }[];
                  };
                }>
            )
          )
        );
        // What reaches the model: the name, the description and the input schema. Output
        // schemas stay on the wire (Claude Code and Codex both leave them out). The tools
        // cost about 7,900 tokens before the descriptions were cut down, and 16,000
        // characters before they were cut again with the schemas' defaults (ADR 0015);
        // raise this only for a tool that earns it. Raised from 13,600 for `chats` (ADR 0002),
        // about 450 characters, the one way a chat starts and drives another; to 14,110 for
        // write_design_system's `patterns` (ADR 0014), the product's behaviour saved as its look is;
        // to 14,230 for combine and flatten (ADR 0027), the one way an agent joins shapes into a mark;
        // to 14,830 for when to call eight tools whose descriptions said only what they return
        // (map_values, next_batch, read_design_system, scan_design_system and four more);
        // to 15,050 for `full`, `canvas`, `frames` and `part` (ADR 0003): each is how an agent asks
        // for what an answer now leaves out, tens of thousands of characters a read;
        // to 15,180 for `filter` (ADR 0003): a question over pages in one call, not a read of each.
        const visible = listed.result.tools.map((t) =>
          JSON.stringify({
            description: t.description,
            inputSchema: t.inputSchema,
            name: t.name,
          })
        );
        const total = visible.join("").length;
        assert.isBelow(total, 15_180, `the tools take ${total} characters`);
        // An optional parameter is a plain property, not a union with null, and a number is a
        // number, not also the strings "NaN" and "Infinity".
        for (const t of listed.result.tools) {
          const schema = t.inputSchema as {
            properties?: Record<string, unknown>;
            required?: string[];
          };
          for (const [name, property] of Object.entries(
            schema.properties ?? {}
          )) {
            const encoded = JSON.stringify(property);
            if (!schema.required?.includes(name)) {
              assert.notInclude(encoded, '"null"', `${t.name}.${name}`);
            }
            // Codex fills in a missing `items` as strings: every array says what it holds.
            if ((property as { type?: string }).type === "array") {
              assert.property(property, "items", `${t.name}.${name}`);
            }
            assert.notInclude(encoded, "Infinity", `${t.name}.${name}`);
          }
        }
      })
  );

  onAServer(
    "says of each tool whether it reads, changes or takes away, and that it reaches nothing outside",
    () =>
      Effect.gen(function* () {
        const { client, port } = yield* TestEnv;
        const { token } = yield* client["mcp.connection"]();
        const listed = yield* callMcp(port, token, {
          method: "tools/list",
        }).pipe(
          Effect.flatMap((response) =>
            Effect.promise(
              () =>
                response.json() as Promise<{
                  result: {
                    tools: {
                      annotations?: {
                        destructiveHint?: boolean;
                        idempotentHint?: boolean;
                        openWorldHint?: boolean;
                        readOnlyHint?: boolean;
                      };
                      name: string;
                    }[];
                  };
                }>
            )
          )
        );
        const { tools } = listed.result;
        const named = (
          hint: "destructiveHint" | "idempotentHint" | "readOnlyHint"
        ) =>
          tools
            .filter((t) => t.annotations?.[hint] === true)
            .map((t) => t.name)
            .sort();
        // A client asks before a tool it is told may destroy something, or reach the world.
        assert.deepStrictEqual(
          tools
            .filter((t) => t.annotations?.openWorldHint !== false)
            .map((t) => t.name),
          []
        );
        assert.deepStrictEqual(named("readOnlyHint"), [
          "ask_user",
          "focus",
          "get_component",
          "get_context",
          "get_document_format",
          "get_screenshot",
          "list_comments",
          "list_components",
          "list_figma_imports",
          "list_links",
          "list_pages",
          "list_templates",
          "read_canvas",
          "read_design_system",
          "read_figma_component",
          "read_figma_frame",
          "read_figma_import",
          "read_page",
          "scan_design_system",
        ]);
        // Taken away or written over: a page and its variants, pages moved out of their canvas,
        // the design system replaced, token values written over on one side, the code rewritten.
        assert.deepStrictEqual(named("destructiveHint"), [
          "copy_pages",
          "delete_page",
          "handoff",
          "next_batch",
          "write_design_system",
        ]);
        // Called again with the same, they change nothing more.
        assert.deepStrictEqual(
          named("idempotentHint").filter(
            (name) => !named("readOnlyHint").includes(name)
          ),
          [
            "map_figma_component",
            "map_values",
            "resolve_comment",
            "save_setup",
            "set_frame",
            "set_home",
            "set_page_url",
            "write_design_system",
          ]
        );
      })
  );
});

const QUESTIONS = [
  {
    id: "plan",
    options: [
      { id: "free", label: "Free" },
      { id: "pro", label: "Pro" },
    ],
    question: "Which plan?",
  },
];
/** A client that shows forms. */
const FORMS = { elicitation: { form: {} } };

describe("ask_user", () => {
  const ask = (
    request: Partial<McpSchema.McpRequestContext["Service"]>,
    thread?: string
  ) =>
    callRawTool(
      AskUser,
      { questions: QUESTIONS },
      { request, ...(thread !== undefined && { thread }) }
    );

  inAProject(
    "asks through a client that shows forms, and answers with what the user said",
    () =>
      Effect.gen(function* () {
        const first = yield* ask({ clientCapabilities: FORMS });
        assert.instanceOf(first, McpSchema.InputRequired);
        const form =
          first instanceof McpSchema.InputRequired
            ? first.inputRequests?.answers
            : undefined;
        assert.deepStrictEqual(
          Object.keys(
            (
              form?.params as
                | { requestedSchema: { properties: object } }
                | undefined
            )?.requestedSchema.properties ?? {}
          ),
          ["plan", "plan:other"]
        );
        const requestState =
          first instanceof McpSchema.InputRequired
            ? first.requestState
            : undefined;
        const answered = yield* ask({
          clientCapabilities: FORMS,
          inputResponses: {
            answers: { action: "accept", content: { plan: "pro" } },
          },
          requestState,
        });
        assert.include(textOf(answered), "1. Which plan? — Pro [pro]");
        const declined = yield* ask({
          clientCapabilities: FORMS,
          inputResponses: { answers: { action: "decline" } },
          requestState,
        });
        assert.include(textOf(declined), "declined");
      })
  );

  inAProject(
    "tells an agent whose questions lapsed to carry on without writing them out again",
    () =>
      Effect.gen(function* () {
        const first = yield* ask({ clientCapabilities: FORMS });
        const lapsed = yield* ask({
          clientCapabilities: FORMS,
          inputResponses: { answers: { action: "cancel" } },
          requestState:
            first instanceof McpSchema.InputRequired
              ? first.requestState
              : undefined,
        });
        assert.include(textOf(lapsed), "do not write the questions out");
        assert.notInclude(textOf(lapsed), "Which plan?");
      })
  );

  inAProject("says there is nowhere to ask without a form or a thread", () =>
    Effect.gen(function* () {
      const nowhere = yield* ask({});
      assert.isTrue(
        nowhere instanceof McpSchema.CallToolResult && nowhere.isError === true
      );
    })
  );

  inAProject(
    "puts the questions in the thread when the agent's client turns the form down unseen",
    () =>
      Effect.gen(function* () {
        const { id: threadId } = yield* Effect.flatMap(
          ThreadSessions,
          (sessions) => sessions.create()
        );
        const first = yield* ask({ clientCapabilities: FORMS }, threadId);
        assert.instanceOf(first, McpSchema.InputRequired);
        // No card came to the editor, yet the answer is "decline": the client's own doing.
        const fallback = yield* ask(
          {
            clientCapabilities: FORMS,
            inputResponses: { answers: { action: "decline" } },
            requestState:
              first instanceof McpSchema.InputRequired
                ? first.requestState
                : undefined,
          },
          threadId
        );
        assert.include(textOf(fallback), "End your turn");
        const items = yield* Effect.flatMap(ThreadStore, (store) =>
          store.items(threadId)
        );
        const card = items.find((i) => i.kind === "question");
        assert.isTrue(card?.kind === "question" && !card.elicitation);
        // And it does not try the form again for this thread.
        const again = yield* ask({ clientCapabilities: FORMS }, threadId);
        assert.include(textOf(again), "End your turn");
      })
  );
});

/** A design system in a light and a dark theme (ADR 0011). */
const lightAndDark = tool("write_design_system", {
  designSystem: {
    colors: [],
    radius: [],
    shadows: [],
    spacing: { base: "0.25rem" },
    themes: ["light", "dark"],
    typography: { fonts: [], sizes: [], styles: [], weights: [] },
    version: 1,
  },
});

describe("the tools for pages", () => {
  inAProject(
    "makes a page named as asked at the URL given, and one without a URL named by its file",
    () =>
      Effect.gen(function* () {
        const pricing = yield* pageAt("Pricing", "/pricing");
        assert.strictEqual(pricing.route, "/pricing");
        assert.strictEqual(pricing.file, "designs/pricing.page.json");
        const sketch = yield* tool("create_page", { name: "Sketch" });
        assert.isUndefined(sketch.route);
        const served = yield* tool("set_page_url", {
          route: "sketch.page.json",
          url: "/sketch",
        });
        assert.strictEqual(served.route, "/sketch");
        const { pages } = yield* tool("list_pages", {});
        assert.deepStrictEqual(
          pages.map((p) => p.route),
          ["/home", "/pricing", "/sketch"]
        );
      })
  );

  inAProject("takes a page's items along when it gives it another URL", () =>
    Effect.gen(function* () {
      yield* pageAt("Pricing", "/pricing");
      yield* tool("apply_operations", {
        ops: [
          inserted({
            component: "NavigationMenu",
            from: "@ultrapaint/system",
            props: { items: [{ href: "/pricing#teams", label: "Pricing" }] },
            type: "instance",
          }),
        ],
        route: "/home",
      });
      yield* tool("set_page_url", { route: "/pricing", url: "/plans" });
      const read = JSON.stringify(
        yield* tool("read_page", { full: true, route: "/home" })
      );
      assert.include(read, "/plans#teams");
      assert.notInclude(read, "/pricing");
    })
  );

  inAProject(
    "starts pages from the templates it lists, and refuses one it does not",
    () =>
      Effect.gen(function* () {
        const { templates } = yield* tool("list_templates", {});
        assert.deepStrictEqual(
          templates.map((t) => t.id),
          ["blank", "centered", "page"]
        );
        assert.include(
          yield* refusal("create_page", { name: "Fancy", template: "fancy" }),
          "blank, centered, page"
        );
        const plans = yield* tool("create_page", {
          name: "Plans",
          route: "/plans",
          template: "page",
        });
        assert.notInclude(JSON.stringify(plans.document), '"link"');
      })
  );

  inAProject(
    "says where a canvas opens, and opens it on a page that serves a URL",
    () =>
      Effect.gen(function* () {
        const homeNow = Effect.map(
          tool("get_context", {}),
          ({ canvases }) => canvases[0]?.home
        );
        // No page serves `/`: the canvas opens on the first URL one serves.
        assert.strictEqual(yield* homeNow, "/home");
        yield* pageAt("Plans", "/plans");
        assert.deepStrictEqual(yield* tool("set_home", { route: "/plans" }), {
          canvas: "",
          home: "/plans",
        });
        assert.strictEqual(yield* homeNow, "/plans");
        yield* tool("create_page", { name: "Sketch" });
        assert.include(
          yield* refusal("set_home", { route: "sketch.page.json" }),
          "set_page_url"
        );
      })
  );

  inAProject("sizes one frame and leaves the others where they are", () =>
    Effect.gen(function* () {
      yield* pageAt("Plans", "/plans");
      assert.deepStrictEqual(
        yield* tool("set_frame", {
          frames: [{ height: 2400, route: "/home" }],
        }),
        {
          frames: [
            {
              file: "designs/home.page.json",
              height: 2400,
              width: 1440,
              x: 0,
              y: 0,
            },
          ],
        }
      );
      yield* tool("set_frame", {
        frames: [{ preset: "mobile", route: "/home" }],
      });
      yield* tool("set_frame", { frames: [{ height: 2000, route: "/plans" }] });
      const frames = yield* framesNow;
      assert.strictEqual(frames["home.page.json"]?.preset, "mobile");
      assert.strictEqual(frames["plans.page.json"]?.height, 2000);
      assert.strictEqual(frames["plans.page.json"]?.preset, "custom");
    })
  );

  inAProject("sets a page's own theme (ADR 0011)", () =>
    Effect.gen(function* () {
      yield* lightAndDark;
      yield* tool("set_frame", { frames: [{ route: "/home", theme: "dark" }] });
      assert.strictEqual((yield* framesNow)["home.page.json"]?.theme, "dark");
    })
  );

  inAProject('gives a page back to its canvas\'s theme with ""', () =>
    Effect.gen(function* () {
      yield* lightAndDark;
      yield* tool("set_frame", { frames: [{ route: "/home", theme: "dark" }] });
      yield* tool("set_frame", { frames: [{ route: "/home", theme: "" }] });
      assert.notProperty((yield* framesNow)["home.page.json"], "theme");
    })
  );

  inAProject(
    'adds a view in a theme as a width and the theme, "390 dark"',
    () =>
      Effect.gen(function* () {
        yield* lightAndDark;
        yield* tool("set_frame", {
          frames: [{ route: "/home", views: [390, "1440 dark", "390 dark"] }],
        });
        assert.deepStrictEqual(
          (yield* framesNow)["home.page.json"]?.views?.map((v) => [
            v.id,
            v.theme,
          ]),
          [
            ["w390", undefined],
            ["dark", "dark"],
            ["w390-dark", "dark"],
          ]
        );
      })
  );

  inAProject(
    "keeps a page's views in a theme when the views asked are widths",
    () =>
      Effect.gen(function* () {
        yield* lightAndDark;
        yield* tool("set_frame", {
          frames: [{ route: "/home", views: ["1440 dark"] }],
        });
        yield* tool("set_frame", {
          frames: [{ route: "/home", views: [390] }],
        });
        assert.deepStrictEqual(
          (yield* framesNow)["home.page.json"]?.views?.map((v) => v.id),
          ["w390", "dark"]
        );
      })
  );

  inAProject(
    "refuses a theme the design system does not have, naming those it has",
    () =>
      Effect.gen(function* () {
        yield* lightAndDark;
        const why = yield* refusal("set_frame", {
          frames: [{ route: "/home", views: ["390 sepia"] }],
        });
        assert.include(why, "sepia");
        assert.include(why, "light, dark");
      })
  );

  inAProject(
    "refuses a view that is neither a width nor a width and a theme",
    () =>
      Effect.gen(function* () {
        yield* lightAndDark;
        assert.include(
          yield* refusal("set_frame", {
            frames: [{ route: "/home", views: ["dark"] }],
          }),
          '"390 dark"'
        );
      })
  );

  inAProject("names the page's theme and its views' in read_page", () =>
    Effect.gen(function* () {
      yield* lightAndDark;
      yield* tool("set_frame", {
        frames: [{ route: "/home", theme: "dark", views: [390, "1440 light"] }],
      });
      const read = yield* tool("read_page", { route: "/home" });
      assert.deepStrictEqual(
        { theme: read.theme, views: read.views },
        {
          theme: "dark",
          views: [
            { id: "w390", theme: "dark", width: 390 },
            { id: "light", theme: "light", width: 1440 },
          ],
        }
      );
    })
  );

  /** Home, Plans and Pricing, every frame saved where the editor draws it: in a row. */
  const threeInARow = Effect.gen(function* () {
    yield* pageAt("Plans", "/plans");
    yield* pageAt("Pricing", "/pricing");
    yield* tool("set_frame", {
      frames: [{ route: "/home" }, { route: "/plans" }, { route: "/pricing" }],
    });
    return yield* framesNow;
  });

  /** Plans and Pricing moved under Home. */
  const underHome = tool("set_frame", {
    frames: [
      { route: "/plans", x: 0, y: 1008 },
      { route: "/pricing", x: 1520, y: 1008 },
    ],
  });

  inAProject("moves frames in one call, taken back in one undo step", () =>
    Effect.gen(function* () {
      const before = yield* threeInARow;
      yield* underHome;
      assert.strictEqual((yield* journal).undoLabel, "Arrange the canvas");
      yield* inProject(EditService, (e) => e.undo);
      assert.deepStrictEqual(yield* framesNow, before);
    })
  );

  inAProject("puts a moved frame on the grid's nearest line", () =>
    Effect.gen(function* () {
      yield* threeInARow;
      const { frames } = yield* tool("set_frame", {
        frames: [
          { route: "/plans", x: 3, y: 1005 },
          { route: "/pricing", x: 1523, y: 1003 },
        ],
      });
      assert.deepStrictEqual(
        frames.map((f) => [f.file, f.x, f.y]),
        [
          ["designs/plans.page.json", 0, 1008],
          ["designs/pricing.page.json", 1520, 1000],
        ]
      );
    })
  );

  inAProject("writes only the frames it moves, in the server's format", () =>
    Effect.gen(function* () {
      const before = yield* threeInARow;
      yield* underHome;
      const after = yield* framesNow;
      assert.deepStrictEqual(after["home.page.json"], before["home.page.json"]);
      assert.deepStrictEqual(after["plans.page.json"], {
        ...before["plans.page.json"],
        x: 0,
        y: 1008,
      });
      assert.strictEqual(
        yield* canvasJson,
        canvasText(yield* inProject(PagesService, (p) => p.readCanvas("")))
      );
    })
  );

  inAProject(
    "keeps a page with no frame saved where it was drawn when another frame moves",
    () =>
      Effect.gen(function* () {
        yield* pageAt("Plans", "/plans");
        yield* tool("set_frame", { frames: [{ route: "/home" }] });
        // Plans has no frame saved: drawn a gap past Home, at 1520.
        yield* tool("set_frame", {
          frames: [{ route: "/home", x: 8000, y: 0 }],
        });
        assert.deepStrictEqual(
          (yield* tool("list_pages", { frames: true })).pages.find(
            (p) => p.route === "/plans"
          )?.frame,
          { height: 900, width: 1440, x: 1520, y: 0 }
        );
        // Where it is drawn is in the way of a move.
        assert.include(
          yield* refusal("set_frame", {
            frames: [{ route: "/home", x: 1600, y: 0 }],
          }),
          "designs/home.page.json would lie over designs/plans.page.json"
        );
      })
  );

  inAProject("sizes and moves frames in the same call", () =>
    Effect.gen(function* () {
      yield* pageAt("Plans", "/plans");
      const { frames } = yield* tool("set_frame", {
        frames: [
          { height: 2400, route: "/home" },
          { height: 2400, preset: "mobile", route: "/plans", x: 1600, y: 0 },
        ],
      });
      assert.deepStrictEqual(
        frames.map((f) => [f.x, f.width, f.height]),
        [
          [0, 1440, 2400],
          [1600, 390, 2400],
        ]
      );
      assert.strictEqual((yield* journal).undoLabel, "Arrange the canvas");
    })
  );

  inAProject(
    "refuses a move onto another frame or its views, naming them, and writes nothing",
    () =>
      Effect.gen(function* () {
        yield* pageAt("Plans", "/plans");
        yield* pageAt("Pricing", "/pricing");
        yield* tool("set_frame", {
          frames: [{ route: "/home", views: [390] }, { route: "/plans" }],
        });
        const before = yield* canvasJson;
        // Onto Home's view, which ends at 1910.
        assert.include(
          yield* refusal("set_frame", {
            frames: [{ route: "/plans", x: 1800, y: 0 }],
          }),
          "designs/plans.page.json would lie over designs/home.page.json"
        );
        // Onto each other, both moved in the call, and Pricing sized as well.
        const both = yield* refusal("set_frame", {
          frames: [
            { route: "/plans", x: 0, y: 2000 },
            { height: 2000, route: "/pricing", x: 400, y: 2400 },
          ],
        });
        assert.include(
          both,
          "designs/plans.page.json would lie over designs/pricing.page.json"
        );
        assert.include(
          both,
          "designs/pricing.page.json would lie over designs/plans.page.json"
        );
        assert.strictEqual(yield* canvasJson, before);
      })
  );

  inAProject(
    "slides the frames on a row past a frame sized over them, in the same undo step (UP-171)",
    () =>
      Effect.gen(function* () {
        yield* threeInARow;
        // Home grows over Plans, which starts at 1520: Plans and Pricing slide past it.
        yield* tool("set_frame", { frames: [{ route: "/home", width: 3000 }] });
        const frames = yield* framesNow;
        assert.strictEqual(frames["home.page.json"]?.width, 3000);
        assert.strictEqual(frames["plans.page.json"]?.x, 3080);
        assert.strictEqual(frames["pricing.page.json"]?.x, 3080 + 1520);
        assert.strictEqual((yield* journal).undoLabel, "Size Home");
        // Made narrower, it leaves them where they are.
        yield* tool("set_frame", { frames: [{ route: "/home", width: 800 }] });
        assert.strictEqual((yield* framesNow)["plans.page.json"]?.x, 3080);
      })
  );

  inAProject(
    "refuses a sizing whose row would slide onto a frame the call places, writing nothing (UP-171)",
    () =>
      Effect.gen(function* () {
        yield* threeInARow;
        const before = yield* canvasJson;
        assert.include(
          yield* refusal("set_frame", {
            frames: [
              { route: "/home", width: 2000 },
              { route: "/pricing", x: 3040, y: 0 },
            ],
          }),
          "designs/home.page.json would push its row onto designs/pricing.page.json"
        );
        assert.strictEqual(yield* canvasJson, before);
      })
  );

  /** The frame of each page of the root canvas, by its file's name. */
  const xs = Effect.map(framesNow, (frames) =>
    Object.fromEntries(Object.entries(frames).map(([k, f]) => [k, f.x]))
  );

  inAProject(
    "puts a new page right after the page the thread last read, at its size, the row sliding right (UP-171)",
    () =>
      Effect.gen(function* () {
        yield* threeInARow;
        yield* tool("set_frame", {
          frames: [{ preset: "tablet", route: "/home" }],
        });
        yield* tool("read_page", { route: "/home" }, "t1");
        yield* tool("create_page", { name: "Sign in" }, "t1");
        const frames = yield* framesNow;
        // A gap past Home on the grid, at Home's size and preset.
        assert.deepStrictEqual(frames["sign-in.page.json"], {
          height: 1194,
          preset: "tablet",
          width: 834,
          x: 912,
          y: 0,
        });
        // Plans, at 1520, is now a gap past the new page, and Pricing slides as far.
        assert.strictEqual(frames["plans.page.json"]?.x, 912 + 834 + 80);
        assert.strictEqual(frames["pricing.page.json"]?.x, 1826 + 1520);
        // One undo takes back the page and the slide.
        assert.strictEqual((yield* journal).undoLabel, "Create Sign in");
        yield* inProject(EditService, (e) => e.undo);
        assert.strictEqual((yield* framesNow)["plans.page.json"]?.x, 1520);
      })
  );

  inAProject(
    "lines up a turn's new pages after their page in call order (UP-171)",
    () =>
      Effect.gen(function* () {
        yield* threeInARow;
        yield* tool("read_page", { route: "/home" }, "t1");
        for (const name of ["A", "B", "C", "D"]) {
          yield* tool("create_page", { name }, "t1");
        }
        const at = yield* xs;
        const step = 1440 + 80;
        assert.deepStrictEqual(
          ["a", "b", "c", "d", "plans", "pricing"].map(
            (n) => at[`${n}.page.json`]
          ),
          [1, 2, 3, 4, 5, 6].map((n) => n * step)
        );
      })
  );

  inAProject(
    "puts a turn's next new page beside the page the agent read next (UP-171)",
    () =>
      Effect.gen(function* () {
        yield* threeInARow;
        yield* tool("read_page", { route: "/home" }, "t1");
        yield* tool("create_page", { name: "A" }, "t1");
        yield* tool("read_page", { route: "/pricing" }, "t1");
        yield* tool("create_page", { name: "B" }, "t1");
        const at = yield* xs;
        const step = 1440 + 80;
        // A after Home slid Plans and Pricing one place; B goes after Pricing.
        assert.strictEqual(at["pricing.page.json"], 3 * step);
        assert.strictEqual(at["b.page.json"], 4 * step);
      })
  );

  /** Home, its state Open right after it, then Plans and Pricing, on one row; Home edited in t1. */
  const homeWithAState = Effect.gen(function* () {
    yield* tool("set_frame", { frames: [{ route: "/home" }] });
    yield* inProject(PagesService, (p) =>
      p.createState("home.page.json", "open")
    );
    yield* pageAt("Plans", "/plans");
    yield* pageAt("Pricing", "/pricing");
    const step = 1440 + 80;
    yield* tool("set_frame", {
      frames: [
        { route: "/plans", x: 2 * step, y: 0 },
        { route: "/pricing", x: 3 * step, y: 0 },
      ],
    });
    yield* tool(
      "apply_operations",
      {
        ops: [inserted({ role: "paragraph", text: "Hi", type: "text" })],
        route: "/home",
      },
      "t1"
    );
    return step;
  });

  inAProject(
    "puts a new page after the states that follow its page (UP-171)",
    () =>
      Effect.gen(function* () {
        const step = yield* homeWithAState;
        yield* tool("create_page", { name: "New" }, "t1");
        const at = yield* xs;
        assert.strictEqual(at["home@open.page.json"], step);
        assert.strictEqual(at["new.page.json"], 2 * step);
        assert.strictEqual(at["plans.page.json"], 3 * step);
      })
  );

  inAProject(
    "puts a turn's copies of a page right after it, in call order (UP-171)",
    () =>
      Effect.gen(function* () {
        const step = yield* homeWithAState;
        yield* tool("duplicate_page", { route: "/plans" }, "t1");
        yield* tool("duplicate_page", { route: "/plans" }, "t1");
        const at = yield* xs;
        assert.deepStrictEqual(
          [
            at["plans.page.json"],
            at["plans-2.page.json"],
            at["plans-3.page.json"],
            at["pricing.page.json"],
          ],
          [2 * step, 3 * step, 4 * step, 5 * step]
        );
      })
  );

  inAProject(
    "puts a new page where it went before when no page was read, or the page is on another canvas (UP-171)",
    () =>
      Effect.gen(function* () {
        yield* threeInARow;
        yield* tool("create_page", { name: "Loose" }, "t1");
        assert.isUndefined((yield* framesNow)["loose.page.json"]);
        const { id } = yield* tool("create_canvas", { name: "Archive" });
        yield* tool("read_page", { route: "/home" }, "t1");
        yield* tool("create_page", { canvas: id, name: "Elsewhere" }, "t1");
        const layout = yield* inProject(PagesService, (p) => p.readCanvas(id));
        assert.isUndefined(layout.frames["elsewhere.page.json"]);
      })
  );

  inAProject(
    "puts an outside agent's new page beside the page selected in the editor (UP-171)",
    () =>
      Effect.gen(function* () {
        yield* threeInARow;
        yield* Effect.flatMap(EditorSelection, (s) =>
          s.set([{ name: "Plans", ref: "/plans" }])
        );
        yield* tool("create_page", { name: "Next" });
        const at = yield* xs;
        assert.strictEqual(at["next.page.json"], 2 * (1440 + 80));
        assert.strictEqual(at["pricing.page.json"], 3 * (1440 + 80));
      })
  );

  inAProject("refuses a call that names pages of two canvases", () =>
    Effect.gen(function* () {
      const { id } = yield* tool("create_canvas", { name: "Marketing" });
      yield* tool("create_page", {
        canvas: id,
        name: "Launch",
        route: "/launch",
      });
      assert.include(
        yield* refusal("set_frame", {
          frames: [{ route: "/home" }, { route: "/launch", x: 0, y: 2000 }],
        }),
        'one canvas per call: designs/marketing/launch.page.json is in "marketing", not ""'
      );
      // The canvas given is the call's, the first page's too.
      assert.include(
        yield* refusal("set_frame", {
          canvas: "",
          frames: [{ route: "/launch", x: 0, y: 2000 }],
        }),
        "one canvas per call"
      );
    })
  );

  inAProject(
    "lists each page's frame and its bounds with its views, one with no frame saved where the editor draws it",
    () =>
      Effect.gen(function* () {
        yield* pageAt("Plans", "/plans");
        yield* tool("set_frame", {
          frames: [{ route: "/home", views: [390] }],
        });
        const { pages } = yield* tool("list_pages", { frames: true });
        const of = (route: string) => pages.find((p) => p.route === route);
        assert.deepStrictEqual(of("/home")?.frame, {
          height: 900,
          width: 1440,
          x: 0,
          y: 0,
        });
        assert.deepStrictEqual(of("/home")?.bounds, {
          height: 900,
          width: 1440 + 80 + 390,
          x: 0,
          y: 0,
        });
        // Not saved yet: a gap past Home's view, as the editor draws it.
        assert.deepStrictEqual(of("/plans")?.frame, {
          height: 900,
          width: 1440,
          x: 1910 + 80,
          y: 0,
        });
      })
  );

  inAProject(
    "duplicates a page, and deletes one with its variants, its links breaking",
    () =>
      Effect.gen(function* () {
        yield* pageAt("Plans", "/plans");
        yield* tool("apply_operations", {
          ops: [
            inserted({
              id: "to-plans",
              link: "/plans",
              role: "paragraph",
              text: "Plans",
              type: "text",
            }),
          ],
          route: "/home",
        });
        const copy = yield* tool("duplicate_page", { route: "/plans" });
        assert.strictEqual(copy.file, "designs/plans-2.page.json");
        yield* Effect.flatMap(OpenProject, (project) =>
          project.use(
            Effect.flatMap(PagesService, (p) =>
              p.createState("plans.page.json", "empty")
            )
          )
        );
        const { deleted } = yield* tool("delete_page", { route: "/plans" });
        assert.deepStrictEqual(deleted, [
          "designs/plans.page.json",
          "designs/plans@empty.page.json",
        ]);
        const links = yield* tool("list_links", { brokenOnly: true });
        assert.deepStrictEqual(
          links.links.map((l) => l.node),
          ["to-plans"]
        );
      })
  );

  inAProject("reads a state's own page by its name in its canvas", () =>
    Effect.gen(function* () {
      const { id } = yield* tool("create_canvas", { name: "Marketing" });
      const home = yield* tool("create_page", {
        canvas: id,
        name: "Home",
        route: "/home",
      });
      yield* Effect.flatMap(OpenProject, (project) =>
        project.use(
          Effect.flatMap(PagesService, (p) =>
            p.createState(home.file.slice("designs/".length), "empty")
          )
        )
      );
      const { file } = yield* tool("read_page", {
        route: `${id}:home@empty.page.json`,
      });
      assert.strictEqual(file, `designs/${id}/home@empty.page.json`);
    })
  );

  inAProject("asks which canvas rather than guess, when a URL is in two", () =>
    Effect.gen(function* () {
      const { id } = yield* tool("create_canvas", { name: "Marketing" });
      yield* tool("create_page", { canvas: id, name: "Home", route: "/home" });
      assert.include(
        yield* refusal("read_page", { route: "/home" }),
        "several canvases"
      );
      assert.include(
        (yield* tool("read_page", { canvas: id, route: "/home" })).file,
        `${id}/`
      );
      // The designs directory's own canvas is `""`, which is a name, not an absent one.
      assert.strictEqual(
        (yield* tool("read_page", { canvas: "", route: "/home" })).file,
        "designs/home.page.json"
      );
      assert.include(
        yield* refusal("create_page", { name: "Nowhere" }),
        "several canvases"
      );
    })
  );
});

describe("the tools for canvases", () => {
  /** A comment on a page of a canvas, as the designer leaves one. */
  const commentOn = (canvas: string, page: string, text: string) =>
    inProject(CommentsService, (c) =>
      c.create({ canvas, element: null, nodeId: null, page, text, x: 0, y: 0 })
    );

  /** Home's comment, a canvas Marketing with a page Pricing commented on, and Marketing's id. */
  const commentsOnTwoCanvases = Effect.gen(function* () {
    const home = yield* commentOn("", "home.page.json", "Bigger heading");
    const { id } = yield* tool("create_canvas", { name: "Marketing" });
    yield* tool("create_page", { canvas: id, name: "Pricing" });
    const pricing = yield* commentOn(id, "pricing.page.json", "Three plans");
    return { home, id, pricing };
  });

  inAProject(
    "lists and answers the comments of a project with one canvas without naming it, as before (UP-234)",
    () =>
      Effect.gen(function* () {
        const home = yield* commentOn("", "home.page.json", "Bigger heading");
        assert.deepStrictEqual((yield* tool("list_comments", {})).comments, [
          {
            element: null,
            id: home.id,
            page: "home.page.json",
            replies: 0,
            resolved: false,
            text: "Bigger heading",
          },
        ]);
        assert.deepStrictEqual(
          yield* tool("reply_to_comment", { id: home.id, text: "Looking" }),
          { replies: 1 }
        );
      })
  );

  inAProject(
    "lists the open comments of every canvas when none is named, each with its canvas (UP-234)",
    () =>
      Effect.gen(function* () {
        const { home, id, pricing } = yield* commentsOnTwoCanvases;
        const done = yield* commentOn(id, "pricing.page.json", "Done already");
        yield* tool("resolve_comment", { canvas: id, id: done.id });
        assert.deepStrictEqual(
          (yield* tool("list_comments", {})).comments.map((c) => [
            c.canvas,
            c.id,
            c.text,
          ]),
          [
            ["", home.id, "Bigger heading"],
            [id, pricing.id, "Three plans"],
          ]
        );
      })
  );

  inAProject(
    "lists a named canvas's comments alone, without saying their canvas (UP-234)",
    () =>
      Effect.gen(function* () {
        const { id } = yield* commentsOnTwoCanvases;
        assert.deepStrictEqual(
          (yield* tool("list_comments", { canvas: id })).comments.map((c) => [
            c.canvas,
            c.text,
          ]),
          [[undefined, "Three plans"]]
        );
      })
  );

  inAProject(
    "answers a comment of a project with several canvases by the canvas the list gave (UP-234)",
    () =>
      Effect.gen(function* () {
        const { id, pricing } = yield* commentsOnTwoCanvases;
        assert.include(
          yield* refusal("reply_to_comment", { id: pricing.id, text: "On it" }),
          "several canvases"
        );
        assert.deepStrictEqual(
          yield* tool("reply_to_comment", {
            canvas: id,
            id: pricing.id,
            text: "On it",
          }),
          { replies: 1 }
        );
      })
  );

  inAProject("finds the links that lead nowhere", () =>
    Effect.gen(function* () {
      yield* pageAt("Plans", "/plans");
      const linked = (id: string, link: string) =>
        inserted({ id, link, role: "paragraph", text: link, type: "text" });
      yield* tool("apply_operations", {
        ops: [
          linked("to-plans", "/plans"),
          linked("to-nowhere", "/gone"),
          linked("to-file", "plans.page.json"),
          linked("to-back", "back"),
          linked("to-site", "https://example.com"),
          linked("to-mail", "mailto:someone@example.com"),
        ],
        route: "/home",
      });
      const all = yield* tool("list_links", {});
      assert.strictEqual(all.broken, 1);
      assert.deepStrictEqual(
        all.links.find((l) => l.node === "to-plans"),
        {
          kind: "url",
          link: "/plans",
          node: "to-plans",
          page: "designs/home.page.json",
          target: "designs/plans.page.json",
        }
      );
      assert.deepStrictEqual(
        all.links.map((l) => [l.node, l.kind]),
        [
          ["to-plans", "url"],
          ["to-nowhere", "url"],
          ["to-file", "page"],
          ["to-back", "back"],
          ["to-site", "external"],
          ["to-mail", "external"],
        ]
      );
      const broken = yield* tool("list_links", { brokenOnly: true });
      assert.deepStrictEqual(
        broken.links.map((l) => l.node),
        ["to-nowhere"]
      );
    })
  );

  inAProject("makes canvases and copies or moves pages into them", () =>
    Effect.gen(function* () {
      yield* pageAt("Plans", "/plans");
      assert.deepStrictEqual(
        yield* tool("create_canvas", { name: "Archive" }),
        { id: "archive", name: "Archive" }
      );
      assert.include(
        yield* refusal("copy_pages", { canvas: "", pages: ["/home"] }),
        "say where the pages go"
      );
      assert.deepStrictEqual(
        yield* tool("copy_pages", {
          canvas: "",
          pages: ["/home"],
          to: "archive",
        }),
        {
          canvas: "archive",
          pages: [{ file: "designs/archive/home.page.json", route: "/home" }],
        }
      );
      assert.deepStrictEqual(
        yield* tool("copy_pages", {
          canvas: "",
          move: true,
          newCanvas: "Later",
          pages: ["/plans"],
        }),
        {
          canvas: "later",
          pages: [{ file: "designs/later/plans.page.json", route: "/plans" }],
        }
      );
      const { pages } = yield* tool("list_pages", {});
      assert.notInclude(
        pages.map((p) => p.file),
        "designs/plans.page.json"
      );
    })
  );

  inAProject(
    "brings a page into a canvas at its place when that is clear, past everything when a frame is there (UP-171)",
    () =>
      Effect.gen(function* () {
        yield* pageAt("Plans", "/plans");
        yield* tool("set_frame", {
          frames: [{ route: "/home" }, { route: "/plans", x: 0, y: 2000 }],
        });
        const { id } = yield* tool("create_canvas", { name: "Archive" });
        yield* tool("create_page", { canvas: id, name: "Note" });
        yield* tool("set_frame", {
          canvas: id,
          frames: [{ route: "note.page.json", width: 1200 }],
        });
        // Home's place, at the origin, is Note's in Archive; Plans's, under it, is clear.
        yield* tool("copy_pages", {
          canvas: "",
          pages: ["/home", "/plans"],
          to: id,
        });
        const framesIn = Effect.map(
          tool("list_pages", { frames: true }),
          ({ pages }) =>
            Object.fromEntries(
              pages.filter((p) => p.canvas === id).map((p) => [p.file, p.frame])
            )
        );
        assert.deepStrictEqual(yield* framesIn, {
          "designs/archive/home.page.json": {
            height: 900,
            width: 1440,
            x: 1280,
            y: 0,
          },
          "designs/archive/note.page.json": {
            height: 900,
            width: 1200,
            x: 0,
            y: 0,
          },
          "designs/archive/plans.page.json": {
            height: 900,
            width: 1440,
            x: 0,
            y: 2000,
          },
        });
      })
  );

  inAProject(
    "brings a page with no frame saved to the place it was drawn at (UP-171)",
    () =>
      Effect.gen(function* () {
        yield* pageAt("Plans", "/plans");
        yield* tool("set_frame", { frames: [{ route: "/home" }] });
        // Plans has no frame saved: drawn a gap past Home.
        yield* tool("copy_pages", {
          canvas: "",
          move: true,
          newCanvas: "Later",
          pages: ["/plans"],
        });
        const { pages } = yield* tool("list_pages", { frames: true });
        assert.deepStrictEqual(
          pages.find((p) => p.file === "designs/later/plans.page.json")?.frame,
          { height: 900, width: 1440, x: 1520, y: 0 }
        );
      })
  );
});

describe("the tools for documents", () => {
  inAProject(
    "changes a page through the editor's operations, and says what it refuses",
    () =>
      Effect.gen(function* () {
        const { created } = yield* tool("apply_operations", {
          ops: [
            inserted({
              level: 1,
              role: "heading",
              text: "Plans",
              type: "text",
            }),
          ],
          route: "/home",
        });
        const [heading = ""] = created;
        assert.deepStrictEqual((yield* topTexts("/home")).at(-1), [
          heading,
          "Plans",
        ]);
        assert.include(
          yield* refusal("apply_operations", {
            ops: [{ id: "nowhere", op: "remove" }],
            route: "/home",
          }),
          "no node nowhere"
        );
        // A breakpoint's fields go in its `at`; one the design system lacks is refused.
        yield* tool("apply_operations", {
          ops: [{ at: "md", id: heading, op: "update", set: { size: 40 } }],
          route: "/home",
        });
        const part = yield* tool("read_page", {
          node: heading,
          route: "/home",
        });
        assert.deepStrictEqual((part.document as { at?: unknown }).at, {
          md: { size: 40 },
        });
        assert.include(
          yield* refusal("apply_operations", {
            ops: [{ at: "tv", id: heading, op: "update", set: { size: 1 } }],
            route: "/home",
          }),
          "tv is not a breakpoint"
        );
      })
  );

  /** Two overlapping squares an agent wrote in path data, in a group on /home, combined by union. */
  const unitedSquares = Effect.gen(function* () {
    const square = (id: string, x: number) => ({
      height: 20,
      id,
      paths: [{ d: "M0 0L20 0L20 20L0 20Z" }],
      position: "absolute",
      type: "vector",
      width: 20,
      x,
      y: 0,
    });
    yield* tool("apply_operations", {
      ops: [
        inserted({
          children: [square("left", 0), square("right", 10)],
          id: "mark",
          position: "absolute",
          type: "group",
        }),
      ],
      route: "/home",
    });
    const { created } = yield* tool("apply_operations", {
      ops: [{ ids: ["left", "right"], op: "combine", operation: "union" }],
      route: "/home",
    });
    return created[0] ?? "";
  });

  inAProject(
    "combines the vectors an agent writes into one holding them as its children (ADR 0027)",
    () =>
      Effect.gen(function* () {
        const combined = yield* unitedSquares;
        const read = (yield* tool("read_page", {
          node: combined,
          route: "/home",
        })).document as { children?: unknown[]; combine?: string };
        assert.strictEqual(read.combine, "union");
        assert.lengthOf(read.children ?? [], 2);
      })
  );

  inAProject(
    "flattens a combined vector into the one path it draws (ADR 0027)",
    () =>
      Effect.gen(function* () {
        const combined = yield* unitedSquares;
        yield* tool("apply_operations", {
          ops: [{ id: combined, op: "flatten" }],
          route: "/home",
        });
        const flat = (yield* tool("read_page", {
          node: combined,
          route: "/home",
        })).document as { children?: unknown; paths?: { d: string }[] };
        assert.isUndefined(flat.children);
        assert.lengthOf(flat.paths ?? [], 1);
      })
  );

  inAProject(
    "turns a flattened vector's rounded corners back into points with a radius (ADR 0027)",
    () =>
      Effect.gen(function* () {
        yield* tool("apply_operations", {
          ops: [
            inserted({
              height: 40,
              id: "chip",
              position: "absolute",
              radius: 8,
              shape: { kind: "rectangle" },
              type: "vector",
              width: 80,
            }),
          ],
          route: "/home",
        });
        yield* tool("apply_operations", {
          ops: [
            { id: "chip", op: "flatten" },
            { id: "chip", op: "cornersFromCurves" },
          ],
          route: "/home",
        });
        const chip = (yield* tool("read_page", {
          node: "chip",
          route: "/home",
        })).document as { paths?: { corners?: object; d: string }[] };
        assert.deepStrictEqual(chip.paths, [
          {
            corners: { "0": 8, "1": 8, "2": 8, "3": 8 },
            d: "M0 0L80 0L80 40L0 40Z",
          },
        ]);
      })
  );

  inAProject(
    "refuses a vector whose path data does not read, naming the vector and the path (ADR 0027)",
    () =>
      Effect.gen(function* () {
        assert.include(
          yield* refusal("apply_operations", {
            ops: [
              inserted({
                id: "broken",
                paths: [{ d: "M0 0L" }],
                type: "vector",
              }),
            ],
            route: "/home",
          }),
          "vector broken, path 0: expected a number"
        );
      })
  );

  inAProject(
    "says what a refused width takes, naming the operation and the node by its id (UP-242)",
    () =>
      Effect.gen(function* () {
        const { created } = yield* tool("apply_operations", {
          ops: [inserted({ role: "heading", text: "Plans", type: "text" })],
          route: "/home",
        });
        const [heading = ""] = created;
        const inserting = yield* refusal("apply_operations", {
          ops: [
            inserted({ role: "paragraph", text: "Lede", type: "text" }),
            inserted({
              children: [
                {
                  children: [],
                  id: "band",
                  name: "Band",
                  type: "column",
                  width: "$container-3xl",
                },
              ],
              id: "hero",
              type: "column",
            }),
          ],
          route: "/home",
        });
        for (const said of [
          'width takes pixels (a number), "fill" or "hug"',
          "maxWidth",
          'at ops[1] (insert), node "band" ("Band"), width',
        ]) {
          assert.include(inserting, said);
        }
        assert.notInclude(inserting, '["children"]');
        const updating = yield* refusal("apply_operations", {
          ops: [{ id: heading, op: "update", set: { width: "50%" } }],
          route: "/home",
        });
        assert.include(updating, "maxWidth");
        assert.include(updating, `at node "${heading}", width`);
        // Said once, though more than one kind of node refuses it.
        assert.lengthOf(updating.split("width takes"), 2);
        assert.notInclude(updating, '["root"]');
      })
  );

  inAProject(
    "writes a text's runs, gives them back as written, and says the format of one (ADR 0009)",
    () =>
      Effect.gen(function* () {
        const runs = [
          { text: "By signing up you accept the " },
          { link: "terms.page.json", text: "terms", underline: true },
        ];
        const { created } = yield* tool("apply_operations", {
          ops: [
            inserted({
              id: "legal",
              role: "paragraph",
              runs,
              text: "",
              type: "text",
            }),
          ],
          route: "/home",
        });
        assert.deepStrictEqual(created, ["legal"]);
        const read = yield* tool("read_page", {
          node: "legal",
          route: "/home",
        });
        assert.deepInclude(read.document as object, {
          runs,
          text: "By signing up you accept the terms",
        });
        // The schema an agent reads says how a run is written.
        const { schemas } = yield* tool("get_document_format", {
          part: "text",
        });
        assert.include(JSON.stringify(schemas), '"runs"');
        const { rules } = yield* tool("get_document_format", {});
        assert.include(rules ?? "", "runs:");
        // Its words set alone take the runs off, and the answer says so.
        const { warnings } = yield* tool("apply_operations", {
          ops: [{ id: "legal", op: "update", set: { text: "Accept" } }],
          route: "/home",
        });
        assert.include(
          (warnings ?? []).join("\n"),
          "legal: text set alone took off its runs"
        );
        assert.include(
          yield* refusal("apply_operations", {
            ops: [
              { id: "legal", op: "update", set: { link: "home.page.json" } },
              { id: "legal", op: "update", set: { runs } },
            ],
            route: "/home",
          }),
          "links as a whole"
        );
      })
  );

  /** A row on the home page given `border` through the tools, and its border as read back. */
  const borderedRow = (border: Record<string, unknown>) =>
    Effect.gen(function* () {
      const { ignored } = yield* tool("apply_operations", {
        ops: [
          inserted({ children: [], id: "row", type: "row" }),
          { id: "row", op: "update", set: { border } },
        ],
        route: "/home",
      });
      const read = yield* tool("read_page", { node: "row", route: "/home" });
      return {
        border: (read.document as { border?: unknown }).border,
        ignored: (ignored ?? []).map((i) =>
          typeof i === "string" ? i : i.field
        ),
      };
    });
  const line = { color: "$color-border", width: 1 };

  inAProject(
    "writes a border on some sides and gives it back as written (ADR 0009)",
    () =>
      Effect.gen(function* () {
        const { border } = yield* borderedRow({
          bottom: line,
          style: "dashed",
        });
        assert.deepStrictEqual(border, { bottom: line, style: "dashed" });
      })
  );

  inAProject("writes sides that all agree as one border (ADR 0009)", () =>
    Effect.gen(function* () {
      const { border } = yield* borderedRow({
        bottom: line,
        left: line,
        right: line,
        top: line,
      });
      assert.deepStrictEqual(border, line);
    })
  );

  inAProject(
    "names a colour given beside a border's sides, which draws on no side, and drops it (ADR 0009)",
    () =>
      Effect.gen(function* () {
        const { border, ignored } = yield* borderedRow({
          color: "#ff0000",
          top: line,
        });
        assert.deepStrictEqual(ignored, ["border"]);
        assert.deepStrictEqual(border, { top: line });
      })
  );

  inAProject(
    "gives a page's schema a border's sides form, for an agent to write (ADR 0009)",
    () =>
      Effect.gen(function* () {
        const { schemas } = yield* tool("get_document_format", { part: "box" });
        /** Whether some object schema in `value` has every one of `keys` among its properties. */
        const offers = (value: unknown, keys: readonly string[]): boolean => {
          if (typeof value !== "object" || value === null) {
            return false;
          }
          const { properties } = value as { properties?: object };
          return (
            (properties !== undefined &&
              keys.every((key) => key in properties)) ||
            Object.values(value).some((inner) => offers(inner, keys))
          );
        };
        assert.isTrue(
          offers(schemas, ["top", "right", "bottom", "left", "style"])
        );
      })
  );

  /** A group holding one text, put on the home page through the tools. */
  const cardOnHome = tool("apply_operations", {
    ops: [
      inserted({
        children: [
          { id: "title", role: "paragraph", text: "Pro", type: "text" },
        ],
        gap: 8,
        id: "card",
        type: "group",
      }),
    ],
    route: "/home",
  });

  inAProject(
    "names a field an inserted node's type lacks, which the page drops",
    () =>
      Effect.gen(function* () {
        const { copies, ignored } = yield* cardOnHome;
        assert.deepStrictEqual(ignored, [
          { field: "gap", id: "card", why: "a group has no gap" },
        ]);
        assert.isUndefined(copies);
        const part = yield* tool("read_page", { node: "card", route: "/home" });
        assert.notProperty(part.document, "gap");
      })
  );

  inAProject(
    "answers the ids of each node of a copy, by the ids of the nodes copied",
    () =>
      Effect.gen(function* () {
        yield* cardOnHome;
        const { copies, created } = yield* tool("apply_operations", {
          ops: [{ id: "card", op: "duplicate" }],
          route: "/home",
        });
        const [copy = ""] = created;
        const part = yield* tool("read_page", { node: copy, route: "/home" });
        const [copiedTitle] = (part.document as { children: { id: string }[] })
          .children;
        assert.deepStrictEqual(copies, [
          { from: "card", to: copy },
          { from: "title", to: copiedTitle?.id ?? "" },
        ]);
      })
  );

  inAProject("applies the rest of a call whose fields did nothing", () =>
    Effect.gen(function* () {
      const { ignored } = yield* tool("apply_operations", {
        ops: [
          { id: "heading", op: "update", set: { gap: 8 } },
          { id: "heading", op: "update", set: { text: "Plans" } },
        ],
        route: "/home",
      });
      assert.deepStrictEqual(ignored, [
        { field: "gap", id: "heading", why: "a text has no gap" },
      ]);
      assert.deepStrictEqual((yield* topTexts("/home"))[0], [
        "heading",
        "Plans",
      ]);
    })
  );

  inAProject(
    "names nothing of a stack put in with the children it spaces",
    () =>
      Effect.gen(function* () {
        const answer = yield* tool("apply_operations", {
          ops: [
            inserted({
              children: [
                { role: "paragraph", text: "Monthly", type: "text" },
                { role: "paragraph", text: "Yearly", type: "text" },
              ],
              gap: 8,
              type: "row",
            }),
          ],
          route: "/home",
        });
        assert.notProperty(answer, "ignored");
      })
  );

  inAProject(
    "refuses a breakpoint the design system lacks in a replacing tree",
    () =>
      Effect.gen(function* () {
        assert.include(
          yield* refusal("apply_operations", {
            ops: [
              {
                ids: ["heading"],
                node: {
                  at: { tv: { size: 40 } },
                  id: "heading",
                  role: "heading",
                  text: "Hello",
                  type: "text",
                },
                op: "replace",
              },
            ],
            route: "/home",
          }),
          "tv is not a breakpoint"
        );
      })
  );

  inAProject("answers neither copies nor ignored fields for a clean call", () =>
    Effect.gen(function* () {
      const clean = yield* tool("apply_operations", {
        ops: [{ id: "heading", op: "update", set: { text: "Prices" } }],
        route: "/home",
      });
      assert.notProperty(clean, "copies");
      assert.notProperty(clean, "ignored");
    })
  );

  inAProject("names twelve fields that did nothing, and counts the rest", () =>
    Effect.gen(function* () {
      const set = Object.fromEntries(
        Array.from({ length: 14 }, (_, i) => [`nothing${i}`, 1])
      );
      const { ignored } = yield* tool("apply_operations", {
        ops: [{ id: "heading", op: "update", set }],
        route: "/home",
      });
      assert.lengthOf(ignored ?? [], 13);
      assert.deepStrictEqual(ignored?.[0], {
        field: "nothing0",
        id: "heading",
        why: "a text has no nothing0",
      });
      assert.strictEqual(ignored?.at(-1), "and 2 more");
    })
  );

  inAProject(
    "warns of a fill with no room inside a system component, by the slot it fills",
    () =>
      Effect.gen(function* () {
        // A card's body is a column whose height follows its content (ADR 0001).
        const { warnings } = yield* tool("apply_operations", {
          ops: [
            inserted({
              children: [
                {
                  height: "fill",
                  role: "paragraph",
                  text: "Body",
                  type: "text",
                },
              ],
              component: "Card",
              from: "@ultrapaint/system",
              type: "instance",
            }),
          ],
          route: "/home",
        });
        assert.lengthOf(warnings ?? [], 1);
        assert.match(warnings?.[0] ?? "", FILL_IN_CARD);
      })
  );

  inAProject(
    "warns of a styled text the call gives its own size at a breakpoint, naming its style and the ways out (ADR 0013)",
    () =>
      Effect.gen(function* () {
        const id = yield* styledHeading;
        const { warnings } = yield* tool("apply_operations", {
          ops: [{ at: "sm", id, op: "update", set: { size: 28 } }],
          route: "/home",
        });
        assert.deepStrictEqual(warnings, [
          `${id}: at.sm.size overrides its text style Heading xl. Set it to null to keep the style's, or textStyle to null to detach the style.`,
        ]);
      })
  );

  inAProject(
    "warns of a styled text put in with its own size and line height, naming both",
    () =>
      Effect.gen(function* () {
        const { warnings } = yield* tool("apply_operations", {
          ops: [inserted({ ...HEADING, lineHeight: 1.3, size: 30 })],
          route: "/home",
        });
        assert.match(warnings?.[0] ?? "", BOTH_OVERRIDE);
      })
  );

  inAProject(
    "does not warn again of an override already on the page that the call did not set",
    () =>
      Effect.gen(function* () {
        const id = yield* styledHeading;
        yield* tool("apply_operations", {
          ops: [{ at: "sm", id, op: "update", set: { size: 28 } }],
          route: "/home",
        });
        const { warnings } = yield* tool("apply_operations", {
          ops: [{ id, op: "update", set: { text: "Plans" } }],
          route: "/home",
        });
        assert.isUndefined(warnings);
      })
  );

  inAProject(
    "does not warn of an unstyled text's size, nor of a text the call takes off its style",
    () =>
      Effect.gen(function* () {
        const id = yield* styledHeading;
        const { warnings } = yield* tool("apply_operations", {
          ops: [
            inserted({
              role: "paragraph",
              size: 14,
              text: "Note",
              type: "text",
            }),
            { id, op: "update", set: { lineHeight: 1.2, textStyle: null } },
          ],
          route: "/home",
        });
        assert.isUndefined(warnings);
      })
  );

  inAProject(
    "shows the nodes a thread is about to change and has changed, named by reference",
    () =>
      Effect.gen(function* () {
        const events = yield* EventBus;
        const { created } = yield* tool("apply_operations", {
          ops: [inserted({ role: "paragraph", text: "Hi", type: "text" })],
          route: "/home",
        });
        const [textId = ""] = created;
        // Started at once, each fiber has subscribed by the time the fork returns.
        const focused = yield* Effect.forkScoped(
          Stream.runHead(events.subscribe("agent.focus")),
          { startImmediately: true }
        );
        const edited = yield* Effect.forkScoped(
          Stream.runHead(events.subscribe("agent.edited")),
          { startImmediately: true }
        );
        yield* tool(
          "focus",
          { action: "rewording", nodes: [textId], route: "/home" },
          "t-1"
        );
        // The user pasted a reference: it stands for the page and for the node.
        yield* tool(
          "apply_operations",
          {
            ops: [
              { id: `/home#${textId}`, op: "update", set: { text: "Hello" } },
            ],
            route: `/home#${textId}`,
          },
          "t-1"
        );
        const focus = Option.getOrNull(yield* Fiber.join(focused));
        assert.deepStrictEqual(
          { action: focus?.action, nodeIds: focus?.nodeIds },
          { action: "rewording", nodeIds: [textId] }
        );
        const change = Option.getOrNull(yield* Fiber.join(edited));
        assert.deepStrictEqual(
          { nodeIds: change?.nodeIds, threadId: change?.threadId },
          { nodeIds: [textId], threadId: "t-1" }
        );
        assert.include(
          JSON.stringify(
            yield* tool("read_page", { route: `/home#${textId}` })
          ),
          "Hello"
        );
      })
  );

  inAProject(
    "reads only the fields that name a node as references, and keeps a link or a text with a #",
    () =>
      Effect.gen(function* () {
        const { created } = yield* tool("apply_operations", {
          ops: [inserted({ role: "paragraph", text: "Hi", type: "text" })],
          route: "/home",
        });
        const [textId = ""] = created;
        yield* tool("apply_operations", {
          ops: [
            {
              id: `/home#${textId}`,
              op: "update",
              set: {
                link: "https://example.com/docs#intro",
                text: "/pricing#faq",
              },
            },
          ],
          route: "/home",
        });
        const { document } = yield* tool("read_page", {
          node: textId,
          route: "/home",
        });
        const node = document as { link?: string; text?: string };
        assert.deepStrictEqual(
          { link: node.link, text: node.text },
          { link: "https://example.com/docs#intro", text: "/pricing#faq" }
        );
      })
  );

  inAProject("does not show an agent outside the editor on the canvas", () =>
    Effect.gen(function* () {
      const events = yield* EventBus;
      const focused = yield* Effect.forkScoped(
        Stream.runHead(events.subscribe("agent.focus")),
        { startImmediately: true }
      );
      yield* tool("focus", { route: "/home" });
      yield* tool("focus", { route: "/home" }, "t-1");
      // The first event is the thread's: the call from outside published none.
      assert.strictEqual(
        Option.getOrNull(yield* Fiber.join(focused))?.threadId,
        "t-1"
      );
    })
  );

  inAProject(
    "reads one node of a page, an outline, and the design system's schema on request",
    () =>
      Effect.gen(function* () {
        yield* pageAt("Parts", "/parts");
        yield* tool("apply_operations", {
          ops: [
            inserted({
              children: [
                { id: "hello", role: "paragraph", text: "Hi", type: "text" },
              ],
              id: "box",
              type: "row",
            }),
          ],
          route: "/parts",
        });
        const part = yield* tool("read_page", {
          node: "/parts#box",
          route: "/parts",
        });
        assert.strictEqual((part.document as { id: string }).id, "box");
        // An outline first: the row at the last level shown counts its children.
        const outline = yield* tool("read_page", { depth: 1, route: "/parts" });
        assert.deepInclude(
          (outline.document as { root: { children: object[] } }).root.children,
          { childCount: 1, id: "box", type: "row" }
        );
        assert.include(
          yield* refusal("read_page", { node: "nope", route: "/parts" }),
          "no node nope"
        );
        const { components } = yield* tool("list_components", {
          match: "dialog",
        });
        assert.deepStrictEqual(components, [
          "AlertDialog — variant: default|destructive; props: title, description, cancel, action, open; slots: trigger, alert-dialog-content*",
          "Dialog — size: md|sm|lg; props: title, description, open; slots: trigger, dialog-header, dialog-content*, dialog-footer",
        ]);
        const { schemas } = yield* tool("get_document_format", {
          kind: "design-system",
          part: "typography",
        });
        assert.include(JSON.stringify(schemas), "typography");
      })
  );

  inAProject(
    "blurs what is behind a box, a token or a length, as the page's schema says",
    () =>
      Effect.gen(function* () {
        yield* pageAt("Bar", "/bar");
        const { schemas } = yield* tool("get_document_format", { part: "box" });
        assert.include(JSON.stringify(schemas), "backdropBlur");
        yield* tool("apply_operations", {
          ops: [
            inserted({
              backdropBlur: "$blur-md",
              children: [],
              id: "bar",
              type: "row",
            }),
            inserted({
              backdropBlur: 10,
              children: [],
              id: "sheet",
              type: "column",
            }),
          ],
          route: "/bar",
        });
        const blurOf = (id: string) =>
          Effect.map(
            tool("read_page", { node: `/bar#${id}`, route: "/bar" }),
            ({ document }) =>
              (document as { backdropBlur?: unknown }).backdropBlur
          );
        assert.strictEqual(yield* blurOf("bar"), "$blur-md");
        assert.strictEqual(yield* blurOf("sheet"), 10);
      })
  );
  inAProject(
    "sets what plays a track, a page leaving or a press, and how a link changes the page, as the page's schema says (ADR 0012)",
    () =>
      Effect.gen(function* () {
        yield* pageAt("Cart", "/cart");
        const schema = JSON.stringify(
          (yield* tool("get_document_format", {
            part: "animation, pageChange",
          })).schemas
        );
        assert.include(schema, '"press"');
        assert.include(schema, "its delay counted from it");
        for (const name of ['"pageChange"', '"push"', '"morph"', '"pairs"']) {
          assert.include(schema, name);
        }
        const toast = {
          delay: 100,
          from: { opacity: 0 },
          on: { press: "buy" },
          transition: { duration: 300, type: "ease" },
        };
        yield* tool("apply_operations", {
          ops: [
            inserted({
              id: "buy",
              role: "paragraph",
              text: "Buy",
              type: "text",
            }),
            inserted({
              animation: [toast, { ...toast, on: "leave" }],
              id: "toast",
              role: "paragraph",
              text: "Added",
              type: "text",
            }),
          ],
          route: "/cart",
        });
        const { document } = yield* tool("read_page", {
          node: "/cart#toast",
          route: "/cart",
        });
        assert.deepStrictEqual(
          (document as { animation?: unknown }).animation,
          [toast, { ...toast, on: "leave" }]
        );
      })
  );
  inAProject(
    "cases, wraps and cuts a text to its lines, as the page's schema says, and on a text only",
    () =>
      Effect.gen(function* () {
        yield* pageAt("Card", "/card");
        const schema = JSON.stringify(
          (yield* tool("get_document_format", { part: "text" })).schemas
        );
        for (const name of ['"case"', '"textWrap"', '"lines"', '"balance"']) {
          assert.include(schema, name);
        }
        const { ignored } = yield* tool("apply_operations", {
          ops: [
            inserted({
              case: "upper",
              id: "name",
              lines: 1,
              role: "paragraph",
              text: "A long name",
              textWrap: "balance",
              type: "text",
            }),
            inserted({ children: [], id: "box", type: "group" }),
            { id: "box", op: "update", set: { case: "upper", lines: 2 } },
          ],
          route: "/card",
        });
        assert.deepStrictEqual(ignored, [
          { field: "case", id: "box", why: "a group has no case" },
          { field: "lines", id: "box", why: "a group has no lines" },
        ]);
        const read = (id: string) =>
          Effect.map(
            tool("read_page", { node: `/card#${id}`, route: "/card" }),
            ({ document }) => document as Record<string, unknown>
          );
        assert.deepInclude(yield* read("name"), {
          case: "upper",
          lines: 1,
          textWrap: "balance",
        });
        const box = yield* read("box");
        assert.notProperty(box, "case");
        assert.notProperty(box, "lines");
      })
  );
});

describe("the nodes holding a value, found with read_page's match", () => {
  /** A box holding a fill, to put on a page or beside the pages. */
  const box = (id: string, more: Record<string, unknown> = {}) =>
    inserted({ children: [], fill: "#2563eb", id, type: "group", ...more });

  const withBrokenPageAndVariation = toolTest({
    files: {
      // Not JSON: a page the canvas lists and no tool can read.
      "designs/broken.page.json": "{ not json",
      // A variation of /home not in use, written as a project made before variations has it.
      "designs/home@bold.page.json": `${JSON.stringify({
        root: {
          children: [
            { children: [], fill: "#2563eb", id: "bold", type: "group" },
          ],
          id: "root",
          type: "page",
        },
        version: 1,
      })}\n`,
    },
  });

  /** The value on two pages with a URL, a page without one and a node beside the pages. */
  const drawn = Effect.gen(function* () {
    yield* pageAt("Pricing", "/pricing");
    yield* tool("apply_operations", {
      ops: [box("plan", { border: { color: "#2563EB", width: 1 } })],
      route: "/pricing",
    });
    yield* tool("apply_operations", {
      ops: [box("hero", { at: { md: { fill: "#fff" } } })],
      route: "/home",
    });
    yield* tool("create_page", { name: "Sketch" });
    yield* tool("apply_operations", {
      ops: [box("idea")],
      route: "sketch.page.json",
    });
    yield* tool("apply_operations", {
      loose: true,
      ops: [box("note", { x: 0, y: 0 })],
    });
  });

  withBrokenPageAndVariation(
    "finds a value on every page of the canvas, page by page, then beside them, and none in a variation not in use",
    () =>
      Effect.gen(function* () {
        yield* drawn;
        const found = yield* tool("read_page", { match: "#2563eb" });
        assert.deepStrictEqual(found.matches, [
          { field: "fill", node: "/home#hero", value: "#2563eb" },
          { field: "fill", node: "/pricing#plan", value: "#2563eb" },
          { field: "border.color", node: "/pricing#plan", value: "#2563EB" },
          { field: "fill", node: "sketch.page.json#idea", value: "#2563eb" },
          { field: "fill", node: "canvas#note", value: "#2563eb" },
        ]);
        assert.isUndefined(found.document);
      })
  );

  withBrokenPageAndVariation(
    "passes by a page of the canvas it cannot read, and names its file",
    () =>
      Effect.gen(function* () {
        const found = yield* tool("read_page", { match: "#2563eb" });
        assert.deepStrictEqual(found.skipped, ["designs/broken.page.json"]);
      })
  );

  inAProject(
    "with a route, finds that page's hits alone, with the hash to edit it by",
    () =>
      Effect.gen(function* () {
        yield* drawn;
        const one = yield* tool("read_page", {
          match: "#2563eb",
          route: "/pricing",
        });
        assert.deepStrictEqual(
          one.matches?.map((m) => [m.node, m.field]),
          [
            ["/pricing#plan", "fill"],
            ["/pricing#plan", "border.color"],
          ]
        );
        assert.strictEqual(one.file, "designs/pricing.page.json");
        assert.isString(one.hash);
      })
  );

  withBrokenPageAndVariation(
    "fails as read_page does on a page it cannot read that route names",
    () =>
      Effect.gen(function* () {
        assert.include(
          yield* refusal("read_page", {
            match: "#2563eb",
            route: "broken.page.json",
          }),
          "is not a valid page"
        );
      })
  );

  inAProject("gives the first twelve hits and counts the rest", () =>
    Effect.gen(function* () {
      yield* tool("apply_operations", {
        ops: Array.from({ length: 15 }, (_, i) => box(`b${i}`)),
        route: "/home",
      });
      const found = yield* tool("read_page", { match: "#2563eb" });
      assert.lengthOf(found.matches ?? [], 12);
      assert.strictEqual(found.more, 3);
    })
  );

  inAProject(
    "refuses match beside node, depth or full, which read a tree",
    () =>
      Effect.gen(function* () {
        for (const beside of [
          { node: "heading" },
          { depth: 1 },
          { full: true },
        ]) {
          assert.include(
            yield* refusal("read_page", {
              match: "#2563eb",
              route: "/home",
              ...beside,
            }),
            "match searches for the nodes holding a value and reads no tree"
          );
        }
      })
  );

  inAProject("still needs a route to read a page without match", () =>
    Effect.gen(function* () {
      assert.include(
        yield* refusal("read_page", {}),
        "say which page with `route`"
      );
    })
  );
});

describe("a big page, read as a task gives it", () => {
  inAProject(
    "reads a page too big to give whole as its outline, and a part of it whole",
    () =>
      Effect.gen(function* () {
        const deep = (id: string, child: Record<string, unknown>) => ({
          children: [child],
          id,
          type: "group",
        });
        yield* tool("apply_operations", {
          ops: [
            inserted(
              deep(
                "a",
                deep("b", {
                  children: ["one", "two", "three"].map((id) => ({
                    id,
                    role: "paragraph",
                    text: "word ".repeat(3000),
                    type: "text",
                  })),
                  id: "c",
                  type: "group",
                })
              )
            ),
          ],
          route: "/home",
        });
        const whole = yield* tool("read_page", { full: true, route: "/home" });
        assert.include(whole.cut ?? "", "read a part with node");
        assert.notInclude(JSON.stringify(whole.document), "word word");
        assert.include(JSON.stringify(whole.document), '"childCount":3');
        const part = yield* tool("read_page", { route: "/home#two" });
        assert.isUndefined(part.cut);
        assert.include(JSON.stringify(part.document), "word word");
      })
  );
});

describe("where a tool works, named by a node reference (ADR 0019)", () => {
  inAProject("reads only the node a reference names", () =>
    Effect.gen(function* () {
      const { document } = yield* tool("read_page", { route: "/home#heading" });
      assert.strictEqual((document as { id: string }).id, "heading");
    })
  );

  inAProject("reads the node a link copied from the editor names", () =>
    Effect.gen(function* () {
      const { document } = yield* tool("read_page", {
        route: "http://localhost:4643/?route=/home&node=heading",
      });
      assert.strictEqual((document as { id: string }).id, "heading");
    })
  );

  inAProject(
    "reads a page variant from before ADR 0021 as its page's variation, and reaches it by its file or an old link",
    () =>
      Effect.gen(function* () {
        const { repo } = yield* ProjectFixture;
        const fs = yield* FileSystem.FileSystem;
        // Written past the editor, as a project made before variations has it.
        yield* fs.writeFileString(
          path.join(repo, "designs/home@bold.page.json"),
          '{ "version": 1, "root": { "id": "root", "type": "page", "children": [{ "id": "heading", "role": "heading", "type": "text", "text": "BOLD" }] } }\n'
        );
        const { pages } = yield* tool("list_pages", {});
        assert.deepStrictEqual(
          pages.map((p) => [p.file, p.variations]),
          [["designs/home.page.json", ["Original (in use)", "Bold"]]]
        );
        /** The heading's text where a name reaches it. */
        const headingAt = (route: string) =>
          Effect.map(
            tool("read_page", { route }),
            ({ document }) => (document as { text?: string }).text
          );
        // Named by its file or an old link, it is the variation Bold (ADR 0003), not the page.
        assert.strictEqual(
          yield* headingAt("home@bold.page.json#heading"),
          "BOLD"
        );
        yield* tool("apply_operations", {
          ops: [{ id: "heading", op: "update", set: { text: "BOLDER" } }],
          route: "http://localhost:4643/?route=/home&variant=bold&node=heading",
        });
        assert.strictEqual(
          yield* headingAt(
            "http://localhost:4643/?page=home@bold.page.json&node=heading"
          ),
          "BOLDER"
        );
        assert.strictEqual(yield* headingAt("/home#heading"), "Hello");
      })
  );

  inAProject("shows the nodes a reference names, in focus", () =>
    Effect.gen(function* () {
      const events = yield* EventBus;
      const both = yield* Effect.forkScoped(
        Stream.runCollect(events.subscribe("agent.focus").pipe(Stream.take(2))),
        { startImmediately: true }
      );
      yield* tool("focus", { nodes: ["/home#heading"], route: "/home" }, "t-1");
      yield* tool("focus", { route: "/home#heading" }, "t-1");
      assert.deepStrictEqual(
        (yield* Fiber.join(both)).map((event) => event.nodeIds),
        [["heading"], ["heading"]]
      );
    })
  );

  inAProject(
    "reads and changes a node beside the pages named by its reference",
    () =>
      Effect.gen(function* () {
        yield* tool("apply_operations", {
          loose: true,
          ops: [
            inserted({
              id: "note",
              role: "paragraph",
              text: "Hi",
              type: "text",
            }),
          ],
        });
        yield* tool("apply_operations", {
          ops: [{ id: "note", op: "update", set: { text: "Hello" } }],
          route: "canvas#note",
        });
        const { document } = yield* tool("read_page", { route: "canvas#note" });
        assert.deepStrictEqual(
          {
            id: (document as { id: string }).id,
            text: (document as { text: string }).text,
          },
          { id: "note", text: "Hello" }
        );
      })
  );
});

describe("the tools for the design system", () => {
  inAProject(
    "validates the design system before it saves it, DESIGN.md at the root",
    () =>
      Effect.gen(function* () {
        assert.isNotEmpty(
          yield* refusal("write_design_system", {
            designSystem: { version: 1 },
          })
        );
        yield* tool("write_design_system", {
          designMd:
            "## Overview\n\nAcme. Use the primary colour for one action per screen.\n",
          designSystem: {
            colors: [
              {
                name: "Semantic",
                tokens: [{ name: "color-primary", value: "#000" }],
              },
            ],
            radius: [],
            shadows: [],
            spacing: { base: "0.25rem" },
            typography: { fonts: [], sizes: [], styles: [], weights: [] },
            version: 1,
          },
        });
        const system = yield* Effect.flatMap(OpenProject, (project) =>
          project.use(Effect.flatMap(DesignSystemService, (d) => d.get))
        );
        assert.strictEqual(
          system.designSystem?.colors[0]?.tokens[0]?.name,
          "color-primary"
        );
        assert.include(system.document?.text ?? "", "one action per screen");
        // At the root, its front matter filled in from the design system.
        assert.strictEqual(system.document?.path, "DESIGN.md");
        assert.include(system.document?.text ?? "", "colors:\n  primary:");
      })
  );
});

describe("a text style's steps, through the tools (ADR 0013)", () => {
  const style = {
    at: { sm: { lineHeight: 1.2, size: "$text-3xl" } },
    lineHeight: 1.25,
    name: "Heading xl",
    role: "heading",
    size: "$text-2xl",
  };
  /** A design system of one stepped style, with DESIGN.md's prose stating the step. */
  const written = tool("write_design_system", {
    designMd: "## Typography\n\nHeading xl steps to 30px from sm.\n",
    designSystem: {
      colors: [],
      radius: [],
      shadows: [],
      spacing: { base: "0.25rem" },
      typography: {
        fonts: [],
        sizes: [
          { name: "text-2xl", value: "1.5rem" },
          { name: "text-3xl", value: "1.875rem" },
        ],
        styles: [style],
        weights: [],
      },
      version: 1,
    },
  });

  inAProject(
    "gives a style's size and line height at each breakpoint back as they were written",
    () =>
      Effect.gen(function* () {
        yield* written;
        const { designSystem } = yield* tool("read_design_system", {
          part: "textStyles",
        });
        assert.deepStrictEqual(
          (designSystem as { typography: { styles: unknown[] } }).typography
            .styles,
          [style]
        );
      })
  );

  inAProject(
    "writes DESIGN.md's front matter with a style's own settings alone",
    () =>
      Effect.gen(function* () {
        yield* written;
        const { designMd } = yield* tool("read_design_system", {
          part: "designMd",
        });
        const [front = ""] = (designMd ?? "").split("## Typography");
        assert.include(front, "fontSize: 1.5rem");
        assert.notInclude(front, "1.875rem");
      })
  );
});

describe("a system component's look, read through the tools (UP-227)", () => {
  inAProject(
    "lists the parts a look styles, the optional ones marked, its states and its look",
    () =>
      Effect.gen(function* () {
        const card = yield* tool("get_component", { name: "Card" });
        assert.deepStrictEqual(card.parts, [
          "root",
          "card-header",
          "card-title?",
          "card-description?",
          "card-content",
          "card-footer",
        ]);
        const input = yield* tool("get_component", { name: "Input" });
        assert.deepStrictEqual(input.states, [
          "hover",
          "focus",
          "disabled",
          "invalid",
        ]);
        // With no file, the default look: what a setStyle's style replaces a part's at a place of.
        assert.deepStrictEqual(
          (input.look as { base: object }).base,
          defaultLookOf("Input")?.base
        );
      })
  );

  inAProject(
    "says how an item shows the product's icon, of the components that list items alone",
    () =>
      Effect.gen(function* () {
        for (const name of [
          "Select",
          "Menu",
          "Combobox",
          "Listbox",
          "Command",
        ]) {
          const { items } = yield* tool("get_component", { name });
          assert.include(items, "{ label, image }", name);
          assert.include(items, "tint", name);
        }
        const button = yield* tool("get_component", { name: "Button" });
        assert.isUndefined(button.items);
      })
  );

  toolTest({
    files: {
      // Written by hand with a guessed part: it does not read, and the canvas draws the default.
      "designs/components/Badge.component.json": `${JSON.stringify({
        ...emptySystemComponent("Badge"),
        base: { "badge-label": { color: "red" } },
      })}\n`,
    },
  })("names a component's file that does not read, with its problem", () =>
    Effect.gen(function* () {
      const listed = yield* tool("list_components", { match: "badge" });
      assert.deepStrictEqual(listed.problems, [
        "components/Badge.component.json: base: Badge has no part badge-label; its parts are root",
      ]);
      // A list narrowed to others leaves it out.
      const buttons = yield* tool("list_components", { match: "button" });
      assert.isUndefined(buttons.problems);
    })
  );
});

describe("the Radio group, through the tools (UP-250)", () => {
  inAProject(
    "is listed, styled by its parts, and placed from get_component's example",
    () =>
      Effect.gen(function* () {
        const { components } = yield* tool("list_components", {
          match: "radio",
        });
        assert.deepStrictEqual(components, [
          "RadioGroup — orientation: vertical|horizontal; props: label, items, value, disabled, invalid, name",
        ]);
        const radios = yield* tool("get_component", { name: "RadioGroup" });
        assert.deepStrictEqual(radios.parts, [
          "root",
          "field-label?",
          "radio-group",
          "radio-item",
          "radio",
          "radio-indicator",
          "radio-label",
        ]);
        yield* pageAt("Plans", "/plans");
        yield* tool("apply_operations", {
          ops: [inserted(radios.example as Record<string, unknown>)],
          route: "/plans",
        });
        const { document } = yield* tool("read_page", {
          full: true,
          route: "/plans",
        });
        const [placed] = (
          document as { root: { children: Record<string, unknown>[] } }
        ).root.children;
        assert.deepInclude(placed, {
          component: "RadioGroup",
          props: {
            items: ["Starter", "Pro", "Enterprise"],
            label: "Plan",
            value: "Starter",
          },
        });
        // A look operation by its parts: the checked circle in the product's colour.
        const { text } = yield* tool("handoff", {
          action: "change",
          change: {
            op: "setStyle",
            place: { state: "checked", variant: null },
            slot: "radio",
            style: { border: { color: "$color-brand" } },
          },
          target: "component:RadioGroup",
        });
        assert.strictEqual(text, "Changed RadioGroup.");
        const restyled = yield* tool("get_component", { name: "RadioGroup" });
        assert.deepStrictEqual(
          (restyled.look as { states: Record<string, object> }).states.checked,
          { radio: { border: { color: "$color-brand" } } }
        );
      })
  );
});

/** Puts the example of each of these components on a page of its own, and reads them back as they were given. */
const placedAsExampled = (names: readonly string[], route: string) =>
  Effect.gen(function* () {
    yield* pageAt("Examples", route);
    const examples = yield* Effect.forEach(names, (name) =>
      tool("get_component", { name }).pipe(
        Effect.map(({ example }) => example as Record<string, unknown>)
      )
    );
    yield* tool("apply_operations", {
      ops: examples.map((example) => inserted(example)),
      route,
    });
    const { document } = yield* tool("read_page", { full: true, route });
    const { children } = (
      document as {
        root: { children: { component: string; props: object }[] };
      }
    ).root;
    assert.sameDeepMembers(
      children.map(({ component, props }) => ({ component, props })),
      examples.map(({ component, props }) => ({ component, props }))
    );
  });

describe("the menus, through the tools", () => {
  const MENUS = ["Command", "Menubar", "NavigationMenu", "TriggerMenu"];

  inAProject("are listed, each with its props and slots", () =>
    Effect.gen(function* () {
      const { components } = yield* tool("list_components", {});
      const listed = String(components);
      for (const line of [
        "Command — props: items, placeholder, empty, dialog, open; slots: trigger",
        "Menubar — props: items, value, open",
        "NavigationMenu — props: items, current, value, open",
        "TriggerMenu — props: label, placeholder, value, char, items, empty, rows, invalid, disabled, open",
      ]) {
        assert.include(listed, line);
      }
    })
  );

  inAProject("are placed as get_component's example has each", () =>
    placedAsExampled(MENUS, "/menus")
  );
});

describe("the pages, the steps and the tools, through the tools", () => {
  const NAVIGATION = ["Pagination", "Stepper", "Toolbar"];

  inAProject("are listed, each with its variants, props and slots", () =>
    Effect.gen(function* () {
      const { components } = yield* tool("list_components", {});
      const listed = String(components);
      for (const line of [
        "Pagination — props: page, pageCount, siblings, previous, next, disabled",
        "Stepper — orientation: horizontal|vertical; props: items, value, previous, next, linear; slots: stepper-panel*",
        "Toolbar — orientation: horizontal|vertical; props: items, disabled; slots: root*",
      ]) {
        assert.include(listed, line);
      }
    })
  );

  inAProject("are placed as get_component's example has each", () =>
    placedAsExampled(NAVIGATION, "/order")
  );
});

describe("the content components, through the tools", () => {
  const CONTENT = [
    "Accordion",
    "Collapsible",
    "Meter",
    "Progress",
    "Timeline",
    "Tree",
    "Waterfall",
  ];

  inAProject("are listed, each with its variants, props and slots", () =>
    Effect.gen(function* () {
      const { components } = yield* tool("list_components", {});
      const listed = String(components);
      for (const line of [
        "Accordion — props: items, value, multiple, disabled; slots: accordion-panel*",
        "Collapsible — props: label, open, disabled; slots: collapsible-panel*",
        "Meter — size: md|sm|lg; variant: default|success|warning|destructive; props: label, value, min, max, showValue",
        "Progress — size: md|sm|lg; props: label, value, max, showValue, indeterminate",
        "Timeline — orientation: vertical|horizontal; props: items, value",
        "Tree — props: items, value, expanded, disabled",
        "Waterfall — props: items, value, expanded, marks, label, locale",
      ]) {
        assert.include(listed, line);
      }
    })
  );

  inAProject("are placed as get_component's example has each", () =>
    placedAsExampled(CONTENT, "/help")
  );
});

describe("the components that show a part of what they hold, through the tools", () => {
  const PANES = ["Carousel", "ImageCropper", "Resizable", "ScrollArea"];

  inAProject("are listed, each with its variants, props and slots", () =>
    Effect.gen(function* () {
      const { components } = yield* tool("list_components", {});
      const listed = String(components);
      for (const line of [
        "Carousel — orientation: horizontal|vertical; props: page, slidesPerPage, loop; slots: carousel-item*",
        "ImageCropper — mode: box|frame; shape: rectangle|circle; props: src, alt, aspectRatio, disabled",
        "Resizable — orientation: horizontal|vertical; props: split, minSize, disabled; slots: resizable-start*, resizable-end",
        "ScrollArea — orientation: vertical|horizontal|both; props: type; slots: scroll-area-content*",
      ]) {
        assert.include(listed, line);
      }
    })
  );

  inAProject("are placed as get_component's example has each", () =>
    placedAsExampled(PANES, "/gallery")
  );
});

describe("the overlays, through the tools", () => {
  inAProject("are listed, each with its variants, props and slots", () =>
    Effect.gen(function* () {
      const { components } = yield* tool("list_components", {});
      const listed = String(components);
      for (const line of [
        "AlertDialog — variant: default|destructive; props: title, description, cancel, action, open; slots: trigger, alert-dialog-content*",
        "Drawer — side: bottom|right|left|top; props: title, description, open; slots: trigger, drawer-header, drawer-content*, drawer-footer",
        "HoverCard — props: href, side, open; slots: trigger, hover-card-content*",
      ]) {
        assert.include(listed, line);
      }
    })
  );

  inAProject("are placed open, with nodes in their slots", () =>
    Effect.gen(function* () {
      yield* pageAt("Team", "/team");
      const placed = [
        {
          component: "AlertDialog",
          props: { open: true, title: "Remove Ada?", variant: "destructive" },
        },
        { component: "Drawer", props: { open: true, side: "right" } },
        { component: "HoverCard", props: { href: "/people/ada", open: true } },
      ];
      yield* tool("apply_operations", {
        ops: placed.map((instance) =>
          inserted({
            ...instance,
            children: [
              { role: "paragraph", slot: "trigger", text: "Ada", type: "text" },
            ],
            from: "@ultrapaint/system",
            type: "instance",
          })
        ),
        route: "/team",
      });
      const { document } = yield* tool("read_page", {
        full: true,
        route: "/team",
      });
      const { children } = (
        document as {
          root: {
            children: {
              children: { slot: string }[];
              component: string;
              props: object;
            }[];
          };
        }
      ).root;
      assert.sameDeepMembers(
        children.map((node) => ({
          component: node.component,
          props: node.props,
        })),
        placed
      );
      assert.deepEqual(
        children.map((node) => node.children.map(({ slot }) => slot)),
        [["trigger"], ["trigger"], ["trigger"]]
      );
    })
  );
});

describe("the form components, through the tools", () => {
  inAProject("are listed, each with its variants, props and slots", () =>
    Effect.gen(function* () {
      const { components } = yield* tool("list_components", {});
      const listed = String(components);
      for (const line of [
        "Field — props: label, description, error, required, invalid, disabled; slots: field-content*",
        "Label — props: required, disabled; slots: root*",
        "Toggle — size: md|sm|lg; variant: default|outline; props: pressed, disabled; slots: root*",
        "ToggleGroup — orientation: horizontal|vertical; size: md|sm|lg; props: label, items, value, multiple, disabled",
        "SegmentedControl — size: md|sm|lg; props: label, items, value, disabled",
        "Slider — props: label, value, min, max, step, showValue, disabled",
        "Rating — size: md|sm|lg; props: label, value, max, halves, readOnly, disabled",
        "NumberInput — size: md|sm|lg; props: label, placeholder, value, min, max, step, disabled, invalid",
        "PasswordInput — size: md|sm|lg; props: label, placeholder, value, visible, disabled, invalid",
        "OTPInput — size: md|sm|lg; props: label, value, length, pattern, grouped, disabled, invalid",
        "Combobox — size: md|sm|lg; props: label, items, value, placeholder, empty, open, disabled, invalid",
        "Autocomplete — size: md|sm|lg; props: label, items, value, placeholder, open, disabled, invalid",
        "Listbox — props: label, items, value, multiple, disabled",
        "FileInput — variant: dropzone|button; props: label, prompt, button, value, accept, multiple, disabled, invalid",
        "ColorPicker — size: md|sm|lg; props: label, value, alpha, swatches, open, disabled, invalid",
        "Calendar — props: label, value, mode, month, today, min, max, locale, disabled",
        "DateInput — size: md|sm|lg; props: label, value, min, max, locale, name, disabled, invalid",
        "DatePicker — size: md|sm|lg; props: label, value, placeholder, month, today, min, max, locale, name, open, disabled, invalid",
        "TimeInput — size: md|sm|lg; props: label, value, hourCycle, seconds, min, max, name, disabled, invalid",
        "TokenInput — props: label, placeholder, value, disabled, invalid",
      ]) {
        assert.include(listed, line);
      }
    })
  );

  inAProject("place a control to type, pick or choose a value in", () =>
    Effect.gen(function* () {
      yield* pageAt("Booking", "/booking");
      const placed = [
        { component: "NumberInput", props: { label: "Guests", value: 2 } },
        { component: "PasswordInput", props: { label: "Password" } },
        { component: "OTPInput", props: { grouped: true, length: 8 } },
        {
          component: "Combobox",
          props: { items: ["Italy", "France"], open: true, value: "France" },
        },
        { component: "Autocomplete", props: { items: ["Bern", "Basel"] } },
        {
          component: "Listbox",
          props: { items: ["A", "B"], multiple: true, value: ["A", "B"] },
        },
        {
          component: "FileInput",
          props: { accept: "image/*", value: ["a.png"], variant: "button" },
        },
        {
          component: "ColorPicker",
          props: { open: true, swatches: ["#ff0000"], value: "#3b82f6" },
        },
        {
          component: "Calendar",
          props: { mode: "range", value: ["2027-01-14", "2027-01-20"] },
        },
        { component: "DateInput", props: { value: "1990-04-23" } },
        {
          component: "DatePicker",
          props: { name: "from", open: true, value: "2027-01-14" },
        },
        { component: "TimeInput", props: { hourCycle: "24", value: "09:30" } },
        { component: "TokenInput", props: { value: "[@Ada](person:ada) " } },
      ];
      yield* tool("apply_operations", {
        ops: placed.map((instance) =>
          inserted({
            ...instance,
            from: "@ultrapaint/system",
            type: "instance",
          })
        ),
        route: "/booking",
      });
      const { document } = yield* tool("read_page", {
        full: true,
        route: "/booking",
      });
      const { children } = (
        document as {
          root: { children: { component: string; props: object }[] };
        }
      ).root;
      assert.sameDeepMembers(
        children.map(({ component, props }) => ({ component, props })),
        placed
      );
    })
  );

  inAProject("place a Field around the control it names", () =>
    Effect.gen(function* () {
      yield* pageAt("Sign up", "/sign-up");
      yield* tool("apply_operations", {
        ops: [
          inserted({
            children: [
              {
                component: "Input",
                from: "@ultrapaint/system",
                props: { placeholder: "you@example.com" },
                type: "instance",
              },
            ],
            component: "Field",
            from: "@ultrapaint/system",
            props: { label: "Email" },
            type: "instance",
          }),
        ],
        route: "/sign-up",
      });
      const { document } = yield* tool("read_page", {
        full: true,
        route: "/sign-up",
      });
      const [field] = (
        document as {
          root: {
            children: { children: { component: string }[]; props: object }[];
          };
        }
      ).root.children;
      assert.deepStrictEqual(field?.props, { label: "Email" });
      assert.deepStrictEqual(
        field?.children.map((c) => c.component),
        ["Input"]
      );
    })
  );
});

describe("a system component's own variant members, read through the tools (ADR 0015)", () => {
  toolTest({
    files: {
      "designs/components/Badge.component.json": `${JSON.stringify({
        ...emptySystemComponent("Badge"),
        members: {
          shape: { add: ["default", "pill"] },
          variant: { add: ["neutral-strong"], remove: ["outline"] },
        },
        variants: {
          variant: { "neutral-strong": { root: { fill: "#333" } } },
        },
      })}\n`,
    },
  })(
    "names the members the product's look adds and takes out, and offers only the ones it has",
    () =>
      Effect.gen(function* () {
        const badge = yield* tool("get_component", { name: "Badge" });
        assert.deepStrictEqual(badge.variants, {
          shape: ["default", "pill"],
          variant: [
            "default",
            "secondary",
            "destructive",
            "warning",
            "success",
            "info",
            "neutral-strong",
          ],
        });
        assert.include(badge.props, 'shape: "default" | "pill"');
        assert.deepStrictEqual(badge.members, [
          "variant: adds neutral-strong; takes out outline, whose instances keep it until moved",
          "shape: the product's own axis, default|pill",
        ]);
        const [line] = (yield* tool("list_components", { match: "badge" }))
          .components;
        assert.include(
          line,
          "variant: default|secondary|destructive|warning|success|info|neutral-strong; shape: default|pill"
        );
        // A component whose look adds and takes out nothing says nothing of it.
        const button = yield* tool("get_component", { name: "Button" });
        assert.isUndefined(button.members);
      })
  );

  toolTest({
    files: {
      "designs/components/Badge.component.json": `${JSON.stringify({
        ...emptySystemComponent("Badge"),
        members: { variant: { remove: ["outline"] } },
      })}\n`,
    },
  })(
    "warns of an instance placed in a member its look does not offer, and says how to add one",
    () =>
      Effect.gen(function* () {
        const badge = (variant: string) =>
          inserted({
            component: "Badge",
            from: "@ultrapaint/system",
            props: { variant },
            text: variant,
            type: "instance",
          });
        const { created, warnings } = yield* tool("apply_operations", {
          ops: [badge("outline"), badge("pending"), badge("secondary")],
          route: "/home",
        });
        const [outline, pending] = created;
        const members =
          "its members are default, secondary, destructive, warning, success, info";
        assert.deepStrictEqual(warnings, [
          `${outline}: Badge's variant offers no outline; ${members}. A member of the product's own is added to its look first, through handoff's change: {op:"addMember", axis:"variant", member:"outline"}`,
          `${pending}: Badge's variant offers no pending; ${members}. A member of the product's own is added to its look first, through handoff's change: {op:"addMember", axis:"variant", member:"pending"}`,
        ]);
      })
  );
});

describe("Badge's status members (UP-252)", () => {
  inAProject(
    "names them among Badge's members, and places a status badge as any other",
    () =>
      Effect.gen(function* () {
        const badge = yield* tool("get_component", { name: "Badge" });
        assert.deepStrictEqual(badge.variants, {
          variant: [
            "default",
            "secondary",
            "outline",
            "destructive",
            "warning",
            "success",
            "info",
          ],
        });
        const [line] = (yield* tool("list_components", { match: "badge" }))
          .components;
        assert.include(
          line,
          "variant: default|secondary|outline|destructive|warning|success|info"
        );
        const { created, warnings } = yield* tool("apply_operations", {
          ops: [
            inserted({
              component: "Badge",
              from: "@ultrapaint/system",
              props: { variant: "success" },
              text: "Paid",
              type: "instance",
            }),
          ],
          route: "/home",
        });
        assert.lengthOf(created, 1);
        assert.isUndefined(warnings);
      })
  );
});

describe("get_screenshot", () => {
  const shoot = (
    parameters: Parameters<typeof callRawTool<typeof GetScreenshot>>[1]
  ) => callRawTool(GetScreenshot, parameters);

  inAProject(
    "with no editor open and no browser to be had, says what to install, and that the agent can go on without it",
    () =>
      Effect.gen(function* () {
        const alone = textOf(yield* shoot({ route: "/home" }));
        assert.include(
          alone,
          "no editor is open, and the server has no browser to draw it with"
        );
        assert.include(alone, "install Google Chrome or Chromium");
        assert.include(alone, "go on without the picture");
        assert.include(
          textOf(yield* shoot({ node: "nowhere", route: "/home" })),
          "no node nowhere"
        );
      })
  );

  toolTest({ pictureBrowser: aServersBrowser })(
    "with no editor open, has the server's browser draw it",
    () =>
      Effect.gen(function* () {
        const served = yield* aPicturePage;
        const shot = yield* shoot({ route: "/home", width: 390 });
        assert.isTrue(
          shot instanceof McpSchema.CallToolResult && shot.isError === false
        );
        const [image] =
          shot instanceof McpSchema.CallToolResult ? shot.content : [];
        assert.strictEqual(image?.type, "image");
        assert.deepStrictEqual(
          served.map(({ scale, width }) => ({ scale, width })),
          [{ scale: undefined, width: 390 }]
        );
        // The picture page is no editor.
        const screenshots = yield* Screenshots;
        assert.deepStrictEqual(
          Option.getOrNull(yield* Stream.runHead(screenshots.editors)),
          0
        );
      })
  );

  inAProject(
    "asks the open editor for a picture, and hands it on as an image",
    () =>
      Effect.gen(function* () {
        const screenshots = yield* Screenshots;
        // This test is the editor: it takes the request and draws a (very small) picture.
        const png =
          "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
        const requested = yield* Effect.forkScoped(
          screenshots.requests.pipe(
            Stream.tap((asked) =>
              screenshots.deliver({
                dataUrl: `data:image/png;base64,${png}`,
                requestId: asked.requestId,
              })
            ),
            Stream.runHead
          ),
          { startImmediately: true }
        );
        // The editor counts as open once it listens.
        yield* Stream.runHead(
          screenshots.editors.pipe(Stream.filter((n) => n > 0))
        );
        const shot = yield* shoot({ route: "/home", width: 390 });
        assert.isTrue(
          shot instanceof McpSchema.CallToolResult && shot.isError === false
        );
        const [image] =
          shot instanceof McpSchema.CallToolResult ? shot.content : [];
        assert.deepStrictEqual(
          image?.type === "image" && {
            data: Buffer.from(image.data).toString("base64"),
            mimeType: image.mimeType,
          },
          { data: png, mimeType: "image/png" }
        );
        const request = Option.getOrNull(yield* Fiber.join(requested));
        assert.deepStrictEqual(
          {
            mode: request?.mode,
            root: request?.root.type,
            width: request?.width,
          },
          { mode: "page", root: "page", width: 390 }
        );
      })
  );

  /** The test is the editor: it draws every picture asked, and keeps the themes asked. */
  const anEditorKeepingThemes = Effect.gen(function* () {
    const screenshots = yield* Screenshots;
    const themes: (string | undefined)[] = [];
    yield* Effect.forkScoped(
      screenshots.requests.pipe(
        Stream.tap((asked) => {
          themes.push(asked.theme);
          return screenshots.deliver({
            dataUrl:
              "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
            requestId: asked.requestId,
          });
        }),
        Stream.runDrain
      ),
      { startImmediately: true }
    );
    yield* Stream.runHead(
      screenshots.editors.pipe(Stream.filter((n) => n > 0))
    );
    return themes;
  });

  inAProject("draws a page in its own theme (ADR 0011)", () =>
    Effect.gen(function* () {
      yield* lightAndDark;
      yield* tool("set_frame", { frames: [{ route: "/home", theme: "dark" }] });
      const themes = yield* anEditorKeepingThemes;
      const line = textOf(yield* shoot({ route: "/home" }));
      assert.deepStrictEqual(themes, ["dark"]);
      assert.include(line, "in dark");
    })
  );

  inAProject("draws the theme asked for", () =>
    Effect.gen(function* () {
      yield* lightAndDark;
      const themes = yield* anEditorKeepingThemes;
      yield* shoot({ route: "/home", theme: "dark", width: 390 });
      assert.deepStrictEqual(themes, ["dark"]);
    })
  );

  inAProject("draws a view's theme at its width, its only view there", () =>
    Effect.gen(function* () {
      yield* lightAndDark;
      yield* tool("set_frame", {
        frames: [{ route: "/home", views: ["390 dark"] }],
      });
      const themes = yield* anEditorKeepingThemes;
      yield* shoot({ route: "/home", width: 390 });
      assert.deepStrictEqual(themes, ["dark"]);
    })
  );

  inAProject("draws a page with no theme of its own in its canvas's", () =>
    Effect.gen(function* () {
      const themes = yield* anEditorKeepingThemes;
      yield* shoot({ route: "/home" });
      assert.deepStrictEqual(themes, [undefined]);
    })
  );

  inAProject("refuses a theme the design system does not have", () =>
    Effect.gen(function* () {
      yield* lightAndDark;
      assert.include(
        textOf(yield* shoot({ route: "/home", theme: "sepia" })),
        "not a theme of the design system"
      );
    })
  );

  inAProject(
    "names beside the picture the images the editor could not draw, so their places are not read as the design (ADR 0008)",
    () =>
      Effect.gen(function* () {
        const screenshots = yield* Screenshots;
        const icon = "https://cdn.example/icons/heart.svg";
        // This test is the editor: its picture could not have the icon.
        yield* Effect.forkScoped(
          screenshots.requests.pipe(
            Stream.tap((asked) =>
              screenshots.deliver({
                dataUrl:
                  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
                requestId: asked.requestId,
                undrawn: [icon, "assets/logo.svg"],
              })
            ),
            Stream.runHead
          ),
          { startImmediately: true }
        );
        yield* Stream.runHead(
          screenshots.editors.pipe(Stream.filter((n) => n > 0))
        );
        const line = textOf(yield* shoot({ route: "/home" }));
        assert.include(line, `${icon}, assets/logo.svg`);
        assert.include(line, "not as designed");
      })
  );
});

describe("get_screenshot with saveTo (ADR 0008)", () => {
  const PNG =
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
  const frame = (x: number, more: object = {}) => ({
    height: 900,
    preset: "desktop",
    width: 1440,
    x,
    y: 0,
    ...more,
  });
  /** Two pages, read about then home on the canvas, home with a view at a phone's width. */
  const flow = {
    files: {
      "designs/about.page.json": JSON.stringify({
        root: { children: [], id: "about", type: "page" },
        version: 1,
      }),
      "designs/canvas.json": JSON.stringify({
        frames: {
          "about.page.json": frame(0),
          "home.page.json": frame(1520, {
            views: [{ height: 844, id: "w390", width: 390, x: 1520, y: 0 }],
          }),
        },
        version: 1,
      }),
    },
  } satisfies ProjectTestOptions;
  const inAFlow = toolTest(flow);

  /**
   * The test is the editor: it draws every picture asked but the first `refused`, which it says
   * it cannot draw, and keeps what it was asked.
   */
  const editorRefusing = (refused: number) =>
    Effect.gen(function* () {
      const screenshots = yield* Screenshots;
      const asked: { scale?: number; width: number }[] = [];
      yield* Effect.forkScoped(
        screenshots.requests.pipe(
          Stream.runForEach((request) => {
            asked.push({ scale: request.scale, width: request.width });
            return screenshots.deliver(
              asked.length <= refused
                ? { problem: "it did not render", requestId: request.requestId }
                : {
                    dataUrl: `data:image/png;base64,${PNG}`,
                    requestId: request.requestId,
                  }
            );
          })
        ),
        { startImmediately: true }
      );
      yield* Stream.runHead(
        screenshots.editors.pipe(Stream.filter((n) => n > 0))
      );
      return asked;
    });
  const anEditor = editorRefusing(0);

  /** The files under a folder of the repository, sorted. */
  const filesIn = (folder: string) =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const { repo } = yield* ProjectFixture;
      return (yield* fs.readDirectory(path.join(repo, folder))).sort();
    });

  inAFlow(
    "writes every page of the canvas at 2× into a folder of the repository, at each width, named in the canvas's order, and answers with their paths",
    () =>
      Effect.gen(function* () {
        const asked = yield* anEditor;
        const answer = yield* callRawTool(GetScreenshot, { saveTo: "exports" });
        assert.isFalse(
          answer instanceof McpSchema.CallToolResult && answer.isError
        );
        assert.deepStrictEqual(yield* filesIn("exports"), [
          "01-about@1440.png",
          "02-home@1440.png",
          "02-home@390.png",
        ]);
        assert.deepStrictEqual(asked, [
          { scale: 2, width: 1440 },
          { scale: 2, width: 1440 },
          { scale: 2, width: 390 },
        ]);
        const text = textOf(answer);
        assert.include(text, "exports/01-about@1440.png");
        assert.include(text, "exports/02-home@390.png");
        const fs = yield* FileSystem.FileSystem;
        const { repo } = yield* ProjectFixture;
        // The picture as drawn, marked as an export.
        const written = yield* fs.readFile(
          path.join(repo, "exports/01-about@1440.png")
        );
        assert.strictEqual(readPngText(written, "ultrapaint-export"), "2x");
      })
  );

  inAFlow("with a route, writes that page only, at the width given", () =>
    Effect.gen(function* () {
      const asked = yield* anEditor;
      yield* callRawTool(GetScreenshot, {
        route: "/home",
        saveTo: "exports/phone",
        width: 390,
      });
      assert.deepStrictEqual(yield* filesIn("exports/phone"), [
        "01-home@390.png",
      ]);
      assert.deepStrictEqual(asked, [{ scale: 2, width: 390 }]);
    })
  );

  inAFlow(
    "refuses a folder outside the repository, saying to name one in it",
    () =>
      Effect.gen(function* () {
        yield* anEditor;
        const refused = yield* callRawTool(GetScreenshot, {
          saveTo: "../Desktop",
        });
        assert.isTrue(
          refused instanceof McpSchema.CallToolResult && refused.isError
        );
        assert.include(textOf(refused), "a folder of the repository");
      })
  );

  inAFlow(
    "names a page the editor could not draw, the first or any, and writes the rest",
    () =>
      Effect.gen(function* () {
        yield* editorRefusing(1);
        const answer = yield* callRawTool(GetScreenshot, { saveTo: "exports" });
        assert.include(textOf(answer), "01-about@1440.png: it did not render");
        assert.deepStrictEqual(yield* filesIn("exports"), [
          "02-home@1440.png",
          "02-home@390.png",
        ]);
      })
  );

  inAFlow(
    "never writes over a file it did not export, and writes over its own again",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const { repo } = yield* ProjectFixture;
        const mine = path.join(repo, "exports/01-about@1440.png");
        yield* fs.makeDirectory(path.dirname(mine), { recursive: true });
        yield* fs.writeFileString(mine, "the person's own");
        yield* anEditor;
        const first = yield* callRawTool(GetScreenshot, { saveTo: "exports" });
        assert.include(textOf(first), "a file Ultrapaint did not export");
        assert.strictEqual(yield* fs.readFileString(mine), "the person's own");
        const again = yield* callRawTool(GetScreenshot, { saveTo: "exports" });
        assert.include(textOf(again), "exports/02-home@390.png");
        assert.isFalse(
          again instanceof McpSchema.CallToolResult && again.isError
        );
      })
  );

  inAFlow(
    "with no editor open and no browser to be had, fails saying what to install, and writes nothing",
    () =>
      Effect.gen(function* () {
        const alone = yield* callRawTool(GetScreenshot, { saveTo: "exports" });
        assert.include(textOf(alone), "no editor is open");
        assert.include(textOf(alone), "install Google Chrome or Chromium");
        const fs = yield* FileSystem.FileSystem;
        const { repo } = yield* ProjectFixture;
        assert.isFalse(yield* fs.exists(path.join(repo, "exports")));
      })
  );

  toolTest({ ...flow, pictureBrowser: aServersBrowser })(
    "with no editor open, has the server's browser draw every page",
    () =>
      Effect.gen(function* () {
        const served = yield* aPicturePage;
        const answer = yield* callRawTool(GetScreenshot, { saveTo: "exports" });
        assert.isFalse(
          answer instanceof McpSchema.CallToolResult && answer.isError
        );
        assert.deepStrictEqual(yield* filesIn("exports"), [
          "01-about@1440.png",
          "02-home@1440.png",
          "02-home@390.png",
        ]);
        assert.lengthOf(served, 3);
      })
  );
});

describe("get_screenshot, once the preview stopped drawing", () => {
  inAProject(
    "gives as its error that the preview stopped and the person can reload the editor",
    () =>
      Effect.gen(function* () {
        const screenshots = yield* Screenshots;
        const events = yield* EventBus;
        const png =
          "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
        // This test is the editor: it draws the first picture, and then no more.
        const heard = yield* Queue.unbounded<string>();
        const asked = yield* Ref.make(0);
        const following = yield* Effect.forkChild(
          Stream.runHead(
            Stream.filter(events.followed, (e) => e === "screenshot")
          ),
          { startImmediately: true }
        );
        yield* Effect.forkScoped(
          screenshots.requests.pipe(
            Stream.runForEach(({ requestId }) =>
              Effect.gen(function* () {
                if ((yield* Ref.getAndUpdate(asked, (n) => n + 1)) === 0) {
                  yield* screenshots.deliver({
                    dataUrl: `data:image/png;base64,${png}`,
                    requestId,
                  });
                }
                yield* Queue.offer(heard, requestId);
              })
            )
          )
        );
        yield* Fiber.join(following);
        const drawn = yield* callRawTool(GetScreenshot, { route: "/home" });
        assert.isTrue(
          drawn instanceof McpSchema.CallToolResult && drawn.isError === false
        );
        const call = yield* Effect.forkChild(
          callRawTool(GetScreenshot, { route: "/home" }),
          { startImmediately: true }
        );
        // Once the editor heard it, the request waits on the clock alone.
        yield* Queue.take(heard);
        yield* Queue.take(heard);
        yield* TestClock.adjust("30 seconds");
        const said = yield* Fiber.join(call);
        assert.isTrue(
          said instanceof McpSchema.CallToolResult && said.isError === true
        );
        assert.include(textOf(said), "stopped drawing pictures");
        assert.include(textOf(said), "reload the editor");
      })
  );
});

describe("get_context", () => {
  inAProject("answers what the project is, as data", () =>
    Effect.gen(function* () {
      const { repo } = yield* ProjectFixture;
      const context = yield* tool("get_context", {});
      assert.strictEqual(context.root, repo);
      assert.deepStrictEqual(
        context.canvases.map((c) => c.id),
        [""]
      );
    })
  );

  inAProject(
    "says PNGs of the pages are off and where to turn them on, for a person who wants them kept up to date (ADR 0009)",
    () =>
      Effect.gen(function* () {
        const { pagePngs } = yield* tool("get_context", {});
        assert.include(pagePngs, "off");
        assert.include(pagePngs, "Settings › Sources");
        assert.include(
          pagePngs,
          "`ultrapaint pngs --keep repository --redraw`"
        );
      })
  );

  toolTest({ settings: { pagePngs: true } })(
    "says PNGs kept in the repository are beside the page files, and their folder",
    () =>
      Effect.gen(function* () {
        const { repo } = yield* ProjectFixture;
        const { pagePngs } = yield* tool("get_context", {});
        assert.include(pagePngs, "a PNG beside each page file");
        assert.include(pagePngs, `${repo}/designs`);
        assert.include(pagePngs, "`ultrapaint pngs`");
      })
  );

  toolTest({ settings: { localPagePngs: true } })(
    "says PNGs kept on this computer are there only, and their folder",
    () =>
      Effect.gen(function* () {
        const { home } = yield* ProjectFixture;
        const { pagePngs } = yield* tool("get_context", {});
        assert.include(pagePngs, "on this computer only");
        assert.include(pagePngs, `${home}/page-pngs`);
      })
  );
});

describe("a tool's failure, in the tools' words", () => {
  inAProject("sends an agent with a stale hash back to read the page", () =>
    Effect.gen(function* () {
      const said = yield* refusal("apply_operations", {
        expectedHash: "an old one",
        ops: [{ id: "heading", op: "update", set: { text: "Hi" } }],
        route: "/home",
      });
      assert.include(said, "read_page again");
      assert.notInclude(said, "reloading");
    })
  );

  inAProject("says what to do when no project is open", () =>
    Effect.gen(function* () {
      yield* Effect.flatMap(ProjectManager, (project) => project.close);
      const said = yield* refusal("list_pages", {});
      assert.notInclude(said, "no target repository configured");
      assert.include(said, "no project is open in the editor");
    })
  );
});
