/**
 * Layered layout of a graph whose nodes may sit in nested groups.
 *
 * Each group is laid out on its own, innermost first, and then stands in its parent as one box. An edge that crosses
 * a group's border gets a port on that border: a point with no size that is laid out with the group's own nodes, so
 * the edge is ordered and routed inside the group like any other and leaves it where it causes the fewest crossings.
 * The parent then meets the group at that port.
 *
 * Inside one group the stages are the usual ones (Sugiyama): edges that close a cycle are turned round; each node
 * gets a layer, the longest path to it; an edge across several layers gets a bend in each; the nodes of each layer
 * are ordered to cross few edges; each gets a place as near its neighbours as the gaps allow. Edges are then routed
 * square in the gaps between layers, each turning on a track of its own.
 *
 * Everything is worked out across (`u`) and along (`v`) the layers and turned to the page at the end: `right` puts the
 * layers side by side, `down` one under another. Every loop that could grow with a hostile graph draws on one budget
 * of work; when it is spent the layout stops improving and returns what it has, which is still a valid picture.
 */
import type { Box } from "./svg.ts";
export interface LayeredNode {
    w: number;
    h: number;
    /** Index of the group it sits in, or -1. */
    group: number;
    /** Room kept clear before it across the layers, for a loop back to itself. */
    lead: number;
}
export interface LayeredGroup {
    parent: number;
    labelWidth: number;
}
export interface LayeredEdge {
    /** A node's index, or `nodes.length` plus a group's index. */
    from: number;
    to: number;
    labelWidth: number;
    labelHeight: number;
}
export interface LayeredInput {
    direction: "right" | "down";
    nodes: readonly LayeredNode[];
    groups: readonly LayeredGroup[];
    edges: readonly LayeredEdge[];
    /** Tighter spacing between layers, for graphs of small nodes. */
    compact: boolean;
    /**
     * The most room across the graph may take, when set: a layer that would be wider is split, its later nodes moving
     * to the next, and layers are kept over each other instead of each lined up with its neighbours. For a graph too
     * wide to read however it is turned (a hub with a dozen spokes).
     */
    maxAcross?: number;
}
export type { Box };
/** One stretch of an edge from a layer to the next: straight, or turning at `bend` (a place along the flow). */
export interface Hop {
    fromX: number;
    fromY: number;
    toX: number;
    toY: number;
    bend: number | undefined;
    /** Whether the edge's label was given room on this stretch. */
    labelled: boolean;
}
export interface LayeredOutput {
    width: number;
    height: number;
    nodes: Box[];
    groups: Box[];
    /** How far from each group's left side its caption starts: wherever no edge enters through it. */
    captions: number[];
    /** Each edge's stretches from its `from` to its `to`; empty for an edge that cannot be drawn. */
    edges: Hop[][];
}
export declare function layoutLayered(input: LayeredInput): LayeredOutput;
