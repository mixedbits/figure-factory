/**
 * Whether an SVG is one the engine could have written, read with a small tokenizer of its own rather than with
 * patterns: one pass over the text, every element and attribute on the engine's own list (the list the player
 * mounts by), every reference to something inside the figure, and every quantity that sets what drawing it costs
 * within what the engine writes, with room to spare but not much. resvg only ever sees an SVG this has read whole.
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
    /** How many times a filter, a mask or clip, and an opacity are drawn, counted as `drawn` is. */
    filtered: number;
    masked: number;
    faded: number;
    /** The most anything is enlarged by: every transform and panel above it, and every reference it is drawn through. */
    enlarged: number;
    /** The widest blur, the widest stroke and the largest text. */
    blur: number;
    stroke: number;
    font: number;
    /** How many dashes are drawn in all: each dashed path's length (at most) over its pattern's, counted as `drawn` is. */
    dashes: number;
    /** The smallest and the largest pattern tile, in user units. */
    tile: number;
    largestTile: number;
    /** The largest number in any attribute. */
    largest: number;
    /** The text of the figure, references read: what fonts it needs. */
    text: string;
}
/**
 * The most of each that an SVG may have: about two to four times what the engine writes at the most
 * (`pnpm png-check shape` measures the engine's figures, the worst the limits allow among them).
 */
export declare const BOUNDS: {
    /** Characters: the engine writes at most 3 MB. */
    readonly chars: 3200000;
    readonly elements: 60000;
    readonly drawn: 100000;
    readonly depth: 16;
    readonly layers: 10;
    readonly filtered: 16;
    readonly masked: 2500;
    readonly faded: 5000;
    readonly enlarged: 4;
    readonly blur: 20;
    readonly stroke: 120;
    readonly font: 64;
    readonly dashes: 300000;
    /** No pattern tile smaller than the first, nor larger than the second. */
    readonly tile: 4;
    readonly largestTile: 256;
    readonly largest: 60000;
    /** The most `pathLength` may say; the engine writes 100. */
    readonly pathLength: 400;
};
/**
 * The shape of `svg` if every part of it is one the engine writes, within the bounds; nothing otherwise. Linear in the
 * text, with nothing kept but one entry for each element.
 */
export declare function shapeOf(svg: string): Shape | undefined;
