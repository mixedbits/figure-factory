import type { Part, Scene } from "../figure/types.ts";
import { type Report } from "../report.ts";
import type { FigureSpec } from "../spec.ts";
import type { MotionDraft, Offset } from "./steps.ts";
/**
 * From the spec's steps to a plan: every name a step wrote is looked up and replaced by a key the engine made
 * (`n3`, `e5`, `p2`…), so nothing later carries the spec's text except captions. A name that is nothing in the figure
 * is left out with a note. What the spec left unsaid is filled in here: an edge appears with the nodes it joins, a
 * group with its first member, and a figure asked to `animate` without steps is revealed in its natural order.
 */
/** Where a part is, from where it was drawn: an offset in the figure's units, a turn in degrees, a size as a factor. */
export interface Pose {
    /** The offsets it passes through on the way; the last is where it stays. */
    way: Offset[];
    rot: number;
    scale: number;
}
export interface PlanRun {
    key: string;
    /** Against the way the line was drawn: a reply along an edge. */
    reverse: boolean;
    /** What is lit while it runs: itself and what it joins. */
    lit: string[];
    /** The node it arrives at, which is marked as where things are now. */
    dest: string | undefined;
}
export interface PlanSwap {
    /** The part that changes material. */
    part: string;
    /** What shows from now on and what showed until now: each the part itself or a copy of it in another material. */
    to: string;
    from: string;
    /** Whether the new one is drawn over the old: then it fades in, else the old fades away. */
    above: boolean;
}
export interface PlanStep {
    caption: string;
    show: string[];
    hide: string[];
    /** What stays lit while everything else dims, when the step asks for it or something runs. */
    focus: string[];
    run: PlanRun[];
    pose: Map<string, Pose>;
    swap: PlanSwap[];
    /** For a 3D figure: where the camera stands from this step on, in degrees round and up. */
    view?: {
        azimuth: number;
        elevation: number;
    };
}
export interface Plan {
    steps: PlanStep[];
    /** What is not there before the first step. */
    hidden: Set<string>;
    /** Lines that are drawn in, lines something runs along, and nodes something arrives at: each needs extra markup. */
    draw: Set<string>;
    pulse: Set<string>;
    ring: Set<string>;
    /** A 3D figure: its solids move in space, which is drawn again for every frame instead of being slid on the page. */
    solid: boolean;
}
/** The key of the body a part is drawn in: its own, or that of the part it is fused to. */
export declare function bodyKey(parts: readonly Part[], index: number): string;
/** The plan for a spec's motion, or nothing when it asks for none or none of it can be played. */
export declare function planMotion(spec: FigureSpec, motion: MotionDraft | undefined, out: Report): Plan | undefined;
/** The keys that follow a part's pose without being named: the copies of it in other materials. */
export declare function variantKeys(scene: Scene, key: string): string[];
