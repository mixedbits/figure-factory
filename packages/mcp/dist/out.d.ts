/**
 * The one directory the server writes into. It is chosen by whoever starts the server (`--out`, or the environment),
 * never by a tool's input; file names are made here and hold nothing from a spec.
 */
/** Where figures go when the server is not told: a folder of the system's temporary directory. */
export declare function defaultOutDir(): string;
/**
 * Makes the directory if it is missing and returns its real path. Refuses (throws, with a message for the person
 * starting the server) a directory that is a symbolic link itself, is not a directory, or, where the system has
 * owners, belongs to someone else or may be written by everyone: another user could otherwise choose where figures
 * go, or swap them.
 */
export declare function prepareOutDir(given: string): string;
/** The files of one figure, by their full paths. */
export interface Saved {
    svg: string;
    png: string | undefined;
}
/**
 * Saves a figure's SVG, and its PNG when there is one, as new files in `dir`. A file is only ever created, never
 * overwritten or followed through a link (`wx`); the directory is checked again first, in case it was replaced.
 */
export declare function saveFigure(dir: string, svg: string, png: Uint8Array | undefined): Promise<Saved>;
