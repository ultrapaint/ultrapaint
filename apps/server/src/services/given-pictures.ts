/**
 * The pictures `get_screenshot` gave, as `at` reads them (ADR 0008): an agent asks what is at a
 * point of the picture it has in front of it, so the point is read against that picture's layer
 * map, not against the design as it became since. Each agent has its own: a chat by its thread, an
 * agent outside the editor by its MCP session. Several agents can still be one here (those outside
 * with no session, those behind one relay, the subagents of a chat), so each picture has a number,
 * to know it by.
 *
 * The last picture of each screen, in memory: gone with the project's services, when a picture is
 * taken again. A picture of a task, a review or a check is not one an agent asked for, and is not
 * kept.
 */
import { Context, Effect, Layer, Ref } from "effect";
import type { LayerMap } from "../layer-map.ts";

/** Who asked, and of what: the latest picture for each is kept. */
export interface PictureOf {
  /** The thread or the session; undefined for the agents outside that have neither. */
  readonly agent: string | undefined;
  readonly doc: string;
  /** The node it is cropped to, the whole of the document's screen without one. */
  readonly node: string | undefined;
  readonly theme: string | undefined;
  readonly width: number;
}

interface NewPicture extends PictureOf {
  /** The width and the theme it was asked with, undefined for the page's own: as it would be again. */
  readonly asked: {
    readonly theme: string | undefined;
    readonly width: number | undefined;
  };
  /** What it was drawn from, as a hash: another one means the design changed since. */
  readonly drawnFrom: string;
  /** Null when the editor that drew it did not say where its layers are. */
  readonly map: LayerMap | null;
}

export interface GivenPicture extends NewPicture {
  /** Counted from 1 in the project: the caption beside the picture says it. */
  readonly number: number;
  /** Whether a different picture of the same page or node was given before it, at any width. */
  readonly oneOfSeveral: boolean;
}

/** Which picture is asked for: a width or a theme left out is any, the latest. */
type Wanted = Pick<PictureOf, "agent" | "doc" | "node"> &
  Partial<Pick<PictureOf, "theme" | "width">>;

/** The most kept, the oldest let go: a long session of many screens must not grow without end. */
const MOST = 60;

const keyOf = ({ agent, doc, node, theme, width }: PictureOf) =>
  JSON.stringify([agent ?? null, doc, node ?? null, theme ?? null, width]);

export class GivenPictures extends Context.Service<
  GivenPictures,
  {
    /** Keeps a picture just given, in place of the last of that screen the agent was given. */
    readonly keep: (picture: NewPicture) => Effect.Effect<GivenPicture>;
    /** The latest picture the agent was given of what it asks about; null when none is kept. */
    readonly last: (wanted: Wanted) => Effect.Effect<GivenPicture | null>;
  }
>()("ultrapaint/server/GivenPictures") {
  static readonly layer = Layer.effect(
    GivenPictures,
    Effect.map(
      Ref.make({ count: 0, given: new Map<string, GivenPicture>() }),
      (kept) =>
        GivenPictures.of({
          keep: Effect.fn("GivenPictures.keep")((picture: NewPicture) =>
            Ref.modify(kept, ({ count, given }) => {
              const key = keyOf(picture);
              const now: GivenPicture = {
                ...picture,
                number: count + 1,
                oneOfSeveral: [...given.values()].some(
                  (before) =>
                    before.agent === picture.agent &&
                    before.doc === picture.doc &&
                    before.node === picture.node &&
                    (before.oneOfSeveral ||
                      before.drawnFrom !== picture.drawnFrom)
                ),
              };
              // The latest last: the order is what `last` and the letting go read.
              const rest = [...given].filter(([other]) => other !== key);
              const next = new Map([
                ...rest.slice(Math.max(0, rest.length + 1 - MOST)),
                [key, now] as const,
              ]);
              return [now, { count: count + 1, given: next }];
            })
          ),
          last: Effect.fn("GivenPictures.last")(
            ({ agent, doc, node, theme, width }: Wanted) =>
              Effect.map(
                Ref.get(kept),
                ({ given }) =>
                  [...given.values()].findLast(
                    (picture) =>
                      picture.agent === agent &&
                      picture.doc === doc &&
                      picture.node === node &&
                      (theme === undefined || picture.theme === theme) &&
                      (width === undefined || picture.width === width)
                  ) ?? null
              )
          ),
        })
    )
  );
}
