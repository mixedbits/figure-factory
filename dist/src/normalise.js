import { writeScript } from "./figurescript.js";
import { KindFailure, NO_KINDS } from "./kinds.js";
import { LIMITS } from "./limits.js";
import { Report } from "./report.js";
import { checkAgainst } from "./schema-check.js";
import { readSpec } from "./spec.js";
/**
 * The spec written the way the format has it, and what the reader had to say about it as given. A spec the reader
 * refuses is refused here, with the same errors.
 */
export function normalise(input) {
    return normaliseWith(input, NO_KINDS);
}
export function normaliseWith(input, kinds) {
    const report = new Report();
    report.writes = true;
    try {
        const read = readSpec(input, report, kinds);
        if (read === undefined || report.spec === undefined)
            return { ok: false, errors: report.errors, warnings: report.warnings };
        return { ok: true, spec: report.spec, warnings: report.warnings };
    }
    catch (error) {
        if (error instanceof KindFailure)
            return { ok: false, errors: [error.message], warnings: report.warnings };
        return { ok: false, errors: ["spec: could not be read"], warnings: [] };
    }
}
/** What is wrong with a spec as an instance of the schema: nothing when it is in the format's own form. */
export function checkSpec(value) {
    return checkWith(value, NO_KINDS);
}
export function checkWith(value, kinds) {
    try {
        return checkAgainst(kinds.schema, value);
    }
    catch {
        return ["spec: could not be checked"];
    }
}
/** Write validated data as FigureScript for a model or indented JSON for inspection. */
export function formatSpec(input, format = "figurescript") {
    return formatWith(input, format, NO_KINDS);
}
export function formatWith(input, format, kinds) {
    const result = normaliseWith(input, kinds);
    if (!result.ok)
        return result;
    const text = format === "json" ? JSON.stringify(result.spec, null, 2) : writeScript(result.spec, kinds);
    if (text.length > LIMITS.input) {
        return { ok: false, errors: [`spec: formatted text exceeds ${LIMITS.input} characters`], warnings: result.warnings };
    }
    return { ok: true, text, warnings: result.warnings };
}
