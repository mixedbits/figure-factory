/**
 * Text measured without a DOM, from a table of advance widths (`widths.ts`, the widest of the fonts the theme's stack
 * may resolve to). A label measured here is never narrower than it is drawn, so what is laid out round it stays clear.
 */
export type Weight = 400 | 500 | 600;
/** The width of one line of `text` at `size` px. */
export declare function measure(text: string, size: number, weight?: Weight): number;
/** `text` cut to fit `max` px, ending in an ellipsis when cut. */
export declare function truncate(text: string, max: number, size: number, weight?: Weight): string;
/**
 * `text` broken at spaces into at most `maxLines` lines no wider than `max` px; the last line is cut with an ellipsis
 * if words are left over. A word wider than a line is cut too, never left to overflow.
 */
export declare function wrap(text: string, max: number, size: number, weight?: Weight, maxLines?: number): string[];
/** The widest of `lines`. */
export declare function widest(lines: readonly string[], size: number, weight?: Weight): number;
/**
 * A text from a spec as it will be shown: control characters and the characters that reorder or hide text are
 * dropped, runs of white space become one space, and it is cut to `limit` characters.
 */
export declare function cleanText(raw: string, limit: number): string;
/** `text` without any half of a surrogate pair that has lost its other half. */
export declare function wellFormed(text: string): string;
