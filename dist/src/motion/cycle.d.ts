import { type BodyPose } from "../figure/scene.ts";
import type { Figure } from "../figure/types.ts";
import { type Report } from "../report.ts";
import type { PhaseDraft } from "./drive.ts";
import { type Plan } from "./plan.ts";
/**
 * From an illustration's `motion` to a plan of where everything is through one cycle, in the figure's own units:
 * every formula evaluated at evenly spaced times, and the times each thing is seen. Nothing after this reads a
 * formula: the timeline is made of these numbers, and the player only plays numbers.
 *
 * A pose is about the middle of the body it moves, as a step's is, so a part turned about another point (a pendulum
 * about its pivot) is moved as well as turned.
 */
export interface CyclePlan {
    /** Milliseconds of one cycle. */
    period: number;
    repeat: boolean;
    /** The time of the cycle a still shows, from 0 to 1. */
    still: number;
    /** How many pieces the cycle is cut into: each pose list has one more entry than this, from t = 0 to t = 1. */
    frames: number;
    /** By the key of each body that moves: its pose at each frame, in the figure's units and the page's turn. */
    poses: Map<string, BodyPose[]>;
    /** By key: how seen it is through the cycle, as times and opacities. */
    fades: Map<string, [number, number][]>;
    phases: PhaseDraft[];
    /** Bodies moved by physics, which travel far: their labels go with them, rather than their leaders stretching. */
    carry: Set<string>;
    /** By the key of each body moved by physics that leaves the picture for good: the frame it has left at. */
    left: Map<string, number>;
}
/** How many frames a cycle of `seconds` is cut into. */
export declare function framesFor(seconds: number): number;
/**
 * How seen a thing is through the cycle when it is seen only within `ranges`: it comes in and goes out quickly at
 * each end of a range, except at the start and the end of the cycle, where a loop carries straight on.
 */
export declare function fadeOf(ranges: readonly [number, number][]): [number, number][];
/** The plan of an illustration's motion over time, or nothing when it has none. */
export declare function planCycle(figure: Figure, out: Report): Plan | undefined;
