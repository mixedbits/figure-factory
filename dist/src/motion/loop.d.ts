import type { CyclePlan } from "./cycle.ts";
import type { Marks } from "./marks.ts";
import { type Action, type KeyState } from "./timeline.ts";
/**
 * From a cycle's plan to the loop the player plays: for every marked thing that moves, its pose at each frame of the
 * cycle in pixels, and for everything that comes and goes, its opacity through the cycle. What follows a part (its
 * label's leader, a rod on it, what is clipped inside it) is worked out here frame by frame, as the timeline does it
 * for a step. The player interpolates between frames in a straight line and needs nothing else.
 *
 *   [POSE, key, 0, period, 0, originX, originY, …poses]   one pose per frame, from t = 0 to t = 1, evenly spaced
 *   [FADE, key, t, opacity, t, opacity, …]                 times from 0 to 1, in order
 */
export interface TimelineLoop {
    /** Milliseconds of one cycle. */
    p: number;
    /** Whether it plays again and again. */
    r: boolean;
    /** The time a still shows, from 0 to 1. */
    s: number;
    a: Action[];
    /** The phases: from, to and caption. */
    ph: [number, number, string][];
}
/** The loop of a cycle, worked out from where the draw noted everything in `marks`. */
export declare function buildLoop(cycle: CyclePlan, marks: Marks): TimelineLoop;
/** How everything stands at time `t` of the loop (0 to 1), for a still. The player interpolates the same way. */
export declare function loopStateAt(loop: TimelineLoop, t: number): Map<string, KeyState>;
/** The time of the loop a still of phase `phase` (from 1) shows: its middle; 0 or past the last, the loop's still. */
export declare function stillTime(loop: TimelineLoop, phase: number | undefined): number;
