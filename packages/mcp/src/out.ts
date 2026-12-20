import { lstatSync, mkdirSync, realpathSync, type Stats } from "node:fs";
import { writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

/**
 * The one directory the server writes into. It is chosen by whoever starts the server (`--out`, or the environment),
 * never by a tool's input; file names are made here and hold nothing from a spec.
 */

/** Where figures go when the server is not told: a folder of the system's temporary directory. */
export function defaultOutDir(): string {
  return join(tmpdir(), "figurefactory-mcp");
}

/**
 * Makes the directory if it is missing and returns its real path. Refuses (throws, with a message for the person
 * starting the server) a directory that is a symbolic link itself, is not a directory, or, where the system has
 * owners, belongs to someone else or may be written by everyone: another user could otherwise choose where figures
 * go, or swap them.
 */
export function prepareOutDir(given: string): string {
  const path = resolve(given);
  mkdirSync(path, { recursive: true, mode: 0o700 });
  refuseUnsafe(path, lstatSync(path));
  return realpathSync(path);
}

function refuseUnsafe(path: string, stats: Stats): void {
  if (stats.isSymbolicLink()) throw new Error(`${path} is a symbolic link; give the directory it points to, or another`);
  if (!stats.isDirectory()) throw new Error(`${path} is not a directory`);
  if (typeof process.getuid !== "function") return;
  if (stats.uid !== process.getuid()) throw new Error(`${path} belongs to another user; give a directory of your own`);
  if ((stats.mode & 0o002) !== 0) throw new Error(`${path} may be written by everyone; give a directory only you can write`);
}

/** The files of one figure, by their full paths. */
export interface Saved {
  svg: string;
  png: string | undefined;
}

let made = 0;

/** A name of this server's own: the time and a count, so names sort by when they were drawn. */
function nameOf(now: Date, count: number): string {
  const stamp = now.toISOString().slice(0, 19).replace(/[-:]/g, "").replace("T", "-");
  return `figure-${stamp}-${count}`;
}

/**
 * Saves a figure's SVG, and its PNG when there is one, as new files in `dir`. A file is only ever created, never
 * overwritten or followed through a link (`wx`); the directory is checked again first, in case it was replaced.
 */
export async function saveFigure(dir: string, svg: string, png: Uint8Array | undefined): Promise<Saved> {
  refuseUnsafe(dir, lstatSync(dir));
  if (realpathSync(dir) !== dir) throw new Error("the output directory has moved");
  for (let tries = 0; ; tries++) {
    const base = join(dir, nameOf(new Date(), ++made));
    try {
      await writeFile(`${base}.svg`, svg, { flag: "wx", mode: 0o600 });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "EEXIST" && tries < 100) continue;
      throw error;
    }
    if (png === undefined) return { svg: `${base}.svg`, png: undefined };
    await writeFile(`${base}.png`, png, { flag: "wx", mode: 0o600 });
    return { svg: `${base}.svg`, png: `${base}.png` };
  }
}
