import { CAPTION_GAP, type Rendered } from "../diagram.ts";
import { arrowHead, caption, heading, openFigure, textAt } from "../paint.ts";
import type { Report } from "../report.ts";
import { n, type Pt } from "../svg.ts";
import { measure, wrap } from "../text.ts";
import { type HueName, SPACE, type Theme, TYPE } from "../theme.ts";
import { type Atom, type Molecule, neighboursOf } from "./graph.ts";
import { type Layout, layOut } from "./layout.ts";
import type { MoleculeSpec } from "./types.ts";

/**
 * A molecule drawn as a textbook draws its skeletal formula: carbons are the corners and ends of lines, other atoms
 * are written with their hydrogens (OH, NH₂), a ring's double bonds are a second, shorter line inside it, a charge is
 * a small sign above and right of its atom, and every bond is one length. Stereochemistry is not drawn.
 */

/** A bond's length at full size, and the least it is made to fit a narrow width. */
const BOND = 38;
const LEAST_BOND = 28;
/** The size of an atom's symbol for a bond of `BOND`, and the smallest it is set. */
const SYMBOL = 15;
const LEAST_SYMBOL = 12;
const STROKE = 1.6;
/** How far a ring's inner line stands in from its bond, and how much shorter it is at each end, in bond lengths. */
const INNER = 0.18;
const INNER_TRIM = 0.14;
/** Half the gap between the two lines of a double bond drawn on its middle, and between the lines of a triple. */
const CENTRED = 0.085;
const TRIPLE = 0.15;
/** Room kept between a bond's end and an atom's symbol. */
const LABEL_PAD = 2.5;
const SMALL = 0.7;
const LABEL_SIZE = TYPE.detail;

/** The colour an element's symbol is written in, where it has one: oxygen red and nitrogen blue, as in textbooks. */
const ELEMENT_HUES: Readonly<Record<string, HueName>> = {
  O: "rose",
  N: "blue",
  S: "amber",
  P: "orange",
  F: "green",
  Cl: "green",
  Br: "orange",
  I: "violet",
};

/** Elements written with their hydrogens first when nothing is bonded to them: H₂O, H₂S, HCl, but NH₃ and CH₄. */
const HYDROGENS_FIRST = new Set(["O", "S", "Se", "Te", "F", "Cl", "Br", "I"]);

interface Rect {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

interface Piece {
  text: string;
  x: number;
  y: number;
  size: number;
  anchor: "start" | "middle";
  fill: string;
}

interface Line {
  from: Pt;
  to: Pt;
  dashed: boolean;
  colour: string;
}

/** What a picture is made of before it is placed on the page: in pixels, round the molecule's own origin. */
interface Drawing {
  lines: Line[];
  pieces: Piece[];
  discs: { at: Pt; r: number; fill: string }[];
  heads: { at: Pt; angle: number }[];
  /** Everything that takes room, to find the picture's extent and to keep labels off. */
  boxes: Rect[];
}

function rectAround(at: Pt, halfWidth: number, halfHeight: number): Rect {
  return { left: at.x - halfWidth, right: at.x + halfWidth, top: at.y - halfHeight, bottom: at.y + halfHeight };
}

function grown(rect: Rect, by: number): Rect {
  return { left: rect.left - by, right: rect.right + by, top: rect.top - by, bottom: rect.bottom + by };
}

function inside(p: Pt, rect: Rect): boolean {
  return p.x > rect.left && p.x < rect.right && p.y > rect.top && p.y < rect.bottom;
}

/** Where a segment from `p` (inside `rect`) to `q` leaves the rectangle, as a fraction of the way. */
function exitAt(p: Pt, q: Pt, rect: Rect): number {
  let t = 1;
  const dx = q.x - p.x;
  const dy = q.y - p.y;
  if (dx > 1e-9) t = Math.min(t, (rect.right - p.x) / dx);
  if (dx < -1e-9) t = Math.min(t, (rect.left - p.x) / dx);
  if (dy > 1e-9) t = Math.min(t, (rect.bottom - p.y) / dy);
  if (dy < -1e-9) t = Math.min(t, (rect.top - p.y) / dy);
  return Math.max(0, t);
}

/** The point a line from `p` towards `q` starts at once it is clear of every rectangle `p` is inside. */
function clearOf(p: Pt, q: Pt, rects: readonly Rect[]): Pt {
  let start = p;
  for (let round = 0; round < 4; round++) {
    const holding = rects.find((rect) => inside(start, rect));
    if (holding === undefined) break;
    const t = exitAt(start, q, holding);
    start = { x: start.x + (q.x - start.x) * t, y: start.y + (q.y - start.y) * t };
  }
  return start;
}

/** A segment shortened at each end to clear the labels there; nothing when no length is left. */
function clipped(from: Pt, to: Pt, atFrom: readonly Rect[], atTo: readonly Rect[]): [Pt, Pt] | undefined {
  const a = clearOf(from, to, atFrom);
  const b = clearOf(to, a, atTo);
  if (Math.hypot(b.x - a.x, b.y - a.y) < 2) return undefined;
  return [a, b];
}

/** Whether an atom's symbol is written: every atom but a carbon with bonds, no charge and no isotope. */
function written(atom: Atom, bonds: number): boolean {
  if (atom.element !== "C") return true;
  return atom.charge !== 0 || atom.isotope !== 0 || bonds === 0;
}

function chargeText(charge: number): string {
  const sign = charge > 0 ? "+" : "−";
  return Math.abs(charge) === 1 ? sign : `${Math.abs(charge)}${sign}`;
}

/** The colour an atom's symbol is written in. */
function inkOf(theme: Theme, element: string): string {
  const hue = ELEMENT_HUES[element];
  return hue === undefined ? theme.text : theme.hues[hue].ink;
}

interface Label {
  pieces: Piece[];
  /** The symbol's box, and the hydrogens' box: a bond stops short of both. */
  boxes: Rect[];
}

/**
 * An atom's written label: its symbol on the atom's point, its hydrogens on the side away from its bonds, a charge
 * up and to the right, a mass number up and to the left.
 */
function labelOf(theme: Theme, atom: Atom, at: Pt, hydrogensLeft: boolean, size: number): Label {
  const fill = inkOf(theme, atom.element);
  const small = size * SMALL;
  const half = size * 0.42;
  const symbol = atom.element;
  const symbolWidth = measure(symbol, size);
  const pieces: Piece[] = [{ text: symbol, x: at.x, y: at.y, size, anchor: "middle", fill }];
  const boxes: Rect[] = [rectAround(at, symbolWidth / 2, half)];
  let right = at.x + symbolWidth / 2;
  let left = at.x - symbolWidth / 2;
  if (atom.hydrogens > 0) {
    const count = atom.hydrogens > 1 ? String(atom.hydrogens) : "";
    const hWidth = measure("H", size);
    const countWidth = count === "" ? 0 : measure(count, small);
    if (hydrogensLeft) {
      const start = left - hWidth - countWidth;
      pieces.push({ text: "H", x: start, y: at.y, size, anchor: "start", fill });
      if (count !== "") pieces.push({ text: count, x: start + hWidth, y: at.y + size * 0.32, size: small, anchor: "start", fill });
      boxes.push({ left: start, right: left, top: at.y - half, bottom: at.y + half + (count === "" ? 0 : size * 0.2) });
      left = start;
    } else {
      pieces.push({ text: "H", x: right, y: at.y, size, anchor: "start", fill });
      if (count !== "") pieces.push({ text: count, x: right + hWidth, y: at.y + size * 0.32, size: small, anchor: "start", fill });
      boxes.push({ left: right, right: right + hWidth + countWidth, top: at.y - half, bottom: at.y + half + (count === "" ? 0 : size * 0.2) });
      right += hWidth + countWidth;
    }
  }
  if (atom.charge !== 0) {
    const text = chargeText(atom.charge);
    pieces.push({ text, x: right + 0.5, y: at.y - size * 0.45, size: small, anchor: "start", fill });
    boxes.push({ left: right, right: right + 0.5 + measure(text, small), top: at.y - size * 0.45 - small * 0.5, bottom: at.y - size * 0.45 + small * 0.5 });
  }
  if (atom.isotope !== 0) {
    const text = String(atom.isotope);
    const width = measure(text, small);
    pieces.push({ text, x: left - width - 0.5, y: at.y - size * 0.45, size: small, anchor: "start", fill });
    boxes.push({ left: left - width - 0.5, right: left, top: at.y - size * 0.45 - small * 0.5, bottom: at.y - size * 0.45 + small * 0.5 });
  }
  return { pieces, boxes };
}

/** Whether an atom's hydrogens go before its symbol: its bonds lead off to the right, or it stands alone and is one that does. */
function hydrogensGoLeft(molecule: Molecule, atom: number, at: readonly Pt[], partners: readonly number[]): boolean {
  // What an atom interacts with is beside it as a bond is: its hydrogens go the other way.
  const neighbours = [...neighboursOf(molecule, atom), ...partners];
  if (neighbours.length === 0) return HYDROGENS_FIRST.has(molecule.atoms[atom]!.element);
  let x = 0;
  for (const other of neighbours) {
    const dx = at[other]!.x - at[atom]!.x;
    const dy = at[other]!.y - at[atom]!.y;
    x += dx / Math.max(1e-9, Math.hypot(dx, dy));
  }
  return x / neighbours.length > 0.3;
}

function offsetLine(from: Pt, to: Pt, by: Pt): [Pt, Pt] {
  return [
    { x: from.x + by.x, y: from.y + by.y },
    { x: to.x + by.x, y: to.y + by.y },
  ];
}

function trimmed(from: Pt, to: Pt, by: number, atFrom: boolean, atTo: boolean): [Pt, Pt] {
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  const ux = (to.x - from.x) / length;
  const uy = (to.y - from.y) / length;
  return [
    atFrom ? { x: from.x + ux * by, y: from.y + uy * by } : from,
    atTo ? { x: to.x - ux * by, y: to.y - uy * by } : to,
  ];
}

/** For each ring bond, the centre of the ring its inner line goes into: the ring with more double bonds, then the smaller. */
function innerSides(molecule: Molecule, layout: Layout, at: readonly Pt[]): Map<number, Pt> {
  const sides = new Map<number, Pt>();
  const doubles = (ring: number[]): number => ring.filter((atom, k) => {
    const next = ring[(k + 1) % ring.length]!;
    return molecule.bondsOf[atom]!.some((b) => {
      const bond = molecule.bonds[b]!;
      return bond.order === 2 && (bond.a === next || bond.b === next);
    });
  }).length;
  const ranked = [...layout.rings].sort((x, y) => doubles(y) - doubles(x) || x.length - y.length);
  molecule.bonds.forEach((bond, k) => {
    if (!bond.ring || bond.order !== 2) return;
    const ring = ranked.find((one) => one.includes(bond.a) && one.includes(bond.b));
    if (ring === undefined) return;
    let x = 0;
    let y = 0;
    for (const atom of ring) {
      x += at[atom]!.x;
      y += at[atom]!.y;
    }
    sides.set(k, { x: x / ring.length, y: y / ring.length });
  });
  return sides;
}

/**
 * Which side of a double bond outside a ring its second line goes: towards the side the neighbouring bonds are on
 * (+1 or −1), or 0 to draw both lines either side of the middle.
 */
function chainSide(molecule: Molecule, k: number, at: readonly Pt[], shown: readonly boolean[]): number {
  const bond = molecule.bonds[k]!;
  const a = at[bond.a]!;
  const b = at[bond.b]!;
  const ends = [bond.a, bond.b];
  // A written atom at an end of its own (C=O) has its two lines either side of the middle.
  if (ends.some((end) => shown[end] && molecule.bondsOf[end]!.length === 1)) return 0;
  let side = 0;
  for (const end of ends) {
    for (const other of neighboursOf(molecule, end)) {
      if (ends.includes(other)) continue;
      const p = at[other]!;
      const cross = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
      if (Math.abs(cross) > 1e-6) side += Math.sign(cross);
    }
  }
  return Math.sign(side);
}

/** The molecule's bonds, labels, marks and interactions, in pixels with a bond `bond` long. */
function drawingOf(spec: MoleculeSpec, layout: Layout, theme: Theme, bond: number, size: number): Drawing {
  const { molecule } = spec;
  const at: Pt[] = layout.at.map((p) => ({ x: p.x * bond, y: p.y * bond }));
  const drawing: Drawing = { lines: [], pieces: [], discs: [], heads: [], boxes: [] };
  const shown = molecule.atoms.map((atom, k) => written(atom, molecule.bondsOf[k]!.length));
  const labelBoxes: Rect[][] = molecule.atoms.map(() => []);
  molecule.atoms.forEach((atom, k) => {
    if (!shown[k]) {
      drawing.boxes.push(rectAround(at[k]!, 2, 2));
      return;
    }
    const partners = spec.interactions.flatMap((join) => (join.from === k ? [join.to] : join.to === k ? [join.from] : []));
    const label = labelOf(theme, atom, at[k]!, hydrogensGoLeft(molecule, k, at, partners), size);
    drawing.pieces.push(...label.pieces);
    labelBoxes[k] = label.boxes.map((box) => grown(box, LABEL_PAD));
    drawing.boxes.push(...label.boxes);
  });
  for (const mark of spec.atoms) {
    if (mark.color === undefined) continue;
    drawing.discs.push({ at: at[mark.at]!, r: bond * 0.42, fill: theme.hues[mark.color].tint });
    drawing.boxes.push(rectAround(at[mark.at]!, bond * 0.42, bond * 0.42));
  }
  const inner = innerSides(molecule, layout, at);
  const ink = theme.text;
  const push = (from: Pt, to: Pt, a: number, b: number, dashed = false, colour = ink): void => {
    const line = clipped(from, to, labelBoxes[a]!, labelBoxes[b]!);
    if (line !== undefined) drawing.lines.push({ from: line[0], to: line[1], dashed, colour });
  };
  molecule.bonds.forEach((one, k) => {
    const from = at[one.a]!;
    const to = at[one.b]!;
    const length = Math.hypot(to.x - from.x, to.y - from.y);
    if (length < 1e-6) return;
    const normal = { x: -(to.y - from.y) / length, y: (to.x - from.x) / length };
    const by = (amount: number, sign: number): Pt => ({ x: normal.x * amount * bond * sign, y: normal.y * amount * bond * sign });
    if (one.order === 1) {
      push(from, to, one.a, one.b);
      return;
    }
    if (one.order >= 3) {
      push(from, to, one.a, one.b);
      for (const sign of [1, -1]) {
        const [p, q] = offsetLine(from, to, by(TRIPLE, sign));
        push(p, q, one.a, one.b);
      }
      return;
    }
    const centre = inner.get(k);
    let sign = 0;
    if (centre !== undefined) {
      const mid = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
      sign = (centre.x - mid.x) * normal.x + (centre.y - mid.y) * normal.y > 0 ? 1 : -1;
    } else sign = chainSide(molecule, k, at, shown);
    if (sign === 0) {
      for (const side of [1, -1]) {
        const [p, q] = offsetLine(from, to, by(CENTRED, side));
        push(p, q, one.a, one.b);
      }
      return;
    }
    push(from, to, one.a, one.b);
    const [p, q] = offsetLine(from, to, by(INNER, sign));
    // Shortened at an end that is a corner, so it sits inside the angle; at a written atom the symbol stops it.
    const [p2, q2] = trimmed(p, q, INNER_TRIM * bond, !shown[one.a], !shown[one.b]);
    push(p2, q2, one.a, one.b);
  });
  for (const join of spec.interactions) push(at[join.from]!, at[join.to]!, join.from, join.to, true, theme.textMuted);
  for (const line of drawing.lines) drawing.boxes.push(rectAround({ x: (line.from.x + line.to.x) / 2, y: (line.from.y + line.to.y) / 2 }, Math.abs(line.to.x - line.from.x) / 2, Math.abs(line.to.y - line.from.y) / 2));
  addReaction(spec, layout, theme, bond, drawing);
  addCallouts(spec, at, theme, bond, drawing);
  return drawing;
}

/** A reaction's "+" signs, its arrow, and what is written over the arrow. */
function addReaction(spec: MoleculeSpec, layout: Layout, theme: Theme, bond: number, drawing: Drawing): void {
  const plusSize = 18;
  for (const p of layout.plus) {
    const at = { x: p.x * bond, y: p.y * bond };
    drawing.pieces.push({ text: "+", x: at.x, y: at.y, size: plusSize, anchor: "middle", fill: theme.text });
    drawing.boxes.push(rectAround(at, plusSize * 0.35, plusSize * 0.4));
  }
  const arrow = layout.arrow;
  if (arrow === undefined) return;
  const from = { x: arrow.from.x * bond, y: arrow.from.y * bond };
  const to = { x: arrow.to.x * bond, y: arrow.to.y * bond };
  drawing.lines.push({ from, to: { x: to.x - 6, y: to.y }, dashed: false, colour: theme.text });
  drawing.heads.push({ at: to, angle: 0 });
  drawing.boxes.push({ left: from.x, right: to.x, top: to.y - 5, bottom: to.y + 5 });
  if (spec.conditions === "") return;
  const width = to.x - from.x + bond;
  const line = wrap(spec.conditions, Math.max(width, 120), LABEL_SIZE, 400, 1)[0] ?? "";
  const middle = { x: (from.x + to.x) / 2, y: to.y - 12 };
  drawing.pieces.push({ text: line, x: middle.x, y: middle.y, size: LABEL_SIZE, anchor: "middle", fill: theme.textMuted });
  drawing.boxes.push(rectAround(middle, measure(line, LABEL_SIZE) / 2, LABEL_SIZE * 0.6));
}

/** Whether a segment passes through a rectangle. */
function crosses(line: Line, rect: Rect): boolean {
  let t0 = 0;
  let t1 = 1;
  const dx = line.to.x - line.from.x;
  const dy = line.to.y - line.from.y;
  const sides: [number, number][] = [
    [-dx, line.from.x - rect.left],
    [dx, rect.right - line.from.x],
    [-dy, line.from.y - rect.top],
    [dy, rect.bottom - line.from.y],
  ];
  for (const [p, q] of sides) {
    if (Math.abs(p) < 1e-9) {
      if (q < 0) return false;
      continue;
    }
    const t = q / p;
    if (p < 0) t0 = Math.max(t0, t);
    else t1 = Math.min(t1, t);
    if (t0 > t1) return false;
  }
  return true;
}

function overlap(a: Rect, b: Rect): number {
  const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
  const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  return w > 0 && h > 0 ? w * h : 0;
}

/** Labels beside marked atoms and on interactions, each put where it covers least of the picture. */
function addCallouts(spec: MoleculeSpec, at: readonly Pt[], theme: Theme, bond: number, drawing: Drawing): void {
  const { molecule } = spec;
  const place = (text: string, near: Pt, preferred: number, reach: number): void => {
    const width = measure(text, LABEL_SIZE);
    const height = LABEL_SIZE * 1.2;
    let best: Rect | undefined;
    let bestScore = Infinity;
    for (let k = 0; k < 16; k++) {
      const angle = preferred + (k % 2 === 0 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 8);
      for (const [step, distance] of [reach, reach + 6, reach + 14, reach + 26, reach + 40].entries()) {
        const centre = { x: near.x + Math.cos(angle) * (distance + width / 2), y: near.y + Math.sin(angle) * (distance + height / 2) };
        const rect = rectAround(centre, width / 2 + 2, height / 2);
        let score = k * 0.5 + step * 3;
        for (const box of drawing.boxes) score += overlap(rect, box);
        for (const line of drawing.lines) if (crosses(line, rect)) score += 200;
        if (score < bestScore) {
          bestScore = score;
          best = rect;
        }
      }
    }
    if (best === undefined) return;
    drawing.pieces.push({ text, x: (best.left + best.right) / 2, y: (best.top + best.bottom) / 2, size: LABEL_SIZE, anchor: "middle", fill: theme.textMuted });
    drawing.boxes.push(best);
  };
  for (const mark of spec.atoms) {
    if (mark.label === "") continue;
    const neighbours = neighboursOf(molecule, mark.at);
    let out = 0 - Math.PI / 2;
    if (neighbours.length > 0) {
      let x = 0;
      let y = 0;
      for (const other of neighbours) {
        x += at[mark.at]!.x - at[other]!.x;
        y += at[mark.at]!.y - at[other]!.y;
      }
      if (Math.hypot(x, y) > 1e-6) out = Math.atan2(y, x);
    }
    place(mark.label, at[mark.at]!, out, bond * 0.45);
  }
  for (const join of spec.interactions) {
    if (join.label === "") continue;
    const a = at[join.from]!;
    const b = at[join.to]!;
    const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const across = Math.atan2(b.y - a.y, b.x - a.x) - Math.PI / 2;
    place(join.label, middle, across, 4);
  }
}

function extentOf(drawing: Drawing): Rect {
  const box = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity };
  for (const rect of drawing.boxes) {
    box.left = Math.min(box.left, rect.left);
    box.right = Math.max(box.right, rect.right);
    box.top = Math.min(box.top, rect.top);
    box.bottom = Math.max(box.bottom, rect.bottom);
  }
  if (!Number.isFinite(box.left)) return { left: 0, right: 0, top: 0, bottom: 0 };
  return box;
}

/** How large a bond is drawn: full size, or smaller (to a least) so the molecule fits the width it is shown at. */
function bondFor(layout: Layout, maxWidth: number): number {
  let left = Infinity;
  let right = -Infinity;
  for (const p of layout.at) {
    left = Math.min(left, p.x);
    right = Math.max(right, p.x);
  }
  if (layout.arrow !== undefined) right = Math.max(right, layout.arrow.to.x);
  const span = Math.max(0, right - left);
  // Room for the labels at either end, about a bond's worth.
  const room = maxWidth - 2 * SPACE.margin;
  const fits = room / (span + 1.2);
  return Math.max(LEAST_BOND, Math.min(BOND, fits));
}

export function renderMolecule(spec: MoleculeSpec, theme: Theme, id: string, maxWidth: number, report: Report): Rendered {
  const layout = layOut(spec.molecule, spec.interactions);
  const bond = bondFor(layout, maxWidth);
  const size = Math.max(LEAST_SYMBOL, (SYMBOL * bond) / BOND);
  const drawing = drawingOf(spec, layout, theme, bond, size);
  const extent = extentOf(drawing);
  const head = heading(theme, spec.title, spec.subtitle, SPACE.margin, SPACE.margin, maxWidth - 2 * SPACE.margin);
  const contentWidth = extent.right - extent.left;
  const width = Math.ceil(Math.max(contentWidth, head.width, 120) + 2 * SPACE.margin);
  const top = SPACE.margin + head.height;
  const dx = (width - contentWidth) / 2 - extent.left;
  const dy = top - extent.top;
  const footTop = top + (extent.bottom - extent.top) + CAPTION_GAP;
  const foot = caption(theme, spec.caption, SPACE.margin, footTop, width - 2 * SPACE.margin);
  let height = top + (extent.bottom - extent.top) + SPACE.margin;
  if (foot.height > 0) height += CAPTION_GAP + foot.height;
  height = Math.ceil(height);
  noteCrowding(spec, layout, report);
  const parts: string[] = [];
  // A plain surface: no grid of dots and no cards.
  parts.push(openFigure(theme, { id, width, height, dots: false, cards: false, label: spec.title || "Molecule" }));
  parts.push(head.svg);
  for (const disc of drawing.discs) parts.push(`<circle cx="${n(disc.at.x + dx)}" cy="${n(disc.at.y + dy)}" r="${n(disc.r)}" fill="${disc.fill}"/>`);
  const solid = drawing.lines.filter((line) => !line.dashed && line.colour === theme.text);
  if (solid.length > 0) {
    const d = solid.map((line) => `M${n(line.from.x + dx)} ${n(line.from.y + dy)}L${n(line.to.x + dx)} ${n(line.to.y + dy)}`).join("");
    parts.push(`<path d="${d}" fill="none" stroke="${theme.text}" stroke-width="${STROKE}" stroke-linecap="round"/>`);
  }
  for (const line of drawing.lines) {
    if (!line.dashed && line.colour === theme.text) continue;
    const dash = line.dashed ? ` stroke-dasharray="3 3.5"` : "";
    parts.push(`<path d="M${n(line.from.x + dx)} ${n(line.from.y + dy)}L${n(line.to.x + dx)} ${n(line.to.y + dy)}" fill="none" stroke="${line.colour}" stroke-width="${STROKE}"${dash}/>`);
  }
  for (const head of drawing.heads) parts.push(arrowHead(head.at.x + dx, head.at.y + dy, head.angle, theme.text));
  for (const piece of drawing.pieces) parts.push(textAt(piece.x + dx, piece.y + dy, piece.text, { size: piece.size, fill: piece.fill, anchor: piece.anchor }));
  parts.push(foot.svg);
  parts.push("</svg>");
  return { svg: parts.join(""), width, height };
}

/** Says when atoms the layout could not keep apart still land on each other. */
function noteCrowding(spec: MoleculeSpec, layout: Layout, report: Report): void {
  const { at } = layout;
  const molecule = spec.molecule;
  const bonded = new Set(molecule.bonds.map((bond) => `${Math.min(bond.a, bond.b)},${Math.max(bond.a, bond.b)}`));
  let crowded = 0;
  for (let i = 0; i < at.length; i++) {
    for (let j = i + 1; j < at.length; j++) {
      if (bonded.has(`${i},${j}`)) continue;
      if (Math.hypot(at[i]!.x - at[j]!.x, at[i]!.y - at[j]!.y) < 0.45) crowded += 1;
    }
  }
  if (crowded > 0) report.note("smiles", `${crowded} pair${crowded === 1 ? "" : "s"} of atoms are drawn close together; a large ring or a crowded branch may be easier to read drawn in parts`);
}
