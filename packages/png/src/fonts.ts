import { closeSync, openSync, readdirSync, readSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

/**
 * Which characters a font has, read from its `cmap` table without reading the rest of the file, and which of the
 * system's font files to hand resvg for the characters the bundled font lacks. The system's fonts are listed once
 * a process, the first time a figure needs one, from their character tables alone; the list has a bound.
 */

/** The characters a font file has, as sorted ranges: `[first, last, first, last, …]`. */
export type Ranges = readonly number[];

/** Reads `length` bytes at `offset` of a font file. */
type Reader = (offset: number, length: number) => DataView;

const MOST_FILES = 3000;
const MOST_DEPTH = 4;
/** No table of characters is read past this many bytes. */
const MOST_TABLE = 4_000_000;
/**
 * The most work one font file is given: characters looked up one by one, segments and groups read, ranges kept. A
 * font's table can say it has many more; past these it is read no further, and what was read is what it has.
 */
const MOST_LOOKED_UP = 1_200_000;
const MOST_SEGMENTS = 8192;
const MOST_GROUPS = 65_536;
const MOST_RANGES = 100_000;
/** The most of the system's font files one figure is drawn with. */
const MOST_CHOSEN = 8;
const FONT_FILE = /\.(ttf|otf|ttc)$/i;
/** The tables that hold outlines: `glyf`, `CFF ` and `CFF2`. */
const OUTLINES = new Set([0x676c7966, 0x43464620, 0x43464632]);
/** The tables that hold glyphs as bitmaps: `sbix`, `CBDT`. */
const PICTURES = new Set([0x73626978, 0x43424454]);
/** A font that has a box for every character there is: what it draws is never the character. */
const NOT_A_FONT = /lastresort/i;

/** The ranges of characters in a font, from its first face's (or, in a collection, every face's) `cmap`. */
export function rangesOf(read: Reader, size: number): Ranges {
  const head = read(0, 12);
  const faces: number[] = [];
  if (head.getUint32(0) === 0x74746366) {
    // A collection: a list of where each face's table directory starts.
    const count = Math.min(64, read(8, 4).getUint32(0));
    const offsets = read(12, 4 * count);
    for (let k = 0; k < count; k++) faces.push(offsets.getUint32(4 * k));
  } else faces.push(0);
  const ranges: number[] = [];
  const budget = { lookedUp: 0 };
  for (const face of faces) {
    const tables = read(face + 4, 2).getUint16(0);
    const directory = read(face + 12, 16 * tables);
    const tags = Array.from({ length: tables }, (_, k) => directory.getUint32(16 * k));
    // A face whose glyphs are pictures (a colour emoji font of bitmaps) is one resvg draws nothing from.
    if (!tags.some((tag) => OUTLINES.has(tag)) || tags.some((tag) => PICTURES.has(tag))) continue;
    for (let k = 0; k < tables; k++) {
      if (directory.getUint32(16 * k) !== 0x636d6170) continue;
      const offset = directory.getUint32(16 * k + 8);
      const length = Math.min(directory.getUint32(16 * k + 12), MOST_TABLE, size - offset);
      if (length > 4) for (const value of cmapRanges(read(offset, length), budget)) if (ranges.length < 2 * MOST_RANGES) ranges.push(value);
    }
  }
  return merged(ranges);
}

/** The ranges of a `cmap` table: from its format 12 subtable if it has one, else from format 4. */
function cmapRanges(data: DataView, budget: { lookedUp: number }): number[] {
  let format4 = -1;
  let format12 = -1;
  const subtables = data.getUint16(2);
  for (let k = 0; k < subtables && 4 + 8 * k + 8 <= data.byteLength; k++) {
    const platform = data.getUint16(4 + 8 * k);
    const encoding = data.getUint16(4 + 8 * k + 2);
    const at = data.getUint32(4 + 8 * k + 4);
    if (at + 2 > data.byteLength) continue;
    const format = data.getUint16(at);
    if (format === 12 && (platform === 0 || (platform === 3 && encoding === 10))) format12 = at;
    if (format === 4 && (platform === 0 || (platform === 3 && encoding === 1))) format4 = at;
  }
  if (format12 >= 0) return format12Ranges(data, format12);
  if (format4 >= 0) return format4Ranges(data, format4, budget);
  return [];
}

function format12Ranges(data: DataView, at: number): number[] {
  const ranges: number[] = [];
  const groups = Math.min(data.getUint32(at + 12), Math.floor((data.byteLength - at - 16) / 12), MOST_GROUPS);
  for (let k = 0; k < groups; k++) {
    const group = at + 16 + 12 * k;
    const first = data.getUint32(group);
    const last = data.getUint32(group + 4);
    // A group that starts at glyph 0 maps its first character to nothing.
    const start = data.getUint32(group + 8) === 0 ? first + 1 : first;
    if (start <= last) ranges.push(start, last);
  }
  return ranges;
}

function format4Ranges(data: DataView, at: number, budget: { lookedUp: number }): number[] {
  const ranges: number[] = [];
  const segments = data.getUint16(at + 6) / 2;
  const ends = at + 14;
  const starts = ends + 2 * segments + 2;
  const deltas = starts + 2 * segments;
  const offsets = deltas + 2 * segments;
  if (offsets + 2 * segments > data.byteLength) return ranges;
  for (let k = 0; k < Math.min(segments, MOST_SEGMENTS); k++) {
    const last = data.getUint16(ends + 2 * k);
    const first = data.getUint16(starts + 2 * k);
    const delta = data.getUint16(deltas + 2 * k);
    const offset = data.getUint16(offsets + 2 * k);
    if (first > last || first === 0xffff) continue;
    if (offset === 0) {
      ranges.push(first, last);
      continue;
    }
    // Each character's glyph is looked up: a 0 there (or after the delta) is a character the font lacks.
    for (let code = first; code <= last; code++) {
      if (++budget.lookedUp > MOST_LOOKED_UP) return ranges;
      const where = offsets + 2 * k + offset + 2 * (code - first);
      if (where + 2 > data.byteLength) break;
      const glyph = data.getUint16(where);
      if (glyph !== 0 && ((glyph + delta) & 0xffff) !== 0) ranges.push(code, code);
    }
  }
  return ranges;
}

/** Ranges sorted, and joined where they touch. */
function merged(ranges: number[]): number[] {
  const pairs: [number, number][] = [];
  for (let k = 0; k + 1 < ranges.length; k += 2) pairs.push([ranges[k]!, ranges[k + 1]!]);
  pairs.sort((a, b) => a[0] - b[0]);
  const out: number[] = [];
  for (const [first, last] of pairs) {
    const end = out.length - 1;
    if (end > 0 && first <= out[end]! + 1) out[end] = Math.max(out[end]!, last);
    else out.push(first, last);
  }
  return out;
}

/** Whether `code` is in `ranges`. */
export function has(ranges: Ranges, code: number): boolean {
  let low = 0;
  let high = ranges.length / 2 - 1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    if (code < ranges[2 * middle]!) high = middle - 1;
    else if (code > ranges[2 * middle + 1]!) low = middle + 1;
    else return true;
  }
  return false;
}

/** The ranges of the font file at `path`; none when it can't be read as a font. */
export function rangesOfFile(path: string): Ranges {
  let handle: number | undefined;
  try {
    handle = openSync(path, "r");
    const size = statSync(path).size;
    const read: Reader = (offset, length) => {
      if (offset < 0 || length < 0 || offset + length > size) throw new Error("outside the file");
      const buffer = Buffer.alloc(length);
      readSync(handle!, buffer, 0, length, offset);
      return new DataView(buffer.buffer, buffer.byteOffset, length);
    };
    return rangesOf(read, size);
  } catch {
    return [];
  } finally {
    if (handle !== undefined) closeSync(handle);
  }
}

/** Where this system keeps its fonts. */
function fontDirectories(): string[] {
  const home = homedir();
  if (process.platform === "darwin") return ["/System/Library/Fonts", "/Library/Fonts", join(home, "Library/Fonts")];
  if (process.platform === "win32") {
    const windows = process.env.WINDIR ?? "C:\\Windows";
    const local = process.env.LOCALAPPDATA;
    return [join(windows, "Fonts"), ...(local === undefined ? [] : [join(local, "Microsoft", "Windows", "Fonts")])];
  }
  return ["/usr/share/fonts", "/usr/local/share/fonts", join(home, ".local/share/fonts"), join(home, ".fonts")];
}

interface Listed {
  path: string;
  ranges: Ranges;
  emoji: boolean;
  /** Lower is tried first. */
  rank: number;
}

let listed: Listed[] | undefined;

/** A font the eye takes for the engine's: a plain sans of its script, tried before any other. */
const PLAIN = /sans|gothic|pingfang|hiragino ?(kaku|sans)|thonburi|segoe|arial|helvetica|noto|ゴシック/i;

/** The system's font files, listed once, the first time they are asked for. */
function systemFonts(): Listed[] {
  if (listed !== undefined) return listed;
  const found: string[] = [];
  const walk = (directory: string, depth: number): void => {
    if (depth > MOST_DEPTH || found.length >= MOST_FILES) return;
    let entries;
    try {
      entries = readdirSync(directory, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (found.length >= MOST_FILES) return;
      const path = join(directory, entry.name);
      if (entry.isDirectory()) walk(path, depth + 1);
      else if (entry.isFile() && FONT_FILE.test(entry.name) && !NOT_A_FONT.test(entry.name)) found.push(path);
    }
  };
  for (const directory of fontDirectories()) walk(directory, 0);
  listed = found
    .map((path) => {
      const name = path.split(/[\\/]/).at(-1) ?? "";
      return { path, ranges: rangesOfFile(path), emoji: /emoji/i.test(name), rank: PLAIN.test(name) ? 0 : 1 };
    })
    .filter((font) => font.ranges.length > 0)
    .sort((a, b) => a.rank - b.rank || a.path.localeCompare(b.path));
  return listed;
}

/** Whether a character is an emoji first: drawn from a colour emoji font when there is one. */
function emojiFirst(code: number): boolean {
  return code >= 0x1f000 || (code >= 0x2600 && code <= 0x27bf) || code === 0x200d || code === 0xfe0f;
}

/**
 * The system's font files that have the characters in `missing`, a few at most, and the characters none has. An
 * emoji is looked for in an emoji font first; a colour emoji font made of pictures (Apple's, Noto's) is not one resvg
 * can draw, so on such a system an emoji is drawn as a box and the notes say so.
 */
export function fontsFor(missing: Iterable<number>): { files: string[]; none: number[] } {
  const fonts = systemFonts();
  const chosen: Listed[] = [];
  const none: number[] = [];
  for (const code of missing) {
    if (chosen.some((font) => has(font.ranges, code))) continue;
    const candidates = emojiFirst(code) ? [...fonts.filter((font) => font.emoji), ...fonts] : fonts;
    const font = chosen.length < MOST_CHOSEN ? candidates.find((one) => has(one.ranges, code)) : undefined;
    if (font === undefined) none.push(code);
    else chosen.push(font);
  }
  return { files: chosen.map((font) => font.path), none };
}
