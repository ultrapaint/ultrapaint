/**
 * What the editor's MCP server says of itself when an agent connects: who it is, the revisions it
 * speaks and its instructions. Apart from the server's route, which brings every tool and what it
 * needs: `ultrapaint mcp` says the same before a server has started (ADR 0003), and loads none.
 */
import { skillUri } from "@ultrapaint/contracts/skills";
import { EDITOR_MCP_SERVER } from "@ultrapaint/contracts/threads";
import { McpProtocol } from "effect/ai";
import { CORE_FILE } from "../../skills/index.ts";
import { canvasesIn, NODES, PAGES } from "../threads/agent-docs.ts";
import {
  ASK_PAGES,
  DRAW_STATE,
  handoffCall,
  ONLY_THROUGH_TOOLS,
  SET_STYLE,
  SKILL_TOOL_TERMS,
  TOOLS,
} from "../threads/agent-ways.ts";

/**
 * What an agent is told when it connects (ADR 0017): what the designs are, how to change them, and
 * how the code follows them. Every agent reads it, in the editor or outside it, so it says what
 * holds whatever the agent is doing; a thread's briefing says what its purpose asks (ADR 0017),
 * and a task the rest.
 */
export const MCP_INSTRUCTIONS = `ultrapaint keeps this repository's designs: pages, components and the design system. The design
is what the UI looks like and which states it has; the code is what it does, and follows the design.
${canvasesIn("the designs directory")}
${PAGES}
${NODES}
Change designs only through these tools: ${ONLY_THROUGH_TOOLS}
${TOOLS.read_page} (its outline, enough to change words by a node's id; with node, a node's every field), then
${TOOLS.apply_operations}; ${TOOLS.set_frame} sizes and moves frames; ${TOOLS.get_document_format} has the
format by parts, ${TOOLS.get_component} an instance to start from. ${ASK_PAGES} For a state, ${DRAW_STATE}
(Orders, empty). Call ${TOOLS.focus} before changing nodes, so the user sees where you work, and ${TOOLS.get_screenshot} to look at the result. An app component's tree is read and
changed the same way, route component:<Name>: every instance draws it, so change it only when the user
asked for every instance, else that instance's layers; makeComponent makes one of a page's nodes. Its
properties, members and slots change with ${handoffCall("change")}, which renames them in every instance
too, and so does a system component's look, one part's style at a place at a time (${SET_STYLE};
${TOOLS.get_component} has its parts and its look).
Token values are the design system's, never a stylesheet's. Before designing,
read the design skill, the resource ${skillUri(CORE_FILE)}: it names the references it needs.
The design skill in these tools:
${SKILL_TOOL_TERMS.join("\n")}
To implement a design, ${handoffCall("list")} says what there is to implement, the drafts after
what is ready or changed, and "read" with its target gives the task, which says the rest. What the code must do that a design
cannot show (a permission, a validation, a call) is written down with "note", on a page's node or a
component (target component:Button, node a part).`;

/**
 * Who the server says it is when an agent connects; `ultrapaint mcp` says the same when it answers
 * `initialize` itself, before the project's server has started (ADR 0003).
 */
export const MCP_SERVER_INFO = {
  description:
    "The Ultrapaint editor: the project's pages, routes and components.",
  name: EDITOR_MCP_SERVER,
  version: "0.1.0",
} as const;

/**
 * The revisions the server speaks, the stateless one first. Codex speaks it only behind a flag
 * that is off by default and otherwise asks for 2025-06-18, so the two before it stay until that
 * changes.
 */
export const MCP_PROTOCOLS = [
  McpProtocol.v2026_07_28,
  McpProtocol.v2025_11_25,
  McpProtocol.v2025_06_18,
] as const;
