import type { Pt } from "../svg.ts";
export type FlowGeometry = {
    /** The arrow's outline, body and head as one closed path. */
    d: string;
    start: Pt;
    end: Pt;
    /** The middle of the arrow, where a step number sits. */
    middle: Pt;
    /** The direction the arrow runs at its middle, in radians. */
    middleAngle: number;
    /** The arrow's length along its path, in pixels. */
    length: number;
    /** The path the arrow follows, tail to tip, for whatever is drawn or run along it. */
    centre: string;
    /** The arrow's outline as points, for keeping leaders' ends out from under it. */
    polygon: Pt[];
    /** Points along the arrow's body where a step number may sit, the middle first. */
    stations: Pt[];
};
/** An arrow shorter than this, in pixels, is all head: it is drawn this long instead, about its middle. */
export declare const MIN_FLOW_LENGTH = 36;
/**
 * `points` stretched at both ends, along the way each end already runs, to be `least` long; as they are when they
 * are long enough; nothing when they have no length, and so no direction to stretch in.
 */
export declare function atLeast(points: readonly Pt[], least: number): Pt[] | undefined;
/** `width` is the body's width at the head, in pixels. */
export declare function buildFlow(points: readonly Pt[], width: number): FlowGeometry | undefined;
