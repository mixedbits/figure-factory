import { randomBytes } from "node:crypto";
import { lstatSync, mkdirSync, readdirSync, realpathSync, type Stats, statSync, unlinkSync } from "node:fs";
import { type FileHandle, open } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";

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
export function defaultOutDir(): string {
  const base = process.env["XDG_RUNTIME_DIR"] || tmpdir();
  const uid = typeof process.getuid === "function" ? `-${process.getuid()}` : "";
  return join(base, `figurefactory-mcp${uid}`);
}

/**
 * Makes the directory if it is missing and returns it as checked. Refuses (throws, with a message for the person
 * starting the server) a directory that is a symbolic link itself, is not a directory, or, where the system has
 * owners, belongs to someone else or may be written by others; and one with an ancestor another user could change
 * (another's but root's, or writable by others without the sticky bit), since whoever can rename a directory on the
 * way can swap it.
 */
export function prepareOutDir(given: string): OutDir {
  const path = resolve(given);
  mkdirSync(path, { recursive: true, mode: 0o700 });
  refuseUnsafe(path, lstatSync(path));
  const real = realpathSync(path);
  for (let dir = dirname(real); ; dir = dirname(dir)) {
    refuseUnsafeAncestor(dir);
    if (dirname(dir) === dir) break;
  }
  const stats = statSync(real);
  return { path: real, dev: stats.dev, ino: stats.ino };
}

const owned = (stats: Stats): boolean => typeof process.getuid !== "function" || stats.uid === process.getuid();

function refuseUnsafe(path: string, stats: Stats): void {
  if (stats.isSymbolicLink()) throw new Error(`${path} is a symbolic link; give the directory it points to, or another`);
  if (!stats.isDirectory()) throw new Error(`${path} is not a directory`);
  if (typeof process.getuid !== "function") return;
  if (!owned(stats)) throw new Error(`${path} belongs to another user; give a directory of your own`);
  if ((stats.mode & 0o022) !== 0) throw new Error(`${path} may be written by others; give a directory only you can write`);
}

/** An ancestor of the output directory: ours or root's, and not writable by others unless sticky. */
function refuseUnsafeAncestor(parent: string): void {
  if (typeof process.getuid !== "function") return;
  const stats = statSync(parent);
  const byRoot = stats.uid === 0;
  const sticky = (stats.mode & 0o1000) !== 0;
  if ((!owned(stats) && !byRoot) || ((stats.mode & 0o022) !== 0 && !sticky)) {
    throw new Error(`${parent}, a directory the output directory is in, may be changed by others; give a directory inside one of your own`);
  }
}

/** The files the server names: `figure-<UTC time>-<8 random hex digits>.svg` or `.png`. */
export const OWN_NAME = /^figure-\d{8}-\d{6}-[0-9a-f]{8}\.(svg|png)$/;

/** The figures whose files are being saved now, which pruning leaves alone. */
const saving = new Set<string>();

function nameOf(now: Date): string {
  const stamp = now.toISOString().slice(0, 19).replace(/[-:]/g, "").replace("T", "-");
  return `figure-${stamp}-${randomBytes(4).toString("hex")}`;
}

function sameFile(a: Stats, b: { dev: number; ino: number }): boolean {
  return a.dev === b.dev && a.ino === b.ino;
}

/** Whether the output directory is still the one checked at start, and `path` resolves inside it. */
function dirInPlace(out: OutDir, path: string): boolean {
  try {
    const dir = lstatSync(out.path);
    return !dir.isSymbolicLink() && sameFile(dir, out) && realpathSync(dirname(path)) === out.path;
  } catch {
    return false;
  }
}

/** Whether `path` is still the file the handle holds, in the directory as checked at start. */
function inPlace(out: OutDir, path: string, file: Stats): boolean {
  try {
    if (!dirInPlace(out, path)) return false;
    const here = lstatSync(path);
    return here.isFile() && sameFile(here, file);
  } catch {
    return false;
  }
}

/** The real path of a file's directory as it resolves now, if it does. */
function resolvedDir(path: string): string | undefined {
  try {
    return realpathSync(dirname(path));
  } catch {
    return undefined;
  }
}

/**
 * Gives up a file the server created: emptied through its handle, then removed wherever it can be found: where it
 * was made, or, when the directory was swapped for a link, in a directory the path led to after it was opened.
 */
async function discard(handle: FileHandle, path: string, seen: (string | undefined)[]): Promise<void> {
  const file = await handle.stat();
  await handle.truncate(0).catch(() => {});
  await handle.close().catch(() => {});
  for (let tries = 0; tries < 20; tries++) {
    const dirs = new Set([dirname(path), ...seen, resolvedDir(path)].filter((dir): dir is string => dir !== undefined));
    for (const dir of dirs) {
      const candidate = join(dir, basename(path));
      try {
        const here = lstatSync(candidate);
        if (here.isFile() && sameFile(here, file)) {
          unlinkSync(candidate);
          return;
        }
      } catch {
        // Not there.
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 1));
  }
}

/**
 * Saves a figure's SVG, and its PNG when there is one, as new files under one name that is free for both, and
 * returns the names saved. Each file is created (`wx`, never over another or through a link), then checked to be in
 * the directory as it was at start before anything is written to it; if the directory was swapped, the files are
 * emptied and removed where they can be, and the save fails.
 */
export async function saveFigure(out: OutDir, svg: string, png: Uint8Array | undefined): Promise<string[]> {
  const contents: (string | Uint8Array)[] = png === undefined ? [svg] : [svg, png];
  for (let tries = 0; tries < 20; tries++) {
    const base = nameOf(new Date());
    if (saving.has(base)) continue;
    saving.add(base);
    try {
      const saved = await saveAs(out, base, png === undefined, contents);
      if (saved !== undefined) return saved;
    } finally {
      saving.delete(base);
    }
  }
  throw new Error("no free name for the figure");
}

/** Saves the figure's files under `base`, or returns undefined when one of the names is taken. */
async function saveAs(out: OutDir, base: string, svgOnly: boolean, contents: (string | Uint8Array)[]): Promise<string[] | undefined> {
  const names = svgOnly ? [`${base}.svg`] : [`${base}.svg`, `${base}.png`];
  const handles: { handle: FileHandle; path: string; seen: (string | undefined)[] }[] = [];
  let taken = false;
  for (const name of names) {
    const path = join(out.path, name);
    try {
      const handle = await open(path, "wx", 0o600);
      handles.push({ handle, path, seen: [resolvedDir(path)] });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") {
        for (const each of handles) await discard(each.handle, each.path, each.seen);
        throw error;
      }
      taken = true;
      break;
    }
  }
  if (taken) {
    for (const each of handles) await discard(each.handle, each.path, each.seen);
    return undefined;
  }
  for (const each of handles) {
    if (inPlace(out, each.path, await each.handle.stat())) continue;
    each.seen.push(resolvedDir(each.path));
    for (const one of handles) await discard(one.handle, one.path, one.seen);
    throw new Error("the output directory changed while saving");
  }
  for (const [at, each] of handles.entries()) {
    await each.handle.writeFile(contents[at]!);
    await each.handle.close();
  }
  return names;
}

/**
 * Keeps the output directory within `keep` figures and `maxBytes`, by removing the server's own oldest figures
 * (only regular files named as the server names them; never `except`, nor a figure still being saved). A limit of 0
 * is no limit. Each removal checks the directory first, as a save does.
 */
export function prune(out: OutDir, keep: number, maxBytes: number, except: string): void {
  if (keep === 0 && maxBytes === 0) return;
  const figures = new Map<string, { files: string[]; bytes: number; time: number }>();
  for (const name of readdirSync(out.path)) {
    if (!OWN_NAME.test(name)) continue;
    const stats = lstatSync(join(out.path, name));
    if (!stats.isFile()) continue;
    const base = name.slice(0, -4);
    const figure = figures.get(base) ?? { files: [], bytes: 0, time: stats.mtimeMs };
    figure.files.push(name);
    figure.bytes += stats.size;
    figure.time = Math.min(figure.time, stats.mtimeMs);
    figures.set(base, figure);
  }
  const oldestFirst = [...figures.entries()].sort(([a, x], [b, y]) => x.time - y.time || a.localeCompare(b));
  let count = oldestFirst.length;
  let bytes = oldestFirst.reduce((sum, [, figure]) => sum + figure.bytes, 0);
  for (const [base, figure] of oldestFirst) {
    const over = (keep > 0 && count > keep) || (maxBytes > 0 && bytes > maxBytes);
    if (!over) break;
    if (base === except || saving.has(base)) continue;
    for (const name of figure.files) {
      // The same checks as a save: the directory as it was at start, and a regular file in it.
      const path = join(out.path, name);
      if (!dirInPlace(out, path)) throw new Error("the output directory changed while pruning");
      if (lstatSync(path).isFile()) unlinkSync(path);
    }
    count--;
    bytes -= figure.bytes;
  }
}
