import { type Report } from "../report.ts";
import { type Box, type Pt } from "../svg.ts";
import { type Theme } from "../theme.ts";
import type { Figure } from "./types.ts";
/** A block of label text as placed, for checks and for anything that wants to hit-test labels. */
export type PlacedLabel = {
    text: string;
    box: Box;
};
/** An illustration as drawn: its SVG, and where its labels and numbered markers ended up. */
export type Illustration = {
    svg: string;
    width: number;
    height: number;
    labels: PlacedLabel[];
    markers: Box[];
};
export type Marker = {
    at: Pt;
    number: number;
    colour: string;
};
/** Moves markers that sit on top of each other apart, a bounded number of times, keeping them in the frame. */
export declare function separateMarkers(markers: Marker[], frame: Box, radius: number): void;
/**
 * Draws an illustration that has been read from its spec. `maxWidth` is the width it is laid out for: under 560 px it
 * is drawn compact, with its labels in a numbered key below.
 */
export declare function renderIllustration(figure: Figure, theme: Theme, id: string, maxWidth: number, report: Report): Illustration;
