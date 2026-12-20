/**
 * The process that draws: it takes an SVG that has been checked, the scale and the font files, and sends back the
 * PNG. It runs apart from the caller so that a picture that takes too long can be stopped, whatever resvg is doing.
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
    /** The system's font files for the characters the bundled font lacks: none for most figures. */
    more: string[];
    family: string;
}
export type Answer = {
    id: number;
    png: Uint8Array;
} | {
    id: number;
    failed: true;
};
export declare function draw(job: Job): Promise<Uint8Array | undefined>;
