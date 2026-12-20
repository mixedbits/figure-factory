import { Report } from "./report.js";
import { FIGURE_SCHEMA } from "./schema.js";
import { checkAgainst } from "./schema-check.js";
import { readSpec } from "./spec.js";
/**
 * The spec written the way the format has it, and what the reader had to say about it as given. A spec the reader
 * refuses is refused here, with the same errors.
 */
export function normalise(input) {
    const report = new Report();
    report.writes = true;
    try {
        const read = readSpec(input, report);
        if (read === undefined || report.spec === undefined)
            return { ok: false, errors: report.errors, warnings: report.warnings };
        return { ok: true, spec: report.spec, warnings: report.warnings };
    }
    catch {
        return { ok: false, errors: ["spec: could not be read"], warnings: [] };
    }
}
/** What is wrong with a spec as an instance of the schema: nothing when it is in the format's own form. */
export function checkSpec(value) {
    try {
        return checkAgainst(FIGURE_SCHEMA, value);
    }
    catch {
        return ["spec: could not be checked"];
    }
}
