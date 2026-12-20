/**
 * Places the labels of one drawing in columns beside it, each joined to its part by a leader. The rules are the ones
 * a textbook figure follows: labels line up in a column, none overlaps another, each sits as near the height of
 * what it names as its neighbours allow, and leaders don't cross.
 */
import type { Box, Pt } from "../svg.ts";
export type Side = "left" | "right";
export type CalloutRequest = {
    name: string;
    note?: string;
    /** A numbered step: the label starts with the number's badge and has no leader. */
    badge?: number;
    badgeColour?: string;
    anchor: Pt;
    side: Side;
};
export type Callout = {
    request: CalloutRequest;
    nameLines: string[];
    noteLines: string[];
    /** The label's text block. */
    box: Box;
    /** The leader as a line of two or three points from the label to the part; absent for a badge label. */
    leader?: Pt[];
};
export type TextStyle = {
    nameSize: number;
    noteSize: number;
    nameLine: number;
    noteLine: number;
    badgeRadius: number;
};
/** A label is set like a diagram's node: its name in the node's type, its note in the detail's. */
export declare const LABEL_STYLE: TextStyle;
/**
 * Whether a label sits well in a column `columnWidth` wide: its name and note whole, nothing cut to fit its lines,
 * and its note on no more than `mostNoteLines`.
 */
export declare function fitsColumn(request: CalloutRequest, columnWidth: number, style: TextStyle, mostNoteLines: number): boolean;
/** The column width the labels want: as wide as the widest name or a comfortable note line, up to `cap`. */
export declare function naturalColumnWidth(requests: readonly CalloutRequest[], cap: number, style: TextStyle): number;
/**
 * Tops for a column of labels: each as close to the top it wants as possible, in order, never overlapping, and all
 * between `top` and `bottom`. Labels that would collide are moved together as one block centred on what they want.
 */
export declare function spreadColumn(wanted: readonly number[], heights: readonly number[], top: number, bottom: number): number[];
export declare function segmentsCross(a: Pt, b: Pt, c: Pt, d: Pt): boolean;
export type Column = {
    side: Side;
    /** The edge of the column next to the figure: labels are set flush against it. */
    edge: number;
    width: number;
    top: number;
    bottom: number;
};
/** The pairs of labels whose leaders cross, for telling whoever wrote the spec what the layout could not untangle. */
export declare function crossingLeaders(callouts: readonly Callout[]): [Callout, Callout][];
/** The height a column needs for these labels with nothing overlapping. */
export declare function columnHeight(requests: readonly CalloutRequest[], columnWidth: number, style: TextStyle): number;
/**
 * The labels of one column, placed. They start in the order of what they point at, top to bottom; then, a bounded
 * number of times, two neighbours whose leaders cross are swapped if that leaves fewer crossings.
 */
export declare function layoutColumn(requests: readonly CalloutRequest[], column: Column, style: TextStyle): Callout[];
