/**
 * The editor's MCP server, on the same port as everything else.
 *
 * Reaching it needs the token the agent was given when its session was created. The server
 * listens on loopback, but a page in the browser is on loopback too, so without a token any
 * website the user has open could call the editor's tools.
 */
import { Effect, Layer } from "effect";
import { McpSchema, McpServer, Toolkit } from "effect/ai";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";
import { ServerUse } from "../../server-use.ts";
import {
  CallingSession,
  CallingThread,
  MCP_PATH,
  MCP_TOKEN_HEADER,
  McpAccess,
} from "./access.ts";
import { CanvasTools, CanvasToolsLive } from "./canvas-tools.ts";
import { ChatTools, ChatToolsLive } from "./chat-tools.ts";
import { CommentTools, CommentToolsLive } from "./comment-tools.ts";
import {
  DesignSystemTools,
  DesignSystemToolsLive,
} from "./design-system-tools.ts";
import { DocumentTools, DocumentToolsLive } from "./document-tools.ts";
import { FigmaTools, FigmaToolsLive } from "./figma-tools.ts";
import { HandoffTools, HandoffToolsLive } from "./handoff-tools.ts";
import { PageTools, PageToolsLive } from "./page-tools.ts";
import { rawTools } from "./raw-tools.ts";
import {
  MCP_INSTRUCTIONS,
  MCP_PROTOCOLS,
  MCP_SERVER_INFO,
} from "./server-info.ts";
import { SetupTools, SetupToolsLive } from "./setup-tools.ts";
import { SkillResources } from "./skill-resources.ts";
import { TaskPrompts } from "./task-prompts.ts";
import { leanSchema } from "./tool-helpers.ts";
import { TOOL_TEXT } from "./tool-text.ts";

const MCP_VERSION_HEADER = "mcp-protocol-version";
const MCP_SESSION_HEADER = "mcp-session-id";

/**
 * Turns away anything reaching the MCP endpoint, or the route of `ultrapaint pngs`, without a
 * token of a live session. It is given to those routes themselves rather than run on every
 * request: the router finds a route by a path it has decoded and folded (`/MCP`, `//mcp` and
 * `/%6dcp` all reach it), so a gate that read the path for itself would let those through.
 */
export const TokenGate = HttpRouter.middleware(
  Effect.gen(function* () {
    const access = yield* McpAccess;
    const use = yield* ServerUse;
    /** Who has been heard speaking which protocol revision, so each is logged once. */
    const heard = new Set<string>();
    return (handler) =>
      Effect.gen(function* () {
        const request = yield* HttpServerRequest.HttpServerRequest;
        const token = request.headers[MCP_TOKEN_HEADER];
        if (!(yield* access.allows(token))) {
          return HttpServerResponse.text("unknown token", { status: 403 });
        }
        const thread = access.threadOf(token);
        // Which revision an agent negotiated is otherwise invisible, and it decides what the
        // agent can do: only 2026-07-28 asks the user without holding a request open.
        const version = request.headers[MCP_VERSION_HEADER];
        const caller =
          thread === undefined
            ? "an agent outside the editor"
            : `thread ${thread}`;
        if (version !== undefined && !heard.has(`${caller} ${version}`)) {
          heard.add(`${caller} ${version}`);
          yield* Effect.logInfo(`MCP: ${caller} speaks ${version}`);
        }
        // An agent from outside the editor has no thread, and the tools that need one say so.
        return yield* handler.pipe(
          Effect.provideService(CallingThread, thread),
          Effect.provideService(
            CallingSession,
            request.headers[MCP_SESSION_HEADER]
          ),
          use.during
        );
      });
  })
);

/**
 * The editor's tools that answer with JSON, each file's toolkit merged: what agents call, and what
 * `TOOLS` names (`agent-ways.ts`). `get_screenshot` and `ask_user` answer by hand (`rawTools`).
 */
export const EditorTools = Toolkit.merge(
  PageTools,
  DocumentTools,
  DesignSystemTools,
  CommentTools,
  CanvasTools,
  HandoffTools,
  FigmaTools,
  SetupTools,
  ChatTools
);

/**
 * The handlers of every tool the server offers, which a test calls in-process
 * (`testing/project.ts`: `callTool`, `callRawTool`).
 */
export const ToolkitHandlers = Layer.mergeAll(
  PageToolsLive,
  DocumentToolsLive,
  DesignSystemToolsLive,
  CommentToolsLive,
  CanvasToolsLive,
  HandoffToolsLive,
  FigmaToolsLive,
  SetupToolsLive,
  ChatToolsLive
);

/**
 * Every tool registered on the MCP server, each one's input schema without what JSON Schema says
 * anyway (`leanSchema`): every agent reads every tool's schema, every session.
 */
const Tools = Layer.effectDiscard(
  Effect.gen(function* () {
    const server = yield* McpServer.McpServer;
    const lean = McpServer.McpServer.of({
      ...server,
      addTool: (options) =>
        server.addTool({
          ...options,
          tool: new McpSchema.Tool({
            ...options.tool,
            inputSchema: leanSchema(options.tool.inputSchema),
          }),
        }),
    });
    yield* Effect.provideService(
      McpServer.registerToolkit(EditorTools, {
        // A task and a check answer their text, then their pictures as images; what reads as words
        // is sent as words, once.
        content: {
          ...TOOL_TEXT,
          handoff: ({ pictures, text }) => [
            { text, type: "text" },
            ...(pictures ?? []).map((data) => ({
              data,
              mimeType: "image/png",
              type: "image" as const,
            })),
          ],
        },
      }),
      McpServer.McpServer,
      lean
    );
    yield* Effect.forEach(yield* rawTools, lean.addTool, { discard: true });
  })
).pipe(Layer.provide(ToolkitHandlers));

export const McpRoute = Layer.mergeAll(Tools, SkillResources, TaskPrompts).pipe(
  Layer.provide(
    McpServer.layerHttp({
      ...MCP_SERVER_INFO,
      instructions: MCP_INSTRUCTIONS,
      path: MCP_PATH,
      protocols: [...MCP_PROTOCOLS],
    }).pipe(Layer.provide(TokenGate.layer))
  )
);
