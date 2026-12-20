import { REGULAR_WIDTHS, SEMIBOLD_WIDTHS } from "./widths.js";
/** Width of a character outside the table, in thousandths of an em: most Latin letters with marks, Greek, Cyrillic. */
const OTHER_WIDTH = 640;
/** Width of a full-width character (CJK, emoji). */
const WIDE_WIDTH = 1040;
function charWidth(code, table) {
    if (code >= 32 && code < 127)
        return table[code - 32] ?? OTHER_WIDTH;
    // Combining marks sit on the letter before them.
    if (code >= 0x300 && code < 0x370)
        return 0;
    if (code >= 0x2e80)
        return WIDE_WIDTH;
    return OTHER_WIDTH;
}
/** The width of one line of `text` at `size` px. */
export function measure(text, size, weight = 400) {
    const table = weight >= 500 ? SEMIBOLD_WIDTHS : REGULAR_WIDTHS;
    let total = 0;
    for (const ch of text)
        total += charWidth(ch.codePointAt(0) ?? 0, table);
    return (total * size * trackingAt(size)) / 1000;
}
/**
 * How much wider than the table text is set at `size`. The table was measured at a large size, and a system font
 * spaces its letters further apart the smaller it is set (up to 7% at 10.5 px); without this a wrapped caption
 * runs past the width it was wrapped to.
 */
function trackingAt(size) {
    const below = Math.max(0, 16.5 - size);
    return 1 + below * 0.0115;
}
/** `text` cut to fit `max` px, ending in an ellipsis when cut. */
export function truncate(text, max, size, weight = 400) {
    if (measure(text, size, weight) <= max)
        return text;
    const chars = [...text];
    while (chars.length > 1 && measure(chars.join("") + "…", size, weight) > max)
        chars.pop();
    return chars.join("").trimEnd() + "…";
}
/**
 * `text` broken at spaces into at most `maxLines` lines no wider than `max` px; the last line is cut with an ellipsis
 * if words are left over. A word wider than a line is cut too, never left to overflow.
 */
export function wrap(text, max, size, weight = 400, maxLines = 2) {
    // Nearly every text fits on its line. One from a spec is already clean, so it is then its own only line.
    if (text !== "" && measure(text, size, weight) <= max && !UNTIDY.test(text))
        return [text];
    const words = text.split(/\s+/).filter((w) => w.length > 0);
    const lines = [];
    let line = "";
    for (let k = 0; k < words.length; k++) {
        const word = words[k] ?? "";
        const joined = line === "" ? word : line + " " + word;
        if (measure(joined, size, weight) <= max) {
            line = joined;
            continue;
        }
        if (lines.length === maxLines - 1) {
            // No line left for the rest: everything remaining goes on this one, cut to fit.
            const rest = [joined, ...words.slice(k + 1)].join(" ");
            lines.push(truncate(rest, max, size, weight));
            return lines;
        }
        if (line !== "")
            lines.push(truncate(line, max, size, weight));
        line = word;
    }
    if (line !== "")
        lines.push(truncate(line, max, size, weight));
    return lines;
}
/** White space that wrapping would tidy away: at either end, doubled, or not a plain space. */
const UNTIDY = /^\s|\s$|\s\s|[^\S ]/;
/** The widest of `lines`. */
export function widest(lines, size, weight = 400) {
    let w = 0;
    for (const line of lines)
        w = Math.max(w, measure(line, size, weight));
    return w;
}
/**
 * A text from a spec as it will be shown: control characters and the characters that reorder or hide text are
 * dropped, runs of white space become one space, and it is cut to `limit` characters.
 */
export function cleanText(raw, limit) {
    // Most text is short, plain and already tidy.
    if (raw.length <= limit && PLAIN.test(raw))
        return raw;
    // Cut first: nothing past this could be kept, and what is cleaned is then never much longer than what is shown.
    const near = raw.length > limit * CUT_AHEAD ? raw.slice(0, limit * CUT_AHEAD) : raw;
    const visible = near.replace(UNSEEN, " ");
    const collapsed = withoutLooseJoiners(visible.replace(/\s+/g, " ").trim());
    const chars = [...collapsed];
    if (chars.length <= limit)
        return collapsed;
    // Cut between two characters a joiner held together, the text does not end in the joiner.
    const kept = chars.slice(0, limit - 1).join("").replace(JOINERS_AT_END, "").trimEnd();
    return kept + "…";
}
/**
 * The two characters that are not seen and that letters need: the joiner that makes one emoji of several and the
 * non-joiner that Persian and other scripts spell with. They are kept where they stand between two characters,
 * and nowhere else: at an end of a text or beside a space one joins nothing.
 */
const JOINERS = "\u200c\u200d";
const LOOSE_JOINERS = new RegExp(`(^| )[${JOINERS}]+|[${JOINERS}]+(?= |$)`, "g");
const JOINERS_AT_END = new RegExp(`[${JOINERS}]+$`);
const ANY_JOINER = new RegExp(`[${JOINERS}]`);
function withoutLooseJoiners(text) {
    if (!ANY_JOINER.test(text))
        return text;
    // Taking one out may bring two spaces together, or leave one at an end.
    return text.replace(LOOSE_JOINERS, "$1").replace(/ +/g, " ").trim();
}
/** How many times its limit a text is cut to before it is cleaned: room for what cleaning takes out. */
const CUT_AHEAD = 8;
/**
 * Every character that is not seen as itself, by its Unicode class and not by a list: control and format
 * characters (the ones that reorder or hide text among them), tags, fillers that take up no room or look like
 * a space, line and paragraph separators, characters not assigned or for private use, and half a surrogate pair.
 * U+2800, a braille pattern of no dots, is the one blank no class names. The two joiners letters need are left
 * for `withoutLooseJoiners`.
 */
const UNSEEN = /(?![\u200c\u200d])[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}\u2800]/gu;
/** Half a surrogate pair, which is no character at all and makes text that cannot be encoded. */
const HALF_PAIR = /\p{Cs}/gu;
const ANY_SURROGATE = /[\ud800-\udfff]/;
/** `text` without any half of a surrogate pair that has lost its other half. */
export function wellFormed(text) {
    if (!ANY_SURROGATE.test(text))
        return text;
    return text.replace(HALF_PAIR, "");
}
/** Printable ASCII with single spaces inside and none at the ends: text that cleaning would leave as it is. */
const PLAIN = /^(?:[\x21-\x7e]+(?: [\x21-\x7e]+)*)?$/;
