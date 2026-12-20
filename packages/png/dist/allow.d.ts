/**
 * Whether an SVG is one the engine could have written, read with a small tokenizer of its own rather than with
 * patterns: one pass over the text, every element and attribute on the engine's own list (the list the player
 * mounts by), every reference to something inside the figure, and every quantity that sets what drawing it costs
 * (how deep, how many, how blurred, how scaled, how finely dashed) within what the engine writes. resvg only ever
 * sees an SVG this has read whole.
 */
/** What drawing an SVG costs, as far as it can be told without drawing it. */
export interface Shape {
    /** The figure's size, from its root. */
    width: number;
    height: number;
    /** Every element, and every element again for each time a `use`, a mask, a clip, a pattern or a filter draws it. */
    drawn: number;
    /** The most elements open inside one another. */
    depth: number;
    /** The most layers open at once: a group with a filter, a mask, a clip or an opacity, and what a mask or clip draws. */
    layers: number;
    /** The widest blur. */
    blur: number;
    /** The most any transform enlarges by. */
    enlarged: number;
    /** The shortest dash pattern (a dash and its gap) and the smallest pattern tile, in user units. */
    dash: number;
    tile: number;
    /** The largest number in any attribute. */
    largest: number;
    /** The text of the figure, references read: what fonts it needs. */
    text: string;
}
/** The most of each that an SVG may have. Each is well above what the engine writes (`pnpm png-check shape`). */
export declare const BOUNDS: {
    /** Characters: the engine writes at most 3 MB. */
    readonly chars: 3200000;
    readonly elements: 120000;
    readonly drawn: 200000;
    readonly depth: 24;
    readonly layers: 8;
    readonly blur: 20;
    readonly enlarged: 20;
    /** No dash pattern shorter than this, nor any tile smaller. */
    readonly dash: 1;
    readonly tile: 4;
    readonly largest: 100000;
};
/**
 * The shape of `svg` if every part of it is one the engine writes; nothing otherwise. Linear in the text, with
 * nothing kept but one entry for each element.
 */
export declare function shapeOf(svg: string): Shape | undefined;
