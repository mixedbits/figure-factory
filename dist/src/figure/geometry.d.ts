/**
 * Plane geometry the figure engine draws with: smooth curves through a handful of points, ribbons of a varying
 * width along a path, and the point-in-shape tests that anchor a callout. Everything works in pixels of the final
 * drawing and is bounded by the number of points handed in.
 */
import type { Box, Pt } from "../svg.ts";
/** A cubic Bézier piece from `p0` to `p1`. */
export type Cubic = {
    p0: Pt;
    c1: Pt;
    c2: Pt;
    p1: Pt;
};
export declare function pt(x: number, y: number): Pt;
export declare function distance(a: Pt, b: Pt): number;
export declare function lerp(a: Pt, b: Pt, t: number): Pt;
/** The smooth closed curve through every point, in order. */
export declare function smoothClosed(points: readonly Pt[]): Cubic[];
/** The smooth open curve through every point, from the first to the last. */
export declare function smoothOpen(points: readonly Pt[]): Cubic[];
/** The curve as a run of points: its start, then `steps` points a piece. */
export declare function flatten(cubics: readonly Cubic[], steps?: number): Pt[];
/** SVG path data for a run of cubic pieces that follow one another. */
export declare function cubicsToPath(cubics: readonly Cubic[], closed: boolean): string;
/** The pieces of a curve continued from a path already begun (no leading move). */
export declare function cubicsToSegments(cubics: readonly Cubic[]): string;
export declare function polygonToPath(points: readonly Pt[], closed?: boolean): string;
export declare function boundsOf(points: readonly Pt[]): Box;
export declare function unionBox(a: Box, b: Box): Box;
export declare function boxContains(box: Box, p: Pt): boolean;
export declare function boxesOverlap(a: Box, b: Box): boolean;
/** Whether a point is inside a closed polygon (even-odd rule). */
export declare function pointInPolygon(p: Pt, polygon: readonly Pt[]): boolean;
/** The distance from a point to the nearest edge of a closed polygon. */
export declare function distanceToEdge(p: Pt, polygon: readonly Pt[]): number;
export declare function pathLength(points: readonly Pt[]): number;
export type PathPoint = {
    at: Pt;
    angle: number;
};
/** `count` points evenly spaced by length along a polyline, each with the direction the line runs there. */
export declare function resample(points: readonly Pt[], count: number): PathPoint[];
/** Fewer points along the same polygon, for hit tests whose cost grows with the count. */
export declare function decimate(points: readonly Pt[], limit: number): Pt[];
/**
 * The outline of a ribbon along a spine: `widthAt(t)` is its full width at the fraction `t` of the way along.
 * Rounded ends make it a tube; flat ends leave it open for an arrow head to be joined on.
 */
export declare function ribbon(spine: readonly PathPoint[], widthAt: (t: number) => number, roundEnds: boolean): Pt[];
/** A small repeatable random source, so the same spec always draws the same picture. */
export declare function seededRandom(seed: number): () => number;
export declare function degreesToRadians(degrees: number): number;
