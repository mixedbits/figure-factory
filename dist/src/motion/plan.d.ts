import type { Part, Scene } from "../figure/types.ts";
import { type Report } from "../report.ts";
import type { AddedSpec, FigureSpec as AnySpec } from "../spec.ts";
import type { MotionDraft, Offset, StepDraft } from "./steps.ts";
import type { CyclePlan } from "./cycle.ts";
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
/** A part of a step played before the next one starts: only an add-on's kind has them. */
export interface PlanBeat {
    pose: Map<string, Pose>;
    hide: string[];
    show: string[];
}
export interface PlanStep {
    caption: string;
    beats?: PlanBeat[];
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
    /** An illustration that moves over time, again and again: then it has no steps, and this says how it moves. */
    cycle?: CyclePlan;
}
export interface Target {
    key: string;
    reverse?: boolean;
    /** For a line something can run along: the keys of what it joins, from its start to its end. */
    ends?: [string | undefined, string | undefined];
    /** A thing that moves, turns, grows or changes material: only an illustration's part. */
    part?: number;
}
export type Lookup = (ref: string) => Target | undefined;
/** A figure of the core's own kinds: an add-on's says itself what its steps do. */
type FigureSpec = Exclude<AnySpec, AddedSpec>;
/** The key of the body a part is drawn in: its own, or that of the part it is fused to. */
export declare function bodyKey(parts: readonly Part[], index: number): string;
export declare function figureLookup(scene: Scene): Lookup;
/**
 * A part that changes material is drawn once in each: copies of it, unlabelled, straight after it, of which one
 * shows at a time. The copies are made before anything is looked up, so every index after them is already final.
 */
export declare function addVariants(scene: Scene, drafts: readonly StepDraft[], out: Report): void;
/** The key of `part` drawn in `material`: its own, or one of its copies. */
export declare function variantKey(scene: Scene, part: Part, material: string): {
    key: string;
    index: number;
} | undefined;
export declare function draftStep(caption: string): StepDraft;
/** The plan for a spec's motion, or nothing when it asks for none or none of it can be played. */
export declare function planMotion(spec: FigureSpec, motion: MotionDraft | undefined, out: Report): Plan | undefined;
/** The keys that follow a part's pose without being named: the copies of it in other materials. */
export declare function variantKeys(scene: Scene, key: string): string[];
export {};
