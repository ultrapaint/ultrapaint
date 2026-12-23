/**
 * Each system component's default look as data (ADR 0015): a system component's file in
 * the design document's own style fields, over the design system's tokens (`$radius-md`). Its
 * colours are its own variables (`$button-fill`), each pointed at a role of the colour system
 * (`color-primary`, ADR 0013), so a project points one elsewhere without touching its parts.
 * `look.ts` draws them under the project's files; taking a system component's look over starts
 * the project's file from its default, so the designer edits real values. What a file cannot say
 * stays in its family's `layout.ts`: positioning, a dialog's sheet on a narrow frame, animations and a focus
 * outline. A value may be any CSS.
 */
import type { SystemComponentFile } from "@ultrapaint/contracts/components";
import type { ComponentLook } from "@ultrapaint/design-document/component-look";
import {
  SYSTEM_COMPONENTS,
  type SystemComponentMeta,
  systemComponentOf,
  systemMetaIn,
} from "./catalogue.ts";
import { BASICS_LOOKS } from "./families/basics/looks.ts";
import { CHOICES_LOOKS } from "./families/choices/looks.ts";
import { CONTENT_LOOKS } from "./families/content/looks.ts";
import { DATES_LOOKS } from "./families/dates/looks.ts";
import { FIELDS_LOOKS } from "./families/fields/looks.ts";
import type { Look } from "./families/looks-kit.ts";
import { MENUS_LOOKS } from "./families/menus/looks.ts";
import { NAVIGATION_LOOKS } from "./families/navigation/looks.ts";
import { OVERLAYS_LOOKS } from "./families/overlays/looks.ts";
import { PANES_LOOKS } from "./families/panes/looks.ts";
import { PICKERS_LOOKS } from "./families/pickers/looks.ts";

/** Every default look, by its system component's name, family by family (`families/`). */
const LOOKS: Readonly<Record<string, Look>> = {
  ...BASICS_LOOKS,
  ...FIELDS_LOOKS,
  ...CHOICES_LOOKS,
  ...PICKERS_LOOKS,
  ...DATES_LOOKS,
  ...NAVIGATION_LOOKS,
  ...CONTENT_LOOKS,
  ...PANES_LOOKS,
  ...OVERLAYS_LOOKS,
  ...MENUS_LOOKS,
};

const fileOf = (meta: SystemComponentMeta): SystemComponentFile => {
  const look = LOOKS[meta.name] ?? { base: {}, colors: {} };
  return {
    base: look.base,
    ...(Object.keys(look.colors).length > 0 && { colors: look.colors }),
    name: meta.name,
    origin: "system",
    states: look.states ?? {},
    variants: look.variants ?? {},
    ...(look.variantStates && { variantStates: look.variantStates }),
    version: 1,
  };
};

/** Every system component's default look, as its file. */
export const SYSTEM_DEFAULTS: readonly SystemComponentFile[] =
  SYSTEM_COMPONENTS.map(fileOf);

const byName = new Map(SYSTEM_DEFAULTS.map((s) => [s.name, s]));

/** A system component's default look, as its file; undefined for a name that is no system component. */
export const defaultLookOf = (
  component: string
): SystemComponentFile | undefined => byName.get(component);

/**
 * The members the built-in set gained after projects could take a look over, by component and
 * axis (ADR 0015): Badge's statuses. A look written before one came styles its base over the
 * default look's layer, so it would draw the new member in the base's colours.
 */
const LATER_MEMBERS: Readonly<
  Record<string, Readonly<Record<string, readonly string[]>>>
> = {
  Badge: { variant: ["warning", "success", "info"] },
};

/**
 * A look's variant styles, with each later member it does not style as the default look styles
 * it (ADR 0015): a look that never styled `warning` draws it in the warning role, as a project
 * with no look does. A member it styles is its own, as any is.
 */
const withLaterMembers = (
  file: SystemComponentFile
): SystemComponentFile["variants"] => {
  const later = LATER_MEMBERS[file.name];
  const defaults = byName.get(file.name)?.variants;
  if (!(later && defaults)) {
    return file.variants;
  }
  const { variants } = file;
  return {
    ...variants,
    ...Object.fromEntries(
      Object.entries(later).map(([axis, members]) => [
        axis,
        {
          ...Object.fromEntries(
            members.flatMap((member) => {
              const style = defaults[axis]?.[member];
              return style ? [[member, style]] : [];
            })
          ),
          ...variants[axis],
        },
      ])
    ),
  };
};

/**
 * A system component's file as it is drawn: its fields, with its parts from the catalogue, the
 * member each axis starts in as the file's members make it (ADR 0015), the later members it
 * does not style as the default look draws them (ADR 0015), and the role each colour variable
 * points at, the default look's where the file points none (ADR 0013). Undefined for a name that
 * is no system component.
 */
export const lookOf = (
  file: SystemComponentFile
): ComponentLook | undefined => {
  const meta = systemComponentOf(file.name);
  if (!meta) {
    return undefined;
  }
  return {
    base: file.base,
    colors: { ...defaultLookOf(file.name)?.colors, ...file.colors },
    component: file.name,
    defaults: Object.fromEntries(
      Object.entries(systemMetaIn(meta, file).variants).flatMap(
        ([axis, members]) =>
          members[0] === undefined ? [] : [[axis, members[0]]]
      )
    ),
    hidden: file.hidden,
    parts: meta.slots.map((s) => s.name),
    partsWithin: meta.partsWithin,
    pointedByPart: meta.pointedByPart,
    states: file.states,
    variantStates: file.variantStates,
    variants: withLaterMembers(file),
  };
};

/** The looks of the files that are a system component's, as they are drawn. */
export const looksOf = (
  files: readonly SystemComponentFile[]
): ComponentLook[] =>
  files.flatMap((file) => {
    const look = lookOf(file);
    return look ? [look] : [];
  });
