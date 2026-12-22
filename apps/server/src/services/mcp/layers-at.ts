/**
 * `get_screenshot`'s `at` (ADR 0008): the layers at a point of the picture the agent was last given
 * of a screen, as its layer map has them. Nothing is drawn, unless it was given none yet: the
 * picture is then drawn now, and the answer says so. A design changed since the picture is answered
 * from the picture, and said to have changed: a new position is never read against an old picture.
 */
import { Effect, Option } from "effect";
import { outside, pointOf, saidAt } from "../../layer-map.ts";
import { type GivenPicture, GivenPictures } from "../given-pictures.ts";
import type { LayeredPicture } from "../screenshots.ts";
import { CallingSession, CallingThread } from "./access.ts";
import { type Drawing, makeDrawings, mapOfDrawing } from "./drawings.ts";
import { makeLookup, type Where } from "./lookup.ts";
import { missing, reported } from "./tool-helpers.ts";

/** Which picture it is and its size: `picture 3, 1440×900 px`. */
const numbered = ({ map, number }: GivenPicture) =>
  map === null
    ? `picture ${number}`
    : `picture ${number}, ${map.width}×${map.height} px`;

const CHANGED =
  "The design has changed since this picture: this is how it was then. Take a new one to see it as it is.";
const NOT_GIVEN =
  "No picture of it given to you by this tool is kept, so it was drawn now: this is the design as it is.";

export const makeLayersAt = Effect.gen(function* () {
  const { project } = yield* makeLookup;
  const { drawingOf, pictureOf } = yield* makeDrawings;

  const given = <A>(
    f: (pictures: GivenPictures["Service"]) => Effect.Effect<A>
  ) => reported(project.use(Effect.flatMap(GivenPictures, f)));

  /** The agent asking: its thread, or its session outside the editor. */
  const asking = Effect.gen(function* () {
    const thread = yield* CallingThread;
    const session = yield* CallingSession;
    return thread ?? session;
  });

  /** Keeps a picture as the agent's last of what it shows. */
  const keep = Effect.fnUntraced(function* (
    { doc, nodeId }: Where,
    drawing: Drawing,
    { layers }: LayeredPicture,
    asked: GivenPicture["asked"]
  ) {
    const agent = yield* asking;
    const { theme, width } = drawing.request;
    return yield* given((pictures) =>
      pictures.keep({
        agent,
        asked,
        doc,
        drawnFrom: drawing.drawnFrom,
        map: mapOfDrawing(drawing, layers),
        node: nodeId,
        theme,
        width,
      })
    );
  });

  /** A picture of `at` as the design is now, kept as the agent's last of it. */
  const drawn = Effect.fnUntraced(function* (
    at: Where,
    width: number | undefined,
    theme: string | undefined
  ) {
    const drawing = yield* drawingOf(at, width, theme);
    const picture = yield* pictureOf(drawing);
    const kept = yield* keep(at, drawing, picture, { theme, width });
    return { kept, picture, what: `${drawing.what} (${numbered(kept)})` };
  });

  /**
   * Whether the picture asked for again would be of another design, or cannot be drawn: asked as it
   * was, so that a page's frame given another width or theme is a change too.
   */
  const changedSince = (at: Where, { asked, drawnFrom }: GivenPicture) =>
    drawingOf(at, asked.width, asked.theme).pipe(
      Effect.option,
      Effect.map(
        (now) => Option.isNone(now) || now.value.drawnFrom !== drawnFrom
      )
    );

  /** The layers at the point `text` says of the agent's last picture of `at`. */
  const layersAt = Effect.fnUntraced(function* (
    text: string,
    at: Where,
    width: number | undefined,
    theme: string | undefined
  ) {
    const point = pointOf(text);
    if (point === null) {
      return yield* missing(
        `at is a point of the picture in its own pixels, "x,y" as in "120,40", not ${JSON.stringify(text)}`
      );
    }
    const agent = yield* asking;
    const outsider = (yield* CallingThread) === undefined;
    const last = yield* given((pictures) =>
      pictures.last({ agent, doc: at.doc, node: at.nodeId, theme, width })
    );
    const picture = last ?? (yield* drawn(at, width, theme)).kept;
    const { map } = picture;
    if (map === null) {
      return yield* missing(
        "the editor that drew the picture does not say where its layers are: ask the person to reload the editor, then take the picture again"
      );
    }
    const beyond = outside(map, point);
    if (beyond !== null) {
      return yield* missing(`${beyond} (${map.of}, ${numbered(picture)})`);
    }
    const notes = [
      ...(last === null ? [NOT_GIVEN] : []),
      ...(last !== null && (yield* changedSince(at, last)) ? [CHANGED] : []),
      // Agents outside the editor may share a session or have none, and a chat's subagents its
      // thread: the picture may be one another was given.
      ...(last !== null && (outsider || last.oneOfSeveral)
        ? [
            `Picture ${last.number} is the last one given of it: if yours has another number, take it again first.`,
          ]
        : []),
    ];
    return [
      `At ${point.x},${point.y} of ${map.of} (${numbered(picture)}), deepest first:`,
      saidAt(map, point),
      ...notes,
    ].join("\n");
  });

  return { drawn, layersAt };
});
