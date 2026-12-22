/**
 * The variable naming a skill folder of the person's own, read in place of the shipped one (ADR
 * 0022). Apart from what reads the skill (`source.ts`), as the server's entry asks it before it
 * loads anything.
 */
export const SKILL_DIR_ENV = "ULTRAPAINT_SKILL_DIR";
