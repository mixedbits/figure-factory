import { WRITTEN_SVG } from "figurefactory";

/**
 * Whether an SVG is one the engine could have written, read with a small tokenizer of its own rather than with
 * patterns: one pass over the text, every element and attribute on the engine's own list (the list the player
 * mounts by), every reference to something inside the figure, and every quantity that sets what drawing it costs
 * within what the engine writes, with room to spare but not much. resvg only ever sees an SVG this has read whole.
 */

/** What drawing an SVG costs, as far as it can be told without drawing it. */
export interface Shape {
  /** The figure's size, from its root. */
  width: number;
  height: number;
  /** Every element, and every element again for each time a `use`, a mask, a clip, a pattern or a filter draws it. */
  drawn: number;
  /** The most elements open inside one another. */
  depth: number;
  /** The most layers open at once: a group with a filter, a mask, a clip or an opacity, and what a mask or clip draws. */
  layers: number;
  /** How many times a filter, a mask or clip, and an opacity are drawn, counted as `drawn` is. */
  filtered: number;
  masked: number;
  faded: number;
  /** The most anything is enlarged by: every transform and panel above it, and every reference it is drawn through. */
  enlarged: number;
  /** The widest blur, the widest stroke and the largest text. */
  blur: number;
  stroke: number;
  font: number;
  /** How many dashes are drawn in all: each dashed path's length over its pattern's, counted as `drawn` is. */
  dashes: number;
  /** The smallest and the largest pattern tile, in user units. */
  tile: number;
  largestTile: number;
  /** The largest number in any attribute. */
  largest: number;
  /** The text of the figure, references read: what fonts it needs. */
  text: string;
}

/**
 * The most of each that an SVG may have: about two to four times what the engine writes at the most
 * (`pnpm png-check shape` measures the engine's figures, the worst the limits allow among them).
 */
export const BOUNDS = {
  /** Characters: the engine writes at most 3 MB. */
  chars: 3_200_000,
  elements: 60_000,
  drawn: 100_000,
  depth: 16,
  layers: 10,
  filtered: 16,
  masked: 2_500,
  faded: 5_000,
  enlarged: 4,
  blur: 20,
  stroke: 120,
  font: 64,
  dashes: 1_000_000,
  /** No pattern tile smaller than the first, nor larger than the second. */
  tile: 4,
  largestTile: 256,
  largest: 60_000,
  /** The most `pathLength` may say; the engine writes 100. */
  pathLength: 400,
} as const;

const SVG_SPACE = "http://www.w3.org/2000/svg";
/** The one style the engine writes, on the figure itself. */
const FIGURE_STYLE = "font-variant-numeric:tabular-nums;max-width:100%;height:auto";
const OWN_REFERENCE = /^#[A-Za-z0-9_-]+$/;
const OWN_URL = /^url\(#([A-Za-z0-9_-]+)\)$/;
/** The references the engine writes in text and in values, and what they stand for. */
const NAMED: Readonly<Record<string, string>> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const NAME = /[A-Za-z][A-Za-z0-9-]*/y;
/** What may stand between attributes, and round `=`. */
const SPACE = /[ \t\n\r]*/y;
const NUMBER = /[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g;
/** Characters no figure has: control characters other than tab and line ends. */
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/;
/** Half a character: a surrogate without its other half. */
const HALF = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;
/** Attributes that hold one number. */
const SINGLE = new Set("cx cy dx dy fx fy height letter-spacing offset opacity r rx ry stdDeviation stroke-width width x x1 x2 y y1 y2 pathLength fill-opacity stroke-opacity flood-opacity font-size".split(" "));
/** Attributes that hold a list of numbers (with letters, in a path or a transform). */
const LISTS = new Set(["d", "transform", "viewBox", "stroke-dasharray"]);
/** Attributes that refer to something in the figure by `url(#…)`. */
const REFERRING = new Set(["fill", "stroke", "filter", "mask", "clip-path"]);
/** Elements that are only data where they stand: drawn where they are referred to. */
const DEFINING = new Set(["mask", "clipPath", "pattern", "filter", "linearGradient", "radialGradient", "defs"]);

/** What drawing one element and everything under it costs. */
interface Cost {
  drawn: number;
  layers: number;
  filtered: number;
  masked: number;
  faded: number;
  dashes: number;
  enlarged: number;
}

interface Node {
  name: string;
  parent: number;
  children: number[];
  /** What it refers to: a `use`'s element, a mask, a clip, a pattern or a filter. */
  refers: string[];
  /** Its own part of the cost: the layers it opens, how much it enlarges what is under it, its dashes. */
  filter: boolean;
  mask: boolean;
  faded: boolean;
  enlarges: number;
  /** The sum of its path's numbers, then (for a dashed path) how many dashes it draws. */
  length: number;
  pathLength: number | undefined;
  period: number;
  attributes: Map<string, string>;
}

/** Text with its references read; nothing when it holds one the engine never writes. */
function readText(text: string): string | undefined {
  if (CONTROL.test(text)) return undefined;
  if (!text.includes("&")) return text;
  let out = "";
  let at = 0;
  while (at < text.length) {
    const amp = text.indexOf("&", at);
    if (amp < 0) return out + text.slice(at);
    out += text.slice(at, amp);
    // A reference is short: its `;` is looked for only within a few characters, so text can't make this slow.
    const end = text.slice(amp, amp + 12).indexOf(";");
    if (end < 0) return undefined;
    const body = text.slice(amp + 1, amp + end);
    const code = /^#x[0-9a-f]{1,6}$/i.test(body) ? Number.parseInt(body.slice(2), 16) : /^#\d{1,7}$/.test(body) ? Number(body.slice(1)) : undefined;
    if (code !== undefined) {
      if (code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff) || code < 0x20) return undefined;
      out += String.fromCodePoint(code);
    } else if (Object.hasOwn(NAMED, body)) out += NAMED[body]!;
    else return undefined;
    at = amp + end + 1;
  }
  return out;
}

/** How much a transform list enlarges by at most; nothing when it is not one the engine writes. */
function enlargement(value: string): number | undefined {
  let most = 1;
  const steps = /\s*(translate|rotate|scale|matrix)\(([^()]*)\)\s*/gy;
  let at = 0;
  for (let step = steps.exec(value); step !== null; step = steps.exec(value)) {
    at = steps.lastIndex;
    const numbers = (step[2]!.match(NUMBER) ?? []).map(Number);
    if (step[1] === "scale") most *= Math.max(1, ...numbers.map(Math.abs));
    if (step[1] === "matrix") most *= Math.max(1, ...numbers.slice(0, 4).map(Math.abs)) * 2;
  }
  return at === value.length ? most : undefined;
}

/**
 * The shape of `svg` if every part of it is one the engine writes, within the bounds; nothing otherwise. Linear in the
 * text, with nothing kept but one entry for each element.
 */
export function shapeOf(svg: string): Shape | undefined {
  if (svg.length > BOUNDS.chars || !svg.startsWith("<svg ") || HALF.test(svg)) return undefined;
  const nodes: Node[] = [];
  const ids = new Map<string, number>();
  const open: number[] = [];
  const shape: Shape = {
    width: 0,
    height: 0,
    drawn: 0,
    depth: 0,
    layers: 0,
    filtered: 0,
    masked: 0,
    faded: 0,
    enlarged: 1,
    blur: 0,
    stroke: 0,
    font: 0,
    dashes: 0,
    tile: Infinity,
    largestTile: 0,
    largest: 0,
    text: "",
  };
  const texts: string[] = [];
  let at = 0;
  while (at < svg.length) {
    const lt = svg.indexOf("<", at);
    const end = lt < 0 ? svg.length : lt;
    if (end > at) {
      const between = readText(svg.slice(at, end));
      if (between === undefined) return undefined;
      const inside = nodes[open.at(-1) ?? -1]?.name;
      // Text stands only in a text; anywhere else only the space between elements.
      if (inside === "text") texts.push(between);
      else if (between.trim() !== "" || open.length === 0) return undefined;
    }
    if (lt < 0) break;
    if (svg[lt + 1] === "/") {
      NAME.lastIndex = lt + 2;
      const closed = NAME.exec(svg);
      const index = open.pop();
      if (closed === null || index === undefined || nodes[index]!.name !== closed[0] || svg[NAME.lastIndex] !== ">") return undefined;
      at = NAME.lastIndex + 1;
      if (open.length === 0) {
        // The figure has ended: nothing may follow it.
        if (at !== svg.length) return undefined;
        break;
      }
      continue;
    }
    NAME.lastIndex = lt + 1;
    const named = NAME.exec(svg);
    if (named === null) return undefined;
    const name = named[0];
    const allowed = Object.hasOwn(WRITTEN_SVG, name) ? WRITTEN_SVG[name] : undefined;
    if (allowed === undefined || (nodes.length === 0 && name !== "svg") || (nodes.length > 0 && open.length === 0)) return undefined;
    const isRoot = nodes.length === 0;
    const parent = open.at(-1) ?? -1;
    // A figure within the figure is a panel of its steps, and stands only on the figure itself.
    if (name === "svg" && !isRoot && parent !== 0) return undefined;
    const node: Node = { name, parent, children: [], refers: [], filter: false, mask: false, faded: false, enlarges: 1, length: 0, pathLength: undefined, period: 0, attributes: new Map() };
    let cursor = NAME.lastIndex;
    let closedHere = false;
    for (;;) {
      SPACE.lastIndex = cursor;
      SPACE.exec(svg);
      const spaced = SPACE.lastIndex > cursor;
      cursor = SPACE.lastIndex;
      if (svg[cursor] === ">") {
        cursor++;
        break;
      }
      if (svg.startsWith("/>", cursor)) {
        cursor += 2;
        closedHere = true;
        break;
      }
      NAME.lastIndex = cursor;
      const attribute = spaced ? NAME.exec(svg) : null;
      if (attribute === null || node.attributes.has(attribute[0])) return undefined;
      const key = attribute[0];
      SPACE.lastIndex = NAME.lastIndex;
      SPACE.exec(svg);
      if (svg[SPACE.lastIndex] !== "=") return undefined;
      SPACE.lastIndex += 1;
      SPACE.exec(svg);
      const quote = svg[SPACE.lastIndex];
      if (quote !== '"' && quote !== "'") return undefined;
      const close = svg.indexOf(quote, SPACE.lastIndex + 1);
      if (close < 0) return undefined;
      const raw = svg.slice(SPACE.lastIndex + 1, close);
      cursor = close + 1;
      if (raw.includes("<")) return undefined;
      const value = readText(raw);
      if (value === undefined || !attributeIsWritten(key, value, name, allowed, isRoot)) return undefined;
      if (!measure(key, value, name, node, shape)) return undefined;
      // The timeline is the one long value the engine writes, and nothing here reads it again.
      node.attributes.set(key, key === "data-timeline" ? "" : value);
      if (key === "id") {
        if (ids.has(value)) return undefined;
        ids.set(value, nodes.length);
      }
    }
    if (name === "svg" && !framed(node, isRoot, shape)) return undefined;
    // A dash pattern repeats along the path: over `pathLength` when it is given, else over the path's length, which
    // is never more than the sum of its numbers.
    node.length = node.period > 0 ? (node.pathLength ?? node.length) / node.period : 0;
    node.attributes.clear();
    if (nodes.length >= BOUNDS.elements) return undefined;
    const index = nodes.length;
    nodes.push(node);
    if (parent >= 0) nodes[parent]!.children.push(index);
    if (!closedHere) {
      open.push(index);
      if (open.length > BOUNDS.depth) return undefined;
    }
    shape.depth = Math.max(shape.depth, open.length + (closedHere ? 1 : 0));
    at = cursor;
    if (closedHere && isRoot) return undefined;
  }
  if (open.length > 0 || nodes.length === 0) return undefined;
  if (!costWithin(nodes, ids, shape)) return undefined;
  shape.text = texts.join("\n");
  const within =
    shape.blur <= BOUNDS.blur &&
    shape.stroke <= BOUNDS.stroke &&
    shape.font <= BOUNDS.font &&
    shape.tile >= BOUNDS.tile &&
    shape.largestTile <= BOUNDS.largestTile &&
    shape.largest <= BOUNDS.largest;
  return within ? shape : undefined;
}

/**
 * Whether a figure's frame is one the engine writes. The figure itself: a size, and a `viewBox` of exactly that size,
 * so nothing in it is enlarged. A panel: a size and a `viewBox` from 0, whose ratio is how much it enlarges.
 */
function framed(node: Node, isRoot: boolean, shape: Shape): boolean {
  const width = node.attributes.get("width");
  const height = node.attributes.get("height");
  const box = node.attributes.get("viewBox");
  if (width === undefined || height === undefined || box === undefined) return false;
  const [w, h] = [Number(width), Number(height)];
  if (!(w > 0) || !(h > 0)) return false;
  if (isRoot) {
    if (box !== `0 0 ${width} ${height}` || !node.attributes.has("xmlns")) return false;
    shape.width = w;
    shape.height = h;
    return true;
  }
  const parts = box.split(" ");
  if (parts.length !== 4 || parts[0] !== "0" || parts[1] !== "0") return false;
  const [boxWidth, boxHeight] = [Number(parts[2]), Number(parts[3])];
  if (!(boxWidth > 0) || !(boxHeight > 0)) return false;
  node.enlarges = Math.max(w / boxWidth, h / boxHeight);
  return true;
}

/** Whether an attribute is one the engine writes on this element, with a value that points nowhere but the figure. */
function attributeIsWritten(key: string, value: string, name: string, allowed: readonly string[], isRoot: boolean): boolean {
  if (key === "xmlns") return isRoot && value === SVG_SPACE;
  if (!allowed.includes(key)) return false;
  if (key === "href") return OWN_REFERENCE.test(value);
  if (key === "style") return isRoot && value === FIGURE_STYLE;
  if (key === "data-timeline") return isRoot;
  if (key === "aria-label" || key === "font-family") return true;
  if (/url\(|[a-z]+:/i.test(value)) return OWN_URL.test(value) && (REFERRING.has(key) || name === "use");
  return true;
}

/** Notes what an attribute adds to the cost of drawing; false when its value is not a number where one belongs. */
function measure(key: string, value: string, name: string, node: Node, shape: Shape): boolean {
  if (SINGLE.has(key)) {
    // A percentage is a number too: the engine writes a filter's region in percent.
    const number = Number(value.endsWith("%") ? value.slice(0, -1) : value);
    if (!Number.isFinite(number)) return false;
    shape.largest = Math.max(shape.largest, Math.abs(number));
    if (key === "stdDeviation") shape.blur = Math.max(shape.blur, number);
    if (key === "stroke-width") shape.stroke = Math.max(shape.stroke, number);
    if (key === "font-size") shape.font = Math.max(shape.font, number);
    if (key === "pathLength") {
      if (!(number > 0) || number > BOUNDS.pathLength) return false;
      node.pathLength = number;
    }
    if (name === "pattern" && (key === "width" || key === "height")) {
      shape.tile = Math.min(shape.tile, number);
      shape.largestTile = Math.max(shape.largestTile, number);
    }
    if (key === "opacity" && number < 1) node.faded = true;
    return true;
  }
  if (LISTS.has(key)) {
    const numbers = (value.match(NUMBER) ?? []).map(Number);
    let sum = 0;
    for (const number of numbers) {
      if (!Number.isFinite(number)) return false;
      shape.largest = Math.max(shape.largest, Math.abs(number));
      sum += Math.abs(number);
    }
    if (key === "transform") {
      const most = enlargement(value);
      if (most === undefined) return false;
      node.enlarges *= most;
    }
    if (key === "d") node.length = sum;
    if (key === "stroke-dasharray") node.period = sum;
    return true;
  }
  if (key === "href") node.refers.push(value.slice(1));
  const own = OWN_URL.exec(value);
  if (own !== null) {
    node.refers.push(own[1]!);
    if (key === "filter") node.filter = true;
    if (key === "mask" || key === "clip-path") node.mask = true;
  }
  return true;
}

/**
 * Counts what drawing the figure costs, through every reference: an element again each time something refers to it,
 * the layers open at once, the enlargement down every chain of transforms, panels and references. False when a
 * reference goes nowhere, goes round, or a count runs past its bound. A definition (a mask, a pattern, a filter…) is
 * drawn where it is referred to, not where it stands.
 */
function costWithin(nodes: Node[], ids: Map<string, number>, shape: Shape): boolean {
  for (const node of nodes) for (const reference of node.refers) if (!ids.has(reference)) return false;
  const known = new Map<number, Cost>();
  const visiting = new Set<number>();
  const nothing: Cost = { drawn: 0, layers: 0, filtered: 0, masked: 0, faded: 0, dashes: 0, enlarged: 1 };
  const visit = (index: number, referred: boolean, chain: number): Cost | undefined => {
    const node = nodes[index]!;
    if (!referred && DEFINING.has(node.name)) return nothing;
    const key = index * 2 + (referred ? 1 : 0);
    const seen = known.get(key);
    if (seen !== undefined) return seen;
    if (visiting.has(key) || chain > BOUNDS.depth * 2) return undefined;
    visiting.add(key);
    const cost: Cost = { drawn: 1, layers: 0, filtered: node.filter ? 1 : 0, masked: node.mask ? 1 : 0, faded: node.faded ? 1 : 0, dashes: node.length, enlarged: 1 };
    const add = (got: Cost | undefined): boolean => {
      if (got === undefined) return false;
      cost.drawn += got.drawn;
      cost.filtered += got.filtered;
      cost.masked += got.masked;
      cost.faded += got.faded;
      cost.dashes += got.dashes;
      cost.layers = Math.max(cost.layers, got.layers);
      cost.enlarged = Math.max(cost.enlarged, got.enlarged);
      return within(cost);
    };
    for (const child of node.children) if (!add(visit(child, false, chain + 1))) return undefined;
    for (const reference of node.refers) if (!add(visit(ids.get(reference)!, true, chain + 1))) return undefined;
    visiting.delete(key);
    const opens = node.filter || node.mask || node.faded || node.name === "mask" || node.name === "clipPath";
    cost.layers += opens ? 1 : 0;
    cost.enlarged *= node.enlarges;
    if (!within(cost)) return undefined;
    known.set(key, cost);
    return cost;
  };
  const whole = visit(0, false, 0);
  if (whole === undefined) return false;
  Object.assign(shape, {
    drawn: whole.drawn,
    layers: whole.layers,
    filtered: whole.filtered,
    masked: whole.masked,
    faded: whole.faded,
    dashes: whole.dashes,
    enlarged: whole.enlarged,
  });
  return true;
}

function within(cost: Cost): boolean {
  return (
    cost.drawn <= BOUNDS.drawn &&
    cost.layers <= BOUNDS.layers &&
    cost.filtered <= BOUNDS.filtered &&
    cost.masked <= BOUNDS.masked &&
    cost.faded <= BOUNDS.faded &&
    cost.dashes <= BOUNDS.dashes &&
    cost.enlarged <= BOUNDS.enlarged
  );
}
