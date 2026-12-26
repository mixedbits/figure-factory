import { type Timeline } from "./motion/timeline.ts";
import type { FigureKind } from "./kind.ts";
import { type Normalised } from "./normalise.ts";
import { type Parsed } from "./spec.ts";
import { type Box } from "./svg.ts";
/**
 * Figures from FigureScript or JSON: diagrams (architecture, state, flow, sequence), charts, and illustrations, all drawn
 * from one theme as one SVG string. `HELP.md` is the spec as a model is told to write it; `help.ts` has the same
 * text as a string for a prompt.
 */
export { FIGURES_BRIEF, FIGURES_HELP } from "./help.ts";
export { EDIT_HELP, editLines, numberLines } from "./edit.ts";
export type { Edited } from "./edit.ts";
export { HELP_KINDS, helpFor, helpForKinds, LAID_OUT_KINDS } from "./help-for.ts";
export { RECIPE_SUBJECTS, recipeFor } from "./recipe-for.ts";
export { FORMAT_VERSION, VERSIONS_READ } from "./format.ts";
export { LIMITS } from "./limits.ts";
export { checkSpec, formatSpec, normalise } from "./normalise.ts";
export { Entry } from "./reading.ts";
export type { Formatted, Normalised } from "./normalise.ts";
export { FIGURE_SCHEMA } from "./schema.ts";
export { WRITTEN_SVG } from "./written.ts";
export { parseSpec } from "./spec.ts";
export type { FigureSpec } from "./spec.ts";
export type { FigureKind } from "./kind.ts";
export { DARK, LIGHT } from "./theme.ts";
export type { Theme } from "./theme.ts";
export type { Timeline } from "./motion/timeline.ts";
export interface RenderOptions {
    theme?: "light" | "dark";
    /**
     * The width the figure will be shown at, 860 by default. A diagram too wide for it is laid out the other way if
     * that is narrower, a chart is drawn narrower, and an illustration is laid out to it exactly (under 560 its labels
     * go in a numbered key below).
     */
    maxWidth?: number;
    /** A prefix for the ids inside the SVG; by default one made from the spec, so figures on one page do not clash. */
    id?: string;
    /**
     * For a figure with steps: the step to draw it at, counted from 1 (0 is before the first). Without it the figure
     * is drawn as it stands after its last step, and carries its timeline for `mount` to play.
     */
    step?: number;
    /** For a figure with steps: draws every step as a lettered panel with its caption, for print or a still image. */
    stepsAsPanels?: boolean;
    /**
     * For paper: a figure that needs no filter to read well. Converters to PDF commonly drop filters, and with them
     * every soft shadow; with `print` the engine draws none and gives what stood on a shadow an outline instead.
     */
    print?: boolean;
}
export type RenderResult = {
    ok: true;
    svg: string;
    width: number;
    height: number;
    /** What in the spec was ignored, left out, replaced or repaired. */
    warnings: string[];
    /**
     * What makes the picture wrong to show as it is: something the spec asked for was left out, is cut or is
     * hidden, or the text is too small to read at `maxWidth`.
     */
    mustFix: string[];
    /** What could be better in a picture that can be shown as it is. */
    advice: string[];
    /** Every warning and note once: all a revised spec could fix. */
    notes: string[];
    /** For a figure with steps: what happens in each, as data for `mount` to play. The SVG carries the same. */
    timeline?: Timeline;
    /** For a kind from an add-on that says so: where its things are in the drawing, in its pixels, by the add-on's names. */
    places?: Readonly<Record<string, Box>>;
    /** For a 3D figure that can be turned: where it is first seen from, in degrees round and degrees up. */
    view?: {
        azimuth: number;
        elevation: number;
    };
    /**
     * For a 3D figure: its SVG once `played` steps have played (a fraction is part-way through the next), seen
     * from `azimuth` and `elevation`. `mount` calls it to turn the figure and to play steps that move solids;
     * with `holding`, labels keep the sides they had in the frame before, as they should while it is dragged.
     */
    frame?: (played: number, azimuth: number, elevation: number, holding?: boolean) => string;
} | {
    ok: false;
    errors: string[];
    warnings: string[];
};
/** Bind compact use calls to an isolated set of reusable figures. */
export declare function createFigureLibrary(definitions: Record<string, unknown>): {
    formatSpec: (input: unknown, format?: "figurescript" | "json" | "full") => import("./normalise.ts").Formatted;
    renderFigure(input: unknown, options?: RenderOptions): RenderResult;
};
/**
 * An engine that also knows the kinds of `kinds` (add-ons, see `figurefactory/kind`) and the named figures of
 * `library`. Bound to what it is given: nothing is registered for `renderFigure` on its own, or for another engine.
 * Throws when an add-on can't be used: it takes a name another kind has, or its rows and schema don't agree.
 */
export declare function createFigures(options?: {
    kinds?: readonly FigureKind[];
    library?: Record<string, unknown>;
}): {
    /** The schema of a spec this engine reads. Treat it as read-only. */
    schema: import("./schema.ts").Schema;
    helpKinds: readonly string[];
    helpFor: (kind: unknown) => string;
    formatSpec: (input: unknown, format?: "figurescript" | "json" | "full") => import("./normalise.ts").Formatted;
    checkSpec: (value: unknown) => string[];
    normalise(input: unknown): Normalised;
    parseSpec(input: unknown): Parsed;
    renderFigure(input: unknown, given?: RenderOptions): RenderResult;
};
export type Figures = ReturnType<typeof createFigures>;
/**
 * Draws a figure of any kind from a spec (JSON text, or the value parsed from it) as an SVG string. Never throws on
 * a bad spec: it answers with the errors, worded for whoever wrote the spec to fix it.
 */
export declare function renderFigure(input: unknown, given?: RenderOptions): RenderResult;
/**
 * Whether a figure should go back to whoever wrote its spec: it was refused, or it was drawn but is wrong to show
 * as it is. Advice alone is not worth another round: a live run with a real model showed revising on it changes
 * little and sometimes loses content.
 */
export declare function needsRevision(result: RenderResult): boolean;
