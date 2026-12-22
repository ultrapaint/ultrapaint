/**
 * The editor draws the pictures agents ask for while it is open (ADR 0008): the frames here draw
 * with the editor's system components (ADR 0015). Every open editor is asked; the one that cannot
 * draw says why, so the server is not left waiting on it.
 */
import { answerPicture } from "../canvas/picture-answer.ts";
import { api } from "./connection.ts";
import { useDesignSystem } from "./design-system.ts";

/**
 * Answers the server's requests until what it returns is called. A request, not data: nothing of
 * it is read again at a connection open, and a snapshot on screen does not stop it.
 */
export const bindScreenshots = () =>
  api().on("screenshot", (request) => {
    answerPicture(request, useDesignSystem.getState().designSystem)
      .then((answer) =>
        api().request("screenshots.deliver", {
          requestId: request.requestId,
          ...answer,
        })
      )
      // The request is gone when the server stopped waiting; there is nobody left to tell.
      .catch(() => undefined);
  });
