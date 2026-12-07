/**
 * Each thread's **source page** (UP-171, ADR 0021): the page the work of its turn is about, which
 * a new frame goes beside. It is the page the agent last read or edited in the turn, else the page
 * selected when the prompt was sent; a prompt that opens a turn starts it again, and the pages the
 * agent made in the turn are kept, for the next to go after them. The thread's session opens and
 * steers it, and the editor's tools tell and read it, as the calling thread's.
 */
import type { PromptInput } from "@ultrapaint/contracts/threads";
import { isPageFile } from "@ultrapaint/design-document/tree";
import { Context, Effect, Layer, Ref } from "effect";

/** The source page now, by its repository-relative file, and the pages made this turn. */
export interface SourceNow {
  readonly file: string | undefined;
  readonly placed: readonly string[];
}

const NONE: SourceNow = { file: undefined, placed: [] };

/**
 * The page a prompt's selection is on, read as a thread's scope is (`scopeOf`, which this module
 * cannot import without a cycle through the briefing): its first node's file, else the first file
 * it attached; none beside the pages (`canvas.json`).
 */
const selectedPage = (attachments: PromptInput["attachments"]) => {
  const node = attachments.find((a) => a.kind === "selection");
  const attached = attachments.find((a) => a.kind === "file");
  const file = node ? node.file : attached?.path;
  return file !== undefined && isPageFile(file) ? file : undefined;
};

export class SourcePages extends Context.Service<
  SourcePages,
  {
    /** The thread's source page now. */
    readonly current: (threadId: string) => Effect.Effect<SourceNow>;
    /** Forgets the thread's, once the thread is deleted. */
    readonly forget: (threadId: string) => Effect.Effect<void>;
    /** A prompt opens a turn: the page its selection is on, or none, and nothing made yet. */
    readonly opened: (
      threadId: string,
      attachments: PromptInput["attachments"]
    ) => Effect.Effect<void>;
    /** The agent made a page (a new one, a copy): the source now, and the next goes after it. */
    readonly placed: (threadId: string, file: string) => Effect.Effect<void>;
    /** A prompt steered into the turn with a selection on a page: that page. */
    readonly steered: (
      threadId: string,
      attachments: PromptInput["attachments"]
    ) => Effect.Effect<void>;
    /** The agent read or edited a page. */
    readonly worked: (threadId: string, file: string) => Effect.Effect<void>;
  }
>()("ultrapaint/server/SourcePages") {
  static readonly layer = Layer.effect(
    SourcePages,
    Effect.map(
      Ref.make<ReadonlyMap<string, SourceNow>>(new Map()),
      (byThread) => {
        const update = (threadId: string, f: (now: SourceNow) => SourceNow) =>
          Ref.update(byThread, (all) =>
            new Map(all).set(threadId, f(all.get(threadId) ?? NONE))
          );
        return SourcePages.of({
          current: Effect.fn("SourcePages.current")(function* (threadId) {
            return (yield* Ref.get(byThread)).get(threadId) ?? NONE;
          }),
          forget: Effect.fn("SourcePages.forget")(function* (threadId) {
            yield* Ref.update(byThread, (all) => {
              const left = new Map(all);
              left.delete(threadId);
              return left;
            });
          }),
          opened: Effect.fn("SourcePages.opened")(
            function* (threadId, attachments) {
              yield* update(threadId, () => ({
                file: selectedPage(attachments),
                placed: [],
              }));
            }
          ),
          placed: Effect.fn("SourcePages.placed")(function* (threadId, file) {
            yield* update(threadId, (now) => ({
              file,
              placed: [...now.placed, file],
            }));
          }),
          steered: Effect.fn("SourcePages.steered")(
            function* (threadId, attachments) {
              const file = selectedPage(attachments);
              if (file !== undefined) {
                yield* update(threadId, (now) => ({ ...now, file }));
              }
            }
          ),
          worked: Effect.fn("SourcePages.worked")(function* (threadId, file) {
            yield* update(threadId, (now) => ({ ...now, file }));
          }),
        });
      }
    )
  );
}
