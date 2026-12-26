/**
 * How a design system names its colour tokens (ADR 0007), one preset per system: **simple** roles
 * (`color-primary`, `color-muted-foreground`, shadcn's names) or **detailed** tokens by property
 * and meaning (`text-color-subtle`, `background-color-danger-subtle`, `border-color-focus`),
 * written in Tailwind v4's per-property namespaces so the code's classes read
 * `text-subtle`, `bg-danger-subtle`, `border-focus`. The system components read their colours by
 * role; in a detailed system each role is the detailed token this table names.
 */
import { Schema } from "effect";

export const TokenPreset = Schema.Literals(["simple", "detailed"]);
export type TokenPreset = typeof TokenPreset.Type;

/** The namespaces a detailed system's colours are in, each a group of its own. */
export const DETAILED_GROUPS = [
  { name: "Text", prefix: "text-color-" },
  { name: "Background", prefix: "background-color-" },
  { name: "Border", prefix: "border-color-" },
] as const;

/** Each role the system components read, and the detailed token it is in a detailed system. */
export const DETAILED_ROLES: Readonly<Record<string, string>> = {
  "color-accent": "background-color-neutral-hovered",
  "color-accent-foreground": "text-color-default",
  "color-background": "background-color-default",
  "color-border": "border-color-default",
  "color-card": "background-color-raised",
  "color-card-foreground": "text-color-default",
  "color-destructive": "background-color-danger-bold",
  "color-destructive-foreground": "text-color-inverse",
  "color-destructive-hover": "background-color-danger-bold-hovered",
  "color-foreground": "text-color-default",
  "color-info": "background-color-information-bold",
  "color-info-foreground": "text-color-information-inverse",
  "color-input": "border-color-input",
  "color-muted": "background-color-neutral",
  "color-muted-foreground": "text-color-subtle",
  "color-popover": "background-color-overlay",
  "color-popover-foreground": "text-color-default",
  "color-primary": "background-color-brand-bold",
  "color-primary-foreground": "text-color-on-brand",
  "color-primary-hover": "background-color-brand-bold-hovered",
  "color-ring": "border-color-focus",
  "color-secondary": "background-color-neutral",
  "color-secondary-foreground": "text-color-default",
  "color-secondary-hover": "background-color-neutral-hovered",
  "color-success": "background-color-success-bold",
  "color-success-foreground": "text-color-success-inverse",
  "color-warning": "background-color-warning-bold",
  "color-warning-foreground": "text-color-warning-inverse",
};

/**
 * A detailed token a system made before it existed may lack, and the one it reads meanwhile: a
 * status's own text on its fill, once the text on every bold fill.
 */
export const DETAILED_FALLBACKS: Readonly<Record<string, string>> = {
  "text-color-information-inverse": "text-color-inverse",
  "text-color-success-inverse": "text-color-inverse",
};

/** The detailed token a role is in a system with these tokens: its own, else its fallback. */
export const detailedTokenOf = (
  role: string,
  names: ReadonlySet<string>
): string | undefined => {
  const token = DETAILED_ROLES[role];
  if (token === undefined || names.has(token)) {
    return token;
  }
  const fallback = DETAILED_FALLBACKS[token];
  return fallback !== undefined && names.has(fallback) ? fallback : token;
};

/**
 * The token that gives a role its value in a design system with these tokens: the role's own, else,
 * in a detailed system, the detailed one it is; undefined where the system has neither.
 */
export const roleTokenOf = (
  { tokenPreset }: { readonly tokenPreset?: TokenPreset | undefined },
  role: string,
  names: ReadonlySet<string>
): string | undefined => {
  if (names.has(role)) {
    return role;
  }
  const token =
    tokenPreset === "detailed" ? detailedTokenOf(role, names) : undefined;
  return token !== undefined && names.has(token) ? token : undefined;
};

/**
 * The roles a design system may not have that the system components read for a state, each drawn
 * meanwhile as a mix of roles it has (ADR 0013): a colour system makes them, a hand-made system
 * may not. Read where the role is, so each theme mixes its own.
 */
export const ROLE_FALLBACKS: Readonly<Record<string, string>> = {
  "color-destructive-hover":
    "color-mix(in oklab, var(--color-destructive) 88%, black)",
  "color-primary-hover":
    "color-mix(in oklab, var(--color-primary) 88%, var(--color-background))",
  "color-secondary-hover":
    "color-mix(in oklab, var(--color-secondary) 85%, var(--color-foreground))",
};
