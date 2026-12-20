import type { Box, Pt } from "../svg.ts";
import type { Geometry, Instance, Placement } from "./shapes.ts";
import type { Part, Scene } from "./types.ts";
export type BuiltPart = {
    part: Part;
    geometry: Geometry;
    /** The copies of a repeated part; its geometry is then drawn around the origin. */
    instances?: Instance[];
    /** Where the part is filled, with few enough points for hit tests to stay cheap. */
    filled: Pt[][];
    /** The box of each filled polygon, so a far one is skipped without walking its edges. */
    filledBoxes: Box[];
    holes: Pt[][];
    box: Box;
};
/** Every part of a scene as it will be drawn, in the scene's order. */
export declare function buildParts(scene: Scene, placement: Placement, scatter?: boolean): BuiltPart[];
/** Where a leader ends, and whether nothing of the part shows there: it is under a later part or an arrow. */
export type Anchor = {
    at: Pt;
    hidden: boolean;
};
/**
 * The spot on a part its leader ends at. `side` is -1 when the label sits to the left, 1 to the right: among spots
 * that are clear enough, the one nearer the label wins, which keeps leaders short and off the rest of the figure.
 */
export declare function chooseAnchor(built: readonly BuiltPart[], index: number, side: number, frame: Box, placement: Placement, arrows: readonly Pt[][], taken: readonly Pt[]): Anchor;
/**
 * The box that holds everything a scene draws, in the figure's own units. The drawing is framed to this, so a spec
 * need not know how far a tree's branches reach or leave room around what it draws.
 */
/** Where a step leaves a body: an offset in the figure's units, a turn in degrees and a size, about its middle. */
export type BodyPose = {
    dx: number;
    dy: number;
    rot: number;
    scale: number;
};
/**
 * The box that holds everything drawn in a scene. `poses` are the places steps move bodies to, by the index of the
 * body's first part: a part that swings out of the drawing as it stands is framed in too.
 */
export declare function sceneExtent(scene: Scene, eachPart?: (index: number, box: Box) => void, poses?: ReadonlyMap<number, readonly BodyPose[]>): Box | undefined;
