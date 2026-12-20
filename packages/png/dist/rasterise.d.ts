/**
 * The process that draws: it takes an SVG that has been checked, the scale and the characters the bundled font
 * lacks, finds the system's fonts for them, and sends back the PNG. It runs apart from the caller so that a picture
 * that takes too long, or grows too large, can be stopped whatever resvg is doing. Its main thread only passes
 * messages and keeps watch: the work is done in a worker thread, so the watch is kept even while resvg draws. It
 * ends itself when its caller goes, when a job runs past its time, and when it holds more memory than it may.
 */
export interface Job {
    id: number;
    svg: string;
    scale: number;
    /** The size the SVG was checked to have: resvg must read the same, or nothing is drawn. */
    width: number;
    height: number;
    /** The bundled font's files. */
    fonts: string[];
    /** The characters the bundled font lacks, to find the system's fonts for: none for most figures. */
    missing: number[];
    family: string;
    /** How long finding the fonts may take, and then how long the drawing, in milliseconds. */
    fontTime: number;
    drawTime: number;
}
export type Answer = 
/** The process has started and loaded resvg: a job's time starts from here, not from its start. */
{
    ready: true;
} | {
    id: number;
    fonts: true;
} | {
    id: number;
    png: Uint8Array;
    none: number[];
} | {
    id: number;
    failed: true;
}
/** The process is ending itself: its job ran past its time, or it held more memory than it may. */
 | {
    id: number;
    ended: "time" | "memory";
};
/** The most memory a drawing process may hold, all of it: past this it ends itself. */
export declare const MOST_MEMORY = 1500000000;
export declare function draw(job: Job, files: string[]): Promise<Uint8Array | undefined>;
