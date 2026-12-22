/**
 * The hidden window a project's server has its pictures drawn in while no editor is open (ADR
 * 0008): the editor's picture page and nothing else. The page draws the design's own content, so
 * the window has no bridge and no Node, keeps nothing on disk, and refuses whatever would leave
 * the page or put something on the person's screen.
 */
import { Effect } from "effect";
import { BrowserWindow, type Session, session } from "electron";

/**
 * The session every such window shares: in memory, apart from the views' own, granting nothing and
 * downloading nothing. Made for the first window, as the app is ready by then.
 */
let pictures: Session | undefined;
const pictureSession = () => {
  if (!pictures) {
    // Electron keeps on disk only a `persist:` one.
    pictures = session.fromPartition("pictures");
    pictures.setPermissionCheckHandler(() => false);
    pictures.setPermissionRequestHandler((_contents, _permission, answer) =>
      answer(false)
    );
    pictures.on("will-download", (event) => event.preventDefault());
  }
  return pictures;
};

const make = (url: string) => {
  const window = new BrowserWindow({
    focusable: false,
    height: 900,
    show: false,
    skipTaskbar: true,
    webPreferences: {
      // The page is never on screen, which would slow its timers.
      backgroundThrottling: false,
      contextIsolation: true,
      disableDialogs: true,
      nodeIntegration: false,
      sandbox: true,
      session: pictureSession(),
    },
    width: 1440,
  });
  const contents = window.webContents;
  contents.setAudioMuted(true);
  contents.setWindowOpenHandler(() => ({ action: "deny" }));
  // Vite loads the page again under `--dev`; it goes nowhere else.
  const stay = (event: { preventDefault: () => void }, to: string) => {
    if (to !== url) {
      event.preventDefault();
    }
  };
  contents.on("will-navigate", stay);
  contents.on("will-redirect", stay);
  return window;
};

/** Opens the window on the picture page at `url`, until the scope closes. */
export const openPictureWindow = Effect.fnUntraced(function* (url: string) {
  const window = yield* Effect.acquireRelease(
    Effect.sync(() => make(url)),
    // Not `close`, which the page could hold up.
    (opened) =>
      Effect.sync(() => {
        if (!opened.isDestroyed()) {
          opened.destroy();
        }
      })
  );
  yield* Effect.tryPromise({
    catch: (error) => (error instanceof Error ? error.message : String(error)),
    try: () => window.loadURL(url),
  }).pipe(
    // Said here only: the server, which the page never reached, draws with its own browser.
    Effect.catch((why) =>
      Effect.logWarning(
        `[desktop] the hidden window for pictures did not load ${url}: ${why}`
      )
    ),
    Effect.forkScoped
  );
});
