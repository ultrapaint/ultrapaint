/**
 * A reference: a screen someone made well, that the agents are asked to make again from its
 * content alone. `reference.json` says where it is and why it is worth learning from; `capture/`
 * holds its pictures and its text, and `brief.md` what the agent is told.
 *
 * A reference is a site (`url`), a picture (`image`: a shot from a gallery such as Gallery H), or
 * neither (a prototype, a logged-in dashboard), captured by hand: its pictures go in `capture/`
 * under the names `capture` would give them.
 */

import path from "node:path";
import { Effect, Schema } from "effect";
import { EvalsConfig } from "./config.ts";
import { listDir, readJson } from "./layout.ts";

export const Viewport = Schema.Struct({
  /** The window's height: what is seen before scrolling. */
  height: Schema.Number,
  name: Schema.String,
  width: Schema.Number,
});
export type Viewport = typeof Viewport.Type;

/** Where every reference and every generated page is looked at. */
export const VIEWPORTS: readonly Viewport[] = [
  { height: 900, name: "desktop", width: 1440 },
  { height: 844, name: "mobile", width: 390 },
];

export const ViewportName = Schema.Literals(["desktop", "mobile"]);
export type ViewportName = typeof ViewportName.Type;

const SCREEN_NAME_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const Reference = Schema.Struct({
  /**
   * What the brief hands the agent: the screen's words as written (`copy`, the default), or its
   * facts alone (`facts`): who it is for, what it offers, its figures and its sections, with the
   * headings, eyebrows, taglines and button words left to the agent, so the words an agent writes
   * by habit (an eyebrow, a stock phrase) can be counted. A `fresh` brief is written by hand from
   * an invented product's facts, with no screen behind it (ADR 0082): it has no `capture/`, and
   * its designs are judged against each other alone.
   */
  brief: Schema.optional(Schema.Literals(["copy", "facts", "fresh"])),
  /**
   * The product, or design system, the screen belongs to: references of one family share one
   * extracted design system and one library to compose with.
   */
  family: Schema.optional(Schema.String),
  /** Selectors removed before the pictures are taken: cookie banners, chat bubbles. */
  hide: Schema.optional(Schema.Array(Schema.String)),
  /** The picture the reference is, for a shot: downloaded by `capture`, as the desktop fold. */
  image: Schema.optional(Schema.String),
  /** landing, dashboard, app, settings, form…: what kind of screen it is, for the report. */
  kind: Schema.String,
  name: Schema.String,
  /**
   * The screens of a fresh brief that is a short flow, in their order (ADR 0101): the agent shows
   * each at `?screen=<name>`, the first at the bare address too, and each is photographed there,
   * so the judges see the whole flow and not its first screen alone.
   */
  screens: Schema.optional(
    Schema.Array(
      Schema.Struct({
        /**
         * A word for the address and the pictures' names: `account`, `bank-connected`. Lower-case
         * letters, digits and hyphens, so it is safe in both.
         */
        name: Schema.String.check(Schema.isPattern(SCREEN_NAME_RE)),
        /** The screen and the state it is drawn in, as the brief says it. */
        what: Schema.String,
      })
    )
  ),
  /** Where it was found: the shot's page, for a person to look at. */
  source: Schema.optional(Schema.String),
  /** The site, for a reference `capture` takes from the web. */
  url: Schema.optional(Schema.String),
  /**
   * The viewports it shows, and the agent designs for: both by default. A shot shows one, so a
   * phone design asked for would have nothing to be compared with.
   */
  viewports: Schema.optional(Schema.Array(ViewportName)),
  /** Milliseconds to wait after loading, for what arrives late. */
  waitMs: Schema.optional(Schema.Number),
  /** What makes it good: what the judge should look at first. */
  why: Schema.String,
});
export type Reference = typeof Reference.Type;

export interface LoadedReference extends Reference {
  readonly id: string;
}

/** A reference's family: its own id when it names none. */
export const familyOf = (reference: LoadedReference) =>
  reference.family ?? reference.id;

/** The viewports a reference is designed and judged at. */
export const viewportsOf = (reference: Reference): readonly Viewport[] =>
  VIEWPORTS.filter(
    (v) =>
      reference.viewports === undefined ||
      reference.viewports.some((name) => name === v.name)
  );

/** The address a flow's screen is shown at, from the app's root: `?screen=bank-connected`. */
export const screenQuery = (name: string) =>
  `?screen=${encodeURIComponent(name)}`;

/**
 * What the agent is told of a flow's screens, after its brief: where each is shown, for its
 * pictures. Nothing for a brief of one screen, whose prompt stays as it was.
 */
export const describeScreens = (reference: Reference) =>
  reference.screens === undefined || reference.screens.length === 0
    ? ""
    : [
        "",
        "",
        `It is ${reference.screens.length} screens. Show each in the state named here at its own address, the first at the bare address too, so each can be opened alone; moving through the flow still works:`,
        ...reference.screens.map(
          (s) => `- \`${screenQuery(s.name)}\`: ${s.what}`
        ),
      ].join("\n");

/** "a desktop window 1440 wide and a phone 390 wide", for the prompts. */
export const describeViewports = (viewports: readonly Viewport[]) =>
  viewports
    .map((v) =>
      v.name === "mobile"
        ? `a phone ${v.width} wide`
        : `a desktop window ${v.width} wide`
    )
    .join(" and ");

export const loadReference = Effect.fn("loadReference")(function* (id: string) {
  const { data } = yield* EvalsConfig;
  const reference = yield* readJson(
    Reference,
    path.join(data.referenceDir(id), "reference.json")
  );
  return { ...reference, id } satisfies LoadedReference;
});

/** The references asked for, or every one there is. */
export const loadReferences = Effect.fn("loadReferences")(function* (
  ids: readonly string[]
) {
  const { data } = yield* EvalsConfig;
  const all = ids.length > 0 ? ids : yield* listDir(data.references);
  return yield* Effect.forEach(all, loadReference);
});
