/**
 * `mount(element, figure, options)`: shows a figure in a page, plays its steps and lets a 3D one be turned. The
 * figure is what `renderFigure` answered with, or a spec (as text or as a value), which is drawn here first. This is
 * `runtime/player.ts` with the engine at hand; a page that only ever has results can load the player alone.
 */
import { type Figures, type RenderOptions } from "../src/index.ts";
import { type MountOptions as PlayOptions, type Player } from "./player.ts";
export type { Mountable, Player } from "./player.ts";
/** How to play a figure and, when it is given as a spec, how to draw it. */
export type MountOptions = PlayOptions & Pick<RenderOptions, "theme" | "maxWidth" | "id"> & {
    /** What draws a spec: an engine of `createFigures`, for one of an add-on's kind. The core alone without it. */
    figures?: Pick<Figures, "renderFigure">;
};
/**
 * Nothing is mounted, and nothing is answered, when the spec is refused. Text is always a spec, read as JSON:
 * SVG as text is never mounted, since text can come from anywhere and only the engine's own result is known to be
 * the engine's.
 */
export declare function mount(element: Element, figure: unknown, options?: MountOptions): Player | undefined;
