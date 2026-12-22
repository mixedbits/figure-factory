import { type Bag, COLOR_ALIASES, COLORS, Entry, figureFormat, HUE_OF, type HueName, isBag, type KindData, objectFormat, quoted, readName, type Report, titlesOf, wordOf } from "figurefactory/kind";
import { nameOf, type Position, readFen, type Side, squareOf, START, writeFen } from "./rules.ts";

/** Reading a `chess` spec: its squares by name, its position from FEN. Nothing here is a place on the page. */

export interface Arrow {
  from: number;
  to: number;
  hue: HueName | undefined;
}

export interface Mark {
  square: number;
  hue: HueName | undefined;
}

export interface Chess extends KindData {
  position: Position;
  /** The side at the foot of the board. */
  view: Side;
  /** The files and ranks shown, from 0. */
  part: { files: [number, number]; ranks: [number, number] };
  arrows: Arrow[];
  marks: Mark[];
}

/** The most rows of arrows, and of marks, and the most arrows and marked squares in all. */
export const MOST = { rows: 24, arrows: 24, marks: 64, squares: 400 } as const;

export const VIEWS = ["white", "black"] as const;
const VIEW_WORDS: Readonly<Record<string, string>> = Object.freeze(Object.assign(Object.create(null) as Record<string, string>, { w: "white", b: "black" }));
const TOP = figureFormat(["position", "view", "squares", "marks", "arrows"], { fen: "position", orientation: "view", mark: "marks", arrow: "arrows" });
const ROW = objectFormat(["squares", "color"], { colour: "color" });

/** The words of a list of squares: as text with spaces or commas, or as a list of such texts. */
function wordsOf(value: unknown, where: string, out: Report): string[] {
  if (value === undefined) return [];
  const list = Array.isArray(value) ? value : [value];
  const texts = list.slice(0, MOST.marks).filter((entry) => typeof entry === "string").map((entry: string) => entry.slice(0, MOST.squares + 1));
  if (texts.length < Math.min(list.length, MOST.marks)) out.leftOut(where, "has something that is not the name of a square; left out");
  let text = texts.join(" ");
  if (text.length > MOST.squares || list.length > MOST.marks) {
    out.leftOut(where, `is longer than ${MOST.squares} characters or ${MOST.marks} entries; the rest is left out`);
    // Cut between two names, never through one.
    text = text.slice(0, MOST.squares + 1).replace(/[^\s,;]*$/, "");
  }
  // An arrow may be written with spaces round it.
  return text.replace(/\s*(?:->|=>|→|>)\s*/g, ">").split(/[\s,;]+/).filter((word) => word !== "");
}

interface Row {
  words: string[];
  hue: HueName | undefined;
  where: string;
  entry: Entry;
}

/** The rows of `mark` or `arrow`, each its squares and their colour. */
function rowsOf(top: Entry, key: "marks" | "arrows", out: Report): Row[] {
  const value = top.raw(key);
  // One row alone may stand without its list.
  const list = value === undefined ? [] : Array.isArray(value) ? value : [value];
  if (list.length > MOST.rows) out.leftOut(key, `has ${list.length} rows; only the first ${MOST.rows} are drawn`);
  return list.slice(0, MOST.rows).flatMap((raw, k) => {
    const where = `${key}[${k}]`;
    if (!isBag(raw) && typeof raw !== "string") {
      out.leftOut(where, "names no squares; left out");
      return [];
    }
    const entry = new Entry(isBag(raw) ? raw : { squares: raw }, ROW, where, out);
    const color = readName(entry, "color", COLORS, COLOR_ALIASES, "drawn in the usual colour", out);
    const words = wordsOf(entry.raw("squares"), `${where}.squares`, out);
    if (words.length === 0) out.leftOut(where, "names no squares; left out");
    return [{ words, hue: color === undefined ? undefined : HUE_OF[color], where, entry }];
  });
}

function partOf(top: Entry, out: Report): Chess["part"] {
  const whole: Chess["part"] = { files: [0, 7], ranks: [0, 7] };
  const value = top.raw("squares");
  if (value === undefined) return whole;
  const corners = wordsOf(value, "squares", out).map(squareOf);
  const [a, b] = corners;
  if (corners.length !== 2 || a === undefined || b === undefined || (a & 7) === (b & 7) || a >> 3 === b >> 3) {
    out.leftOut("squares", 'must be two opposite corners of a part of the board, such as "e4 h8"; the whole board is drawn');
    return whole;
  }
  const between = (x: number, y: number): [number, number] => [Math.min(x, y), Math.max(x, y)];
  const part = { files: between(a & 7, b & 7), ranks: between(a >> 3, b >> 3) };
  top.put("squares", `${nameOf(8 * part.ranks[0] + part.files[0])} ${nameOf(8 * part.ranks[1] + part.files[1])}`);
  return part;
}

export function shows(part: Chess["part"], square: number): boolean {
  const [file, rank] = [square & 7, square >> 3];
  return file >= part.files[0] && file <= part.files[1] && rank >= part.ranks[0] && rank <= part.ranks[1];
}

function readMarks(top: Entry, part: Chess["part"], out: Report): Mark[] {
  const marks = new Map<number, Mark>();
  const written: Bag[] = [];
  for (const { words, hue, where, entry } of rowsOf(top, "marks", out)) {
    const kept = new Set<string>();
    for (const word of words) {
      const square = squareOf(word);
      if (square === undefined) out.leftOut(where, `"${quoted(word)}" is not a square (a1 to h8); left out`);
      else if (!shows(part, square)) out.leftOut(where, `${nameOf(square)} is outside the part of the board shown; left out`);
      else {
        // Marked twice, a square has the later colour.
        marks.set(square, { square, hue });
        kept.add(nameOf(square));
      }
    }
    entry.put("squares", [...kept].join(" "));
    if (kept.size > 0 && entry.canon !== undefined) written.push(entry.canon);
  }
  if (written.length > 0) top.put("marks", written);
  return [...marks.values()];
}

function readArrows(top: Entry, part: Chess["part"], out: Report): Arrow[] {
  const arrows = new Map<string, Arrow>();
  const written: Bag[] = [];
  for (const { words, hue, where, entry } of rowsOf(top, "arrows", out)) {
    const kept = new Set<string>();
    for (const word of words) {
      const ends = /^([a-h][1-8])[>-]?([a-h][1-8])$/i.exec(word);
      const [from, to] = [squareOf(ends?.[1] ?? ""), squareOf(ends?.[2] ?? "")];
      if (from === undefined || to === undefined || from === to) out.leftOut(where, `"${quoted(word)}" is not an arrow from one square to another, such as f3>e5; left out`);
      else if (!shows(part, from) || !shows(part, to)) out.leftOut(where, `${nameOf(from)}>${nameOf(to)} goes outside the part of the board shown; left out`);
      else if (arrows.size >= MOST.arrows && !arrows.has(`${from}>${to}`)) out.leftOut(where, `${nameOf(from)}>${nameOf(to)} is past the ${MOST.arrows} arrows a board has room for; left out`);
      else {
        arrows.set(`${from}>${to}`, { from, to, hue });
        kept.add(`${nameOf(from)}>${nameOf(to)}`);
      }
    }
    entry.put("squares", [...kept].join(" "));
    if (kept.size > 0 && entry.canon !== undefined) written.push(entry.canon);
  }
  if (written.length > 0) top.put("arrows", written);
  return [...arrows.values()];
}

export function readChess(bag: Bag, out: Report): Chess | undefined {
  const top = new Entry(bag, TOP, "spec", out);
  const titles = titlesOf(top);
  const given = top.raw("position");
  let fen = START;
  if (given !== undefined && wordOf(given) !== "start" && wordOf(given) !== "startpos") {
    if (typeof given !== "string") {
      out.error("position", "must be a position as FEN text");
      return undefined;
    }
    fen = given;
  }
  const read = readFen(fen);
  if (!read.ok) {
    out.error("position", read.error);
    return undefined;
  }
  if (writeFen(read.position) !== START) top.put("position", writeFen(read.position));
  const view = readName(top, "view", VIEWS, VIEW_WORDS, "seen from White's side", out) === "black" ? "b" : "w";
  const part = partOf(top, out);
  const marks = readMarks(top, part, out);
  const arrows = readArrows(top, part, out);
  out.spec = top.canon;
  return { ...titles, position: read.position, view, part, arrows, marks };
}
