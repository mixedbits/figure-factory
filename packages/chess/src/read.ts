import { type Bag, COLOR_ALIASES, COLORS, Entry, figureFormat, HUE_OF, type HueName, isBag, type KindData, LIMITS, objectFormat, quoted, readName, type Report, titlesOf, wordOf } from "figurefactory/kind";
import { type Game, playOut, wordsOfMoves } from "./game.ts";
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
  /** What is there from the start and stays. */
  arrows: Arrow[];
  marks: Mark[];
  /** What is played from the position, a step at a time. */
  game: Game;
  steps: Step[];
}

export interface Step {
  caption: string;
  /** Which of the game's moves are played in it: from the first up to, not with, the last. */
  moves: [from: number, to: number];
  arrows: Arrow[];
  marks: Mark[];
}

/**
 * The most rows of arrows, and of marks, and the most arrows and marked squares in all or in one step; the longest
 * list of squares and of moves; the most steps, moves of one step and moves of a figure.
 */
export const MOST = { rows: 24, arrows: 24, marks: 64, squares: 400, moveText: 2000, steps: 40, stepMoves: 40, moves: 200 } as const;

export const VIEWS = ["white", "black"] as const;
const VIEW_WORDS: Readonly<Record<string, string>> = Object.freeze(Object.assign(Object.create(null) as Record<string, string>, { w: "white", b: "black" }));
const TOP = figureFormat(["position", "moves", "steps", "view", "squares", "marks", "arrows"], { fen: "position", orientation: "view", mark: "marks", arrow: "arrows" });
const ROW = objectFormat(["squares", "color"], { colour: "color" });
const STEP = objectFormat(["caption", "moves", "arrow", "mark", "color"], { arrows: "arrow", marks: "mark", colour: "color", move: "moves" });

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

/** The marks `words` ask for, added to `marks`; answers with the squares as the format writes them. */
function addMarks(marks: Map<number, Mark>, { words, hue, where }: Pick<Row, "words" | "hue" | "where">, part: Chess["part"], out: Report): string[] {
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
  return [...kept];
}

function readMarks(top: Entry, part: Chess["part"], out: Report): Mark[] {
  const marks = new Map<number, Mark>();
  const written: Bag[] = [];
  for (const row of rowsOf(top, "marks", out)) {
    const { entry } = row;
    const kept = addMarks(marks, row, part, out);
    entry.put("squares", kept.join(" "));
    if (kept.length > 0 && entry.canon !== undefined) written.push(entry.canon);
  }
  if (written.length > 0) top.put("marks", written);
  return [...marks.values()];
}

/** The arrows `words` ask for, added to `arrows`; answers with them as the format writes them. */
function addArrows(arrows: Map<string, Arrow>, { words, hue, where }: Pick<Row, "words" | "hue" | "where">, part: Chess["part"], out: Report): string[] {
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
  return [...kept];
}

function readArrows(top: Entry, part: Chess["part"], out: Report): Arrow[] {
  const arrows = new Map<string, Arrow>();
  const written: Bag[] = [];
  for (const row of rowsOf(top, "arrows", out)) {
    const { entry } = row;
    const kept = addArrows(arrows, row, part, out);
    entry.put("squares", kept.join(" "));
    if (kept.length > 0 && entry.canon !== undefined) written.push(entry.canon);
  }
  if (written.length > 0) top.put("arrows", written);
  return [...arrows.values()];
}

/** A list, or one entry alone, which may stand without it. */
function listed(value: unknown): unknown[] {
  return value === undefined ? [] : Array.isArray(value) ? value : [value];
}

/** Whether a step has anything in it: an empty one is not played, and needs no room. */
function saysSomething(step: unknown): boolean {
  return isBag(step) && Object.values(step).some((value) => (typeof value === "string" && value.trim() !== "") || (Array.isArray(value) && value.length > 0));
}

/** Moves as a game is written down: `3. Bb5 a6 4. Ba4`. */
function written(game: Game, from: number, to: number): string {
  const line = game.moves.slice(from, to).map((move, at) => (at > 0 && move.side === "b" ? move.san : move.caption)).join(" ");
  return line.length <= LIMITS.caption ? line : `${line.slice(0, LIMITS.caption - 1)}…`;
}

/** The moves of a game a step each, or, when that is more than `most` steps, a whole move or more of both sides each. */
function grouped(game: Game, most: number): [from: number, to: number][] {
  const count = game.moves.length;
  if (count <= most) return game.moves.map((_, k) => [k, k + 1]);
  // With Black to move first, the first step has one move less, so that each after it begins with White's.
  const late = game.moves[0]!.side === "b" ? 1 : 0;
  const size = 2 * Math.ceil((count + late) / most / 2);
  const groups: [number, number][] = [];
  for (let from = -late; from < count; from += size) groups.push([Math.max(0, from), Math.min(count, from + size)]);
  return groups;
}

/**
 * What is played: `moves`, a step each, and then the steps. A move that can't be played ends it there, since every
 * move after it was meant for another board; the figure says which move, and is drawn up to it.
 */
function readSteps(top: Entry, position: Position, part: Chess["part"], out: Report): { game: Game; steps: Step[] } {
  const steps: Step[] = [];
  const game: Game = { positions: [position], moves: [] };
  const played = (value: unknown, where: string, most: number): { sans: string[]; stopped: boolean } => {
    const { words, wrong: cut } = wordsOfMoves(value, MOST.moveText);
    const from = game.moves.length;
    let wrong = playOut(game, words.slice(0, Math.min(most, MOST.moves - from)));
    if (wrong === undefined && words.length > game.moves.length - from) wrong = `has more moves than a figure has room for (${most} here, ${MOST.moves} in all): start from a later position`;
    wrong ??= cut;
    if (wrong !== undefined) out.leftOut(where, `${wrong}; the board is drawn up to there`);
    return { sans: game.moves.slice(from).map(({ san }) => san), stopped: wrong !== undefined };
  };
  const line = top.raw("moves");
  let stopped = false;
  if (line !== undefined) {
    const read = played(line, "moves", MOST.moves);
    stopped = read.stopped;
    const beside = stopped ? 0 : listed(top.raw("steps")).filter(saysSomething).length;
    for (const [from, to] of grouped(game, MOST.steps - Math.min(MOST.steps / 2, beside))) {
      steps.push({ caption: written(game, from, to), moves: [from, to], arrows: [], marks: [] });
    }
    if (read.sans.length > 0) top.put("moves", read.sans.join(" "));
  }
  const raw = stopped ? [] : listed(top.raw("steps"));
  const kept: Bag[] = [];
  for (const [k, given] of raw.entries()) {
    const where = `steps[${k}]`;
    if (steps.length >= MOST.steps) {
      out.leftOut("steps", `are more than the ${MOST.steps} a figure plays, those of moves among them; the rest are left out`);
      break;
    }
    if (!isBag(given)) {
      out.leftOut(where, "is not an object; left out");
      continue;
    }
    const entry = new Entry(given, STEP, where, out);
    const color = readName(entry, "color", COLORS, COLOR_ALIASES, "drawn in the usual colour", out);
    const hue = color === undefined ? undefined : HUE_OF[color];
    const from = game.moves.length;
    const moves = entry.raw("moves");
    const read = moves === undefined ? { sans: [], stopped: false } : played(moves, `${where}.moves`, MOST.stepMoves);
    if (read.sans.length > 0) entry.put("moves", read.sans.join(" "));
    const arrows = new Map<string, Arrow>();
    const marks = new Map<number, Mark>();
    // What a step points at was meant for the board after its moves.
    if (!read.stopped) {
      const pointed = addArrows(arrows, { words: wordsOf(entry.raw("arrow"), `${where}.arrow`, out), hue, where: `${where}.arrow` }, part, out);
      if (pointed.length > 0) entry.put("arrow", pointed.join(" "));
      const marked = addMarks(marks, { words: wordsOf(entry.raw("mark"), `${where}.mark`, out), hue, where: `${where}.mark` }, part, out);
      if (marked.length > 0) entry.put("mark", marked.join(" "));
    }
    const caption = entry.text("caption", LIMITS.caption);
    const said = entry.raw("caption");
    if (typeof said === "string" && [...said.trim().replace(/\s+/g, " ")].length > LIMITS.caption) out.note(`${where}.caption`, `is longer than the ${LIMITS.caption} characters there is room for, and is cut: say less, or in two steps`);
    if (caption !== "" || read.sans.length > 0 || arrows.size > 0 || marks.size > 0) {
      steps.push({ caption: caption || written(game, from, game.moves.length), moves: [from, game.moves.length], arrows: [...arrows.values()], marks: [...marks.values()] });
      if (entry.canon !== undefined) kept.push(entry.canon);
    }
    if (read.stopped) break;
  }
  if (kept.length > 0) top.put("steps", kept);
  return { game, steps };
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
  const played = readSteps(top, read.position, part, out);
  const marks = readMarks(top, part, out);
  const arrows = readArrows(top, part, out);
  out.spec = top.canon;
  return { ...titles, position: read.position, view, part, arrows, marks, ...played };
}
