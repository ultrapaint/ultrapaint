/**
 * The design's look (ADRs 0013, 0015 and 0001): every token's value in every theme, and the
 * project's components. Its stylesheet is made once per change of the design system or the
 * components and set on the preview (`followLook`), which writes it for every frame.
 *
 * A look is edited live (ADR 0016, B9): while a field of a system component's part is typed in or
 * its options are gone through, the style it would set is laid over the component's file as the
 * server last sent it (`draftStyle`), so every frame, a page's and a board's, draws it; committed
 * (`commitStyle`), it is one `setStyle`, one undo step, and the draft gives way to the components
 * the server sends back.
 */
import type {
  ComponentFile,
  LookPlace,
  PartStyle,
} from "@ultrapaint/contracts/components";
import type { DesignSystem } from "@ultrapaint/contracts/design-system";
import { withStyle } from "@ultrapaint/design-document/look-places";
import type { Look, Preview } from "@ultrapaint/preview-core/preview";
import { designCss } from "@ultrapaint/system-components/look";
import { useMemo } from "react";
import { create } from "zustand";
import { loadFonts } from "../lib/fonts.ts";
import { useComponents } from "./components.ts";
import { api } from "./connection.ts";
import {
  commitTokenWith,
  takeTokenMade,
  useDesignSystem,
} from "./design-system.ts";
import { trialSystem, useLookPage } from "./look-page.ts";
import { reportError } from "./project.ts";
import { previewedComponents, useVariations } from "./variations.ts";

/** One part's style at one place of a system component's look, as it is being typed. */
export interface StyleDraft {
  readonly component: string;
  readonly place: LookPlace;
  readonly slot: string;
  readonly style: PartStyle;
}

/**
 * The style being typed, null while none is; `settling` once it is committed, until the next
 * components the server sends replace it.
 */
export const useLookDraft = create<{
  draft: StyleDraft | null;
  settling: boolean;
}>(() => ({ draft: null, settling: false }));

/** The components with the draft laid over its component's file. */
const drafted = (
  components: readonly ComponentFile[],
  draft: StyleDraft | null
): readonly ComponentFile[] =>
  draft
    ? components.map((c) =>
        c.name === draft.component && c.origin === "system"
          ? withStyle(c, draft.place, draft.slot, draft.style)
          : c
      )
    : components;

/**
 * The look of the last components, draft and design system asked for, kept while they are the
 * same: a cache of `lookOf`, which only says whether the same three give the same object.
 */
let memo: {
  readonly components: readonly ComponentFile[];
  readonly draft: StyleDraft | null;
  readonly ds: DesignSystem | null;
  readonly look: Look;
} | null = null;

/** The look of these components in this design system: the same object for the same three. */
const lookOf = (
  components: readonly ComponentFile[],
  draft: StyleDraft | null,
  ds: DesignSystem | null
): Look => {
  if (
    memo?.components !== components ||
    memo.draft !== draft ||
    memo.ds !== ds
  ) {
    const drawn = drafted(components, draft);
    memo = {
      components,
      draft,
      ds,
      look: { components: drawn, css: designCss(drawn, ds) },
    };
  }
  return memo.look;
};

/** The design system drawn: the look page's trial while it is open, else the project's. */
const drawnSystem = () =>
  trialSystem() ?? useDesignSystem.getState().designSystem;

/** The look as it is now. */
const designLook = (): Look =>
  lookOf(
    // A component's variation shown in the preview is drawn, written nowhere (ADR 0021).
    previewedComponents(useComponents.getState().components),
    useLookDraft.getState().draft,
    drawnSystem()
  );

/** Sets the look on `preview` now and whenever it changes; answers the function that stops it. */
export const followLook = (preview: Preview): (() => void) => {
  const loadFaces = () => {
    const { faceRules, faces } = useDesignSystem.getState();
    loadFonts(drawnSystem(), faces, faceRules);
  };
  const changed = () => {
    preview.setLook(designLook());
    loadFaces();
  };
  changed();
  const stops = [
    useComponents.subscribe((now, before) => {
      if (now.components !== before.components) {
        changed();
      }
    }),
    useDesignSystem.subscribe((now, before) => {
      if (now.designSystem !== before.designSystem) {
        changed();
      } else if (
        now.faces !== before.faces ||
        now.faceRules !== before.faceRules
      ) {
        // A face, or a weight of one, whose source is had now, or no longer: the look is the same.
        loadFaces();
      }
    }),
    useLookDraft.subscribe(changed),
    useVariations.subscribe((now, before) => {
      if (now.open !== before.open || now.byDoc !== before.byDoc) {
        changed();
      }
    }),
    useLookPage.subscribe((now, before) => {
      if (now.trial !== before.trial) {
        changed();
      }
    }),
  ];
  return () => {
    for (const stop of stops) {
      stop();
    }
  };
};

/** The look as it changes: a new one only when the components, the draft or the design system do. */
export const useDesignLook = (): Look => {
  const project = useDesignSystem((s) => s.designSystem);
  const trial = useLookPage((s) => s.trial);
  const designSystem = trial ?? project;
  const components = useComponents((s) => s.components);
  const draft = useLookDraft((s) => s.draft);
  return useMemo(
    () => lookOf(components, draft, designSystem),
    [components, draft, designSystem]
  );
};

/**
 * The draft given way to the next components the server sends, while it is still settling;
 * answers the function that stops waiting.
 */
const settleOnNextComponents = () => {
  const stop = useComponents.subscribe((now, before) => {
    if (now.components === before.components) {
      return;
    }
    stop();
    if (useLookDraft.getState().settling) {
      useLookDraft.setState({ draft: null, settling: false });
    }
  });
  return stop;
};

/**
 * Draws a part's style at a place as typed, until it is committed or let go (null): nothing is
 * sent. A draft committed is not let go: it stays drawn until the server's answer replaces it.
 */
export const draftStyle = (draft: StyleDraft | null) => {
  if (draft === null && useLookDraft.getState().settling) {
    return;
  }
  useLookDraft.setState({ draft, settling: false });
};

/**
 * Sends a part's style at a place as one `setStyle`, one undo step, drawn meanwhile as the draft
 * is: the draft gives way to the components the server sends back, or at once when it is refused.
 */
export const commitStyle = async (draft: StyleDraft): Promise<boolean> => {
  // A field set to a token made from its value goes in the token's step (ADR 0013).
  const token = takeTokenMade();
  // Settling from now: the field closing as it commits does not let the draft go.
  useLookDraft.setState({ draft, settling: true });
  const stop = settleOnNextComponents();
  const component = {
    change: {
      op: "setStyle" as const,
      place: draft.place,
      slot: draft.slot,
      style: draft.style,
    },
    name: draft.component,
  };
  try {
    await (token
      ? commitTokenWith(token, { component })
      : api().request("components.change", component));
    // What the server sends back takes the draft's place; asked for, so it never waits.
    useComponents.getState().load();
    return true;
  } catch (error) {
    stop();
    useLookDraft.setState({ draft: null, settling: false });
    reportError(error);
    return false;
  }
};
