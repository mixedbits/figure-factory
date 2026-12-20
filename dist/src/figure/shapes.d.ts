import type { Box, Pt } from "../svg.ts";
import type { Shape } from "./types.ts";
/** From the figure's units to pixels: scale, then shift. */
export type Placement = {
    scale: number;
    dx: number;
    dy: number;
};
export type Geometry = {
    /** Path data of the filled outline. */
    d: string;
    evenOdd: boolean;
    /** A tube or a tree: shaded as a rod along its length, not as a body with a rim. */
    linear: boolean;
    /** For a rod, the narrow streak drawn lighter along its lit side. */
    ribs: string;
    /** For a rod, the streak drawn darker along its far side. */
    shadow: string;
    polygons: Pt[][];
    holes: Pt[][];
    box: Box;
    /** Spots worth pointing at, best first; empty when any inside point will do. */
    hints: Pt[];
};
/** The geometry of a shape placed in the drawing. */
export declare function buildGeometry(shape: Shape, placement: Placement): Geometry;
/** Where one copy of a repeated shape sits: a shift, a turn (radians) and a size factor. */
export type Instance = {
    at: Pt;
    angle: number;
    size: number;
};
export declare function placePoint(p: Pt, instance: Instance): Pt;
