import type { Figure } from "./figure/types.ts";
import { type Bag } from "./read.ts";
import { Report } from "./report.ts";
import { type MotionDraft } from "./motion/steps.ts";
import type { Scene3 } from "./solid/types.ts";
import type { FigureKind, KindData } from "./kind.ts";
import { type Kinds } from "./kinds.ts";
import type { Plan } from "./motion/plan.ts";
import type { MoleculeSpec } from "./molecule/types.ts";
import { type HueName } from "./theme.ts";
/**
 * Reading a spec. Whatever comes in (a model's JSON, as text or parsed) is checked into the typed shapes below or
 * refused with messages a model can act on. Nothing later in the engine reads the raw input, so nothing later needs to
 * doubt its types, its sizes or its references: every count is under a limit, every text is cut to a length, every
 * number is finite, and every id an edge names is the index of something that exists.
 *
 * The reader is lenient, the same way for every kind of figure: a key it does not know is ignored, an entry it cannot
 * read is left out, a name outside a closed list is replaced by the default, and each of these is a warning. Only a
 * spec that is not JSON, has no known type, is over a limit, or leaves nothing to draw is refused.
 */
export type GraphType = "architecture" | "state" | "flow";
export type EdgeStyle = "sync" | "async" | "data";
export interface GraphNode {
    id: string;
    label: string;
    detail: string;
    /** The spec's word for what the node is, lower-cased letters only; empty when it gave none. */
    kind: string;
    tone: HueName | undefined;
    /** Index of its group, or -1. */
    group: number;
}
export interface GraphGroup {
    id: string;
    label: string;
    parent: number;
    tone: HueName | undefined;
}
export interface GraphEdge {
    /** A name of its own, for a step to refer to; empty when the spec gave none. */
    id: string;
    /** A node's index, or `nodes.length` plus a group's index. */
    from: number;
    to: number;
    label: string;
    style: EdgeStyle;
    arrows: "end" | "both" | "none";
}
export interface GraphSpec {
    type: GraphType;
    title: string;
    subtitle: string;
    caption: string;
    direction: "right" | "down" | undefined;
    nodes: GraphNode[];
    groups: GraphGroup[];
    edges: GraphEdge[];
    motion?: MotionDraft;
}
export interface SequenceParticipant {
    id: string;
    label: string;
    kind: string;
}
export type SequenceStep = {
    type: "message";
    id: string;
    from: number;
    to: number;
    label: string; /** A line of smaller text under the label. */
    note: string;
    kind: "sync" | "reply" | "async";
} | {
    type: "note";
    id: string;
    text: string;
    over: number[];
};
export interface SequenceSpec {
    type: "sequence";
    title: string;
    subtitle: string;
    caption: string;
    participants: SequenceParticipant[];
    steps: SequenceStep[];
    motion?: MotionDraft;
}
export type ChartType = "bar" | "line" | "area" | "scatter" | "pie" | "donut" | "histogram" | "plot";
export interface ChartSeries {
    name: string;
    /** The hue the spec asked for; the theme's next one when it asked for none. */
    hue: HueName | undefined;
    /** For bar, line and area: one value for each place on the x axis, `undefined` where there is none. */
    values: (number | undefined)[];
    /** For scatter, and for a line given as points. */
    points: {
        x: number;
        y: number;
    }[];
}
export interface ChartSpec {
    type: ChartType;
    title: string;
    subtitle: string;
    caption: string;
    source: string;
    xLabel: string;
    yLabel: string;
    /** A unit written with each value: a currency sign goes before, anything else after. */
    unit: string;
    /** Names along the x axis, when it is one of categories. */
    categories: string[];
    /** Numbers along the x axis, when the spec gave numbers for `x`. */
    xValues: number[];
    series: ChartSeries[];
    stacked: boolean;
    trend: boolean;
    slices: {
        label: string;
        value: number;
    }[];
    values: number[];
    bins: number | undefined;
    functions: {
        label: string;
        expr: string;
    }[];
    domain: [number, number];
    range: [number, number] | undefined;
    motion?: MotionDraft;
}
/** A figure of an add-on's kind: what the add-on read, which only the add-on looks into. */
export interface AddedSpec extends KindData {
    type: "added";
    kind: FigureKind;
    data: KindData;
    plan: Plan | undefined;
    /** The core's steps, which an add-on's kind has none of: its own are its plan. */
    motion?: MotionDraft;
}
export type FigureSpec = GraphSpec | SequenceSpec | ChartSpec | Figure | Scene3 | MoleculeSpec | AddedSpec;
export interface Parsed {
    spec: FigureSpec | undefined;
    errors: string[];
    warnings: string[];
}
export declare function article(word: string): string;
/** The spec's type as one of the engine's own words, or "" when it names none. */
export declare function typeOf(bag: Bag, out: Report, kinds?: Kinds): string;
/** Reads a spec given as FigureScript, JSON text or as the value parsed from it, saying what it found into `out`. */
export declare function readSpec(given: unknown, out: Report, kinds?: Kinds): FigureSpec | undefined;
/** Reads a spec on its own, for a caller that wants to check one without drawing it. */
export declare function parseSpec(input: unknown): Parsed;
export declare function parseWith(input: unknown, kinds: Kinds): Parsed;
