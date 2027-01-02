import { createHash } from "node:crypto";
import type {
  PromptAttachment,
  SentPicture,
} from "@ultrapaint/contracts/threads";
import { Context, Effect, FileSystem, Layer, Path } from "effect";
import { makeWriteAtomic } from "../../atomic-write.ts";
import { safeFileId } from "../../ids.ts";
import { SENT_PICTURES_DIR, Storage } from "../storage.ts";

/** The pictures a prompt may carry, by their type, and the extension each is kept under. */
const EXTENSIONS: Readonly<Record<string, string>> = {
  "image/gif": "gif",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};
const TYPES = new Map(
  Object.entries(EXTENSIONS).map(([type, extension]) => [extension, type])
);

const DATA_URL_RE = /^data:([^;]+);base64,(.+)$/s;
/** A name `keep` gave: what the picture holds, and its extension. Nothing else is read. */
const FILE_RE = /^[\da-f]{32}\.(gif|jpg|png|webp)$/;

/**
 * The pictures sent with a chat's prompts, one file each in the state directory under the chat,
 * so that its transcript shows them (ADR 0019). A picture is named by what it holds: one sent
 * twice is kept once, and its address never answers with another. They go with their chat.
 */
export class SentPictures extends Context.Service<
  SentPictures,
  {
    /** A picture of a chat with its type; null when there is none of that name. */
    readonly file: (
      threadId: string,
      name: string
    ) => Effect.Effect<{
      readonly bytes: Uint8Array;
      readonly type: string;
    } | null>;
    /** Lets go of a deleted chat's pictures. */
    readonly forget: (threadId: string) => Effect.Effect<void>;
    /**
     * Keeps the pictures among a prompt's attachments. One that could not be kept is left out,
     * and the transcript names it instead: a full disk never holds a prompt back.
     */
    readonly keep: (
      threadId: string,
      attachments: readonly PromptAttachment[]
    ) => Effect.Effect<readonly SentPicture[]>;
  }
>()("ultrapaint/server/SentPictures") {
  static readonly layer = Layer.effect(
    SentPictures,
    Effect.gen(function* () {
      const storage = yield* Storage;
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const writeAtomic = makeWriteAtomic(fs, path);

      const dirOf = Effect.fnUntraced(function* (threadId: string) {
        const id = yield* safeFileId("thread", threadId);
        return path.join(yield* storage.stateDir, SENT_PICTURES_DIR, id);
      });

      const keepOne = Effect.fnUntraced(function* (
        threadId: string,
        dataUrl: string
      ) {
        const sent: RegExpExecArray | null = DATA_URL_RE.exec(dataUrl);
        const extension = EXTENSIONS[sent?.[1] ?? ""];
        const data = sent?.[2];
        if (!(extension && data)) {
          return null;
        }
        const bytes = new Uint8Array(Buffer.from(data, "base64"));
        const hash = createHash("sha256").update(bytes).digest("hex");
        const name = `${hash.slice(0, 32)}.${extension}`;
        const file = path.join(yield* dirOf(threadId), name);
        if (!(yield* fs.exists(file))) {
          yield* writeAtomic(file, bytes);
        }
        return name;
      });

      const keep = Effect.fn("SentPictures.keep")(function* (
        threadId: string,
        attachments: readonly PromptAttachment[]
      ) {
        const kept: SentPicture[] = [];
        for (const [attachment, sent] of attachments.entries()) {
          if (sent.kind !== "image") {
            continue;
          }
          const file = yield* keepOne(threadId, sent.dataUrl).pipe(
            Effect.tapError((error) =>
              Effect.logWarning("a sent picture was not kept", error)
            ),
            // The transcript names it instead.
            Effect.orElseSucceed(() => null)
          );
          if (file !== null) {
            kept.push({ attachment, file });
          }
        }
        return kept;
      });

      const file = Effect.fn("SentPictures.file")(function* (
        threadId: string,
        name: string
      ) {
        const kept: RegExpExecArray | null = FILE_RE.exec(name);
        const type = TYPES.get(kept?.[1] ?? "");
        if (type === undefined) {
          return null;
        }
        return yield* dirOf(threadId).pipe(
          Effect.flatMap((dir) => fs.readFile(path.join(dir, name))),
          Effect.map((bytes) => ({ bytes, type })),
          // No such chat, or no such picture of it: none to show.
          Effect.orElseSucceed(() => null)
        );
      });

      const forget = Effect.fn("SentPictures.forget")(function* (
        threadId: string
      ) {
        // Pictures left behind only take room: the chat is deleted all the same.
        yield* dirOf(threadId).pipe(
          Effect.flatMap((dir) =>
            fs.remove(dir, { force: true, recursive: true })
          ),
          Effect.ignore({ log: true })
        );
      });

      return SentPictures.of({ file, forget, keep });
    })
  );
}
