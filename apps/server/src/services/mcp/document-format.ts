/**
 * The document format as `get_document_format` gives it, a part at a time (ADR 0003): an index that
 * names the parts and the fields of each, then the JSON Schema of a part an agent asks for. A page's
 * parts are its types of node, with the fields that are theirs alone, and what every node shares
 * (`box`, `animation`, `pageChange`); the design system's are its keys, and `edits` the operations
 * on it. All of it is read off the schemas the files decode with.
 */
import type { JsonValue } from "@ultrapaint/contracts/base";
import { DesignSystem } from "@ultrapaint/contracts/design-system";
import { DesignSystemEdit } from "@ultrapaint/contracts/design-system-edit";
import {
  type DesignNode,
  NODE_FIELDS,
  PageDocument,
} from "@ultrapaint/contracts/document";
import { type JsonSchema, Predicate, Schema } from "effect";
import { compactSchema } from "../threads/compact-schema.ts";
import { once } from "../threads/task-text.ts";
import { asJson } from "./tool-helpers.ts";

type Json = JsonSchema.JsonSchema;

/** The two formats an agent writes: a page's file and `design-system.json`. */
export type FormatKind = "design-system" | "page";

/** A part of a format: its fields as the index lists them, and its schema when it is asked for. */
interface FormatPart {
  readonly fields: readonly string[];
  /** Whether the file must have it. */
  readonly required?: boolean;
  readonly schema: () => Json;
}

interface Format {
  /** What the index says of the file the parts make. */
  readonly about: string;
  readonly parts: ReadonlyMap<string, FormatPart>;
}

/** An object's schema as the generator writes one. */
interface ObjectSchema {
  readonly properties: Readonly<Record<string, Json>>;
  readonly required?: readonly string[];
}

const REF_RE = /^#\/\$defs\//;

/** The schemas of a document, a reference among them followed to what it names. */
const readerOf = (definitions: Readonly<Record<string, Json>>) => {
  const read = (schema: unknown): Record<string, unknown> => {
    if (!Predicate.isObject(schema)) {
      return {};
    }
    return typeof schema.$ref === "string"
      ? read(definitions[schema.$ref.replace(REF_RE, "")])
      : (schema as Record<string, unknown>);
  };
  return read;
};

/** The definitions a schema refers to, and those they do. */
const definitionsOf = (
  schema: unknown,
  definitions: Readonly<Record<string, Json>>
): Record<string, Json> => {
  const used: Record<string, Json> = {};
  const look = (value: unknown): void => {
    if (Array.isArray(value)) {
      value.forEach(look);
    } else if (Predicate.isObject(value)) {
      if (typeof value.$ref === "string") {
        const name = value.$ref.replace(REF_RE, "");
        const found = definitions[name];
        if (found !== undefined && used[name] === undefined) {
          used[name] = found;
          look(found);
        }
      }
      Object.values(value).forEach(look);
    }
  };
  look(schema);
  return used;
};

/** A name as the index gives it: starred when the file must have it. */
const starred = (name: string, required = false) =>
  required ? `${name}*` : name;

/** The parts too long to be read with the rest of what every node may have. */
const APART = ["animation", "pageChange"] as const;

/** What a node says of itself or holds: in each type's own part, the same in all. */
const STRUCTURE = ["at", "children", "id", "type"];

const pageFormat = (): Format => {
  const { definitions, schema } = Schema.toJsonSchemaDocument(PageDocument);
  const read = readerOf(definitions);
  const nodeOf = (type: DesignNode["type"]): ObjectSchema => {
    const members = read(definitions.DesignNode).anyOf as unknown[];
    const found = members
      .map(read)
      .find((member) =>
        (
          member.properties as { type: { enum?: readonly string[] } }
        ).type.enum?.includes(type)
      );
    // The page is the document's root, and one of the union's too.
    return (found ??
      read(
        (schema as unknown as ObjectSchema).properties.root
      )) as unknown as ObjectSchema;
  };
  const box = [...NODE_FIELDS.group.own].filter((f) => !STRUCTURE.includes(f));
  const group = nodeOf("group");
  /** Whether a type has a field of the box as its own: a vector's `fill` paints its paths. */
  const isItsOwn = (node: ObjectSchema, field: string) =>
    JSON.stringify(node.properties[field]) !==
    JSON.stringify(group.properties[field]);
  const compact = (part: Json) =>
    compactSchema({
      definitions: definitionsOf(part, definitions),
      schema: part,
    });
  const objectOf = (
    from: ObjectSchema,
    names: readonly string[],
    said: Readonly<Record<string, Json>> = {}
  ): Json => ({
    properties: Object.fromEntries(
      names.map((name) => [name, said[name] ?? from.properties[name] ?? {}])
    ),
    required: names.filter((name) => from.required?.includes(name)),
    type: "object",
  });
  /** A type's own fields, what it holds and its breakpoints said in words: the rest is `box`'s. */
  const nodePart = (type: DesignNode["type"]): FormatPart => {
    const node = nodeOf(type);
    const { at, own } = NODE_FIELDS[type];
    const names = [...own].filter((f) => !box.includes(f) || isItsOwn(node, f));
    const never = box.filter((f) => !at.has(f));
    const theirs = names.filter((f) => at.has(f));
    return {
      fields: names
        .filter((f) => !STRUCTURE.includes(f))
        .map((f) => starred(f, node.required?.includes(f))),
      schema: () =>
        compact(
          objectOf(node, names, {
            at: {
              description: `Fields that differ from a breakpoint of the design system on, by its name: {"md": {"padding": "$spacing-6"}}. Mobile-first: the node's own fields are the smallest screen's. It takes ${[...theirs, "box's fields"].join(", ")}; never ${never.join(", ")}.`,
              type: "object",
            },
            children: {
              description: "Nodes, of any type but page.",
              type: "array",
            },
            id: { type: "string" },
          })
        ),
    };
  };
  const types = Object.keys(NODE_FIELDS) as DesignNode["type"][];
  const holding = types.filter((type) => NODE_FIELDS[type].own.has("children"));
  const partOfItsOwn = (name: (typeof APART)[number]): [string, FormatPart] => [
    name,
    { fields: [], schema: () => compact(objectOf(group, [name])) },
  ];
  return {
    about: `A page's file is {"version": 1, "root": a page node}. Every node has an id and a type; ${holding.join(", ")} hold children (a vector the shapes it combines); each may set fields from a breakpoint on, in at. A node takes the fields of its type and box's (* required):`,
    parts: new Map<string, FormatPart>([
      ...types.map((type): [string, FormatPart] => [type, nodePart(type)]),
      [
        "box",
        {
          fields: box,
          schema: () =>
            compact(
              objectOf(
                group,
                box,
                Object.fromEntries(
                  APART.map((name) => [
                    name,
                    { description: `Its schema is the part ${name}.` },
                  ])
                )
              )
            ),
        },
      ],
      ...APART.map(partOfItsOwn),
    ]),
  };
};

const designSystemFormat = (): Format => {
  const { definitions, schema } = Schema.toJsonSchemaDocument(DesignSystem);
  const { properties, required } = readerOf(definitions)(
    schema
  ) as unknown as ObjectSchema;
  const edits = Schema.toJsonSchemaDocument(Schema.Array(DesignSystemEdit));
  return {
    about:
      "design-system.json is an object of the parts below but edits (* required). write_design_system takes it whole, or in edits a list of operations:",
    parts: new Map<string, FormatPart>([
      ...Object.entries(properties).map(
        ([name, property]): [string, FormatPart] => [
          name,
          {
            fields: [],
            required: required?.includes(name),
            schema: () =>
              compactSchema({
                definitions: definitionsOf(property, definitions),
                schema: {
                  properties: { [name]: property },
                  required: required?.includes(name) ? [name] : [],
                  type: "object",
                },
              }),
          },
        ]
      ),
      [
        "edits",
        {
          fields: DesignSystemEdit.members.map(
            (member) => member.fields.op.literal
          ),
          schema: () => compactSchema(edits),
        },
      ],
    ]),
  };
};

const FORMATS: Readonly<Record<FormatKind, () => Format>> = {
  "design-system": once(designSystemFormat),
  page: once(pageFormat),
};

/** A format's parts and the fields of each, one line a part, and how one is asked for. */
export const formatIndex = (kind: FormatKind): string => {
  const { about, parts } = FORMATS[kind]();
  const whole = [...parts].flatMap(([name, { fields, required }]) =>
    fields.length > 0 ? [] : [starred(name, required)]
  );
  const lines = [...parts].flatMap(([name, { fields }]) =>
    fields.length > 0 ? [`- ${name}: ${fields.join(", ")}`] : []
  );
  return `${about}\n${[...lines, `- ${whole.join(", ")}`].join("\n")}\nA part's JSON Schema: part, one name or several with commas ("${kind === "page" ? "text, box" : "colors, typography"}").`;
};

/** The schemas of the parts named, commas between them, or what is no part of the format. */
export const formatParts = (
  kind: FormatKind,
  asked: string
):
  | { readonly refused: string }
  | { readonly schemas: Readonly<Record<string, JsonValue>> } => {
  const { parts } = FORMATS[kind]();
  const names = asked
    .split(",")
    .map((name) => name.trim())
    .filter((name) => name !== "");
  const unknown = names.filter((name) => !parts.has(name));
  return unknown.length > 0 || names.length === 0
    ? {
        refused: `no part ${unknown.join(", ") || JSON.stringify(asked)}; the parts are ${[...parts.keys()].join(", ")}`,
      }
    : {
        schemas: Object.fromEntries(
          names.map((name) => [name, asJson(parts.get(name)?.schema())])
        ),
      };
};
