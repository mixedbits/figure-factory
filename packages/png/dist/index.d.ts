import { type RenderResult } from "figurefactory";
/**
 * FigureFactory's figures as PNG images, for a host that can only show a picture. The engine draws the SVG; resvg
 * turns it into pixels, locally, with the font that comes with this package, so a PNG looks the same on every
 * machine and no label runs past the room the engine measured for it.
 */
export interface PngOptions {
    theme?: "light" | "dark";
    /** The width the figure is laid out for, in CSS pixels, as for `renderFigure`; 860 by default. */
    maxWidth?: number;
    /** Image pixels per CSS pixel, 2 by default, from 0.25 to 4; lowered when the image would be too large. */
    scale?: number;
    /** For a figure with steps: the step to draw it at, counted from 1, as for `renderFigure`. */
    step?: number;
    /** For a figure with steps: every step as a lettered panel. */
    stepsAsPanels?: boolean;
    /** For paper: no filter and no `paint-order`, as for `renderFigure`. */
    print?: boolean;
}
export type PngResult = {
    ok: true;
    /** The picture, as the bytes of a PNG file. */
    png: Uint8Array;
    /** The SVG it was made from. */
    svg: string;
    /** The figure's size in CSS pixels; the image is `scale` times as large, rounded. */
    width: number;
    height: number;
    /** The scale the image was made at: the one asked for, unless that would have been too large. */
    scale: number;
    warnings: string[];
    mustFix: string[];
    advice: string[];
    notes: string[];
} | {
    ok: false;
    errors: string[];
    warnings: string[];
};
/**
 * Draws a figure from a spec, as `renderFigure` does, and makes it a PNG. Never throws: a spec that is refused, or an
 * image that could not be made, comes back with the errors.
 */
export declare function renderPng(input: unknown, given?: PngOptions): PngResult;
/**
 * A result of `renderFigure` as a PNG. Never throws. Only what the engine drew is taken: an SVG from anywhere else,
 * or one whose size is not the size the result gives, is refused.
 */
export declare function toPng(result: RenderResult, given?: {
    scale?: number;
}): PngResult;
