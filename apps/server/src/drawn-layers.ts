/**
 * The layers a page's picture draws, read from the design it is drawn from: the document's nodes
 * and, inside an app component's instance, the component's own layers, as the canvas names them,
 * each as it is at the width drawn. Pure.
 */
import { APP_FROM, ROOT_SLOT } from "@ultrapaint/contracts/component-names";
import {
  appComponentsIn,
  type ComponentFile,
  systemComponentsIn,
} from "@ultrapaint/contracts/components";
import type { DesignSystem } from "@ultrapaint/contracts/design-system";
import type { DesignNode } from "@ultrapaint/contracts/document";
import type { Declarations } from "@ultrapaint/contracts/node-style";
import type { PageDefaults } from "@ultrapaint/contracts/pages";
import {
  breakpointAt,
  breakpointsOf,
  resolveAtBreakpoint,
  upTo,
} from "@ultrapaint/design-document/breakpoints";
import {
  type ComponentLook,
  restingDeclarations,
} from "@ultrapaint/design-document/component-look";
import {
  declarationsOf,
  makeStyleContext,
  type StyleContext,
} from "@ultrapaint/design-document/css";
import { instanceLayers } from "@ultrapaint/design-document/instance-layers";
import { childrenOf } from "@ultrapaint/design-document/tree";
import {
  looksOf,
  SYSTEM_DEFAULTS,
} from "@ultrapaint/system-components/defaults";

/** What a page's picture is drawn from. */
export interface PagePicture {
  readonly components: readonly ComponentFile[];
  /** The canvas's, which its pages are drawn in. */
  readonly defaults: PageDefaults | undefined;
  readonly designSystem: DesignSystem | null;
  readonly root: DesignNode;
  /** The width of the window it is drawn in, whose breakpoint holds. */
  readonly width: number;
}

/** A layer of the picture. */
export interface PictureLayer {
  /** What draws it: the node, or the root of the component it is an instance of. */
  readonly drawn: DesignNode;
  readonly node: DesignNode;
  /** The id of the layer it is in; undefined for the outermost. */
  readonly parent: string | undefined;
  /** What it declares at rest, by token: a system component's look under its own. */
  readonly style: Declarations;
}

/** What the canvas's pages are drawn in where a page says nothing else. */
const pageSaid = (defaults: PageDefaults | undefined): Declarations =>
  Object.fromEntries(
    Object.entries({
      background: defaults?.fill,
      color: defaults?.color,
      fontFamily: defaults?.font,
      fontSize: defaults?.size,
    }).filter(([, value]) => value !== undefined)
  ) as Declarations;

/** Goes down the layers from the outermost, and not into one that `visit` answers `false` for. */
export const walkDrawn = (
  { components, defaults, designSystem, root, width }: PagePicture,
  visit: (layer: PictureLayer) => boolean
): void => {
  const breakpoints = breakpointsOf(designSystem);
  const at = breakpointAt(breakpoints, width)?.name ?? null;
  const ctx: StyleContext = {
    ...makeStyleContext(designSystem),
    holding: upTo(breakpoints, at),
  };
  const apps = new Map(appComponentsIn(components).map((c) => [c.name, c]));
  const looks = new Map<string, ComponentLook[]>();
  for (const look of [
    ...looksOf(SYSTEM_DEFAULTS),
    ...looksOf(systemComponentsIn(components)),
  ]) {
    looks.set(look.component, [...(looks.get(look.component) ?? []), look]);
  }

  /** `inside` are the app components around it: one drawn in itself is not followed down. */
  const go = (
    node: DesignNode,
    parent: string | undefined,
    inside: readonly string[]
  ) => {
    const app =
      node.type === "instance" &&
      node.from === APP_FROM &&
      !inside.includes(node.component)
        ? apps.get(node.component)
        : undefined;
    // An app component's instance is drawn as its component's root.
    const drawn =
      app && node.type === "instance"
        ? resolveAtBreakpoint(instanceLayers(app, node), breakpoints, at)
        : node;
    const style = {
      ...(node.type === "page" ? pageSaid(defaults) : {}),
      ...(drawn.type === "instance"
        ? restingDeclarations(
            looks.get(drawn.component) ?? [],
            drawn.props,
            ROOT_SLOT
          )
        : {}),
      ...declarationsOf(drawn, ctx),
    };
    if (visit({ drawn, node, parent, style })) {
      for (const child of childrenOf(drawn)) {
        go(child, node.id, app ? [...inside, app.name] : inside);
      }
    }
  };
  go(resolveAtBreakpoint(root, breakpoints, at), undefined, []);
};
