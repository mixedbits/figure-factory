import { type BodyPose } from "../figure/scene.ts";
import type { Part, Scene } from "../figure/types.ts";
import { type Report } from "../report.ts";
import type { Pt } from "../svg.ts";
import type { DriveDraft, DrivenDraft } from "./drive.ts";
import { type Lookup } from "./plan.ts";
/**
 * Physics: motion that comes from forces rather than from a formula or a mechanism. Parts with a `mass` are bodies
 * that fall under gravity, are pulled by springs, slowed by drag and friction, and bounce off each other and off
 * parts that are `fixed` (a floor, a wall); a `link` joined to a body is a rod that keeps its drawn length, or a
 * spring when it is given a `stiffness`. Circles spin and roll (friction turns them); boxes slide and fall but do not
 * turn. A fixed part drawn as a convex polygon is a slope bodies meet as it is drawn.
 *
 * The simulation runs when the figure is drawn, in fixed steps of a millisecond, and is sampled into the same poses
 * a formula gives: the player still receives only numbers. It uses only + − × ÷ and square roots, which every
 * platform computes alike, so the same spec gives the same frames everywhere. Each step: forces change the bodies'
 * speeds, the bodies move, rods and contacts put them back where they may be, their speeds are taken from how far
 * they went, and then a contact's bounce and friction change those speeds (position-based dynamics in small steps).
 */
/** Seconds of one step of the simulation. */
export declare const STEP = 0.001;
/** Gravity (m/s²) and figure units to a metre, when the motion does not say. */
export declare const GRAVITY = 9.81;
export declare const SCALE = 10;
/** A body in the simulation, in metres and seconds. A fixed one has no inverse mass and never moves. */
export interface SimBody {
    x: number;
    y: number;
    vx: number;
    vy: number;
    /** 1 / mass; 0 for a fixed part. */
    w: number;
    /** Its radius when it is a circle; a box otherwise. */
    radius?: number;
    /** Half its width and height (a circle's are its radius). */
    hw: number;
    hh: number;
    bounce: number;
    friction: number;
    drag: number;
    /** A fixed body drawn as a convex polygon: its corners and the outward unit normal of each side, in metres. */
    poly?: Outline;
    /** A circle's angle (radians, clockwise on the page) and its turning speed (radians a second). */
    a?: number;
    spin?: number;
}
export interface Outline {
    x: number[];
    y: number[];
    nx: number[];
    ny: number[];
}
/** Where a body was at a time of the run: its middle and, for a circle, the angle it has turned to. */
export type Sample = Pt & {
    a: number;
};
/** One end of a tie: a point on a body (offset from its middle), or a point that stays where it is. */
export type TieEnd = {
    body: number;
    dx: number;
    dy: number;
} | {
    at: Pt;
};
/** A rod (no stiffness: it keeps its length) or a spring between two ends. */
export interface SimTie {
    a: TieEnd;
    b: TieEnd;
    /** A rod's length, or a spring's natural length. */
    length: number;
    stiffness?: number;
    damping: number;
}
export interface World {
    bodies: SimBody[];
    ties: SimTie[];
    /** m/s², down. */
    gravity: number;
}
/** A circle or an upright box against a convex outline: the way from the outline out to it, and how far it is in. */
export declare function outlineTouch(poly: Outline, other: SimBody): {
    nx: number;
    ny: number;
    depth: number;
} | undefined;
/**
 * Runs the world for `seconds` and gives each body's middle at `samples` + 1 evenly spaced times, from the start to
 * the end. Each sample is reached in whole steps of at most a millisecond.
 */
export declare function simulate(world: World, seconds: number, samples: number, seen?: {
    tooFast?: boolean;
}): Sample[][];
/** Whether a part's entry makes it a body (it has a mass or is fixed), rather than something driven by formulas. */
export declare function isPhysical(draft: DrivenDraft, part: Part): boolean;
/** A convex polygon's outline in metres, with each side's outward normal. */
export declare function outlineOf(points: readonly Pt[], scale: number): Outline;
/**
 * Plans the physics of an illustration's motion: the bodies, the fixed parts and the ties between them, simulated
 * through one period and sampled into `poses` (by body key) at `frames` + 1 times, each moving body's key added to
 * `carry`. A body that leaves the picture and doesn't come back has the frame it leaves at set in `left`, so the
 * figure is not framed to follow it. Returns whether anything was simulated. `poses` already holds the bodies moved by formulas, and `joints`
 * the keys of those solved from their rods: a tie to one of those is not physics.
 */
export declare function planPhysics(drive: DriveDraft, scene: Scene, lookup: Lookup, frames: number, poses: Map<string, BodyPose[]>, joints: ReadonlySet<string>, carry: Set<string>, left: Map<string, number>, out: Report): boolean;
