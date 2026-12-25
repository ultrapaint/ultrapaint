/**
 * The pictures a page's Implement task carries (ADR 0017): the page and each of its states, at
 * each of its views, drawn as `get_screenshot` draws them, and what the task's text says of them.
 * The task stands without a picture that could not be drawn: the text says which, and why. Nor
 * does it wait long for them: a first picture may bring a whole browser down first (ADR 0008).
 */
import type { Page } from "@ultrapaint/contracts/pages";
import { Clock, Duration, Effect, Fiber } from "effect";
import { DesignSystemService } from "../design-system.ts";
import { DocumentService } from "../documents.ts";
import { layoutOf, type View, viewsOf } from "../drawn-views.ts";
import { ScreenshotFailure, Screenshots, whatItShows } from "../screenshots.ts";
import type { AgentWays } from "./agent-ways.ts";

/** The most pictures a task carries: the agent asks for the rest as it comes to them. */
const MOST = 10;
/** How long a task waits for its pictures, all of them: under a minute, an MCP client's patience. */
const WAIT = Duration.seconds(45);

/** A task's pictures, and the section of its text that says what each one shows. */
interface DesignPictures {
  readonly pictures: readonly Uint8Array[];
  readonly section: string;
}

/**
 * A picture as the text names it: the page, its state, the width, and the theme where the page
 * names one or is pictured in several.
 */
const shownAs = (page: Page, view: View, inSeveral: boolean) =>
  `${page.file}${page.state === undefined ? "" : `, the ${page.state} state,`} at ${view.width}px wide${view.theme === undefined && !inSeveral ? "" : `, in ${view.drawnIn}`}`;

const sectionOf = (
  drawn: readonly string[],
  missed: readonly string[],
  { tools }: AgentWays
) => {
  const said = [
    ...(drawn.length > 0
      ? [
          "The design's pictures follow this text, in this order:",
          ...drawn.map((line, i) => `${i + 1}. ${line}`),
        ]
      : []),
    ...(missed.length > 0
      ? [
          `Not pictured${tools ? `; ask ${tools.get_screenshot} for one before you write it, then for the next if it came, and go on without the rest if not` : ""}:`,
          ...missed.map((line) => `- ${line}`),
        ]
      : []),
  ];
  return said.length > 0 ? `\n${said.join("\n")}\n` : "";
};

/** Draws the pages, in order, each at every view of its frame. */
export const makeDesignPictures = Effect.map(Screenshots, (screenshots) =>
  Effect.fnUntraced(function* (pages: readonly Page[], ways: AgentWays) {
    const documents = yield* DocumentService;
    const { designSystem } = yield* (yield* DesignSystemService).get;
    const pictures: Uint8Array[] = [];
    const drawn: string[] = [];
    const missed: string[] = [];
    /** What stops every picture left, not one alone. */
    let stopped: ScreenshotFailure | undefined;
    const until = (yield* Clock.currentTimeMillis) + Duration.toMillis(WAIT);
    /** The picture, unless the wait ends first. */
    const inTime = Effect.fnUntraced(function* (
      request: Parameters<typeof screenshots.capture>[0]
    ) {
      // Detached: starting the browser can't be interrupted, and one still being downloaded is
      // there for the next picture asked. Each picture has its own limit past that.
      const drawing = yield* Effect.forkDetach(screenshots.capture(request));
      const left = until - (yield* Clock.currentTimeMillis);
      return yield* Fiber.join(drawing).pipe(
        Effect.timeoutOrElse({
          duration: Duration.millis(Math.max(left, 0)),
          orElse: () =>
            Effect.fail(
              new ScreenshotFailure({
                message: `it was not drawn in the ${Duration.toSeconds(WAIT)} seconds the task waits for its pictures`,
              })
            ),
        })
      );
    });
    for (const page of pages) {
      const layout = yield* layoutOf(page.canvas);
      const { problem, root } = yield* documents.get(page.id).pipe(
        Effect.map((state) => ({
          problem: `it is not a valid page: ${state.problem ?? "it is empty"}`,
          root: state.problem === undefined ? state.root : null,
        })),
        // A page that can't be read has no picture, and the text says why.
        Effect.catch(({ message }) =>
          Effect.succeed({ problem: message, root: null })
        )
      );
      if (!root) {
        missed.push(`${page.file}: ${problem}`);
        continue;
      }
      const views = viewsOf(layout, page.path, designSystem);
      const inSeveral = new Set(views.map((v) => v.drawnIn)).size > 1;
      for (const view of views) {
        const name = shownAs(page, view, inSeveral);
        if (stopped !== undefined) {
          missed.push(`${name}: ${stopped.message}`);
          continue;
        }
        if (pictures.length === MOST) {
          missed.push(`${name}: a task carries ${MOST} pictures at most`);
          continue;
        }
        const { height, theme, width } = view;
        yield* inTime({
          canvas: page.canvas,
          height,
          mode: "page",
          root,
          width,
          ...(theme !== undefined && { theme }),
        }).pipe(
          Effect.match({
            onFailure: (failure) => {
              if (failure.drawsOthers !== true) {
                stopped = failure;
              }
              missed.push(`${name}: ${failure.message}`);
            },
            onSuccess: (picture) => {
              pictures.push(picture.png);
              drawn.push(whatItShows(name, picture));
            },
          })
        );
      }
    }
    return {
      pictures,
      section: sectionOf(drawn, missed, ways),
    } satisfies DesignPictures;
  })
);
