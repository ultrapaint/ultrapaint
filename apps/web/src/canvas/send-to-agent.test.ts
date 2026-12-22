import "../testing/fake-browser.ts";
import type { Comment } from "@ultrapaint/contracts/comments";
import type { Thread } from "@ultrapaint/contracts/threads";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAgents } from "../state/agents.ts";
import { startComment, useComments } from "../state/comments.ts";
import { useEditor } from "../state/editor.ts";
import { useProject } from "../state/project.ts";
import { fakeApi } from "../testing/fake-api.ts";
import { postComment, sendTaggedReply } from "./send-to-agent.tsx";

const toasts = vi.hoisted(() => [] as string[]);
vi.mock("@/components/ui/toast", () => ({
  toast: { success: (message: string) => toasts.push(message) },
}));

vi.mock(
  "../state/connection.ts",
  async () => (await import("../testing/fake-api.ts")).connectionModule
);

const HOME = "home.page.json";

const chat = (id: string, status: Thread["status"] = "idle"): Thread => ({
  agentId: "claude-code",
  createdAt: 0,
  id,
  status,
  title: `Chat ${id}`,
  updatedAt: 0,
});

const posted = (text: string, kind: Comment["kind"] = "comment"): Comment => ({
  author: "Ada",
  createdAt: 1,
  element: null,
  id: "c1",
  kind,
  nodeId: null,
  page: HOME,
  replies: [],
  resolved: false,
  text,
  updatedAt: 1,
  view: null,
  x: 10,
  y: 20,
});

/** The comment with a reply just posted under it, which the server answers with. */
const answered = (comment: Comment, text: string): Comment => ({
  ...comment,
  replies: [{ author: "Ada", createdAt: 2, id: "r1", text }],
});

const requests = (method: string) =>
  fakeApi.calls.filter((c) => c.method === method).map((c) => c.input);

/** Writes a comment on the home page and posts it. */
const post = (text: string, kind: Comment["kind"] = "comment") => {
  fakeApi.respond("comments.create", (input) => ({
    ...posted(input.text, input.kind),
  }));
  startComment(HOME, { x: 10, y: 20 });
  return postComment(text, kind);
};

beforeEach(() => {
  fakeApi.reset();
  toasts.length = 0;
  fakeApi.respond("threads.create", () => chat("t_new"));
  fakeApi.respond("threads.prompt", () => undefined);
  fakeApi.respond("comments.update", (input) => ({
    ...posted("any"),
    agentThread: input.agentThread,
  }));
  fakeApi.respondStream("threads.follow", () => []);
  useProject.setState({
    error: null,
    pages: [
      {
        canvas: "main",
        file: `designs/main/${HOME}`,
        id: HOME,
        name: "Home",
        path: HOME,
      },
    ],
  });
  useEditor.setState({ canvas: "main" });
  useComments.setState({
    canvas: "main",
    comments: [],
    draft: null,
    open: null,
    visible: true,
  });
});

afterEach(() => {
  useAgents.setState({ current: null, threads: [], view: "list" });
  useComments.setState({ canvas: null, comments: [], draft: null, open: null });
  useEditor.setState({ canvas: null });
  useProject.setState({ error: null, pages: [] });
});

describe("a comment that tags @Ultrapaint", () => {
  it("goes to a new chat as it is posted, asking for an answer in its thread", async () => {
    await post("@Ultrapaint make the title bolder");
    expect(requests("threads.create")).toHaveLength(1);
    const [prompt] = requests("threads.prompt") as {
      text: string;
      threadId: string;
    }[];
    expect(prompt?.threadId).toBe("t_new");
    expect(prompt?.text).toContain("Ada: @Ultrapaint make the title bolder");
    expect(prompt?.text).toContain('reply_to_comment (canvas "main", id "c1")');
    expect(toasts).toEqual(["Sent to Chat t_new"]);
    expect(useAgents.getState().current).toBe("t_new");
  });

  it("is remembered with the chat it went to", async () => {
    await post("make it bolder, @ultrapaint");
    expect(requests("comments.update")).toEqual([
      { agentThread: "t_new", canvas: "main", id: "c1" },
    ]);
  });

  it("is kept, and the failure told, when it cannot be sent", async () => {
    fakeApi.respond("threads.create", () => {
      throw new Error("no agent is configured");
    });
    const comment = await post("@Ultrapaint make it bolder");
    expect(comment?.id).toBe("c1");
    expect(requests("comments.create")).toHaveLength(1);
    expect(requests("threads.prompt")).toEqual([]);
    expect(useProject.getState().error).toBe(
      "Posted, but not sent to an agent: no agent is configured"
    );
    expect(toasts).toEqual([]);
  });
});

describe("a comment posted without the tag", () => {
  it("is sent to no agent", async () => {
    await post("Make the title bolder");
    expect(requests("comments.create")).toHaveLength(1);
    expect(requests("threads.create")).toEqual([]);
    expect(requests("threads.prompt")).toEqual([]);
  });

  it("nor is a behaviour note that tags it", async () => {
    await post("@Ultrapaint only admins can delete", "behaviour");
    expect(requests("threads.create")).toEqual([]);
    expect(requests("threads.prompt")).toEqual([]);
  });
});

describe("a reply that tags @Ultrapaint", () => {
  it("goes on in the chat the comment went to, queued while it works", async () => {
    useAgents.setState({ threads: [chat("t_old", "running")] });
    const comment = {
      ...posted("Make the title bolder"),
      agentThread: "t_old",
    };
    await sendTaggedReply(answered(comment, "@Ultrapaint a bit larger"));
    expect(requests("threads.create")).toEqual([]);
    const [prompt] = requests("threads.prompt") as {
      followUp?: string;
      text: string;
      threadId: string;
    }[];
    expect(prompt?.threadId).toBe("t_old");
    // Without `steer`, a prompt to a chat at work waits in its queue (ADR 0019).
    expect(prompt?.followUp).toBeUndefined();
    expect(prompt?.text).toContain(
      "In reply to Ada: Make the title bolder\n\nAda: @Ultrapaint a bit larger"
    );
    expect(requests("comments.update")).toEqual([]);
  });

  it("starts a chat of its own when the comment's chat is gone", async () => {
    const comment = { ...posted("Bolder"), agentThread: "t_gone" };
    await sendTaggedReply(answered(comment, "@Ultrapaint larger"));
    expect(requests("threads.create")).toHaveLength(1);
    expect(requests("comments.update")).toEqual([
      { agentThread: "t_new", canvas: "main", id: "c1" },
    ]);
  });

  it("is not sent without the tag, nor on a behaviour note", async () => {
    await sendTaggedReply(answered(posted("Bolder"), "A bit larger"));
    await sendTaggedReply(
      answered(posted("Only admins", "behaviour"), "@Ultrapaint and editors")
    );
    expect(requests("threads.prompt")).toEqual([]);
  });
});
