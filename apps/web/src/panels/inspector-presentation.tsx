/**
 * The right panel's Presentation tab (ADR 0016): what the presentation follows for the selection, beside
 * Design (its look) and Code. A page's frame selected: its route, the URL the presentation serves it
 * at, or none while it is a draft. Elements of a page: where pressing them goes, mixed for a
 * mixed selection, and when that is a page, how the page changes into it (ADR 0012): a cut, a
 * fade, a push or a morph, with its direction and timing. An element of a page a link morphs from:
 * what it morphs into on the next page, matched by the editor or set by hand. Anything else, a
 * node beside the pages or a part of a variation, is not in the presentation, and the tab says
 * what to select.
 */
import type {
  PageChange,
  PageChangeStyle,
  PushDirection,
  Transition,
} from "@ultrapaint/contracts/animation";
import type { JsonValue } from "@ultrapaint/contracts/base";
import type { DesignNode } from "@ultrapaint/contracts/document";
import type { Page } from "@ultrapaint/contracts/pages";
import {
  DEFAULT_CHANGE_TRANSITION,
  DEFAULT_PUSH,
  morphPairsOf,
} from "@ultrapaint/design-document/page-change";
import {
  childrenOf,
  findNode,
  nodeLabel,
} from "@ultrapaint/design-document/tree";
import { pageOfLink } from "@ultrapaint/shared/link";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Route } from "lucide-react";
import type { ReactNode } from "react";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/cn";
import {
  LinkField,
  WordsLinkNote,
  wordsLinkIn,
} from "../components/link-field.tsx";
import { Segmented } from "../components/segmented.tsx";
import { OptionSelect } from "../components/ui/select.tsx";
import { updateSelection, updateSelectionWith } from "../lib/node-actions.ts";
import { DRAFT_HINT, editPageUrl } from "../lib/page-actions.ts";
import { MIXED } from "../lib/shared-value.ts";
import { drawnRootOf, rootOfFrame, useDocuments } from "../state/documents.ts";
import { pagesOfCanvas, useEditor } from "../state/editor.ts";
import {
  frameRefOf,
  hasPresentationLinks,
  pageOfRef,
} from "../state/frame-ref.ts";
import { useProject } from "../state/project.ts";
import { useCanvasPages } from "../state/saved-animations.ts";
import { useInspected } from "../state/selection.ts";
import { useVariations } from "../state/variations.ts";
import { TransitionRows } from "./inspector-animation.tsx";
import {
  EmptyState,
  InspectedKey,
  Row,
  Section,
  set,
  sharedOf,
} from "./inspector-fields.tsx";
import { InstanceOverrideMarks } from "./inspector-instance.tsx";

/** What the Route reads for a page served nowhere. */
const NO_ROUTE = "None: a draft";

/** A page's route: the URL the presentation serves it at, changed in a dialog. */
const RouteSection = ({ frame }: { frame: string }) => {
  const page = useProject((s) => s.pages.find((p) => p.id === frame));
  if (!page) {
    return <NothingInPresentation />;
  }
  return (
    <Section title="Page">
      <Row label="Route">
        <Tooltip>
          <TooltipTrigger
            render={
              <button
                aria-label={`Route: ${page.route ?? NO_ROUTE}`}
                className={cn(
                  "h-control min-w-0 flex-1 truncate rounded-md border border-transparent bg-muted px-2 text-left font-field outline-none transition-colors hover:border-input-hover focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring",
                  page.route === undefined && "text-muted-foreground"
                )}
                onClick={() => editPageUrl(page)}
                type="button"
              />
            }
          >
            {page.route ?? NO_ROUTE}
          </TooltipTrigger>
          <TooltipContent className="max-w-64">
            {page.route === undefined ? DRAFT_HINT : "Change the route"}
          </TooltipContent>
        </Tooltip>
      </Row>
    </Section>
  );
};

/** Where the nodes lead when pressed in the presentation. */
const LinkSection = ({ nodes }: { nodes: readonly DesignNode[] }) => {
  const shared = sharedOf(nodes, (n) => n.link);
  const words = wordsLinkIn(nodes);
  // Only a link to a page changes the page: back, a URL of another site or nowhere do not.
  const toPages = useEditor((s) => {
    const pages = pagesOfCanvas(s.canvas);
    return nodes.every((n) => n.link && pageOfLink(pages, n.link) !== null);
  });
  return (
    <>
      <Section title={nodes.length === 1 ? "Element" : "Elements"}>
        <Row fields={["link"]} label="Goes to">
          {words ? (
            <WordsLinkNote />
          ) : (
            <LinkField
              link={shared === MIXED ? undefined : (shared ?? undefined)}
              mixed={shared === MIXED}
              onChange={(link) => set("link", link)}
            />
          )}
        </Row>
      </Section>
      {toPages && !words ? <PageChangeSection nodes={nodes} /> : null}
    </>
  );
};

const STYLES: { label: string; value: PageChangeStyle }[] = [
  { label: "Cut", value: "cut" },
  { label: "Fade", value: "fade" },
  { label: "Push", value: "push" },
  { label: "Morph", value: "morph" },
];

const DIRECTIONS: { label: ReactNode; title: string; value: PushDirection }[] =
  [
    {
      label: <ArrowLeft />,
      title: "Left: the next page in from the right",
      value: "left",
    },
    {
      label: <ArrowRight />,
      title: "Right: the next page in from the left",
      value: "right",
    },
    {
      label: <ArrowUp />,
      title: "Up: the next page in from below",
      value: "up",
    },
    {
      label: <ArrowDown />,
      title: "Down: the next page in from above",
      value: "down",
    },
  ];

/**
 * Writes each node's page change, worked out from its own (ADR 0012): a field picked for several
 * links changes on each, the rest of each one's change kept. A cut is none.
 */
const setChange = (
  changeOf: (own: PageChange | undefined) => PageChange | null,
  label: string
) =>
  updateSelectionWith(
    (n) => ({ pageChange: changeOf(n.pageChange) as unknown as JsonValue }),
    label
  );

/**
 * A node's transition with what a pick changed in the one shown: whole when the pick changes the
 * type, whose fields differ, else only the fields it changed.
 */
const transitionWith = (
  own: Transition,
  shown: Transition,
  next: Transition
): Transition => {
  if (next.type !== own.type) {
    return next;
  }
  const changed = Object.fromEntries(
    Object.entries(next).filter(([k, v]) => shown[k as keyof Transition] !== v)
  );
  return { ...own, ...changed } as Transition;
};

/**
 * How the page changes into the one the nodes lead to (ADR 0012): its style, a push's direction,
 * and its timing as an animation's. Set on the node, whatever the breakpoint.
 */
const PageChangeSection = ({ nodes }: { nodes: readonly DesignNode[] }) => {
  const style = sharedOf(nodes, (n) => n.pageChange?.style ?? "cut");
  const direction = sharedOf(
    nodes,
    (n) => n.pageChange?.direction ?? DEFAULT_PUSH
  );
  const [first] = nodes;
  const change = first?.pageChange;
  const shown = change?.transition ?? DEFAULT_CHANGE_TRANSITION;
  return (
    <Section title="Page change">
      <Row fields={["pageChange"]} label="Style">
        <Segmented<PageChangeStyle>
          aria-label="Page change"
          className="w-full"
          onChange={(v) =>
            setChange(
              (own) => (v === "cut" ? null : { ...own, style: v }),
              "Change page change"
            )
          }
          options={STYLES}
          value={style === MIXED ? null : (style ?? "cut")}
        />
      </Row>
      {change && style === "push" ? (
        <Row label="Direction">
          <Segmented<PushDirection>
            aria-label="Push direction"
            className="w-full"
            onChange={(picked) =>
              setChange(
                (own) => ({ style: "push", ...own, direction: picked }),
                "Change push direction"
              )
            }
            options={DIRECTIONS}
            value={direction === MIXED ? null : (direction ?? DEFAULT_PUSH)}
          />
        </Row>
      ) : null}
      {change && style !== "cut" && style !== MIXED ? (
        <TransitionRows
          onChange={(transition, label) =>
            setChange(
              (own) => ({
                style: change.style,
                ...own,
                transition: transitionWith(
                  own?.transition ?? DEFAULT_CHANGE_TRANSITION,
                  shown,
                  transition
                ),
              }),
              label
            )
          }
          transition={shown}
        />
      ) : null}
    </Section>
  );
};

/** A link of a page that morphs into another page: the element pressed, and that page. */
interface MorphLink {
  readonly link: DesignNode;
  readonly to: Page;
}

/** The links of page `page`, its root `root`, that morph into another page, in the tree's order. */
const morphLinksOf = (
  root: DesignNode,
  page: string,
  pages: readonly Page[]
): MorphLink[] => {
  const out: MorphLink[] = [];
  const walk = (node: DesignNode) => {
    const to =
      node.link && node.pageChange?.style === "morph"
        ? pageOfLink(pages, node.link)
        : null;
    if (to && to.id !== page) {
      out.push({ link: node, to });
    }
    childrenOf(node).forEach(walk);
  };
  walk(root);
  return out;
};

const AUTOMATIC = "auto";
const NONE = "none";
const NODE = "node:";

/** The elements of a page, in the tree's order, the page itself left out. */
const elementsIn = (root: DesignNode): DesignNode[] =>
  childrenOf(root).flatMap((n) => [n, ...elementsIn(n)]);

/**
 * What the element `node` of the page left becomes on the page a morph link leads to: matched
 * by the editor (Automatic, which names the match), none, or an element of that page picked by
 * hand. Written as one of the link's `pairs`, a pick back to Automatic taking its pair out.
 */
const MorphRow = ({
  frame,
  label,
  morph,
  node,
  root,
}: {
  frame: string;
  label: string;
  morph: MorphLink;
  node: DesignNode;
  root: DesignNode;
}) => {
  const next = useDocuments((d) =>
    drawnRootOf(d.docs, useEditor.getState().canvas, morph.to.id)
  );
  const { link, to } = morph;
  const pairs = link.pageChange?.pairs ?? {};
  const { [node.id]: own, ...others } = pairs;
  if (!next) {
    return null;
  }
  const matched = morphPairsOf(others, root, next).find(
    (p) => p.from === node.id
  );
  const match = matched ? findNode(next, matched.to) : undefined;
  const elements = elementsIn(next);
  const gone = typeof own === "string" && !elements.some((n) => n.id === own);
  let value = AUTOMATIC;
  if (own === null) {
    value = NONE;
  } else if (own !== undefined) {
    value = `${NODE}${own}`;
  }
  const write = (v: string) => {
    const kept: Record<string, string | null> = { ...others };
    if (v === NONE) {
      kept[node.id] = null;
    } else if (v.startsWith(NODE)) {
      kept[node.id] = v.slice(NODE.length);
    }
    const { pairs: _pairs, ...change } = link.pageChange ?? {
      style: "morph" as const,
    };
    setChangeOf(
      Object.keys(kept).length > 0 ? { ...change, pairs: kept } : change,
      { frame, nodeId: link.id }
    );
  };
  return (
    <Row label={label}>
      <OptionSelect
        aria-label={`What it morphs into on ${to.name}`}
        onChange={write}
        options={[
          {
            label: match ? `Automatic: ${nodeLabel(match)}` : "Automatic: none",
            value: AUTOMATIC,
          },
          { label: "None", unset: true, value: NONE },
          ...elements.map((n) => ({
            group: to.name,
            label: nodeLabel(n),
            value: `${NODE}${n.id}`,
          })),
          ...(gone
            ? [{ group: to.name, label: "A removed element", value }]
            : []),
        ]}
        size="sm"
        value={value}
      />
    </Row>
  );
};

/** Writes a link's page change, the link not being the selection. */
const setChangeOf = (
  change: PageChange,
  target: { frame: string; nodeId: string }
) =>
  updateSelection(
    { pageChange: change as unknown as JsonValue },
    "Change morph",
    target
  );

/**
 * What the selected element becomes on each page a link of its page morphs into (ADR 0012), a row
 * per link, each named by the element pressed when there are several. Nothing when no link of
 * the page morphs.
 */
const MorphSection = ({ frame, node }: { frame: string; node: DesignNode }) => {
  const root = useDocuments((d) =>
    rootOfFrame(d.docs, useEditor.getState().canvas, frame)
  );
  const page = pageOfRef(frameRefOf(frame));
  const pages = useCanvasPages();
  const links = root && page !== null ? morphLinksOf(root, page, pages) : [];
  if (!root || links.length === 0) {
    return null;
  }
  return (
    <Section title="Morph">
      {links.map((morph) => (
        <MorphRow
          frame={frame}
          key={morph.link.id}
          label={
            links.length > 1
              ? `Pressing ${nodeLabel(morph.link)}`
              : "Morphs into"
          }
          morph={morph}
          node={node}
          root={root}
        />
      ))}
    </Section>
  );
};

/** Nothing selected the presentation follows: what the tab is for, and what to select. */
const NothingInPresentation = () => (
  <EmptyState icon={<Route />} title="Nothing here for the presentation">
    Select a page to set its route, or an element on a page to set where it goes
    when pressed.
  </EmptyState>
);

/** Several pages selected: a route is one page's. */
const SeveralPages = () => (
  <EmptyState icon={<Route />} title="Several pages selected">
    Select one page to set its route.
  </EmptyState>
);

export const PresentationInspector = () => {
  const inspected = useInspected();
  const part = useVariations((s) => s.open?.part ?? null);
  if (!inspected || part) {
    return <NothingInPresentation />;
  }
  const { frame, node, nodes } = inspected;
  let shown: ReactNode = <NothingInPresentation />;
  if (node.type === "page") {
    shown =
      nodes.length === 1 ? <RouteSection frame={frame} /> : <SeveralPages />;
  } else if (hasPresentationLinks(frameRefOf(frame))) {
    // Only a page's node is in the presentation: nothing would follow a link anywhere else.
    shown = (
      <>
        <LinkSection nodes={nodes} />
        {nodes.length === 1 ? <MorphSection frame={frame} node={node} /> : null}
      </>
    );
  }
  return (
    <InspectedKey.Provider
      value={`${frame}#${nodes.map((n) => n.id).join(",")}`}
    >
      {/* A layer of an instance whose link is overridden is marked, with the way back (ADR 0015). */}
      <InstanceOverrideMarks
        frame={frame}
        node={nodes.length === 1 ? node : null}
      >
        <div className="flex h-full flex-col pb-4">{shown}</div>
      </InstanceOverrideMarks>
    </InspectedKey.Provider>
  );
};
