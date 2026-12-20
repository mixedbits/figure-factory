import { type IconName } from "./icons.ts";
import { type Weight } from "./text.ts";
import { type Hue, type Theme } from "./theme.ts";
/**
 * The pieces every kind of figure is painted from: the frame it sits in, its heading, a card, an arrowhead, a label
 * chip. A layout decides where things go; these decide how they look, from the theme alone.
 */
export interface TextStyle {
    size: number;
    weight?: Weight;
    fill: string;
    anchor?: "start" | "middle" | "end";
    /** Extra room between letters, in ems (captions in capitals). */
    tracking?: number;
    /** A colour to outline the letters with, so a line behind them stops short. */
    halo?: string;
}
/** One line of text with its middle at `y`. Text is set from its baseline, which sits about a third of its size lower. */
export declare function textAt(x: number, y: number, text: string, style: TextStyle): string;
/** The width of a caption set in capitals with tracking. */
export declare function captionWidth(text: string, size: number, tracking: number): number;
export interface Heading {
    svg: string;
    height: number;
    width: number;
}
/**
 * A figure's title and subtitle, set from the top-left corner `(x, y)`: the same for every kind of figure. Given a
 * `maxWidth`, each is broken over at most two lines to fit it; without one they stay on a line and the figure is
 * made as wide as they are.
 */
export declare function heading(theme: Theme, title: string, subtitle: string, x: number, y: number, maxWidth?: number): Heading;
export interface Caption {
    svg: string;
    height: number;
}
/**
 * A figure's caption: a sentence or two under it, set like the subtitle and wrapped to `maxWidth`. `y` is the top of
 * its first line. The same for every kind of figure.
 */
export declare function caption(theme: Theme, text: string, x: number, y: number, maxWidth: number): Caption;
export interface FrameOptions {
    id: string;
    width: number;
    height: number;
    /** A faint grid of dots behind a diagram; a chart sits on a plain surface. */
    dots: boolean;
    /** Whether anything in the figure is a lifted card; an illustration has none and leaves their definitions out. */
    cards?: boolean;
    label: string;
}
/** The opening of a figure: the `svg` element, the shared definitions, and the surface everything is drawn on. */
export declare function openFigure(theme: Theme, options: FrameOptions): string;
/** The group every card of a figure is drawn in: under the shadow that lifts them, or plain on paper. */
export declare function openCards(theme: Theme, id: string): string;
/** An icon from the set, drawn `size` px square with its corner at `(x, y)`. The stroke is kept 1.5 px at any size. */
export declare function icon(name: IconName, x: number, y: number, size: number, colour: string): string;
/** A card's face: the lifted surface with a border in its role's colour. Text and icon are added by the caller. */
export declare function cardFace(theme: Theme, id: string, x: number, y: number, w: number, h: number, hue: Hue | undefined, r: number): string;
/** A filled arrowhead with its tip at `(x, y)`, pointing along `angle` (radians). The back is notched, which reads lighter. */
export declare function arrowHead(x: number, y: number, angle: number, colour: string): string;
/** An open arrowhead (two strokes), for a message that does not wait or a reply. */
export declare function openHead(x: number, y: number, angle: number, colour: string): string;
export declare const CHIP: {
    readonly padX: 6;
    readonly height: 18;
};
export declare function chipWidth(text: string): number;
/** An edge's label: small text on a pad of the surface's colour, so the line under it stops short of the letters. */
export declare function chip(theme: Theme, cx: number, cy: number, text: string): string;
