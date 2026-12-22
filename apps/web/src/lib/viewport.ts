/**
 * The canvas's viewport and what throws it, on ui-sdk (ADR 0024). The viewport works out where the
 * canvas is looked at from: its zoom kept between the limits, a zoom about a point, a fit, a point
 * of the window on the canvas and back. It holds nothing and draws nothing: the camera
 * (`state/camera.ts`) says what the view is and how a move gets there. ui-sdk's own handlers for
 * the wheel, the pointer and the keys are not used: what they do is the editor's to say.
 */
import { createViewport, type Store, type Viewport } from "@ui-sdk/core";
import { createVelocityTracker, projectDistance } from "@ui-sdk/core/gesture";

export type { CanvasRect } from "@ui-sdk/core";

/** Where the canvas is looked at from: its origin's place on the ground, and its zoom. */
export type View = Viewport;

/** Where the ground is in the window, and its size. */
export interface GroundBox {
  readonly height: number;
  readonly left: number;
  readonly top: number;
  readonly width: number;
}

/** The farthest the canvas can be looked at from (5%), and the nearest (25600%). */
const MIN_ZOOM = 0.05;
const MAX_ZOOM = 256;

/** A zoom kept between the limits. */
export const clampZoom = (zoom: number) =>
  Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));

export const viewportOf = ({
  ground,
  move,
  redraw,
  view,
}: {
  /** The ground as it was last laid out: read off the DOM it would lay the page out at each event. */
  ground: () => GroundBox;
  /** Takes the view a move asks for. */
  move: (view: View) => void;
  /** Draws the view again where it is: `bindFindable` scrolled the pane the canvas is drawn in. */
  redraw: () => void;
  /** The view a move goes on from. */
  view: () => View;
}) => {
  const surface = { getBoundingClientRect: ground };
  return createViewport<{ view: View }>(
    {
      onDestroy: () => undefined,
      // It reads its one key, and writes it only to have it drawn again.
      store: {
        get: () => ({ view: view() }),
        set: redraw,
      } as unknown as Store<{ view: View }>,
    },
    {
      key: "view",
      maxZoom: () => MAX_ZOOM,
      minZoom: () => MIN_ZOOM,
      set: (next) => {
        move(next);
        return true;
      },
      // Its box is all that is asked of it, the handlers left aside.
      surface: () => surface as unknown as HTMLElement,
    }
  );
};

/** What each millisecond leaves of a throw's speed: a fast one is over in about a second. */
const THROW_KEEPS = 0.995;

/** How fast the pointer goes as it lets go, in pixels a millisecond, for a pan to be a throw. */
const THROW_SPEED = 0.5;

/** How long before its release a pan is asked whether it still went that fast, in milliseconds. */
const THROW_RECENT = 50;

/** How much of a throw's way is done `ms` after it was let go. */
export const thrownBy = (ms: number) => 1 - THROW_KEEPS ** Math.max(0, ms);

type PointerSample = Pick<PointerEvent, "clientX" | "clientY" | "timeStamp">;

/**
 * How far a pan goes on after it is let go: `add` is told of the pointer as it moves, and `at` its
 * release says how far, or null when it was slow. The speed is that of a curve fitted to the last
 * moves, which for a pointer that brakes hard points back the way it came, and for one that barely
 * stirred is fast: so the pointer must have gone that way as fast in its last moments too.
 */
export const throwOf = () => {
  const x = createVelocityTracker();
  const y = createVelocityTracker();
  let recent: PointerSample[] = [];
  return {
    add: (e: PointerSample) => {
      x.add(e.timeStamp, e.clientX);
      y.add(e.timeStamp, e.clientY);
      const { clientX, clientY, timeStamp } = e;
      recent = recent.filter((s) => timeStamp - s.timeStamp <= THROW_RECENT);
      recent.push({ clientX, clientY, timeStamp });
    },
    at: (released: number) => {
      const speed = { x: x.velocity(released), y: y.velocity(released) };
      const fast = Math.hypot(speed.x, speed.y);
      const first = recent.find((s) => released - s.timeStamp <= THROW_RECENT);
      const last = recent.at(-1);
      // How far it went the way of the speed, in those last moments.
      const went =
        first && last && fast > 0
          ? ((last.clientX - first.clientX) * speed.x +
              (last.clientY - first.clientY) * speed.y) /
            fast
          : 0;
      return fast < THROW_SPEED || went < THROW_SPEED * THROW_RECENT
        ? null
        : {
            x: projectDistance(speed.x, THROW_KEEPS),
            y: projectDistance(speed.y, THROW_KEEPS),
          };
    },
  };
};
