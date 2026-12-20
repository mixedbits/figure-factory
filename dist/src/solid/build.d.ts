/**
 * Bodies in the world from the sizes a spec gives: where each vertex, ring and shell is once a solid has been
 * placed. Also what the rest of the engine asks of a body without caring what it is: how far it reaches in a
 * direction, and the box it fits in.
 */
import type { Pt } from "../svg.ts";
import type { MaterialName } from "../figure/materials.ts";
import type { BallBody, Body, CutName, PolyBody, RoundBody, SheetBody } from "./types.ts";
import { type Frame, type Vec3 } from "./vec.ts";
/** A body of flat faces from its corners in its own frame; each face's corners run anticlockwise seen from outside. */
export declare function polyBody(frame: Frame, points: readonly Vec3[], loops: readonly number[][], convex: boolean): PolyBody;
/** `outline` running anticlockwise, whichever way it was given. */
export declare function anticlockwise(outline: readonly Pt[]): Pt[];
export declare function isConvex(outline: readonly Pt[]): boolean;
/** An outline on the floor of `frame`, raised `height` along its z. */
export declare function prismBody(frame: Frame, outline: readonly Pt[], height: number): PolyBody;
/** An outline on the floor of `frame` with every corner joined to a point `height` above its middle. */
export declare function pyramidBody(frame: Frame, outline: readonly Pt[], height: number): PolyBody;
/** A regular polygon of `sides` edges each `edge` long, centred on the origin, with one edge facing the viewer. */
export declare function regularOutline(sides: number, edge: number): Pt[];
export declare function rectangleOutline(width: number, depth: number): Pt[];
/** A profile turned about the z of `frame`: `rim` marks the rings drawn as edges. */
export declare function roundBody(frame: Frame, profile: readonly {
    r: number;
    z: number;
    rim: boolean;
}[]): RoundBody;
export declare const CELLS = 8;
/** The sign (+1 or -1) of cell `cell` along axis 0, 1 or 2. */
export declare function cellSign(cell: number, axis: number): number;
export declare function allCells(present: boolean): boolean[];
export type LayerDraft = {
    r: number;
    material: MaterialName;
    label?: string;
    note?: string;
};
/**
 * A ball of shells about the origin of `frame`. `missing` are the cells cut away from every shell but, when
 * `keepCore`, the innermost: the ball at the heart of a planet or an atom is left whole to be seen round.
 */
export declare function ballBody(frame: Frame, drafts: readonly LayerDraft[], missing: readonly number[], keepCore: boolean, dome: boolean, cut?: CutName): BallBody;
export declare function sheetBody(points: readonly Vec3[]): SheetBody;
/** How far `body` reaches along `d` (a unit vector): the largest `p · d` over its points. */
export declare function support(body: Body, d: Vec3): number;
export type Bounds = {
    low: Vec3;
    high: Vec3;
};
export declare function boundsOf(body: Body): Bounds;
export declare function centreOf(bounds: Bounds): Vec3;
/** The directions worth trying to tell two bodies apart along: the normals of a body's flat faces and its axis. */
export declare function tellingDirections(body: Body): Vec3[];
/** A frame at `origin` whose z runs along `axis`. */
export declare function frameAlong(origin: Vec3, axis: Vec3): Frame;
/**
 * A solid's box along its own directions: the three directions, and how far it reaches back and forth along each.
 * A solid that stands square to the world has the world's directions, whichever way its own up was laid; one that
 * is tilted or turned has its own, so that its height is measured up its own axis and its corners are its own.
 */
export type OwnBox = {
    axes: [Vec3, Vec3, Vec3];
    low: [number, number, number];
    high: [number, number, number];
};
export declare function ownBox(body: Body, frame: Frame): OwnBox;
/** The point of an own box so far along each of its directions: 0 its low side, 1 its high side, 0.5 its middle. */
export declare function ownPoint(box: OwnBox, part: readonly [number, number, number]): Vec3;
