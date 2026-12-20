/**
 * One view of a scene as SVG: its solids painted far to near over their ground shadow, then what is marked on
 * them (axes, vectors, lines, angles, dimensions, points) with each line dashed where a solid hides it, and the
 * short labels that sit beside those marks.
 */
import { Defs } from "../figure/paint.ts";
import { type Box, type Pt } from "../svg.ts";
import type { Theme } from "../theme.ts";
import { type Kept } from "./labels.ts";
import type { Scene3 } from "./types.ts";
import { type View } from "./vec.ts";
export type ViewOptions = {
    /** Dashed far edges, whatever the scene says: an orthographic view always shows them. */
    hidden: boolean;
    shadow: boolean;
    /** Axes, vectors, lines, angles and points. */
    marks: boolean;
    /** Dimensions: all of them, none, or the ones with these indices. */
    dimensions: "all" | "none" | ReadonlySet<number>;
    /** Whether to work out where the solids' labels should point, for callouts beside the picture. */
    callouts: boolean;
    /** Where the labels in the picture were last put, for a figure that is being turned. */
    kept?: Kept;
};
/** Where a callout for a solid (or a shell of one) should point, and whether anything of it shows there. */
export type CalloutSpot = {
    /** The step key of the solid it names. */
    key: string;
    name: string;
    note?: string;
    at: Pt;
    hidden: boolean;
    /** How much of a level line from the spot to the left edge of the picture, and to the right, lies over solids. */
    coverLeft: number;
    coverRight: number;
};
export type DrawnView = {
    svg: string;
    /** The box everything drawn falls in, labels included. */
    box: Box;
    spots: CalloutSpot[];
    /** The boxes of the labels set in the picture. */
    labelBoxes: Box[];
    /** The text of each label set in the picture that a line or an edge runs through; worked out only when asked. */
    crossed: () => string[];
};
/** The dimensions that lie flat to `view`: seen at their true length, so they can be read off it. */
export declare function flatDimensions(scene: Scene3, view: View): number[];
export declare function drawView(scene: Scene3, view: View, theme: Theme, defs: Defs, options: ViewOptions): DrawnView;
