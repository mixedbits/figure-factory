import type { Solid } from "./types.ts";
import { type Vec3 } from "./vec.ts";
/** Whether `solid` stands between `p` and the camera. What is seen through hides nothing. */
export declare function hides(solid: Solid, p: Vec3, toward: Vec3, size: number): boolean;
export declare function hiddenAt(solids: readonly Solid[], p: Vec3, toward: Vec3, size: number): boolean;
/** A stretch of a line, by how far along it (0 to 1), that is all seen or all hidden. */
export type Run = {
    from: number;
    to: number;
    hidden: boolean;
};
/** The line from `a` to `b` cut into the stretches that are seen and the stretches that are hidden. */
export declare function runsOf(solids: readonly Solid[], a: Vec3, b: Vec3, toward: Vec3, size: number): Run[];
/** The part of a solid's near side, from 0 to 1, that other solids stand in front of. */
export declare function hiddenShare(solids: readonly Solid[], index: number, camera: {
    toward: Vec3;
    right: Vec3;
    up: Vec3;
}, size: number): number;
