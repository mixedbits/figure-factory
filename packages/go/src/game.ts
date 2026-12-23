import { type Bag, Entry, figureFormat, type KindData, type Report, titlesOf } from "figurefactory/kind";

export const FILES = "ABCDEFGHJKLMNOPQRST";
export const MAX_TEXT = 1500;
export const MAX_MOVES = 40;
const format = figureFormat(["size", "black", "white", "turn", "moves", "mark"]);

export type Color = "black" | "white";
export interface Stone {
  point: number;
  color: Color;
  born: number;
  taken?: number;
}

export interface Go extends KindData {
  size: number;
  stones: Stone[];
  marks: number[];
  turns: { color: Color; point?: number; caption: string }[];
}

export function coordinate(point: number, size: number): string {
  return FILES[point % size]! + String(Math.floor(point / size) + 1);
}

function neighbors(point: number, size: number): number[] {
  const adjacent: number[] = [];
  if (point % size > 0) adjacent.push(point - 1);
  if (point % size < size - 1) adjacent.push(point + 1);
  if (point >= size) adjacent.push(point - size);
  if (point < size * (size - 1)) adjacent.push(point + size);
  return adjacent;
}

// Walk the connected string only until it has a liberty.
function surrounded(board: Map<number, Stone>, size: number, start: number): Stone[] {
  const first = board.get(start)!;
  const group = new Set([first]);
  for (const stone of group) {
    for (const point of neighbors(stone.point, size)) {
      const next = board.get(point);
      if (!next) return [];
      if (next.color === first.color) group.add(next);
    }
  }
  return [...group];
}

function words(top: Entry, key: string, size: number, out: Report): string[] {
  const raw = top.raw(key);
  if (raw === undefined) return [];
  if (typeof raw !== "string" || raw.length > MAX_TEXT || !raw.trim()) {
    out.error(key, `expected coordinates in 1–${MAX_TEXT} characters`);
    return [];
  }
  const items = raw.toUpperCase().trim().split(/\s+/);
  if (out.tooMany(key, items.length, key === "moves" ? MAX_MOVES : size * size)) return [];
  for (const item of items) {
    if (key === "moves" && item === "PASS") continue;
    if (!/^[A-HJ-T][1-9][0-9]?$/.test(item) || FILES.indexOf(item[0]!) >= size || Number(item.slice(1)) > size) {
      out.error(key, `use intersections A1 to ${FILES[size - 1]}${size}, skipping I`);
      return [];
    }
  }
  top.put(key, items.join(" "));
  return items;
}

export function readGo(bag: Bag, out: Report): Go | undefined {
  const top = new Entry({ ...bag }, format, "spec", out);
  const titles = titlesOf(top);
  const size = top.raw("size") ?? 19;
  if (size !== 9 && size !== 13 && size !== 19) {
    out.error("size", "choose 9, 13 or 19");
    return undefined;
  }
  if (size !== 19) top.put("size", size);
  const turn = top.raw("turn") ?? "black";
  if (turn !== "black" && turn !== "white") {
    out.error("turn", "choose black or white");
    return undefined;
  }
  if (turn === "white") top.put("turn", turn);
  const pointOf = (word: string) => FILES.indexOf(word[0]!) + size * (Number(word.slice(1)) - 1);
  const stones: Stone[] = [];
  const board = new Map<number, Stone>();
  const marks = [...new Set(words(top, "mark", size, out).map(pointOf))];
  for (const color of ["black", "white"] as const) {
    for (const word of words(top, color, size, out)) {
      const point = pointOf(word);
      if (board.has(point)) {
        out.error(color, `${word} is already occupied`);
        return undefined;
      }
      const stone = { point, color, born: 0 };
      board.set(point, stone);
      stones.push(stone);
    }
  }
  for (const stone of stones) {
    if (surrounded(board, size, stone.point).length) {
      out.error(stone.color, `the setup group at ${coordinate(stone.point, size)} has no liberties`);
      return undefined;
    }
  }

  const moves = words(top, "moves", size, out);
  if (out.failed) return undefined;
  const turns: Go["turns"] = [];
  let next: Color = turn;
  let ko: number | undefined;
  for (const [index, word] of moves.entries()) {
    const color: Color = next;
    next = color === "black" ? "white" : "black";
    const player = color === "black" ? "Black" : "White";
    const where = `moves[${index}]`;
    if (word === "PASS") {
      turns.push({ color, caption: `${player} passes` });
      ko = undefined;
      continue;
    }
    const point = pointOf(word);
    if (board.has(point) || point === ko) {
      out.error(where, point === ko ? `immediate ko recapture at ${word}` : `${word} is occupied`);
      return undefined;
    }
    const stone = { point, color, born: index + 1 };
    board.set(point, stone);
    stones.push(stone);
    const captured: number[] = [];
    const adjacent = neighbors(point, size);
    for (const neighbor of adjacent) {
      if (board.get(neighbor)?.color !== next) continue;
      for (const removed of surrounded(board, size, neighbor)) {
        removed.taken = index + 1;
        board.delete(removed.point);
        captured.push(removed.point);
      }
    }
    if (surrounded(board, size, point).length) {
      out.error(where, `${word} would be self-capture`);
      return undefined;
    }
    // Simple ko requires a lone capturing stone with just the vacated point as its liberty.
    ko = captured.length === 1 && adjacent.every(p => p === captured[0] || board.get(p)?.color === next)
      ? captured[0] : undefined;
    const suffix = captured.length ? ` · captures ${captured.length}` : "";
    turns.push({ color, point, caption: `${player} ${word}${suffix}` });
  }
  out.spec = top.canon;
  return { ...titles, size, stones, marks, turns };
}
