import type { Report } from "../report.ts";
import { type Theme } from "../theme.ts";
/**
 * A figure's steps as a still: one lettered panel for each, (a), (b), …, with the step's caption over it, in a grid.
 * For print, a PDF, or anywhere a figure cannot be played. Each panel is the whole figure drawn as it stands after
 * that step, so nothing moves between panels but what the step changed.
 */
export interface PanelPicture {
    svg: string;
    width: number;
    height: number;
    caption: string;
}
export interface PanelOptions {
    /** The least width a panel is drawn at: below it this kind of figure changes how it is laid out. */
    leastPanel: number;
    /** The most lines of a step's caption: 3 without it. */
    captionLines?: number;
}
export declare function renderStepPanels(theme: Theme, id: string, maxWidth: number, titles: {
    title: string;
    subtitle: string;
    caption: string;
}, count: number, pictureAt: (step: number, width: number) => PanelPicture, options: PanelOptions, report: Report): {
    svg: string;
    width: number;
    height: number;
};
