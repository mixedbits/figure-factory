/**
 * The design system: one object a figure is drawn from. Nothing else in the engine names a colour, a font or a size
 * of type, so a new look is a new theme and a spec can never choose any of them.
 */
import { type ColorName } from "./format.ts";
export type HueName = "blue" | "indigo" | "violet" | "pink" | "rose" | "orange" | "amber" | "green" | "teal" | "cyan" | "slate";
/** One colour role in four strengths: a wash to fill with, a line to border with, an ink to draw with, a solid mark. */
export interface Hue {
    tint: string;
    border: string;
    ink: string;
    solid: string;
}
export interface Theme {
    name: "light" | "dark";
    /**
     * For paper: nothing is drawn with a filter. Converters to PDF commonly drop filters, and a figure must read as
     * well without its soft shadows: every card has its border, and a solid's shadow is a flat tone.
     */
    print?: boolean;
    font: string;
    /** The page a figure sits on, and the dots of its grid. */
    canvas: string;
    dot: string;
    /** A card: its face (top to bottom), its plain border, the shadow under it. */
    cardTop: string;
    cardBottom: string;
    cardBorder: string;
    shadow: string;
    shadowNear: number;
    shadowFar: number;
    /** Text, strongest to faintest. */
    text: string;
    textMuted: string;
    textFaint: string;
    /** Edges of a diagram and their arrowheads. */
    edge: string;
    /** The thin line from a label to the thing it names, drawn across coloured artwork, so stronger than an edge. */
    leader: string;
    /** A group of nodes: its wash, border and caption. */
    groupFill: string;
    groupBorder: string;
    groupLabel: string;
    /** A chart's gridlines and axis line. */
    grid: string;
    axis: string;
    hues: Record<HueName, Hue>;
    /**
     * Colours of a chart's series, in the order they are given out: never cycled, so a chart shows at most this many.
     * Each list is checked against its own surface for lightness, chroma, and separation under colour-blindness.
     */
    series: readonly string[];
    /** The colour of what is folded into "Other". */
    seriesOther: string;
    /**
     * The colours a bold flow arrow of an illustration may be named: the same hues as a diagram's cards and a chart's
     * series, so an arrow called "blue" is the blue of everything else on the page.
     */
    flows: Record<FlowName, FlowColour>;
}
/** The colours a spec may name: one list, the format's, wherever a colour is named. */
export declare const FLOW_NAMES: readonly ["red", "orange", "yellow", "green", "teal", "cyan", "blue", "indigo", "purple", "pink", "grey", "dark", "white"];
export type FlowName = ColorName;
/** The hue of the theme each colour a spec may name is drawn in, on a node, a group or a series. */
export declare const HUE_OF: Readonly<Record<ColorName, HueName>>;
/** A flow arrow's colour, and the colour of the numbered badge that names the arrow in the labels. */
export interface FlowColour {
    fill: string;
    badge: string;
}
/** Sizes of type and the spacing grid, the same in both themes. */
export declare const TYPE: {
    readonly title: 16;
    readonly subtitle: 12.5;
    readonly node: 13;
    readonly detail: 11.5;
    readonly edge: 11;
    readonly group: 10.5;
    readonly axis: 11;
    readonly legend: 11.5;
    readonly caption: 10.5;
};
/** A node's text shown smaller than this, once a figure is fitted to the width it is shown at, is too small to read. */
export declare const READABLE = 11;
/** Line heights for text set in lines of its own: a wrapped title, a caption under a figure, a label and its note. */
export declare const LEADING: {
    readonly title: 22;
    readonly subtitle: 17;
    readonly node: 17;
    readonly detail: 15;
};
export declare const SPACE: {
    /** Room between the figure's edge and its content. */
    readonly margin: 28;
    /** Corner radius of a card, a group and the figure itself. */
    readonly radius: 11;
    readonly groupRadius: 14;
    readonly frameRadius: 16;
};
export declare const LIGHT: Theme;
export declare const DARK: Theme;
export declare function themeOf(name: "light" | "dark"): Theme;
