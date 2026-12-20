import { CAPTION_GAP, type Rendered } from "../diagram.ts";
import { type Callout, type CalloutRequest, LABEL_STYLE, layoutColumn, naturalColumnWidth } from "../figure/callouts.ts";
import { caption, heading, openFigure, textAt } from "../paint.ts";
import type { Report } from "../report.ts";
import { mixHex } from "../solid/shade.ts";
import { add, type Camera, cameraAt, cross, dot, norm, scale, sub, unit, type Vec3 } from "../solid/vec.ts";
import { n1, type Pt } from "../svg.ts";
import { measure } from "../text.ts";
import { SPACE, type Theme, TYPE } from "../theme.ts";
import type { Atom3, Model3 } from "./geometry.ts";
import type { MoleculeSpec } from "./types.ts";

/**
 * A molecule's ball-and-stick model: a ball for every atom, sized by its element and in the colours chemists use
 * (hydrogen white, carbon dark grey, oxygen red, nitrogen blue), sticks for bonds (two or three thin ones for a double
 * or triple bond), each stick half the colour of the atom it leaves. Lit from the upper left as the 3D scenes are,
 * and what is further away fades a little toward the page, so depth reads. Painted far to near. It turns as a
 * `solid` turns: the player asks for it again from each new side, at the same size.
 */

/** Where the model is first seen from, in degrees round and up: a little off square, so it reads as 3D. */
export const MOLECULE_CAMERA = { azimuth: 22, elevation: 16 } as const;

/** The most pixels to an ångström, so a small molecule is not blown up, and the largest picture across. */
const MOST_SCALE = 62;
const MOST_SIDE = 440;
/** Room inside the picture round the turning molecule's ball. */
const PICTURE_PAD = 8;
const COLUMN_GAP = 30;
const LEGEND_GAP = 10;
const LEGEND_ROW = 20;
const LEGEND_BALL = 6;
const LEGEND_SPACING = 16;
/** How much of the way to the page's colour the furthest atom fades. */
const FADE = 0.42;
const FADE_LEVELS = 4;
/** A stick's radius in ångströms; the thin sticks of a double or triple bond, and how far apart they stand. */
const STICK = 0.1;
const THIN_STICK = 0.062;
const DOUBLE_APART = 0.115;
const TRIPLE_APART = 0.16;

/** A ball's radius in ångströms by element. */
const RADII: Readonly<Record<string, number>> = {
  H: 0.24, C: 0.36, N: 0.35, O: 0.34, F: 0.32, Cl: 0.42, Br: 0.46, I: 0.52, S: 0.44, P: 0.44, B: 0.36, Si: 0.44,
};
const DEFAULT_RADIUS = 0.45;

/** The colours chemists give the elements (a CPK scheme). */
const COLOURS: Readonly<Record<string, string>> = {
  H: "#F3F4F6", C: "#454B55", N: "#3567DD", O: "#DF3A3F", S: "#E7C52C", P: "#EF8A26", F: "#8CD46E", Cl: "#3DB24C",
  Br: "#A3432E", I: "#7D4DB3", B: "#F0A487", Si: "#C8A877",
};
/** On a dark page carbon is a lighter grey, or it would vanish. */
const DARK_CARBON = "#7A818C";
/** Metals and the rest: grey; any atom (`*`) and an element with no colour: pink. */
const METAL = "#A3A9B2";
const OTHER = "#DB86B8";
const NON_METALS = new Set(["H", "He", "C", "N", "O", "F", "Ne", "P", "S", "Cl", "Ar", "Se", "Br", "Kr", "I", "Xe", "B", "Si", "As", "Te", "*"]);

function radiusOf(element: string): number {
  return RADII[element] ?? DEFAULT_RADIUS;
}

function colourOf(element: string, theme: Theme): string {
  if (element === "C" && theme.name === "dark") return DARK_CARBON;
  const known = COLOURS[element];
  if (known !== undefined) return known;
  return NON_METALS.has(element) ? OTHER : METAL;
}

/** The colours of a ball from its element's colour: highlight to shadow. */
function tonesOf(base: string): [string, string, string, string, string] {
  return [mixHex(base, "#FFFFFF", 0.6), mixHex(base, "#FFFFFF", 0.28), base, mixHex(base, "#000000", 0.25), mixHex(base, "#000000", 0.5)];
}

/** Elements in the order a formula lists them: carbon, hydrogen, then the rest alphabetically. */
function hillOrder(elements: Iterable<string>): string[] {
  const all = [...new Set(elements)];
  const rank = (element: string): string => (element === "C" ? "0" : element === "H" ? "1" : `2${element}`);
  return all.sort((a, b) => (rank(a) < rank(b) ? -1 : 1));
}

interface Painted {
  depth: number;
  svg: string;
}

/** The model as it is seen from one camera, at one scale, about a centre on the page. */
class Picture {
  readonly camera: Camera;
  readonly scale: number;
  readonly cx: number;
  readonly cy: number;
  /** How far from the middle the furthest atom is, in ångströms: what the fading is measured against. */
  readonly reach: number;
  private readonly gradients = new Map<string, string>();

  constructor(camera: Camera, scaleBy: number, cx: number, cy: number, reach: number) {
    this.camera = camera;
    this.scale = scaleBy;
    this.cx = cx;
    this.cy = cy;
    this.reach = Math.max(reach, 0.5);
  }

  at(p: Vec3): Pt {
    return { x: this.cx + this.scale * dot(p, this.camera.right), y: this.cy - this.scale * dot(p, this.camera.up) };
  }

  depth(p: Vec3): number {
    return dot(p, this.camera.toward);
  }

  /** How far toward the page a point at depth `depth` fades, from 0 (nearest) to 1 (furthest). */
  far(depth: number): number {
    return Math.max(0, Math.min(1, (this.reach - depth) / (2 * this.reach)));
  }

  faded(colour: string, depth: number, theme: Theme): string {
    return mixHex(colour, theme.canvas, FADE * this.far(depth));
  }

  /** The gradient a ball of `element` is filled with at depth `depth`, defined once for each fade it is drawn at. */
  ballFill(element: string, depth: number, theme: Theme, id: string): string {
    const level = Math.round(this.far(depth) * (FADE_LEVELS - 1));
    const key = `${id}-b${this.gradients.size}`;
    const name = `${element}/${level}`;
    const known = this.gradients.get(name);
    if (known !== undefined) return known.slice(0, known.indexOf("|"));
    const fade = (FADE * level) / (FADE_LEVELS - 1);
    const [lighter, light, base, shade, deep] = tonesOf(colourOf(element, theme)).map((tone) => mixHex(tone, theme.canvas, fade)) as [string, string, string, string, string];
    const stops = [
      [0, lighter],
      [0.3, light],
      [0.66, base],
      [0.9, shade],
      [1, deep],
    ]
      .map(([offset, colour]) => `<stop offset="${n1((offset as number) * 100)}%" stop-color="${colour}"/>`)
      .join("");
    const gradient = `<radialGradient id="${key}" cx="0.5" cy="0.5" r="0.5" fx="0.36" fy="0.3">${stops}</radialGradient>`;
    this.gradients.set(name, `${key}|${gradient}`);
    return key;
  }

  defs(): string {
    let svg = "";
    for (const entry of this.gradients.values()) svg += entry.slice(entry.indexOf("|") + 1);
    return svg === "" ? "" : `<defs>${svg}</defs>`;
  }
}

/** A direction across a bond for the thin sticks of a double or triple bond: in the plane of its neighbours. */
function acrossBond(model: Model3, a: number, b: number, camera: Camera): Vec3 {
  const along = unit(sub(model.atoms[b]!.at, model.atoms[a]!.at));
  const other = model.neighbours[a]!.find((k) => k !== b) ?? model.neighbours[b]!.find((k) => k !== a);
  if (other !== undefined) {
    const normal = cross(along, sub(model.atoms[other]!.at, model.atoms[a]!.at));
    if (norm(normal) > 1e-6) {
      const inPlane = unit(cross(normal, along));
      // Seen edge-on the sticks would lie on each other: then they stand apart across the picture instead.
      if (Math.abs(dot(inPlane, camera.toward)) < 0.85) return inPlane;
    }
  }
  return unit(cross(along, camera.toward), camera.right);
}

/** One stick between two points on the page, shaded round: a dark rim, its colour, and a thin highlight. */
function stick(from: Pt, to: Pt, width: number, colour: string, theme: Theme): string {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy);
  const d = `M${n1(from.x)} ${n1(from.y)}L${n1(to.x)} ${n1(to.y)}`;
  const rim = mixHex(colour, theme.name === "dark" ? "#000000" : "#1B2333", 0.45);
  let svg = `<path d="${d}" stroke="${rim}" stroke-width="${n1(width)}"/>`;
  svg += `<path d="${d}" stroke="${colour}" stroke-width="${n1(width * 0.64)}"/>`;
  if (length > 0.5) {
    // The highlight is on the side the light comes from, up and to the left.
    let nx = -dy / length;
    let ny = dx / length;
    if (nx * -0.45 + ny * -0.65 < 0) {
      nx = -nx;
      ny = -ny;
    }
    const off = width * 0.16;
    const shine = mixHex(colour, "#FFFFFF", 0.45);
    svg += `<path d="M${n1(from.x + nx * off)} ${n1(from.y + ny * off)}L${n1(to.x + nx * off)} ${n1(to.y + ny * off)}" stroke="${shine}" stroke-width="${n1(width * 0.2)}"/>`;
  }
  return svg;
}

/** The sticks of every bond, each in two halves, as things to paint at their depths. */
function bondsOf(model: Model3, picture: Picture, theme: Theme): Painted[] {
  const painted: Painted[] = [];
  for (const bond of model.bonds) {
    const a = model.atoms[bond.a]!;
    const b = model.atoms[bond.b]!;
    const length = norm(sub(b.at, a.at));
    const ra = radiusOf(a.element);
    const rb = radiusOf(b.element);
    if (length <= ra + rb) continue;
    const along = scale(sub(b.at, a.at), 1 / length);
    const count = Math.max(1, Math.min(3, bond.order));
    const across = count === 1 ? along : acrossBond(model, bond.a, bond.b, picture.camera);
    const offsets = count === 1 ? [0] : count === 2 ? [-DOUBLE_APART, DOUBLE_APART] : [-TRIPLE_APART, 0, TRIPLE_APART];
    const radius = count === 1 ? STICK : THIN_STICK;
    const middle = ra + (length - ra - rb) / 2;
    for (const offset of offsets) {
      const shift = count === 1 ? { x: 0, y: 0, z: 0 } : scale(across, offset);
      for (const [atom, sign] of [
        [a, 1],
        [b, -1],
      ] as const) {
        const start = atom.at;
        const r = radiusOf(atom.element);
        const begin = add(add(start, scale(along, sign * r * 0.8)), shift);
        const half = sign === 1 ? middle : length - middle;
        const finish = add(add(start, scale(along, sign * half)), shift);
        const centre = scale(add(begin, finish), 0.5);
        const depth = picture.depth(centre);
        const colour = picture.faded(colourOf(atom.element, theme), depth, theme);
        painted.push({ depth, svg: stick(picture.at(begin), picture.at(finish), 2 * radius * picture.scale, colour, theme) });
      }
    }
  }
  return painted;
}

/** A charge as it is written beside an atom: +, −, 2+. */
function chargeText(charge: number): string {
  const sign = charge > 0 ? "+" : "−";
  const size = Math.abs(charge);
  return size === 1 ? sign : `${size}${sign}`;
}

function ballsOf(model: Model3, spec: MoleculeSpec, picture: Picture, theme: Theme, id: string): Painted[] {
  const marks = new Map(spec.atoms.map((mark) => [mark.at, mark]));
  return model.atoms.map((atom: Atom3, k) => {
    const depth = picture.depth(atom.at);
    const centre = picture.at(atom.at);
    const r = radiusOf(atom.element) * picture.scale;
    let svg = "";
    const mark = atom.added ? undefined : marks.get(k);
    if (mark?.color !== undefined) {
      const hue = theme.hues[mark.color];
      svg += `<circle cx="${n1(centre.x)}" cy="${n1(centre.y)}" r="${n1(r + 5)}" fill="${hue.tint}" stroke="${hue.solid}" stroke-width="1.5"/>`;
    }
    const fill = picture.ballFill(atom.element, depth, theme, id);
    const outline = picture.faded(mixHex(colourOf(atom.element, theme), "#000000", atom.element === "H" ? 0.42 : 0.55), depth, theme);
    svg += `<circle cx="${n1(centre.x)}" cy="${n1(centre.y)}" r="${n1(r)}" fill="url(#${fill})" stroke="${outline}" stroke-width="0.9"/>`;
    if (atom.charge !== 0) {
      svg += textAt(centre.x + r * 0.85, centre.y - r * 0.85, chargeText(atom.charge), { size: TYPE.detail + 1, weight: 600, fill: theme.text, anchor: "middle", halo: theme.canvas });
    }
    return { depth, svg };
  });
}

/** The interactions: dashed lines between the atoms' surfaces, painted at their depth; their labels on top. */
function joinsOf(model: Model3, picture: Picture, theme: Theme): { painted: Painted[]; labels: string } {
  const label = TYPE.detail;
  const painted: Painted[] = [];
  let labels = "";
  for (const join of model.joins) {
    const a = model.atoms[join.from]!;
    const b = model.atoms[join.to]!;
    const length = norm(sub(b.at, a.at));
    if (length < 1e-6) continue;
    const along = scale(sub(b.at, a.at), 1 / length);
    const from = add(a.at, scale(along, radiusOf(a.element)));
    const to = sub(b.at, scale(along, radiusOf(b.element)));
    const middle = scale(add(from, to), 0.5);
    const depth = picture.depth(middle);
    const p = picture.at(from);
    const q = picture.at(to);
    const colour = picture.faded(theme.textMuted, depth, theme);
    painted.push({ depth, svg: `<path d="M${n1(p.x)} ${n1(p.y)}L${n1(q.x)} ${n1(q.y)}" fill="none" stroke="${colour}" stroke-width="1.8" stroke-dasharray="4 3.5"/>` });
    if (join.label === "") continue;
    const mid = picture.at(middle);
    const dx = q.x - p.x;
    const dy = q.y - p.y;
    const span = Math.hypot(dx, dy) || 1;
    // Beside the line, on the side away from the middle of the picture.
    let nx = -dy / span;
    let ny = dx / span;
    if ((mid.x - picture.cx) * nx + (mid.y - picture.cy) * ny < 0) {
      nx = -nx;
      ny = -ny;
    }
    // Clear of the balls at either end, which a label wider than the gap would otherwise run into.
    const width = measure(join.label, label);
    const clear = Math.max(radiusOf(a.element), radiusOf(b.element)) * picture.scale + 4;
    const off = Math.abs(ny) * (clear + label / 2) + Math.abs(nx) * (clear + width / 2);
    labels += textAt(mid.x + nx * off, mid.y + ny * off, join.label, { size: TYPE.detail, fill: theme.textMuted, anchor: "middle", halo: theme.canvas });
  }
  return { painted, labels };
}

/** The key of the colours: a small ball and the symbol of each element in the model. */
function legendOf(model: Model3, theme: Theme): { width: number; draw: (x: number, y: number) => string } {
  const elements = hillOrder(model.atoms.map((atom) => atom.element));
  const entries = elements.map((element) => ({ element, width: LEGEND_BALL * 2 + 5 + measure(element, TYPE.detail, 600) }));
  const width = entries.reduce((sum, entry) => sum + entry.width, 0) + LEGEND_SPACING * Math.max(0, entries.length - 1);
  const draw = (x: number, y: number): string => {
    let svg = "";
    let at = x;
    for (const entry of entries) {
      const base = colourOf(entry.element, theme);
      const outline = mixHex(base, "#000000", entry.element === "H" ? 0.42 : 0.55);
      svg += `<circle cx="${n1(at + LEGEND_BALL)}" cy="${n1(y)}" r="${LEGEND_BALL}" fill="${base}" stroke="${outline}" stroke-width="0.9"/>`;
      svg += textAt(at + LEGEND_BALL * 2 + 5, y, entry.element, { size: TYPE.detail, weight: 600, fill: theme.textMuted });
      at += entry.width + LEGEND_SPACING;
    }
    return svg;
  };
  return { width, draw };
}

function leadersOf(callouts: readonly Callout[], theme: Theme): string {
  let lines = "";
  let dots = "";
  for (const callout of callouts) {
    const leader = callout.leader;
    if (leader === undefined) continue;
    leader.forEach((point, i) => {
      lines += `${i === 0 ? "M" : "L"}${n1(point.x)} ${n1(point.y)}`;
    });
    const end = leader[leader.length - 1]!;
    dots += `<circle cx="${n1(end.x)}" cy="${n1(end.y)}" r="2.6"/>`;
  }
  if (lines === "") return "";
  return (
    `<g fill="none" stroke-linecap="round" stroke-linejoin="round">` +
    `<path d="${lines}" stroke="${theme.canvas}" stroke-width="3.2" stroke-opacity="0.7"/>` +
    `<path d="${lines}" stroke="${theme.leader}" stroke-width="1"/></g>` +
    `<g fill="${theme.leader}" stroke="${theme.canvas}" stroke-width="1.2">${dots}</g>`
  );
}

function calloutText(callout: Callout, theme: Theme): string {
  const alignEnd = callout.request.side === "left";
  const x = alignEnd ? callout.box.x + callout.box.w : callout.box.x;
  let svg = "";
  let y = callout.box.y;
  for (const line of callout.nameLines) {
    svg += textAt(x, y + LABEL_STYLE.nameLine / 2, line, { size: LABEL_STYLE.nameSize, weight: 600, fill: theme.text, anchor: alignEnd ? "end" : "start" });
    y += LABEL_STYLE.nameLine;
  }
  return svg;
}

/** The turns from the usual camera tried for a model's first picture, round and up, in degrees. */
const TRIED_ROUND = [-60, -40, -20, 0, 20, 40, 60];
const TRIED_UP = [-10, 4, 16, 30, 44];
/** What a candidate loses for each degree it is turned from the usual camera: the usual one wins a tie. */
const TURN_COST = 0.002;
/**
 * A molecule that is not flat seen along its thinnest direction looks flat (ammonia from above is a triangle): what
 * looking straight along it costs. A molecule is flat when that direction holds this little of its spread.
 */
const FLAT_LOOK_COST = 2;
const FLAT_SPREAD = 0.01;
const chosen = new WeakMap<Model3, { azimuth: number; elevation: number }>();

/**
 * Where a model is first seen from: the usual camera, turned to where its balls cover each other least and no bond
 * points at the eye. Worked out once for each model.
 */
export function cameraFor(model: Model3): { azimuth: number; elevation: number } {
  const known = chosen.get(model);
  if (known !== undefined) return known;
  let best: { azimuth: number; elevation: number } = { ...MOLECULE_CAMERA };
  let bestCost = Infinity;
  // The model is turned so its thinnest direction is x, toward the eye at no turn.
  let thin = 0;
  let spread = 0;
  for (const atom of model.atoms) {
    thin += atom.at.x * atom.at.x;
    spread += dot(atom.at, atom.at);
  }
  // Only a molecule of one centre and its neighbours is turned for it: in a larger one what covers what says more.
  const centres = model.neighbours.filter((round) => round.length >= 2).length;
  const flat = thin <= FLAT_SPREAD * spread || centres > 1;
  for (const round of TRIED_ROUND) {
    for (const up of TRIED_UP) {
      const azimuth = MOLECULE_CAMERA.azimuth + round;
      const elevation = up;
      const camera = cameraAt(azimuth, elevation);
      let cost = hiddenness(model, camera) + TURN_COST * (Math.abs(round) + Math.abs(up - MOLECULE_CAMERA.elevation));
      if (!flat) cost += FLAT_LOOK_COST * camera.toward.x ** 2;
      if (cost < bestCost - 1e-9) {
        bestCost = cost;
        best = { azimuth, elevation };
      }
    }
  }
  chosen.set(model, best);
  return best;
}

/** How much the balls of a model cover each other from `camera`, and how short its bonds look. */
function hiddenness(model: Model3, camera: Camera): number {
  const points = model.atoms.map((atom) => ({ x: dot(atom.at, camera.right), y: dot(atom.at, camera.up), r: radiusOf(atom.element) }));
  let cost = 0;
  for (let i = 0; i < points.length; i++) {
    const p = points[i]!;
    for (let j = i + 1; j < points.length; j++) {
      const q = points[j]!;
      const overlap = p.r + q.r - Math.hypot(p.x - q.x, p.y - q.y);
      if (overlap > 0) cost += overlap / Math.min(p.r, q.r);
    }
  }
  for (const bond of model.bonds) {
    const along = sub(model.atoms[bond.b]!.at, model.atoms[bond.a]!.at);
    const shown = Math.hypot(dot(along, camera.right), dot(along, camera.up)) / Math.max(norm(along), 1e-6);
    if (shown < 0.5) cost += 0.5 - shown;
  }
  return cost;
}

/** How far the model reaches from its middle, balls and all: the ball it turns inside. */
function reachOf(model: Model3): number {
  let reach = 0;
  for (const atom of model.atoms) reach = Math.max(reach, norm(atom.at) + radiusOf(atom.element));
  return reach;
}

/** How far the model reaches up and down from its middle as `camera` sees it, balls and all. */
function heightOf(model: Model3, camera: Camera): number {
  let most = 0;
  for (const atom of model.atoms) most = Math.max(most, Math.abs(dot(atom.at, camera.up)) + radiusOf(atom.element));
  return most;
}

/**
 * Draws a molecule's 3D model. With `turn`, from where it has been turned to; the figure is the same size from
 * every side, since it is sized to the ball the model turns inside.
 */
export function renderBalls(spec: MoleculeSpec, theme: Theme, id: string, maxWidth: number, report: Report, turn?: { azimuth: number; elevation: number }): Rendered {
  const model = spec.model!;
  const first = cameraFor(model);
  const camera = cameraAt(turn?.azimuth ?? first.azimuth, turn?.elevation ?? first.elevation);
  const inner = Math.max(120, maxWidth - 2 * SPACE.margin);
  const labelled = spec.atoms.filter((mark) => mark.label !== "");
  const cap = Math.min(200, inner * 0.27);
  // Both columns keep the same room, so the picture stays put while labels change sides as it turns.
  const column = labelled.length === 0 ? 0 : naturalColumnWidth(labelled.map((mark) => ({ name: mark.label, anchor: { x: 0, y: 0 }, side: "left" as const })), cap, LABEL_STYLE) + COLUMN_GAP;
  const room = Math.max(100, inner - 2 * column);
  const reach = reachOf(model);
  const scaleBy = Math.min(MOST_SCALE, (Math.min(room, MOST_SIDE) / 2 - PICTURE_PAD) / reach);
  const side = 2 * (reach * scaleBy + PICTURE_PAD);
  // Turned, the picture is the ball the model turns inside; at first only as tall as the model is from there.
  const tall = turn === undefined ? 2 * (heightOf(model, camera) * scaleBy + PICTURE_PAD) : side;
  const legend = legendOf(model, theme);
  const head = heading(theme, spec.title, spec.subtitle, SPACE.margin, SPACE.margin, inner);
  const contentWidth = Math.max(side + 2 * column, head.width, legend.width, 160);
  const width = Math.ceil(contentWidth + 2 * SPACE.margin);
  const top = SPACE.margin + head.height;
  const cx = width / 2;
  const cy = top + tall / 2;
  const picture = new Picture(camera, scaleBy, cx, cy, reach);

  const painted = [...bondsOf(model, picture, theme), ...ballsOf(model, spec, picture, theme, id)];
  const joins = joinsOf(model, picture, theme);
  painted.push(...joins.painted);
  // Far to near; at one depth a stick before a ball.
  painted.sort((p, q) => p.depth - q.depth);

  const callouts: Callout[] = [];
  if (labelled.length > 0) {
    for (const sideName of ["left", "right"] as const) {
      const requests: CalloutRequest[] = [];
      for (const mark of labelled) {
        const anchor = picture.at(model.atoms[mark.at]!.at);
        if ((anchor.x < cx) !== (sideName === "left")) continue;
        requests.push({ name: mark.label, anchor, side: sideName });
      }
      if (requests.length === 0) continue;
      const edge = sideName === "left" ? cx - side / 2 - COLUMN_GAP : cx + side / 2 + COLUMN_GAP;
      callouts.push(...layoutColumn(requests, { side: sideName, edge, width: column - COLUMN_GAP, top, bottom: top + Math.max(tall, 60) }, LABEL_STYLE));
    }
  }

  let bottom = top + tall;
  for (const callout of callouts) bottom = Math.max(bottom, callout.box.y + callout.box.h);
  const legendY = bottom + LEGEND_GAP + LEGEND_ROW / 2;
  let height = legendY + LEGEND_ROW / 2;
  const foot = caption(theme, spec.caption, SPACE.margin, height + CAPTION_GAP, width - 2 * SPACE.margin);
  if (foot.height > 0) height += CAPTION_GAP + foot.height;
  height = Math.ceil(height + SPACE.margin);

  noteModel(spec, report);
  const body = painted.map((item) => item.svg).join("");
  const parts = [
    openFigure(theme, { id, width, height, dots: false, cards: false, label: spec.title || "Molecule" }),
    picture.defs(),
    head.svg,
    `<g fill="none" stroke-linecap="butt">${body}</g>`,
    joins.labels,
    leadersOf(callouts, theme),
    callouts.map((callout) => calloutText(callout, theme)).join(""),
    legend.draw(cx - legend.width / 2, legendY),
    foot.svg,
    "</svg>",
  ];
  return { svg: parts.join(""), width, height };
}

/** What a second look would say: atoms that still crowd each other, and handedness that is not followed. */
function noteModel(spec: MoleculeSpec, report: Report): void {
  const model = spec.model!;
  if (model.crowded > 0) report.note("smiles", `${model.crowded} pair${model.crowded === 1 ? "" : "s"} of atoms sit close together in 3D; a crowded ring or cage may read better drawn skeletal`);
  if (spec.smiles.includes("@")) report.note("smiles", "the handedness written with @ or @@ is not followed in 3D: each centre has the right shape, but it may be the mirror image");
}

