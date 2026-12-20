import { WRITTEN_SVG } from "figurefactory";

/**
 * Whether an SVG is one the engine could have written, read with a small tokenizer of its own rather than with
 * patterns: one pass over the text, every element and attribute on the engine's own list (the list the player
 * mounts by), every reference to something inside the figure, and every quantity that sets what drawing it costs
 * (how deep, how many, how blurred, how scaled, how finely dashed) within what the engine writes. resvg only ever
 * sees an SVG this has read whole.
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
  /** The widest blur. */
  blur: number;
  /** The most any transform enlarges by. */
  enlarged: number;
  /** The shortest dash pattern (a dash and its gap) and the smallest pattern tile, in user units. */
  dash: number;
  tile: number;
  /** The largest number in any attribute. */
  largest: number;
  /** The text of the figure, references read: what fonts it needs. */
  text: string;
}

/** The most of each that an SVG may have. Each is well above what the engine writes (`pnpm png-check shape`). */
export const BOUNDS = {
  /** Characters: the engine writes at most 3 MB. */
  chars: 3_200_000,
  elements: 120_000,
  drawn: 200_000,
  depth: 24,
  layers: 8,
  blur: 20,
  enlarged: 20,
  /** No dash pattern shorter than this, nor any tile smaller. */
  dash: 1,
  tile: 4,
  largest: 100_000,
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
/** Attributes that hold one number. */
const SINGLE = new Set("cx cy dx dy fx fy height letter-spacing offset opacity r rx ry stdDeviation stroke-width width x x1 x2 y y1 y2 pathLength fill-opacity stroke-opacity flood-opacity font-size".split(" "));
/** Attributes that hold a list of numbers (with letters, in a path or a transform). */
const LISTS = new Set(["d", "transform", "viewBox", "stroke-dasharray"]);
/** Attributes that refer to something in the figure by `url(#…)`. */
const REFERRING = new Set(["fill", "stroke", "filter", "mask", "clip-path"]);
/** Elements whose content is drawn wherever they are referred to, not where they stand. */
const REFERRED = new Set(["mask", "clipPath", "pattern", "filter", "linearGradient", "radialGradient"]);
/** Elements that are only data where they stand. */
const DEFINING = new Set([...REFERRED, "defs"]);

interface Node {
  name: string;
  parent: number;
  children: number[];
  /** What it refers to: a `use`'s element, a mask, a clip, a pattern or a filter. */
  refers: string[];
  /** Whether drawing it opens a layer. */
  layer: boolean;
}

/** Text with its references read; nothing when it holds one the engine never writes. */
function readText(text: string): string | undefined {
  if (!text.includes("&")) return text;
  let out = "";
  let at = 0;
  while (at < text.length) {
    const amp = text.indexOf("&", at);
    if (amp < 0) return out + text.slice(at);
    out += text.slice(at, amp);
    const end = text.indexOf(";", amp);
    if (end < 0 || end - amp > 10) return undefined;
    const body = text.slice(amp + 1, end);
    const code = /^#x[0-9a-f]{1,6}$/i.test(body) ? Number.parseInt(body.slice(2), 16) : /^#\d{1,7}$/.test(body) ? Number(body.slice(1)) : undefined;
    if (code !== undefined) {
      if (code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff) || code < 0x20) return undefined;
      out += String.fromCodePoint(code);
    } else if (Object.hasOwn(NAMED, body)) out += NAMED[body]!;
    else return undefined;
    at = end + 1;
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
 * The shape of `svg` if every part of it is one the engine writes; nothing otherwise. Linear in the text, with
 * nothing kept but one entry for each element.
 */
export function shapeOf(svg: string): Shape | undefined {
  if (svg.length > BOUNDS.chars || !svg.startsWith("<svg ")) return undefined;
  const nodes: Node[] = [];
  const ids = new Map<string, number>();
  const open: number[] = [];
  const shape: Shape = { width: 0, height: 0, drawn: 0, depth: 0, layers: 0, blur: 0, enlarged: 1, dash: Infinity, tile: Infinity, largest: 0, text: "" };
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
    const node: Node = { name, parent: open.at(-1) ?? -1, children: [], refers: [], layer: false };
    let cursor = NAME.lastIndex;
    const seen = new Set<string>();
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
      if (attribute === null || seen.has(attribute[0])) return undefined;
      const key = attribute[0];
      seen.add(key);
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
      if (key === "id") {
        if (ids.has(value)) return undefined;
        ids.set(value, nodes.length);
      }
      if (isRoot && (key === "width" || key === "height")) shape[key] = Number(value);
    }
    if (isRoot && !seen.has("xmlns")) return undefined;
    if (nodes.length >= BOUNDS.elements) return undefined;
    const index = nodes.length;
    nodes.push(node);
    if (node.parent >= 0) nodes[node.parent]!.children.push(index);
    if (!closedHere) {
      open.push(index);
      if (open.length > BOUNDS.depth) return undefined;
    }
    shape.depth = Math.max(shape.depth, open.length + (closedHere ? 1 : 0));
    at = cursor;
    if (closedHere && isRoot) return undefined;
  }
  if (open.length > 0 || nodes.length === 0) return undefined;
  if (!(shape.width > 0) || !(shape.height > 0)) return undefined;
  if (!drawnWithin(nodes, ids, shape)) return undefined;
  shape.text = texts.join("\n");
  const within = shape.blur <= BOUNDS.blur && shape.enlarged <= BOUNDS.enlarged && shape.dash >= BOUNDS.dash && shape.tile >= BOUNDS.tile && shape.largest <= BOUNDS.largest;
  return within ? shape : undefined;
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
    if (name === "pattern" && (key === "width" || key === "height")) shape.tile = Math.min(shape.tile, number);
    if (key === "opacity" && name === "g" && number < 1) node.layer = true;
    return true;
  }
  if (LISTS.has(key)) {
    const numbers = (value.match(NUMBER) ?? []).map(Number);
    for (const number of numbers) {
      if (!Number.isFinite(number)) return false;
      shape.largest = Math.max(shape.largest, Math.abs(number));
    }
    if (key === "transform") {
      const most = enlargement(value);
      if (most === undefined) return false;
      shape.enlarged = Math.max(shape.enlarged, most);
    }
    // A dash costs by how many times its pattern repeats: by the pattern's length, not by its shortest part.
    if (key === "stroke-dasharray") shape.dash = Math.min(shape.dash, numbers.reduce((sum, number) => sum + Math.abs(number), 0));
    return true;
  }
  if (key === "href") node.refers.push(value.slice(1));
  const own = OWN_URL.exec(value);
  if (own !== null) {
    node.refers.push(own[1]!);
    if (key === "filter" || key === "mask" || key === "clip-path") node.layer = true;
  }
  return true;
}

/**
 * Counts what is drawn, an element again each time something refers to it, and the layers open at once, through
 * every reference; false when a reference goes nowhere, goes round, or a count runs past its bound. A definition
 * (a mask, a pattern, a filter…) is drawn where it is referred to, not where it stands.
 */
function drawnWithin(nodes: Node[], ids: Map<string, number>, shape: Shape): boolean {
  for (const node of nodes) for (const reference of node.refers) if (!ids.has(reference)) return false;
  const known = new Map<number, [number, number]>();
  const visiting = new Set<number>();
  const visit = (index: number, referred: boolean, chain: number): [number, number] | undefined => {
    const node = nodes[index]!;
    if (!referred && DEFINING.has(node.name)) return [0, 0];
    const key = index * 2 + (referred ? 1 : 0);
    const seen = known.get(key);
    if (seen !== undefined) return seen;
    if (visiting.has(key) || chain > BOUNDS.depth * 2) return undefined;
    visiting.add(key);
    let count = 1;
    let deepest = 0;
    const add = (got: [number, number] | undefined): boolean => {
      if (got === undefined) return false;
      count += got[0];
      deepest = Math.max(deepest, got[1]);
      return count <= BOUNDS.drawn && deepest <= BOUNDS.layers;
    };
    for (const child of node.children) if (!add(visit(child, false, chain + 1))) return undefined;
    for (const reference of node.refers) if (!add(visit(ids.get(reference)!, true, chain + 1))) return undefined;
    visiting.delete(key);
    const own = node.layer || node.name === "mask" || node.name === "clipPath" ? 1 : 0;
    const result: [number, number] = [count, deepest + own];
    known.set(key, result);
    return result;
  };
  const whole = visit(0, false, 0);
  if (whole === undefined || whole[0] > BOUNDS.drawn || whole[1] > BOUNDS.layers) return false;
  shape.drawn = whole[0];
  shape.layers = whole[1];
  return true;
}
