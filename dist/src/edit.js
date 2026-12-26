import { LIMITS } from "./limits.js";
/**
 * Fixing a figure by its lines. A model shown a FigureScript drawing with its lines numbered (`numberLines`) can
 * answer with only the lines that change, not the whole drawing again, and `editLines` puts them in. It works on
 * text alone: what comes out is a script like any other, read by the one reader with the same limits.
 */
/** What a model is told about it: for a host to put in its instructions, beside a script with numbered lines. */
export const EDIT_HELP = `Fix by line number, one change a line, numbered as given:
\`3: node a "New label"\` replaces line 3, \`3:\` alone removes it, \`3+: edge a b\` adds a line after line 3 (repeat it to add more).
Write each changed line whole. Lines you don't name stay as they are.`;
const EDIT = /^(\d{1,6})(\+?):(.*)$/;
/** The script as the reader counts its lines, so that a number here is the one its errors name: trimmed, and out of its fence. */
function asRead(script) {
    const text = script.trim();
    const fence = /^```figurescript[ \t]*\r?\n/i.exec(text);
    return fence && text.endsWith("\n```") ? text.slice(fence[0].length, -3).trim() : text;
}
/** The script as a model is shown it: each line after its number, counted from 1. */
export function numberLines(script) {
    return asRead(script).split("\n").map((line, i) => `${i + 1}: ${line}`).join("\n");
}
/**
 * The script with the changes put in. All of them count from the script as given, in whatever order they come. A line
 * that is no change, a number the script has no line for, or a line changed twice refuses the lot: half a fix is none.
 * Whether the result draws is for `renderFigure` to say.
 */
export function editLines(script, edits) {
    if (script.length > LIMITS.input || edits.length > LIMITS.input)
        return { ok: false, error: "edit: too long" };
    const lines = asRead(script).split("\n");
    const changed = new Map();
    const added = new Map();
    for (const [i, raw] of edits.split("\n").entries()) {
        const line = raw.trim();
        if (line === "")
            continue;
        const match = EDIT.exec(line);
        const at = match ? Number(match[1]) : 0;
        const row = match ? match[3].trim() : "";
        const adds = match !== null && match[2] === "+";
        if (at < 1 || (adds && row === ""))
            return { ok: false, error: `edit line ${i + 1}: expected a line number, a colon and the new line` };
        if (at > lines.length)
            return { ok: false, error: `edit line ${i + 1}: the figure has ${lines.length} lines` };
        if (adds) {
            const rows = added.get(at);
            if (rows)
                rows.push(row);
            else
                added.set(at, [row]);
            continue;
        }
        if (changed.has(at))
            return { ok: false, error: `edit line ${i + 1}: line ${at} is changed twice` };
        changed.set(at, row === "" ? undefined : row);
    }
    if (changed.size === 0 && added.size === 0)
        return { ok: false, error: "edit: no changes" };
    const text = lines.flatMap((line, i) => {
        const kept = changed.has(i + 1) ? changed.get(i + 1) : line;
        return [...(kept === undefined ? [] : [kept]), ...(added.get(i + 1) ?? [])];
    }).join("\n");
    return text.length > LIMITS.input ? { ok: false, error: "edit: too long" } : { ok: true, text };
}
