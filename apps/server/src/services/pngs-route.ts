import { Effect, Layer, Queue, Schema, Stream } from "effect";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";
import { EditorsConnected } from "../editors-connected.ts";
import { originRefused } from "../origins.ts";
import { ServerUse } from "../server-use.ts";
import { TokenGate } from "./mcp/route.ts";
import { makePngsRun, PngsAsked, PngsLine } from "./pngs-run.ts";

/** Where `ultrapaint pngs` asks the project's server (ADR 0009). */
export const PNGS_PATH = "/api/pngs";
export const PNGS_TYPE = "application/x-ndjson";

const encodeLine = Schema.encodeSync(Schema.fromJsonString(PngsLine));

/** An empty line, for a connection that says nothing while a page takes long to draw. */
const STILL_THERE = "\n";

/**
 * What `ultrapaint pngs` asks, for whoever has the project's token, as an agent outside the editor
 * does; a page in a browser is turned away whatever it has. The answer is one line of JSON after
 * another, as the drawing goes. The run lasts as long as its connection: a command that is
 * stopped stops it, with each file whole.
 */
export const PngsRoute = HttpRouter.use(
  Effect.fnUntraced(function* (router) {
    const run = yield* makePngsRun;
    const editors = yield* EditorsConnected;
    const use = yield* ServerUse;

    const lines = (asked: PngsAsked) =>
      Stream.callback<string>(
        Effect.fnUntraced(function* (queue) {
          const say = (line: PngsLine) =>
            Effect.asVoid(Queue.offer(queue, `${encodeLine(line)}\n`));
          // Like an editor: a server another command started is not stopped with that command.
          yield* editors.hold;
          yield* use.hold;
          yield* Queue.offer(queue, STILL_THERE).pipe(
            Effect.delay("20 seconds"),
            Effect.forever,
            Effect.forkScoped
          );
          yield* run(asked, (progress) => say({ progress })).pipe(
            Effect.flatMap((answer) => say({ answer })),
            Effect.catchTag("PngsRefused", ({ message }) =>
              say({ refused: message })
            ),
            Effect.catchDefect((defect) =>
              Effect.andThen(
                Effect.logError("ultrapaint pngs failed", defect),
                say({
                  refused:
                    "The editor failed while bringing the PNGs up to date; its log says why.",
                })
              )
            )
          );
          yield* Queue.end(queue);
        })
      );

    yield* router.add(
      "POST",
      PNGS_PATH,
      Effect.gen(function* () {
        const request = yield* HttpServerRequest.HttpServerRequest;
        if (request.headers.origin !== undefined) {
          return originRefused();
        }
        const asked = yield* Effect.option(
          HttpServerRequest.schemaBodyJson(PngsAsked)
        );
        return asked._tag === "None"
          ? HttpServerResponse.text("not understood", { status: 400 })
          : HttpServerResponse.stream(Stream.encodeText(lines(asked.value)), {
              contentType: PNGS_TYPE,
            });
      })
    );
  })
).pipe(Layer.provide(TokenGate.layer));
