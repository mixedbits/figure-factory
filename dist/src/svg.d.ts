/**
 * Writing SVG as text. Only two things from a spec ever reach the output: text, through `esc`, and numbers, through
 * `n`. Every tag, attribute name, colour and path is the engine's own, so a spec cannot add markup, a link or a style.
 */
/** `text` safe as SVG text or an attribute value: markup characters escaped, control characters dropped. */
export declare function esc(text: string): string;
/** A number for an attribute: two decimals at most, and never `NaN` or `Infinity`. */
export declare function n(value: number): string;
/**
 * A coordinate of a dense outline (an illustration's shapes): one decimal, which is below what the eye can see at
 * the sizes drawn and keeps a figure of many curves small.
 */
export declare function n1(value: number): string;
export interface Pt {
    x: number;
    y: number;
}
export interface Box {
    x: number;
    y: number;
    w: number;
    h: number;
}
/** A rounded rectangle as a path: lets one element carry corners of any radius, clamped to the box. */
export declare function roundedRect(x: number, y: number, w: number, h: number, r: number): string;
/**
 * A path through `pts` with each corner rounded by `radius`, or by less where a segment is too short for it. Used for
 * square-routed edges and for polygons with soft corners (`closed`).
 */
export declare function roundedPath(pts: readonly Pt[], radius: number, closed?: boolean): string;
/** A short deterministic id from `text`, so two figures on one page never share a gradient or filter id. */
export declare function hashId(text: string): string;
/**
 * Whether `text` can be the prefix of every id inside one SVG: a plain name, so nothing a host passes on from
 * elsewhere can break out of an attribute. Named definitions are `<id>-card`, `<id>-lift`…; numbered ones are
 * `<id>-1`, `<id>-2`…
 */
export declare function isPlainId(text: string): boolean;
