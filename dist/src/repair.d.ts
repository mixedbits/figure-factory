/**
 * Reading JSON a model wrote. Most of it parses as it is. When it does not, the commonest slips are mended as text
 * and the result is parsed again by `JSON.parse` like any other: nothing here is evaluated or run, and the mended
 * text passes the same validation afterwards. What is mended:
 *
 * - prose or a fenced block around the JSON: the object inside is taken;
 * - a comma before a closing bracket;
 * - a `"key": value` pair written inside an array (`"ellipse":[40,30,6,3,"rot":30]`): it is moved out to the object
 *   the array belongs to, where the pair was meant to be.
 *
 * Each step is one pass over the text with a bounded depth, so the work is linear in the input whatever it holds.
 */
export interface ReadJson {
    ok: true;
    value: unknown;
    /** What was mended, in words for whoever wrote the text; empty when it parsed as written. */
    repairs: string[];
}
export interface BadJson {
    ok: false;
    /** Where and why the text stops being JSON, on one line. */
    message: string;
}
/** Parses `text` as JSON, mending the commonest slips first when it does not parse as written. */
export declare function readJson(text: string): ReadJson | BadJson;
