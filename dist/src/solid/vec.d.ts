/**
 * Vectors in space and the camera a solid is seen from. The world has z up, x toward the viewer's left hand and y to
 * the right, as a textbook draws its axes. Every view is orthographic: parallel lines stay parallel, so a circle is
 * always an ellipse and a figure can be measured.
 */
import type { Pt } from "../svg.ts";
export type Vec3 = {
    x: number;
    y: number;
    z: number;
};
export declare function vec(x: number, y: number, z: number): Vec3;
export declare const ORIGIN: Vec3;
export declare const X_AXIS: Vec3;
export declare const Y_AXIS: Vec3;
export declare const Z_AXIS: Vec3;
export declare function add(a: Vec3, b: Vec3): Vec3;
export declare function sub(a: Vec3, b: Vec3): Vec3;
export declare function scale(a: Vec3, k: number): Vec3;
/** `a + b·k`: a point moved along a direction. */
export declare function along(a: Vec3, b: Vec3, k: number): Vec3;
export declare function dot(a: Vec3, b: Vec3): number;
export declare function cross(a: Vec3, b: Vec3): Vec3;
export declare function norm(a: Vec3): number;
/** `a` at length one; a vector with no length has no direction, so it becomes `fallback`. */
export declare function unit(a: Vec3, fallback?: Vec3): Vec3;
export declare function mix3(a: Vec3, b: Vec3, t: number): Vec3;
/** Any direction at right angles to `a` (a unit vector). */
export declare function anyPerpendicular(a: Vec3): Vec3;
/** Where a solid sits: its own x, y and z directions in the world, and the world point of its own origin. */
export type Frame = {
    origin: Vec3;
    ex: Vec3;
    ey: Vec3;
    ez: Vec3;
};
export declare const WORLD: Frame;
export declare function toWorld(frame: Frame, p: Vec3): Vec3;
export declare function directionToWorld(frame: Frame, d: Vec3): Vec3;
/** Whether a frame mirrors what it places (its axes are left-handed): a face's winding is then the other way round. */
export declare function isMirrored(frame: Frame): boolean;
/** `frame` turned by `degrees` about the world's vertical through its own origin. */
export declare function turned(frame: Frame, degrees: number): Frame;
/** The directions of the picture in the world: across it, up it, and out of it toward the eye. */
export type Camera = {
    right: Vec3;
    up: Vec3;
    toward: Vec3;
    azimuth: number;
    elevation: number;
};
/**
 * A camera `azimuth` degrees round the vertical from the x axis and `elevation` degrees above the ground, looking
 * at the scene.
 */
export declare function cameraAt(azimuth: number, elevation: number): Camera;
/** A camera and where its picture lands on the page: pixels per unit, and the pixel the world's origin falls on. */
export type View = {
    camera: Camera;
    scale: number;
    ox: number;
    oy: number;
};
export declare function project(view: View, p: Vec3): Pt;
/** A direction as it lies on the page, in pixels per unit (y down). */
export declare function projectDirection(view: View, d: Vec3): Pt;
