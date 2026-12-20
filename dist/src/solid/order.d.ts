import type { Solid } from "./types.ts";
import { type Vec3 } from "./vec.ts";
export type Pass = "back" | "front" | "whole";
export type Item = {
    solid: number;
    pass: Pass;
};
/**
 * How far two solids run into each other: the least distance one would have to move for a plane to part them, by
 * the planes that are tried; 0 when one parts them as they stand. A solid with a hollow (an L, a cut ball) counts
 * as filling it, so something that sits in the hollow counts as inside.
 */
export declare function penetration(a: Solid, b: Solid): number;
/** The painting order of every solid, with what is seen through split into the part behind and the part in front. */
export declare function paintOrder(solids: readonly Solid[], toward: Vec3, size: number): Item[];
