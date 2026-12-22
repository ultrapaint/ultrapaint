/**
 * What ui-sdk's controls ask of a browser that happy-dom leaves out, for every test of this package,
 * of `renderer-react`, of `framework-react-vite` and of `apps/web` (their `setupFiles`), and ui-sdk's
 * strict mode: a part used wrongly throws rather than warns.
 */
import { overlays } from "@ui-sdk/core/overlays";

declare global {
  var __UI_SDK_STRICT__: boolean | undefined;
}

globalThis.__UI_SDK_STRICT__ = true;

/** A form control's internals, as far as a control of ui-sdk's calls them. */
const formInternals = (internals: Partial<ElementInternals>) => {
  internals.setFormValue ??= () => undefined;
  internals.setValidity ??= () => undefined;
  internals.checkValidity ??= () => true;
  internals.reportValidity ??= () => true;
  if (!("states" in internals)) {
    Object.assign(internals, { states: new Set<string>() });
  }
  return internals as ElementInternals;
};

/** The top layer: a popover is open or it is not, and `:popover-open` says which. */
const fillPopover = () => {
  const open = new WeakSet<Element>();
  const toggled = (el: HTMLElement, next: boolean) => {
    const was = open.has(el);
    if (was === next) {
      return;
    }
    if (next) {
      open.add(el);
    } else {
      open.delete(el);
    }
    el.dispatchEvent(new Event("toggle"));
  };
  const proto = HTMLElement.prototype;
  proto.showPopover = function showPopover() {
    toggled(this, true);
  };
  proto.hidePopover = function hidePopover() {
    toggled(this, false);
  };
  proto.togglePopover = function togglePopover() {
    toggled(this, !open.has(this));
    return open.has(this);
  };
  const { matches } = Element.prototype;
  Object.assign(Element.prototype, {
    matches(this: Element, selector: string) {
      return selector === ":popover-open"
        ? open.has(this)
        : matches.call(this, selector);
    },
  });
};

/** What a shadow root answers while the focus is in another one: nothing, where happy-dom throws. */
const fillActiveElement = () => {
  const own = Object.getOwnPropertyDescriptor(
    ShadowRoot.prototype,
    "activeElement"
  );
  Object.defineProperty(ShadowRoot.prototype, "activeElement", {
    ...own,
    get(this: ShadowRoot) {
      try {
        return own?.get?.call(this) ?? null;
      } catch {
        return null;
      }
    },
  });
};

const fillElements = () => {
  const proto = Element.prototype;
  proto.getAnimations ??= () => [];
  proto.scrollIntoView ??= () => undefined;
  proto.checkVisibility ??= () => true;
  document.getAnimations ??= () => [];
  document.elementFromPoint ??= () => null;
  document.elementsFromPoint ??= () => [];
  const { attachInternals } = HTMLElement.prototype;
  HTMLElement.prototype.attachInternals = function attach() {
    return formInternals(attachInternals?.call(this) ?? {});
  };
};

if (typeof HTMLElement !== "undefined") {
  if (!("showPopover" in HTMLElement.prototype)) {
    fillPopover();
  }
  fillElements();
  fillActiveElement();
  // The editor's pages mount `OverlayHost` (`main.tsx`). A test of what toasts draws no page, and without a
  // host strict mode throws a second later, whatever test runs by then.
  overlays.attachHost();
}
