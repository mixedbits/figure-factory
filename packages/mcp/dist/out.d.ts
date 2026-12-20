/**
 * The one directory the server writes into. It is chosen by whoever starts the server (`--out`, or the environment),
 * never by a tool's input; file names are made here and hold nothing from a spec.
 */
/** The output directory as checked at start: its real path, and which directory it is (device and inode). */
export interface OutDir {
    path: string;
    dev: number;
    ino: number;
}
/**
 * Where figures go when the server is not told: a folder of this user's own, in `$XDG_RUNTIME_DIR` when it is set,
 * or in the system's temporary directory, named with the user's id so users of one machine never share it.
 */
export declare function defaultOutDir(): string;
/**
 * Makes the directory if it is missing and returns it as checked. Refuses (throws, with a message for the person
 * starting the server) a directory that is a symbolic link itself, is not a directory, or, where the system has
 * owners, belongs to someone else or may be written by others; and one with an ancestor another user could change
 * (another's but root's, or writable by others without the sticky bit), since whoever can rename a directory on the
 * way can swap it.
 */
export declare function prepareOutDir(given: string): OutDir;
/** The files the server names: `figure-<UTC time>-<8 random hex digits>.svg` or `.png`. */
export declare const OWN_NAME: RegExp;
/**
 * Saves a figure's SVG, and its PNG when there is one, as new files under one name that is free for both, and
 * returns the names saved. Each file is created (`wx`, never over another or through a link), then checked to be in
 * the directory as it was at start before anything is written to it; if the directory was swapped, the files are
 * emptied and removed where they can be, and the save fails.
 */
export declare function saveFigure(out: OutDir, svg: string, png: Uint8Array | undefined): Promise<string[]>;
/**
 * Keeps the output directory within `keep` figures and `maxBytes`, by removing the server's own oldest figures
 * (only regular files named as the server names them; never `except`, nor a figure still being saved). A limit of 0
 * is no limit. Each removal checks the directory first, as a save does.
 */
export declare function prune(out: OutDir, keep: number, maxBytes: number, except: string): void;
