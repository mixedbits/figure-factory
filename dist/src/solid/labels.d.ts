/**
 * Places the short labels that sit in the picture itself: the name of a vector at its side, a dimension by its
 * line, a letter at a point. Each asks for a spot beside what it names; it gets the nearest one that is clear of
 * the labels already placed and of the lines drawn through the scene.
 */
import type { Box, Pt } from "../svg.ts";
import { type Weight } from "../text.ts";
/**
 * `plain` text is in the theme's own ink, and may change to stay readable over a dark or a pale solid; coloured text
 * keeps its colour, in the brighter `onDark` over a dark solid.
 */
export type LabelStyle = {
    size: number;
    weight: Weight;
    fill: string;
    italic?: boolean;
    plain?: boolean;
    onDark?: string;
};
export type LabelRequest = {
    text: string;
    /** The point the label belongs to. */
    anchor: Pt;
    /** The direction it would rather sit in from there (a unit vector on the page). */
    prefer: Pt;
    /** Clear space kept between the anchor and the label. */
    gap: number;
    style: LabelStyle;
    /** What it names, the same from every camera: `v2/0` is the first label of the third vector. */
    id?: string;
    /** The step key of what it names, when a step can name that: the label then comes and goes with it. */
    key?: string;
};
/**
 * Where labels were put the last time the scene was drawn, by their ids. While a figure is being turned by hand
 * (`hold`) each label keeps the side it had, so none hops from one frame to the next; let go, they are placed afresh.
 */
export type Kept = {
    hold: boolean;
    turns: Map<string, number>;
    sides: Map<string, "left" | "right">;
    /** Which of its usual spots a see-through solid's label last pointed at, or -1 for a spot on its outline. */
    anchors: Map<string, number>;
};
/** A placed label; `under` is the colour of the solid it lies over, when it lies over one. */
export type PlacedLabel = {
    request: LabelRequest;
    box: Box;
    under?: string;
};
/** A straight stroke of the picture that a label should stay off. */
export type Stroke = {
    a: Pt;
    b: Pt;
};
export declare function labelSize(request: LabelRequest): {
    w: number;
    h: number;
};
/** Places `requests` in order; earlier ones keep their spot. `under` gives the colour of the solid at a point of the page, or nothing where the page is bare. */
export declare function placeLabels(requests: readonly LabelRequest[], strokes: readonly Stroke[], under: (p: Pt) => string | undefined, kept?: Kept): PlacedLabel[];
/**
 * The placed labels that a stroke of the picture runs through all the same: no spot tried was clear of them. Only
 * a stroke through the letters themselves counts; one that grazes the box's edge does not spoil the reading.
 */
export declare function crossedLabels(placed: readonly PlacedLabel[], strokes: readonly Stroke[]): PlacedLabel[];
/**
 * A placed label as text. On the bare page it has a halo of the page's colour, so it reads over a line. On a solid
 * it has none, so the letters sit on the face instead of on a sticker, and plain text turns pale on a dark solid
 * or dark on a pale one.
 */
export declare function drawLabel(label: PlacedLabel, page: string, ink: {
    dark: string;
    pale: string;
}): string;
