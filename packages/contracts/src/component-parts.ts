/**
 * What an app component's properties and slots name in its tree (ADR 0015), and what they name
 * instead after an edit that puts other nodes in one's place.
 */
import { Schema } from "effect";

/**
 * Where a property's value goes in an app component's tree: a node's own field for the
 * property's kind (a text's text, an instance's text, a node's visibility, an image's source),
 * or, with `prop`, a property of the component instance the node is.
 */
export const PropertyTarget = Schema.Struct({
  node: Schema.String,
  prop: Schema.optional(Schema.String),
});
export type PropertyTarget = typeof PropertyTarget.Type;

/**
 * What names a nested instance of a component names once it is detached, whose layers take its
 * place: the component's properties and slots, and the instance overrides of its layers in every
 * document that places the component. A target of the instance that is not in it goes with the
 * instance, as a slot does without `slot`: the file lets go of what names a node its tree no
 * longer has.
 */
export const PartsMoved = Schema.Struct({
  /** What each of its component's layers became, by its id there. */
  layers: Schema.Record(Schema.String, Schema.String),
  /** The instance. */
  node: Schema.String,
  /** The container that holds what the instance's default slot did, which a slot it was becomes. */
  slot: Schema.optional(Schema.String),
  /** What each property that set the instance sets in its layers, in place of it. */
  targets: Schema.Array(
    Schema.Struct({
      property: Schema.String,
      to: Schema.Array(PropertyTarget),
    })
  ),
});
export type PartsMoved = typeof PartsMoved.Type;
