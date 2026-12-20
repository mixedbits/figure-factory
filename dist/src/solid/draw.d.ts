/**
 * Drawing one solid as SVG from where the camera stands. Curved solids are drawn as what they are: a circle seen at
 * an angle is an ellipse, the side of a cylinder or a cone runs between two of them, a ball is a disc; none is a
 * mesh of flats. Each is shaded by one light (see `shade.ts`), outlined in a deeper tone of its own colour, and its
 * far edges are dashed when the scene asks to see them.
 */
import type { Defs } from "../figure/paint.ts";
import type { Tones } from "../figure/materials.ts";
import { type Pt } from "../svg.ts";
import type { BallBody, Look, PolyBody, RoundBody, SheetBody } from "./types.ts";
import { type Vec3, type View } from "./vec.ts";
export type Pen = {
    view: View;
    light: Vec3;
    defs: Defs;
    /** Whether edges on the far side of an opaque solid are drawn, dashed. */
    hidden: boolean;
    /** The straight edges drawn so far, as they lie on the page: a label set in the picture keeps off them. */
    edges: {
        a: Pt;
        b: Pt;
    }[];
};
/** What one solid adds to the picture: `back` lies behind whatever is inside it, `front` over it. */
export type Layers = {
    back: string;
    front: string;
};
/** A body of flat faces. A convex one needs no sorting: the faces turned to the camera never cover each other. */
export declare function drawPoly(body: PolyBody, tones: Tones, look: Look, pen: Pen): Layers;
/** A sheet: a pale see-through face with a firm edge, the same from either side. */
export declare function drawSheet(body: SheetBody, tones: Tones, pen: Pen): Layers;
/**
 * A circle in space as the ellipse it is drawn as. A point on it is named by its angle from `e1`, the direction in
 * the circle's plane that leans most toward the camera: angle 0 is the nearest point of the circle, ±90° its two
 * ends as seen, 180° the farthest.
 */
export type Hoop = {
    centre: Vec3;
    e1: Vec3;
    e2: Vec3;
    r: number;
    rx: number;
    ry: number;
    /** The turn of the ellipse on the page, in degrees. */
    turn: number;
    /** Whether a growing angle runs clockwise on the page. */
    clockwise: boolean;
};
/** The two directions every circle about `axis` is measured from, for this camera. */
export declare function hoopBasis(axis: Vec3, toward: Vec3): {
    e1: Vec3;
    e2: Vec3;
};
export declare function hoopOf(view: View, centre: Vec3, axis: Vec3, r: number): Hoop;
export declare function hoopPoint3(hoop: Hoop, angle: number): Vec3;
export declare function hoopPoint(view: View, hoop: Hoop, angle: number): Pt;
/** A cylinder, a cone, a frustum or any turned profile. */
export declare function drawRound(body: RoundBody, tones: Tones, look: Look, pen: Pen): Layers;
/** Where a label for one shell of a cut ball can point: a spot on a cut face, and how squarely it is seen. */
export type LayerSpot = {
    layer: number;
    at: Vec3;
    weight: number;
};
export type BallDrawing = Layers & {
    spots: LayerSpot[];
};
/**
 * A ball with cells missing, or of several shells. Its three planes split it into eight convex pieces that can be
 * painted far to near with no further sorting; each piece shows the part of its round face turned to the camera
 * and the flat faces it has where its neighbour is missing or smaller.
 */
export declare function drawCellBall(body: BallBody, tonesOf: (layer: number) => Tones, look: Look, pen: Pen): BallDrawing;
export declare function drawBall(body: BallBody, tonesOf: (layer: number) => Tones, look: Look, key: string, pen: Pen): BallDrawing;
