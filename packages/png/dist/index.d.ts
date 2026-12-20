import { type RenderResult } from "figurefactory";
/**
 * FigureFactory's figures as PNG images, for a host that can only show a picture. The engine draws the SVG; resvg
 * turns it into pixels, locally, with the font that comes with this package, so a PNG looks the same on every
 * machine and no label runs past the room the engine measured for it. The pixels are made in a process apart, so the
 * caller's event loop is never held and a picture that takes too long is stopped.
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
    /**
     * How long the pixels may take, in milliseconds: 10,000 by default, from 100 to 30,000. A host that draws for a
     * model (the MCP server) sets this itself and does not let the model choose it.
     */
    timeout?: number;
}
export type PngResult = {
    ok: true;
    /** The picture, as the bytes of a PNG file; missing when it took longer than `timeout`, which `mustFix` says. */
    png: Uint8Array | undefined;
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
 * Draws a figure from a spec, as `renderFigure` does, and makes it a PNG. Never throws and never rejects: a spec that
 * is refused, or an image that could not be made, comes back with the errors.
 */
export declare function renderPng(input: unknown, given?: PngOptions): Promise<PngResult>;
/**
 * A result of `renderFigure` as a PNG. Never throws and never rejects. Only what the engine could have drawn is
 * taken: an SVG with anything the engine never writes, or with more of anything than it writes, or whose size is not
 * the size the result gives, is refused.
 */
export declare function toPng(result: RenderResult, given?: {
    scale?: number;
    timeout?: number;
}): Promise<PngResult>;
