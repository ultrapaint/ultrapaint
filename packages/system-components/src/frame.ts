/**
 * The frame a system component is drawn in, as the system components see it: where their popups go (the frame's
 * body, inside its shadow root, so a dialog's backdrop covers this page only), the frame's host
 * (what an event from inside it carries on its path) and whether the frame runs (the presentation,
 * interact mode) or is designed.
 *
 * Designing, what is open is the design's (an overlay's `open` prop) and nothing the user does
 * changes it; the frame is inert besides, so nothing in it takes focus or the pointer. Running,
 * a system component starts from what the design says and its behaviour is ui-sdk's, kept to its own
 * frame: a press, a focus or an Escape from another frame or from the editor closes nothing.
 */
import {
  createContext,
  createElement,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  type AskedPlacement,
  type Placement,
  placementIn,
} from "./placement.ts";

export interface ComponentFrame {
  /** Where popups are portalled: the frame's body. */
  readonly container: HTMLElement | null;
  /** The frame's host: an event from inside the frame has it on its path. */
  readonly host: HTMLElement | null;
  /** The frame runs: the presentation, interact mode. */
  readonly interactive: boolean;
}

const NO_FRAME: ComponentFrame = {
  container: null,
  host: null,
  interactive: false,
};

const FrameContext = createContext<ComponentFrame>(NO_FRAME);

export const ComponentFrameProvider = ({
  children,
  frame,
}: {
  readonly children?: ReactNode;
  readonly frame: ComponentFrame;
}) => createElement(FrameContext.Provider, { value: frame }, children);

export const useComponentFrame = () => useContext(FrameContext);

/** The attribute every frame's host carries (preview-core's `data-ed-frame-host`). */
export const FRAME_HOST_ATTRIBUTE = "data-ed-frame-host";

/** The frame host on an event's path, or null for the editor's own page. */
const hostOf = (event: Event): Element | null => {
  for (const target of event.composedPath()) {
    if (
      target instanceof Element &&
      target.hasAttribute(FRAME_HOST_ATTRIBUTE)
    ) {
      return target;
    }
  }
  return null;
};

/**
 * The frame the user last pressed or focused in, or null for the editor. ui-sdk hears Escape on
 * the document, whichever frame a popup is in; only the active frame's act on it.
 */
let activeHost: Element | null = null;
let tracking = false;
const track = () => {
  if (tracking || typeof document === "undefined") {
    return;
  }
  tracking = true;
  const note = (event: Event) => {
    activeHost = hostOf(event);
  };
  document.addEventListener("pointerdown", note, true);
  document.addEventListener("focusin", note, true);
};

/** What ui-sdk says with a change of a popup's open state. */
interface ChangeDetails {
  cancel: () => void;
  readonly event?: Event | undefined;
  readonly reason: string;
}

/** Where a `focus-out` takes the focus: it comes with the focus's own event, or with a Tab. */
const nextFocusOf = (event: Event): EventTarget | null | undefined =>
  event.type === "focusout"
    ? (event as FocusEvent).relatedTarget
    : event.composedPath()[0];

/** Whether the focus leaves the frame: for another frame, for the editor, for nothing. */
const focusLeaves = (host: HTMLElement, { event, reason }: ChangeDetails) => {
  if (reason !== "focus-out" || !event) {
    return false;
  }
  const next = nextFocusOf(event);
  return !(
    next instanceof Node &&
    (host.contains(next) || host.shadowRoot?.contains(next))
  );
};

/** The space kept between a popup and its frame's edges, in the frame's pixels. */
const FRAME_EDGE = 6;

/**
 * What a popup stays inside, in the screen's pixels: its frame, not the window. A frame is a page of
 * its own that the camera moves and scales, so where a popup goes depends on its page alone.
 */
const boundaryOf = (host: HTMLElement | null) => {
  const box = host?.getBoundingClientRect() ?? new DOMRect();
  const zoom = box.width / (host?.offsetWidth || 1) || 1;
  const inset = FRAME_EDGE * zoom;
  const boundary = new DOMRect(
    box.x + inset,
    box.y + inset,
    Math.max(0, box.width - 2 * inset),
    Math.max(0, box.height - 2 * inset)
  );
  return { boundary, zoom };
};

/** Where a popup beside its trigger goes in its frame, and the refs of the two it is worked out from. */
export const usePlacement = <Trigger extends HTMLElement = HTMLButtonElement>({
  align,
  anyAxis = false,
  offset,
  side,
}: AskedPlacement) => {
  const { host } = useComponentFrame();
  const popup = useRef<HTMLDivElement>(null);
  // ui-sdk types a trigger a button, and ours are the spans it renders as well; a list's is its field.
  const trigger = useRef<Trigger>(null);
  // Settled for what was asked: a design that asks for another side starts again from it.
  const asked = `${side} ${align}`;
  const [settled, setSettled] = useState<Placement & { asked: string }>({
    align,
    asked,
    side,
  });
  // ui-sdk asks for the boundary each time it checks a popup's place: when the popup opens, and
  // when its trigger, its content or the frame changes. The side and the edge are settled then.
  const boundary = useCallback(() => {
    const { boundary: box, zoom } = boundaryOf(host);
    if (popup.current && trigger.current) {
      // The size it is laid out at: its box on the screen is smaller while it opens.
      const { offsetHeight, offsetWidth } = popup.current;
      const next = placementIn(
        { align, anyAxis, offset: offset * zoom, side },
        {
          boundary: box,
          popup: { height: offsetHeight * zoom, width: offsetWidth * zoom },
          trigger: trigger.current.getBoundingClientRect(),
        }
      );
      setSettled((was) =>
        was.asked === asked &&
        was.align === next.align &&
        was.side === next.side
          ? was
          : { ...next, asked }
      );
    }
    return box;
  }, [align, anyAxis, asked, host, offset, side]);
  return {
    /** What the popup's content takes. */
    content: {
      align: settled.asked === asked ? settled.align : align,
      boundary,
      side: settled.asked === asked ? settled.side : side,
      sideOffset: offset,
    },
    popup,
    trigger,
  };
};

/**
 * An overlay's open state, as ui-sdk takes it. Designed, it is the design's `open`. Running, it
 * starts from it, the system component's own from then on, and only what happens in its frame
 * closes it.
 */
export const useOverlay = (designed: unknown) => {
  const { host, interactive } = useComponentFrame();
  const wanted = designed === true;
  const [open, setOpen] = useState(wanted);
  useEffect(() => {
    track();
  }, []);
  // Starting to run, or the design changing, starts again from what the design says.
  // biome-ignore lint/correctness/useExhaustiveDependencies: a frame that starts or stops running starts again from the design
  useEffect(() => setOpen(wanted), [interactive, wanted]);
  const onOpenChange = useCallback(
    (next: boolean, details: ChangeDetails) => {
      if (!interactive || (!next && host && focusLeaves(host, details))) {
        details.cancel();
        return;
      }
      setOpen(next);
    },
    [host, interactive]
  );
  // Every popup of the page, the editor's too, is on one stack, and the top one takes a press or
  // an Escape: a frame's takes its own frame's alone, a designed one none.
  const hears = useCallback(
    (event: Event) =>
      interactive &&
      (event instanceof KeyboardEvent
        ? activeHost === host
        : host === null || event.composedPath().includes(host)),
    [host, interactive]
  );
  return {
    hears,
    interactive,
    onOpenChange,
    open: interactive ? open : wanted,
  };
};
