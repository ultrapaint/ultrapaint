import type { Comment } from "@ultrapaint/contracts/comments";
import type { Page } from "@ultrapaint/contracts/pages";
import { describe, expect, it } from "vitest";
import { commentPrompt, commentThreadTitle } from "./comment-prompt.ts";

const page: Page = {
  canvas: "",
  file: "designs/onboarding/pick.page.json",
  id: "onboarding/pick.page.json",
  name: "Pick",
  path: "onboarding/pick.page.json",
  route: "/onboarding/pick",
};

const comment: Comment = {
  author: "Ada",
  createdAt: 1,
  element: "Welcome",
  id: "comment_1",
  kind: "comment",
  nodeId: "t_title",
  page: "onboarding/pick.page.json",
  replies: [
    { author: "Grace", createdAt: 2, id: "reply_1", text: "And larger" },
  ],
  resolved: false,
  text: "Make this bolder",
  updatedAt: 2,
  view: null,
  x: 40,
  y: 12,
};

describe("commentPrompt", () => {
  it("sends the whole thread with where it was left", () => {
    expect(commentPrompt(comment, page)).toBe(
      [
        "Address this comment and its replies, left on the design canvas.",
        "",
        "Page: Pick, /onboarding/pick (designs/onboarding/pick.page.json)",
        'Node: "Welcome" (id t_title)',
        "Pinned at 40, 12 px from the top-left corner of the page",
        "",
        "Ada: Make this bolder",
        "Grace: And larger",
      ].join("\n")
    );
  });

  it("asked by a tag, asks for an answer in the comment's thread", () => {
    const prompt = commentPrompt(comment, page, undefined, "main");
    expect(prompt).toContain("Grace: And larger");
    expect(
      prompt.endsWith(
        '\n\nOnce it is done, answer in the comment\'s thread with reply_to_comment (canvas "main", id "comment_1"), saying what you changed.'
      )
    ).toBe(true);
    expect(commentPrompt(comment, page)).not.toContain("reply_to_comment");
  });

  it("sends a reply alone with what it answers", () => {
    const [reply] = comment.replies;
    const prompt = commentPrompt(comment, page, reply);
    expect(prompt).toContain(
      "In reply to Ada: Make this bolder\n\nGrace: And larger"
    );
    expect(prompt.startsWith("Address this comment left")).toBe(true);
  });

  it("names a page that is gone and a node with no id", () => {
    const prompt = commentPrompt(
      { ...comment, nodeId: null, replies: [] },
      undefined
    );
    expect(prompt).toContain(
      "Page: onboarding/pick.page.json (no longer in the designs)"
    );
    expect(prompt).toContain('Node: "Welcome"\n');
  });

  it("says a comment left in a view is measured from the view's corner", () => {
    expect(commentPrompt({ ...comment, view: "mobile" }, page)).toContain(
      "Pinned at 40, 12 px from the top-left corner of the page's view mobile"
    );
  });

  it("says a comment on the canvas is on no page, from a node's frame or the canvas", () => {
    const onNode = commentPrompt({ ...comment, page: null }, undefined);
    expect(onNode).toContain(
      'On the canvas, beside the pages\nNode: "Welcome" (id t_title)\nPinned at 40, 12 px from the top-left corner of the node\'s frame'
    );
    expect(onNode).not.toContain("Page:");
    const anywhere = commentPrompt(
      { ...comment, element: null, nodeId: null, page: null },
      undefined
    );
    expect(anywhere).toContain(
      "On the canvas, beside the pages\nPinned at 40, 12 px from the top-left corner of the canvas"
    );
  });
});

describe("commentThreadTitle", () => {
  it("keeps the first line, shortened", () => {
    expect(commentThreadTitle("Short\nmore")).toBe("Comment: Short");
    expect(commentThreadTitle("x".repeat(60))).toBe(
      `Comment: ${"x".repeat(39)}…`
    );
  });
});
