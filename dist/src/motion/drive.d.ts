import { type Fn } from "../expr.ts";
import { type Bag } from "../read.ts";
import { type Report } from "../report.ts";
import type { Pt } from "../svg.ts";
/**
 * Reading `motion`: an illustration that moves on its own, again and again, instead of in steps. Time `t` runs from
 * 0 to 1 over each `period`; each part the motion names says where it is as a formula of `t` (or a number), and
 * `phases` cut the cycle into stages a reader can walk through. Here everything is still the spec's own text and
 * numbers: `cycle.ts` looks the names up and works out where each part is.
 *
 * A formula is read by the engine's own small reader (`expr.ts`) into a tree of closures; nothing is ever run as
 * code. A formula that cannot be read leaves out what it was for, and says where it stopped.
 */
/** A value of the cycle: a formula of `t`, as written and as read. A number is a formula that says only itself. */
export interface Formula {
    text: string;
    fn: Fn;
}
/** Where a part turns and grows about: a part's middle (or the middle of one of its sides), or a point. */
export type AboutDraft = {
    ref: string;
} | {
    at: Pt;
};
export interface DrivenDraft {
    ref: string;
    where: string;
    move?: [Formula, Formula];
    turn?: Formula;
    grow?: Formula;
    about?: AboutDraft;
    /** Slides along this direction, keeping the rods (links) fastened to it at their length: a piston. */
    slide?: Pt;
    /** Swings about this point, keeping the rods fastened to it at their length: a rocker. */
    swing?: AboutDraft;
    /** The ranges of the cycle in which the thing is seen; outside them it is not there. */
    show?: [number, number][];
    /** From each time on, the material the part is drawn in; before the first, its own. */
    set?: {
        t: number;
        material: string;
    }[];
    /** Physics (`physics.ts`): what is said of a body, a fixed part or a spring. */
    body?: BodyDraft;
}
/**
 * What a part says of itself for physics. A `mass` makes it a body that moves under forces; `fixed` makes it
 * something bodies hit and stop against; on a link, `stiffness` makes it a spring (a link joined to a body and given
 * none is a rod). Units: kg, m/s, kg/m, N/m and N·s/m; `length` in the figure's units.
 */
export interface BodyDraft {
    mass?: number;
    velocity?: Pt;
    bounce?: number;
    friction?: number;
    drag?: number;
    fixed?: boolean;
    stiffness?: number;
    damping?: number;
    length?: number;
}
export interface PhaseDraft {
    from: number;
    to: number;
    caption: string;
}
export interface DriveDraft {
    /** Seconds of one cycle. */
    period: number;
    /** Whether it plays again and again (by default) or once. */
    loop: boolean;
    /** The time of the cycle a still shows. */
    still: number;
    parts: DrivenDraft[];
    phases: PhaseDraft[];
    /** Physics: gravity, in m/s² downward, when the motion says. */
    gravity?: number;
    /** Physics: how many of the figure's units make a metre, when the motion says. */
    scale?: number;
    /** Whether `loop` was said; a simulation that was not told to loop plays once. */
    loopSaid: boolean;
}
/** What `readDrive` found: the motion, and how the format writes it. */
export interface Drive {
    draft: DriveDraft | undefined;
    written: Bag | undefined;
}
/** The motion over time an illustration asks for under `motion`, or nothing when it asks for none. */
export declare function readDrive(bag: Bag, out: Report): Drive;
