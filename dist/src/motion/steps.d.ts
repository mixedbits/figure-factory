import { type Bag } from "../read.ts";
import { type Report } from "../report.ts";
import type { Pt } from "../svg.ts";
/**
 * Reading `steps`: what happens in a figure, in order, as the spec wrote it. A step names things already in the spec
 * and says what becomes of them; it never says how long anything takes or how it eases, and the only numbers it may
 * give are where a part ends up. Here the names are still the spec's own text: `plan.ts` looks them up.
 */
/** An offset from where a thing was drawn, in the figure's units; `z` only for a solid. */
export type Offset = Pt & {
    z?: number;
};
export interface MoveDraft {
    ref: string;
    /** Where the part goes, as offsets from where it was drawn, in the figure's units: one point, or a path of them. */
    way: Offset[];
}
/** Where a 3D figure is seen from after a step: a named view, or degrees round and degrees up. */
export type ViewDraft = {
    name: string;
} | {
    azimuth: number;
    elevation: number;
};
export interface StepDraft {
    caption: string;
    show: string[];
    hide: string[];
    focus: string[];
    run: string[];
    move: MoveDraft[];
    turn: {
        ref: string;
        degrees: number;
    }[];
    grow: {
        ref: string;
        factor: number;
    }[];
    set: {
        ref: string;
        material: string;
    }[];
    view?: ViewDraft;
}
export interface MotionDraft {
    steps: StepDraft[];
    /** The spec asked for motion without saying what happens: the engine reveals the figure in its natural order. */
    animate: boolean;
}
/**
 * In a diagram `steps` is also read as another word for its nodes, and in a sequence for its messages. It is the list
 * of what happens only when the figure has that list under its own name.
 */
export declare function stepsAreMotion(bag: Bag, spec: {
    type: string;
}): boolean;
/** What `readMotion` found: the motion, and the steps as the format writes them. */
export interface Motion {
    draft: MotionDraft | undefined;
    steps: Bag[] | undefined;
}
/** The motion a spec asks for, or nothing when it asks for none. A step that can't be read is left out with a warning. */
export declare function readMotion(bag: Bag, spec: {
    type: string;
}, out: Report): Motion;
