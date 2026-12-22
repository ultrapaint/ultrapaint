/**
 * `ultrapaint inspect <png> <x,y | node id>` (ADR 0009): what is at a point of a page's PNG, or
 * where a layer is in it, read from the layer map the PNG carries. It reads the file and nothing
 * else: no server runs, no project is looked for, so an agent with only a shell can ask.
 */
import { Console, Effect, FileSystem, Schema } from "effect";
import { Argument, Command } from "effect/cli";
import {
  LAYERS_CHUNK,
  layerMapIn,
  outside,
  pointOf,
  saidAt,
  saidOf,
} from "./layer-map.ts";
import { readPngText } from "./png-text.ts";

/** The PNG says nothing of what was asked. */
class NotInspected extends Schema.TaggedError<NotInspected>()("NotInspected", {
  message: Schema.String,
}) {}

/** What the PNG's layer map says of a point of it, or of a layer by its id. */
export const inspectPng = Effect.fnUntraced(function* (
  file: string,
  asked: string
) {
  const fs = yield* FileSystem.FileSystem;
  const bytes = yield* Effect.mapError(
    fs.readFile(file),
    () => new NotInspected({ message: `Cannot read ${file}.` })
  );
  const text = readPngText(bytes, LAYERS_CHUNK);
  if (text === null) {
    return yield* new NotInspected({
      message: `${file} does not say where its layers are. The PNGs Ultrapaint keeps beside the pages do (orders.page.png, with Settings › Sources › Save a PNG of every design on); one drawn by an earlier version does once the page is drawn again.`,
    });
  }
  const map = layerMapIn(text);
  if (map === null) {
    return yield* new NotInspected({
      message: `Cannot read where the layers of ${file} are: another version of Ultrapaint may have written it.`,
    });
  }
  const size = `${map.width}×${map.height} px`;
  const point = pointOf(asked);
  if (point === null) {
    const layer = saidOf(map, asked);
    return layer === null
      ? yield* new NotInspected({
          message: `No layer ${asked} is drawn in ${file}, a picture of ${map.of}. Ask by a layer's id, or by a point as x,y.`,
        })
      : `In ${map.of} (${size}):\n${layer}`;
  }
  const beyond = outside(map, point);
  return beyond === null
    ? `At ${point.x},${point.y} of ${map.of} (${size}), deepest first:\n${saidAt(map, point)}`
    : yield* new NotInspected({ message: `${beyond}.` });
});

export const inspectCommand = Command.make(
  "inspect",
  // In the order they are typed, which is the order of the keys.
  {
    file: Argument.String("png").pipe(
      Argument.withDescription("A page's PNG: orders.page.png")
    ),
    place: Argument.String("x,y | id").pipe(
      Argument.withDescription(
        "A point of the picture in its own pixels (120,40), or a layer's id"
      )
    ),
  },
  Effect.fn(
    function* ({ file, place }) {
      yield* Console.log(yield* inspectPng(file, place));
    },
    Effect.catchTag("NotInspected", ({ message }) =>
      Effect.andThen(
        Console.error(`[ultrapaint] ${message}`),
        Effect.sync(() => {
          process.exitCode = 2;
        })
      )
    )
  )
).pipe(
  Command.withDescription(
    "Say which layers are at a point of a page's PNG, or where a layer is in it, from the file alone (ADR 0009)"
  )
);
