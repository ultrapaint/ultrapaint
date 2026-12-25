/**
 * The editor draws the pictures agents ask for while it is open (ADR 0008): the frames here draw
 * with the editor's system components (ADR 0015). Every open editor is asked; the one that cannot
 * draw says why, so the server is not left waiting on it.
 */
import type { ScreenshotRequest } from "@ultrapaint/contracts/screenshots";
import { answerPicture, type PictureAnswer } from "../canvas/picture-answer.ts";
import { useComponents } from "./components.ts";
import { api } from "./connection.ts";
import { useDesignSystem } from "./design-system.ts";

const isRead = () =>
  useDesignSystem.getState().loaded &&
  useComponents.getState().status === "ready";

/**
 * The picture, in the design system and the components as read: an editor just opened is asked
 * before it has them, and a picture without them would be in the wrong theme and look, and could
 * be kept as the page's PNG.
 */
const answer = async (request: ScreenshotRequest): Promise<PictureAnswer> => {
  if (!isRead()) {
    await Promise.all([
      useDesignSystem.getState().load(),
      useComponents.getState().load(),
    ]);
  }
  return isRead()
    ? answerPicture(request, useDesignSystem.getState().designSystem)
    : {
        problem:
          "the editor could not read the design system or its components",
      };
};

/**
 * Answers the server's requests until what it returns is called. A request, not data: nothing of
 * it is read again at a connection open, and a snapshot on screen does not stop it.
 */
export const bindScreenshots = () =>
  api().on("screenshot", (request) => {
    answer(request)
      .then((answered) =>
        api().request("screenshots.deliver", {
          requestId: request.requestId,
          ...answered,
        })
      )
      // The request is gone when the server stopped waiting; there is nobody left to tell.
      .catch(() => undefined);
  });
