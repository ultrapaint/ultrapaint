/**
 * A pattern's place in Design system (ADR 0194): its item in the list, and the boards it opens
 * as. The first board is the pattern: its situation, its decision drawn as a tree (each case a
 * question, Yes to what the product does, No down to the next), the components and words it
 * uses, its Do and Don't. Then each example page, drawn at its frame's size and in its canvas's
 * look, numbered in the order its flow goes; one that pictures a Don't says so in its title. Pure: the board view and its list read them.
 */
import type { DesignNode } from "@ultrapaint/contracts/document";
import {
  type Pattern,
  type PatternEntry,
  patternSlug,
} from "@ultrapaint/contracts/patterns";
import {
  label,
  MUTED,
  nameText,
  RULE,
  section,
  sheet,
  UI_FONT,
  WELL,
} from "./board-nodes.ts";
import type { Board, Boards, SystemItem } from "./system-boards.ts";

const PATTERN_PREFIX = "pattern-";

/** Whether an item of Design system is a pattern, by its id. */
export const isPatternItem = (item: string) => item.startsWith(PATTERN_PREFIX);

/** A pattern's item id, from its name: `Remove something` is `pattern-remove-something`. */
export const patternItemId = (name: string) =>
  `${PATTERN_PREFIX}${patternSlug(name)}`;

/** The pattern an item id names, among those that read. */
export const patternOfItem = (
  entries: readonly PatternEntry[],
  item: string
): Pattern | undefined =>
  entries.find((e) => e.pattern && patternItemId(e.pattern.name) === item)
    ?.pattern;

/** Every word of a pattern a search can find. */
const wordsOf = (p: Pattern) =>
  [
    p.name,
    p.when,
    ...p.decision.flatMap((c) => [c.if ?? "", c.answer]),
    ...(p.uses ?? []),
    ...(p.words ?? []),
  ]
    .join("\n")
    .toLowerCase();

/** The patterns that read, as items of the list, a search keeping those whose words have it. */
export const patternsOf = (
  entries: readonly PatternEntry[],
  query = ""
): SystemItem[] => {
  const q = query.trim().toLowerCase();
  return entries.flatMap((e) =>
    e.pattern && (!q || wordsOf(e.pattern).includes(q))
      ? [
          {
            count: e.pattern.examples?.length ?? 0,
            id: patternItemId(e.pattern.name),
            name: e.pattern.name,
          },
        ]
      : []
  );
};

/** An example page as its board draws it: its root, its frame's size, its canvas's look. */
export interface DrawnExample {
  readonly defaults?: Board["defaults"];
  readonly height: number;
  /** Designs-relative, as the pattern names it. */
  readonly page: string;
  /** Null when the pattern names no page there is. */
  readonly root: DesignNode | null;
  readonly theme?: string;
  readonly width: number;
}

const SHEET_WIDTH = 760;

/** A box of the tree: a question on a well, an answer ruled round. */
const box = (
  id: string,
  children: DesignNode[],
  kind: "question" | "answer",
  width: number | "fill"
): DesignNode => ({
  children,
  gap: 4,
  id,
  padding: { bottom: 12, left: 14, right: 14, top: 12 },
  radius: 10,
  type: "column",
  width,
  ...(kind === "question"
    ? { fill: WELL }
    : { border: { color: RULE, width: 1 } }),
});

/** An arrow's word between boxes: Yes across, No down. */
const arrow = (id: string, text: string, extra = {}): DesignNode =>
  label(id, text, 12, { weight: 500, ...extra });

/** Yes's arrow, and the otherwise's, one width so the answers line up. */
const across = (id: string, text: string) => arrow(id, text, { width: 40 });

const QUESTION_WIDTH = 260;
/** Where a No under a question is drawn: under its box's middle. */
const NO_INDENT = QUESTION_WIDTH / 2 - 14;

/** The decision as a tree: each case a question whose Yes is what the product does. */
const decisionTree = (pattern: Pattern): DesignNode => {
  const cases = pattern.decision;
  const rows: DesignNode[] = [];
  cases.forEach((c, i) => {
    const answer = (id: string) =>
      box(
        id,
        [
          {
            font: UI_FONT,
            id: `${id}-text`,
            lineHeight: 1.45,
            role: "paragraph",
            size: 14,
            text: c.answer,
            type: "text",
            weight: 500,
            width: "fill",
          },
        ],
        "answer",
        "fill"
      );
    if (c.if === undefined) {
      rows.push({
        children: [
          box(
            `case-${i}-otherwise`,
            [
              label(
                `case-${i}-otherwise-text`,
                cases.length > 1 ? "Otherwise" : "Always",
                13,
                { weight: 500 }
              ),
            ],
            "question",
            QUESTION_WIDTH
          ),
          across(`case-${i}-arrow`, "→"),
          answer(`case-${i}-then`),
        ],
        crossAlign: "center",
        gap: 12,
        id: `case-${i}`,
        type: "row",
        width: "fill",
      });
      return;
    }
    rows.push({
      children: [
        box(
          `case-${i}-if`,
          [
            {
              font: UI_FONT,
              id: `case-${i}-if-text`,
              lineHeight: 1.45,
              role: "paragraph",
              size: 14,
              text: c.if,
              type: "text",
              width: "fill",
            },
          ],
          "question",
          QUESTION_WIDTH
        ),
        across(`case-${i}-yes`, "Yes →"),
        answer(`case-${i}-then`),
      ],
      crossAlign: "center",
      gap: 12,
      id: `case-${i}`,
      type: "row",
      width: "fill",
    });
    if (i < cases.length - 1) {
      rows.push(
        arrow(`case-${i}-no`, "No ↓", {
          margin: { left: NO_INDENT },
        })
      );
    }
  });
  return {
    children: rows,
    gap: 8,
    id: "decision",
    type: "column",
    width: "fill",
  };
};

/** Short things side by side: the components it uses, the words it says. */
const chips = (id: string, items: readonly string[]): DesignNode => ({
  children: items.map(
    (item, i): DesignNode => ({
      children: [nameText(`${id}-${i}-text`, item, 13, { weight: 400 })],
      fill: WELL,
      id: `${id}-${i}`,
      padding: { bottom: 4, left: 10, right: 10, top: 4 },
      radius: 999,
      type: "row",
    })
  ),
  gap: 8,
  id,
  type: "row",
  width: "fill",
  wrap: true,
});

/** Do's or Don'ts: a card of lines under its word. */
const rules = (
  id: string,
  title: string,
  lines: readonly string[],
  mark: string
): DesignNode => ({
  border: { color: RULE, width: 1 },
  children: [
    nameText(`${id}-title`, title, 13, { weight: 600 }),
    ...lines.map((line, i) =>
      label(`${id}-${i}`, `${mark}  ${line}`, 13, {
        color: "currentColor",
        lineHeight: 1.5,
        width: "fill",
      })
    ),
  ],
  gap: 8,
  id,
  padding: 16,
  radius: 10,
  type: "column",
  width: "fill",
});

/** The pattern's own board: its situation, its decision, what it uses and says, Do and Don't. */
const patternSheet = (pattern: Pattern): Board => {
  const doDont: DesignNode[] = [
    ...(pattern.do?.length ? [rules("do", "Do", pattern.do, "✓")] : []),
    ...(pattern.dont?.length
      ? [rules("dont", "Don’t", pattern.dont, "✕")]
      : []),
  ];
  return {
    name: "pattern",
    root: {
      ...sheet(
        "pattern",
        [
          {
            children: [
              {
                font: UI_FONT,
                id: "heading",
                level: 2,
                lineHeight: 1.25,
                role: "heading",
                size: 26,
                text: pattern.name,
                tracking: "-0.02em",
                type: "text",
                weight: 600,
              },
              label("when", pattern.when, 15, {
                lineHeight: 1.5,
                width: "fill",
              }),
            ],
            gap: 6,
            id: "head",
            type: "column",
            width: "fill",
          },
          section("decision-section", "Decision", [decisionTree(pattern)]),
          ...(pattern.uses?.length
            ? [section("uses-section", "Uses", [chips("uses", pattern.uses)])]
            : []),
          ...(pattern.words?.length
            ? [
                section("words-section", "Words", [
                  chips("words", pattern.words),
                ]),
              ]
            : []),
          ...(doDont.length > 0
            ? [
                {
                  children: doDont,
                  gap: 16,
                  id: "do-dont",
                  type: "row",
                  width: "fill",
                } satisfies DesignNode,
              ]
            : []),
        ],
        SHEET_WIDTH,
        28
      ),
      padding: { bottom: 40, left: 40, right: 40, top: 36 },
    },
    title: "Pattern",
  };
};

/** An example page whose root is not there: the page it names, and why nothing is drawn. */
const missingExample = (page: string, i: number): DesignNode =>
  sheet(
    `example-${i}`,
    [
      nameText(`example-${i}-page`, page, 14),
      label(
        `example-${i}-why`,
        "No page of the designs is at this path: the pattern names one that moved or was never drawn.",
        13,
        { color: MUTED, width: "fill" }
      ),
    ],
    400,
    8
  );

/** A pattern's boards: the pattern, then its example pages, numbered in its order. */
export const patternBoards = (
  pattern: Pattern | undefined,
  examples: readonly DrawnExample[]
): Boards => {
  if (!pattern) {
    return { boards: [], direction: "row" };
  }
  // An example not read yet is not drawn: it comes in its place once it is.
  const drawn = (pattern.examples ?? []).flatMap((example, i): Board[] => {
    const page = examples.find((e) => e.page === example.page);
    const title = `${i + 1} · ${example.dont ? "✕ Don’t: " : ""}${example.caption}`;
    if (!page) {
      return [];
    }
    if (!page.root) {
      return [
        {
          name: `example-${i + 1}`,
          root: missingExample(example.page, i),
          title,
        },
      ];
    }
    return [
      {
        ...(page.defaults && { defaults: page.defaults }),
        name: `example-${i + 1}`,
        root: {
          ...page.root,
          height: page.height,
          width: page.width,
        } as DesignNode,
        ...(page.theme && { theme: page.theme }),
        title,
      },
    ];
  });
  return { boards: [patternSheet(pattern), ...drawn], direction: "row" };
};
