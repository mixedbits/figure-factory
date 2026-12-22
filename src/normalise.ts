import { writeScript } from "./figurescript.ts";
import { KindFailure, type Kinds, NO_KINDS } from "./kinds.ts";
import { LIMITS } from "./limits.ts";
import { Report } from "./report.ts";
import { checkAgainst } from "./schema-check.ts";
import { readSpec } from "./spec.ts";

/**
 * A spec as the format has it. The reader is lenient: it reads other spellings of keys and names, mends common
 * slips in the JSON, ignores what it does not know and leaves out what it cannot read. `normalise` gives back the
 * spec written the strict way, saying the same thing: the keys and names of the format, nothing the reader ignored,
 * no entry it left out.
 *
 * There is one reader. As it reads a spec to draw it, it writes down each value it accepts under the format's own
 * key (`reading.ts`), and what it has written down by the end is the strict form. So the strict form is exactly
 * what was read: drawing it gives the picture the spec given gives, and reading it again changes nothing.
 */

export type Normalised =
  | { ok: true; spec: Record<string, unknown>; /** What the reader ignored, left out, replaced or repaired. */ warnings: string[] }
  | { ok: false; errors: string[]; warnings: string[] };

/**
 * The spec written the way the format has it, and what the reader had to say about it as given. A spec the reader
 * refuses is refused here, with the same errors.
 */
export function normalise(input: unknown): Normalised {
  return normaliseWith(input, NO_KINDS);
}

export function normaliseWith(input: unknown, kinds: Kinds): Normalised {
  const report = new Report();
  report.writes = true;
  try {
    const read = readSpec(input, report, kinds);
    if (read === undefined || report.spec === undefined) return { ok: false, errors: report.errors, warnings: report.warnings };
    return { ok: true, spec: report.spec, warnings: report.warnings };
  } catch (error) {
    if (error instanceof KindFailure) return { ok: false, errors: [error.message], warnings: report.warnings };
    return { ok: false, errors: ["spec: could not be read"], warnings: [] };
  }
}

/** What is wrong with a spec as an instance of the schema: nothing when it is in the format's own form. */
export function checkSpec(value: unknown): string[] {
  return checkWith(value, NO_KINDS);
}

export function checkWith(value: unknown, kinds: Kinds): string[] {
  try {
    return checkAgainst(kinds.schema, value);
  } catch {
    return ["spec: could not be checked"];
  }
}

export type Formatted =
  | { ok: true; text: string; warnings: string[] }
  | { ok: false; errors: string[]; warnings: string[] };

/** Write validated data as FigureScript for a model or indented JSON for inspection. */
export function formatSpec(input: unknown, format: "figurescript" | "json" = "figurescript"): Formatted {
  return formatWith(input, format, NO_KINDS);
}

export function formatWith(input: unknown, format: "figurescript" | "json", kinds: Kinds): Formatted {
  const result = normaliseWith(input, kinds);
  if (!result.ok) return result;
  const text = format === "json" ? JSON.stringify(result.spec, null, 2) : writeScript(result.spec, kinds);
  if (text.length > LIMITS.input) {
    return { ok: false, errors: [`spec: formatted text exceeds ${LIMITS.input} characters`], warnings: result.warnings };
  }
  return { ok: true, text, warnings: result.warnings };
}
