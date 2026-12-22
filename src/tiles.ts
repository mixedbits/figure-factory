import { ID_PATTERN } from "./format.ts";
import { LIMITS } from "./limits.ts";
import type { Bag } from "./read.ts";

const shapes = ["rect", "ellipse", "ring", "sector"];
const idPattern = new RegExp(ID_PATTERN);
const suffix = /([0-9]+)$/;

export interface Tile {
  columns: number;
  rows: number;
  dx: number;
  dy: number;
  shape: string;
}

function numbered(id: unknown, i: number): string | undefined {
  if (typeof id !== "string" || !idPattern.test(id)) return undefined;
  const digits = suffix.exec(id)?.[1];
  if (!digits || !Number.isSafeInteger(Number(digits) + i)) return undefined;
  const name = id.slice(0, -digits.length) + String(Number(digits) + i).padStart(digits.length, "0");
  return idPattern.test(name) ? name : undefined;
}

// Work in source coordinates. Translate before dividing by the illustration grid
// so the result has exactly the same rounding as an individually authored row.
function copy(base: Bag, t: Tile, i: number): Bag | undefined {
  const coords = (base[t.shape] as number[]).slice();
  coords[0] = coords[0]! + i % t.columns * t.dx;
  coords[1] = coords[1]! + Math.floor(i / t.columns) * t.dy;
  if (!Number.isSafeInteger(coords[0]) || !Number.isSafeInteger(coords[1])) return undefined;
  const item = { ...base, [t.shape]: coords };
  if (base.id !== undefined) {
    item.id = numbered(base.id, i);
    if (item.id === undefined) return undefined;
  }
  return item;
}

function suitable(item: Bag, shape: string): boolean {
  const coords = item[shape];
  return shapes.includes(shape) && Array.isArray(coords) && coords.length >= 3 && coords.length <= 5 &&
    coords.every(Number.isFinite) && Number.isSafeInteger(coords[0]) && Number.isSafeInteger(coords[1]) &&
    typeof item.material === "string" && item.repeat === undefined && item.anchor === undefined &&
    (item.id === undefined || numbered(item.id, 0) !== undefined);
}

export function expandTile(args: string[], item: Bag, available: number): Bag[] {
  const [columns, rows, dx, dy] = args.map(Number) as [number, number, number, number];
  const shape = args[4] ?? "";
  if (args.length !== 5 || !args.slice(0, 4).every(s => /^-?\d{1,6}$/.test(s)) ||
      columns < 1 || rows < 1 || columns * rows > available || !suitable(item, shape)) {
    throw new SyntaxError(`expected tile columns rows dx dy shape material [coordinates], at most ${LIMITS.parts} parts`);
  }
  // Bound expansion before duplicating text, even when the row contains ignored fields.
  if (JSON.stringify(item).length * columns * rows > LIMITS.input) throw new SyntaxError("tile exceeds input limit");
  const result: Bag[] = [];
  for (let i = 0; i < columns * rows; i++) {
    const next = copy(item, { columns, rows, dx, dy, shape }, i);
    if (!next) throw new SyntaxError("invalid tile coordinates or numbered id");
    result.push(next);
  }
  return result;
}

/** Greedily join complete identical rows. Only emit a tile if every expanded item matches. */
export function tileAt(items: Bag[], start: number): Tile | undefined {
  if (start + 2 >= items.length) return undefined;
  const first = items[start]!;
  const shape = shapes.find(key => first[key] !== undefined);
  if (!shape || !suitable(first, shape)) return undefined;
  const [x, y] = first[shape] as [number, number];
  const second = items[start + 1]![shape] as number[] | undefined;
  if (!second) return undefined;
  const t = { shape, columns: 1, rows: 1, dx: second[0]! - x, dy: 0 };
  if (!Number.isSafeInteger(t.dx) || Math.abs(t.dx) > 999999) return undefined;
  function matches(i: number): boolean {
    return start + i < items.length && JSON.stringify(copy(first, t, i)) === JSON.stringify(items[start + i]);
  }
  while (t.columns < items.length - start) {
    t.columns++;
    if (!matches(t.columns - 1)) { t.columns--; break; }
  }
  const below = items[start + t.columns]?.[shape] as number[] | undefined;
  if (below && below[0] === x && Number.isSafeInteger(below[1]! - y) && Math.abs(below[1]! - y) <= 999999) {
    t.dy = below[1]! - y;
    outer: while (start + (t.rows + 1) * t.columns <= items.length) {
      for (let j = 0; j < t.columns; j++) if (!matches(t.rows * t.columns + j)) break outer;
      t.rows++;
    }
  }
  if (t.rows === 1) t.dy = 0;
  return t.columns * t.rows >= 3 ? t : undefined;
}
