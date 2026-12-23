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
import { textFieldAdapter } from "@ui-sdk/react/trigger-menu";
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
  /** Where popups are portalled: the frame's body, or the node of a board that is a frame of its own. */
  readonly container: HTMLElement | null;
  /** What an event from inside the frame has on its path: the frame's host, or that same node. */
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

/** How many of the screen's pixels one of an element's own is drawn in: the camera scales its frame. */
export const zoomOf = (el: HTMLElement | null) =>
  (el?.getBoundingClientRect().width ?? 0) / (el?.offsetWidth || 1) || 1;

/** The space kept between a popup and its frame's edges, in the frame's pixels. */
const FRAME_EDGE = 6;

/**
 * What a popup stays inside, in the screen's pixels: its frame, not the window. A frame is a page of
 * its own that the camera moves and scales, so where a popup goes depends on its page alone.
 */
const boundaryOf = (host: HTMLElement | null) => {
  const box = host?.getBoundingClientRect() ?? new DOMRect();
  const zoom = zoomOf(host);
  const inset = FRAME_EDGE * zoom;
  const boundary = new DOMRect(
    box.x + inset,
    box.y + inset,
    Math.max(0, box.width - 2 * inset),
    Math.max(0, box.height - 2 * inset)
  );
  return { boundary, zoom };
};

/** What a popup is placed beside: an element, or a place that only says where it is. */
export type Anchor = Pick<Element, "getBoundingClientRect">;

/**
 * Where a character of a text field is on the screen. ui-sdk measures it in the field's own pixels
 * where the browser cannot say, and the camera scales those with the frame.
 */
export const characterIn = (
  field: HTMLTextAreaElement | null,
  offset: number
): DOMRect => {
  if (!field) {
    return new DOMRect();
  }
  const at = textFieldAdapter(field).rectAt(offset);
  const box = field.getBoundingClientRect();
  if (!at?.height) {
    // Nothing to measure: beside the field itself.
    return box;
  }
  const zoom = "createValueRange" in field ? 1 : zoomOf(field);
  return new DOMRect(
    box.x + (at.x - box.x) * zoom,
    box.y + (at.y - box.y) * zoom,
    0,
    at.height * zoom
  );
};

/**
 * Where a popup beside its trigger goes in its frame, and the refs of the two it is worked out
 * from; `anchor` is what it is beside when that is not the trigger itself.
 */
export const usePlacement = <Trigger extends HTMLElement = HTMLButtonElement>({
  align,
  anchor,
  anyAxis = false,
  offset,
  side,
}: AskedPlacement & { readonly anchor?: Anchor | undefined }) => {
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
    const beside = anchor ?? trigger.current;
    if (popup.current && beside) {
      // The size it is laid out at: its box on the screen is smaller while it opens.
      const { offsetHeight, offsetWidth } = popup.current;
      const next = placementIn(
        { align, anyAxis, offset: offset * zoom, side },
        {
          boundary: box,
          popup: { height: offsetHeight * zoom, width: offsetWidth * zoom },
          trigger: beside.getBoundingClientRect(),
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
  }, [align, anchor, anyAxis, asked, host, offset, side]);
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
 * What is open of a system component. Designed, it is what the design says. Running, it starts from
 * that, the component's own from then on, and only what happens in its frame closes it.
 */
const useOpened = <T>(wanted: T) => {
  const { host, interactive } = useComponentFrame();
  const [opened, setOpened] = useState(wanted);
  useEffect(() => {
    track();
  }, []);
  // Starting to run, or the design changing, starts again from what the design says.
  // biome-ignore lint/correctness/useExhaustiveDependencies: a frame that starts or stops running starts again from the design
  useEffect(() => setOpened(wanted), [interactive, wanted]);
  /** Whether a change is the component's to make; one that is not is cancelled. */
  const takes = useCallback(
    (closing: boolean, details: ChangeDetails) => {
      if (!interactive || (closing && host && focusLeaves(host, details))) {
        details.cancel();
        return false;
      }
      return true;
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
    opened: interactive ? opened : wanted,
    setOpened,
    takes,
  };
};

/** An overlay's open state, as ui-sdk takes it: the design's `open`. */
export const useOverlay = (designed: unknown) => {
  const { opened, setOpened, takes, ...frame } = useOpened(designed === true);
  const onOpenChange = useCallback(
    (next: boolean, details: ChangeDetails) => {
      if (takes(!next, details)) {
        setOpened(next);
      }
    },
    [setOpened, takes]
  );
  return { ...frame, onOpenChange, open: opened };
};

/** The same of a bar of menus, one open at a time: which, by its key, or null. */
export const useBarOfMenus = (designed: string | null) => {
  const { opened, setOpened, takes, ...frame } = useOpened(designed);
  /** The change of one menu, for a bar whose menus each say they open or close. */
  const onOpenChangeOf =
    (key: string) => (next: boolean, details: ChangeDetails) => {
      if (takes(!next, details)) {
        // The one that opens speaks before the one it closes.
        setOpened((was) => {
          if (next) {
            return key;
          }
          return was === key ? null : was;
        });
      }
    };
  /** The change of which is open, for a bar that says it itself. */
  const onValueChange = (next: string | null, details: ChangeDetails) => {
    if (takes(next === null, details)) {
      setOpened(next);
    }
  };
  return { ...frame, onOpenChangeOf, onValueChange, opened };
};
