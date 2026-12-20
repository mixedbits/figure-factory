import type { Pt } from "../svg.ts";
import type { Theme } from "../theme.ts";
import type { Marks } from "./marks.ts";
import type { Plan } from "./plan.ts";
import { type TimelineLoop } from "./loop.ts";
/**
 * From a plan to a timeline: for each step, what changes, when and for how long. This is where motion is designed.
 * The spec said what happens; everything about how it moves is chosen here from what was drawn: how long a line is,
 * how far a part travels, how many things arrive at once.
 *
 * The timeline is data, small enough to sit beside the SVG: numbers, keys the engine made, and captions. The runtime
 * (`runtime/mount.ts`) plays it and knows nothing else; a still of any step is the same data folded up to that step.
 *
 * An action is a flat list, its first entry saying which kind it is:
 *
 *   [OPACITY, key, start, duration, opacity]
 *   [POSE, key, start, duration, jump, originX, originY, …poses]   a pose is dx, dy, degrees, scaleX, scaleY
 *   [DRAW, key, start, duration, hiddenAt]                        a dash slid from hiddenAt to 0: a line's mask, a trail
 *   [PULSE, key, start, duration, from, to, times]                a bead or a sheen run along a line, seen only as it runs
 *   [SCENE, "scene", start, duration]                             a 3D figure's solids go to where this step leaves them
 *   [CAMERA, "camera", start, duration, azimuth, elevation]           a 3D figure is turned to be seen from there
 *   [FADE, key, t, opacity, t, opacity, …]                        in a loop: how seen a thing is through the cycle
 *
 * The last two cannot be played by sliding what is drawn: the figure is drawn again for every frame, by whoever
 * mounted it with the engine at hand. Without the engine they are skipped.
 *
 * A pose action runs from where the thing is through each pose to the last, where it stays; with `jump` it starts
 * at its first pose instead (a card rising into place ends where it already was).
 */
export declare const OPACITY = 0;
export declare const POSE = 1;
export declare const DRAW = 2;
export declare const PULSE = 3;
export declare const SCENE = 4;
export declare const CAMERA = 5;
/** A thing's opacity through a cycle, as times and opacities: only in a loop (`loop.ts`). */
export declare const FADE = 6;
export type Action = (string | number)[];
export interface TimelineStep {
    /** The caption. */
    c: string;
    /** How long the step's motion lasts, in milliseconds. */
    d: number;
    a: Action[];
}
export interface Timeline {
    v: 1;
    /** Colours for the controls, from the theme. */
    ink: {
        text: string;
        muted: string;
        line: string;
        face: string;
    };
    /** What is not as drawn before the first step: keys and their opacity. */
    init: [string, number][];
    steps: TimelineStep[];
    /** An illustration that moves over time: its cycle, played again and again or walked through by phases. */
    loop?: TimelineLoop;
}
export interface PoseState {
    dx: number;
    dy: number;
    rot: number;
    scale: number;
}
export declare const HOME: PoseState;
/** Where `point` is when the part it lies on, whose middle is `origin`, is in `pose`. */
export declare function posed(point: Pt, origin: Pt, pose: PoseState): Pt;
/** The pose that swings a leader about its label so that its far end, drawn at `leader.to`, lies on `end`. */
export declare function leaderSwing(leader: {
    from: Pt;
    to: Pt;
}, end: Pt): number[];
export declare function flat(pose: PoseState): number[];
export declare function round(value: number): number;
export declare function round3(value: number): number;
/** The timeline of a plan, timed from what the draw noted in `marks`. */
export declare function buildTimeline(plan: Plan, marks: Marks, theme: Theme): Timeline;
export interface KeyState {
    opacity: number;
    /** originX, originY, dx, dy, degrees, scaleX, scaleY; absent while the thing is where it was drawn. */
    pose?: number[];
}
/** How everything stands once steps `0…last` have played (`-1`: before the first). The runtime folds the same way. */
export declare function stateAt(timeline: Timeline, last: number): Map<string, KeyState>;
/**
 * The SVG as it stands in `states`: each marked group is given its opacity and its place as plain attributes. What
 * is not there at all is not displayed, so a still does not carry the look of things to come.
 */
export declare function applyStates(svg: string, states: Map<string, KeyState>): string;
