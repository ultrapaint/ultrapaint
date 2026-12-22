/**
 * What `ultrapaint mcp` says of its own, as a project's server says it (ADR 0003): its answers to
 * `initialize` and `server/discover` before that server has started, and about the design skill
 * where there is no project to ask. The relay is a program of its own (`apps/relay`) and holds none
 * of this: the server's build writes it into the `relay.json` the relay is given, so that nothing
 * said is written twice. `apps/relay/src/facts.rs` reads it, and a test holds the answers equal to
 * the server's (`mcp-relay.test.ts`).
 */
import { CONFIG_FILE_NAMES } from "@ultrapaint/contracts/settings";
import { McpProtocol } from "effect/ai";
import product from "../../../package.json" with { type: "json" };
import {
  MCP_INSTRUCTIONS,
  MCP_PROTOCOLS,
  MCP_SERVER_INFO,
} from "./services/mcp/server-info.ts";
import {
  designSkillAnswers,
  SKILLS_CAPABILITY,
} from "./services/mcp/skill-manifest.ts";
import type { DesignSkillContent } from "./skills/index.ts";
import { STATE_DIR_NAME } from "./storage-resolve.ts";

/** What the project's server says it can do at `initialize`. */
const SERVER_CAPABILITIES = {
  completions: {},
  extensions: SKILLS_CAPABILITY,
  logging: {},
  prompts: { listChanged: true },
  resources: { listChanged: true, subscribe: false },
  tools: { listChanged: true },
};

/** Every revision the server speaks, newest first, as `server/discover` lists them. */
const SUPPORTED_VERSIONS = MCP_PROTOCOLS.map(
  (protocol) => protocol.protocolVersion
);

/**
 * What the stateless revision adds to a result: who answers, and that the result is whole and kept
 * by nobody but the client (ADR 0003).
 */
const stateless = (serverInfo: object) => ({
  _meta: { "io.modelcontextprotocol/serverInfo": serverInfo },
  cacheScope: "private",
  resultType: "complete",
  ttlMs: 0,
});

/** The server's answer to `initialize` in one revision, without its instructions. */
const sessionIn = (protocolVersion: string) => {
  const { description, ...named } = MCP_SERVER_INFO;
  return {
    capabilities: SERVER_CAPABILITIES,
    protocolVersion,
    // 2025-06-18 has no description for a server.
    serverInfo:
      protocolVersion === McpProtocol.v2025_06_18.protocolVersion
        ? named
        : MCP_SERVER_INFO,
  };
};

/** The relay's facts, with the design skill it answers about. */
export const relayFacts = (skill: DesignSkillContent) => {
  /** With no project there is no server to speak for: the command says it is itself. */
  const serverInfo = { name: "ultrapaint", version: product.version };
  return {
    configFiles: CONFIG_FILE_NAMES,
    discover: {
      ...stateless(MCP_SERVER_INFO),
      capabilities: {
        ...SERVER_CAPABILITIES,
        // The stateless revision may subscribe to a resource, which a session does not offer.
        resources: { listChanged: true, subscribe: true },
      },
      supportedVersions: SUPPORTED_VERSIONS,
    },
    instructions: MCP_INSTRUCTIONS,
    // The revisions a server agrees at `initialize`: the stateless one has none.
    sessions: MCP_PROTOCOLS.filter(
      (protocol) => protocol.runtime._tag === "Stateful"
    ).map((protocol) => sessionIn(protocol.protocolVersion)),
    skill: designSkillAnswers(skill),
    stateDir: STATE_DIR_NAME,
    withoutProject: {
      capabilities: { extensions: SKILLS_CAPABILITY, resources: {} },
      serverInfo,
      stateless: stateless(serverInfo),
      supportedVersions: SUPPORTED_VERSIONS,
    },
  };
};
