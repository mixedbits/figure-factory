/**
 * Shows a figure in a page: plays one that has steps, and lets one in 3D be turned. `mount(element, result)` puts
 * the figure's SVG into `element`; for steps it adds a caption and Back / Next / Replay under it and plays the
 * timeline `renderFigure` made, with the Web Animations API; a 3D figure is turned by dragging it.
 *
 * This file imports nothing but the list of what the engine writes (`src/written.ts`, itself importing nothing), so a
 * page can load it without the engine (`runtime/mount.ts` is the same with the engine at hand,
 * for a caller that has a spec and no result yet). It decides nothing about how things move: every time, distance
 * and order is in the timeline (`src/motion/timeline.ts` says what an action is). It also trusts nothing in it: a
 * key is only ever looked up in a table of the SVG's own elements, a number is checked to be one before it is
 * written into a style, and a caption is set as text.
 *
 * A 3D figure cannot be turned by sliding what is drawn: it is drawn again from the new side. The result of
 * `renderFigure` carries a function for that (`frame`), which is the engine; given a result without it, a 3D
 * figure still plays what its steps show, hide and dim, and stays seen from where it was drawn.
 *
 * What is mounted is a result of the engine, never text from anywhere else: the SVG is read as XML and has to be
 * made of exactly the elements and attributes the engine writes (`WRITTEN_SVG`, shared with the PNG package). Anything
 * else is refused whole.
 */
export interface MountOptions {
    /** Whether the steps play one after another on their own once the figure is on screen. Default: yes. */
    autoplay?: boolean;
    /** Whether the caption and buttons are added under the figure. Default: yes. */
    controls?: boolean;
    /** Called whenever the step changes, with its number from 1 (0 before the first) and its caption. */
    onStep?: (step: number, caption: string) => void;
}
export interface Player {
    /** The step showing, counted from 1; 0 before the first. For a figure that moves over time: its phase. */
    readonly step: number;
    readonly steps: number;
    next(): void;
    back(): void;
    replay(): void;
    /** Shows the figure as it stands after `step`, without motion. */
    go(step: number): void;
    /** Turns a 3D figure to be seen from `azimuth` degrees round and `elevation` degrees up; nothing for any other. */
    turnTo(azimuth: number, elevation: number): void;
    /** Stops everything and takes the figure out of the element. */
    destroy(): void;
    /** For a figure that moves over time: plays it on from where it is, pauses it, and shows it at `t` (0 to 1). */
    play?(): void;
    pause?(): void;
    seek?(t: number): void;
    /** Whether it is playing. */
    readonly playing?: boolean;
}
/** A figure as `renderFigure` answers with it; only the SVG is needed. */
export interface Mountable {
    svg: string;
    timeline?: unknown;
    view?: {
        azimuth: number;
        elevation: number;
    };
    frame?: (played: number, azimuth: number, elevation: number, holding?: boolean) => string;
}
export declare function mount(element: Element, figure: Mountable, options?: MountOptions): Player | undefined;
