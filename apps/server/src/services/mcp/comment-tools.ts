/**
 * The tools of the comments on the designs, where the user asks for things: reading them,
 * answering one, and marking one done.
 */
import { Effect, Schema } from "effect";
import { Tool, Toolkit } from "effect/ai";
import { CommentsService } from "../comments.ts";
import { makeLookup } from "./lookup.ts";
import { doing, opt, reported, ToolFailure } from "./tool-helpers.ts";

const CommentSummary = Schema.Struct({
  /**
   * The canvas it is on, when the list is of every canvas's (UP-234): what `reply_to_comment` and
   * `resolve_comment` take back, a comment's id being its canvas's.
   */
  canvas: Schema.optional(Schema.String),
  element: Schema.NullOr(Schema.String),
  id: Schema.String,
  /** Null on the canvas itself, beside the pages. */
  page: Schema.NullOr(Schema.String),
  replies: Schema.Number,
  resolved: Schema.Boolean,
  text: Schema.String,
});

const ListComments = Tool.make("list_comments", {
  description:
    "Open comments on the designs, where the user asks for things; includeResolved for all.",
  failure: ToolFailure,
  parameters: Schema.Struct({
    canvas: opt(Schema.String),
    /** Include the ones already dealt with. */
    includeResolved: opt(Schema.Boolean),
  }),
  success: Schema.Struct({ comments: Schema.Array(CommentSummary) }),
}).annotateMerge(doing("read"));

const ReplyToComment = Tool.make("reply_to_comment", {
  description: "Answer a comment in its thread.",
  failure: ToolFailure,
  parameters: Schema.Struct({
    canvas: opt(Schema.String),
    id: Schema.String,
    text: Schema.String,
  }),
  success: Schema.Struct({ replies: Schema.Number }),
}).annotateMerge(doing("edit"));

const ResolveComment = Tool.make("resolve_comment", {
  description:
    "Mark a comment done once the change it asks for is made; list_comments gives the ids.",
  failure: ToolFailure,
  parameters: Schema.Struct({
    canvas: opt(Schema.String),
    id: Schema.String,
  }),
  success: Schema.Struct({ resolved: Schema.Boolean }),
}).annotateMerge(doing("edit", { idempotent: true }));

export const CommentTools = Toolkit.make(
  ListComments,
  ReplyToComment,
  ResolveComment
);

export const CommentToolsLive = CommentTools.toLayer(
  Effect.gen(function* () {
    const { canvasOf, pagesOf, project } = yield* makeLookup;
    const comments = project.service(CommentsService);

    /** A canvas's comments as the list gives them, with the canvas when the list spans several. */
    const summariesOf = Effect.fnUntraced(function* (
      canvas: string,
      includeResolved: boolean | undefined,
      several: boolean
    ) {
      const list = yield* reported(comments((c) => c.list(canvas)));
      return list.comments
        .filter((comment) => includeResolved || !comment.resolved)
        .map((comment) => ({
          ...(several && { canvas }),
          element: comment.element,
          id: comment.id,
          page: comment.page,
          replies: comment.replies.length,
          resolved: comment.resolved,
          text: comment.text,
        }));
    });

    return CommentTools.of({
      /**
       * A canvas's comments, the one named or the only one; with several and none named, every
       * canvas's, each saying its own (UP-234): an agent sees every request the user left in one
       * call, and has the canvas to answer one by.
       */
      list_comments: Effect.fn("EditorTools.list_comments")(function* ({
        includeResolved,
        canvas,
      }) {
        if (canvas === undefined) {
          const { canvases } = yield* reported(pagesOf);
          if (canvases.length > 1) {
            const each = yield* Effect.forEach(canvases, (c) =>
              summariesOf(c.id, includeResolved, true)
            );
            return { comments: each.flat() };
          }
        }
        const id = yield* canvasOf(canvas);
        return { comments: yield* summariesOf(id, includeResolved, false) };
      }),

      reply_to_comment: Effect.fn("EditorTools.reply_to_comment")(function* ({
        id,
        canvas,
        text,
      }) {
        const inCanvas = yield* canvasOf(canvas);
        const comment = yield* reported(
          comments((c) => c.reply({ canvas: inCanvas, id, text }))
        );
        return { replies: comment.replies.length };
      }),

      resolve_comment: Effect.fn("EditorTools.resolve_comment")(function* ({
        id,
        canvas,
      }) {
        const inCanvas = yield* canvasOf(canvas);
        const comment = yield* reported(
          comments((c) => c.update({ canvas: inCanvas, id, resolved: true }))
        );
        return { resolved: comment.resolved };
      }),
    });
  })
);
