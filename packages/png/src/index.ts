import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Resvg } from "@resvg/resvg-js";
import { LIGHT, renderFigure, type RenderOptions, type RenderResult } from "figurefactory";

/**
 * FigureFactory's figures as PNG images, for a host that can only show a picture. The engine draws the SVG; resvg
 * turns it into pixels, locally, with the font that comes with this package, so a PNG looks the same on every
 * machine and no label runs past the room the engine measured for it.
 */

export interface PngOptions {
  theme?: "light" | "dark";
  /** The width the figure is laid out for, in CSS pixels, as for `renderFigure`; 860 by default. */
  maxWidth?: number;
  /** Image pixels per CSS pixel, 2 by default, from 0.25 to 4; lowered when the image would be too large. */
  scale?: number;
  /** For a figure with steps: the step to draw it at, counted from 1, as for `renderFigure`. */
  step?: number;
  /** For a figure with steps: every step as a lettered panel. */
  stepsAsPanels?: boolean;
  /** For paper: no filter and no `paint-order`, as for `renderFigure`. */
  print?: boolean;
}

export type PngResult =
  | {
      ok: true;
      /** The picture, as the bytes of a PNG file. */
      png: Uint8Array;
      /** The SVG it was made from. */
      svg: string;
      /** The figure's size in CSS pixels; the image is `scale` times as large, rounded. */
      width: number;
      height: number;
      /** The scale the image was made at: the one asked for, unless that would have been too large. */
      scale: number;
      warnings: string[];
      mustFix: string[];
      advice: string[];
      notes: string[];
    }
  | { ok: false; errors: string[]; warnings: string[] };

const DEFAULT_SCALE = 2;
const LEAST_SCALE = 0.25;
const MOST_SCALE = 4;
/**
 * The most pixels one image may have: 8 million, 32 MB as RGBA while it is drawn. Beside memory it bounds time: a
 * diagram's soft shadow is the costliest thing resvg draws, and the densest diagram the limits allow takes seconds.
 */
const MOST_PIXELS = 8_000_000;

const FONT_FAMILY = "Liberation Sans";
const FONT_FILES = ["LiberationSans-Regular.ttf", "LiberationSans-Bold.ttf", "LiberationSans-Italic.ttf"].map((name) =>
  fileURLToPath(new URL(`../fonts/${name}`, import.meta.url)),
);

/**
 * Draws a figure from a spec, as `renderFigure` does, and makes it a PNG. Never throws: a spec that is refused, or an
 * image that could not be made, comes back with the errors.
 */
export function renderPng(input: unknown, given: PngOptions = {}): PngResult {
  const options = optionsOf(given);
  const figureOptions: RenderOptions = {
    theme: options.theme,
    maxWidth: options.maxWidth,
    step: options.step,
    stepsAsPanels: options.stepsAsPanels,
    print: options.print,
  };
  return toPng(renderFigure(input, figureOptions), { scale: options.scale });
}

/** A result of `renderFigure` as a PNG. Only what the engine drew is taken: an SVG from anywhere else is refused. */
export function toPng(result: RenderResult, given: { scale?: number } = {}): PngResult {
  if (!result.ok) return { ok: false, errors: result.errors, warnings: result.warnings };
  const advice = [...result.advice];
  const notes = [...result.notes];
  try {
    if (!drawnByEngine(result.svg)) return { ok: false, errors: ["png: only a figure the engine drew can be made a PNG"], warnings: result.warnings };
    const asked = scaleOf(optionsOf(given).scale);
    const scale = fittedScale(asked, result.width, result.height);
    if (scale < asked) {
      const message = `png: drawn at scale ${scale}, not ${asked}, to keep the image within ${MOST_PIXELS / 1_000_000} million pixels`;
      advice.push(message);
      notes.push(message);
    }
    const png = rasterise(result.svg, scale);
    const { svg, width, height, warnings, mustFix } = result;
    return { ok: true, png, svg, width, height, scale, warnings, mustFix, advice, notes };
  } catch {
    return { ok: false, errors: ["png: could not be drawn"], warnings: result.warnings };
  }
}

function optionsOf<T extends object>(given: T | undefined): Partial<T> {
  if (typeof given !== "object" || given === null || Array.isArray(given)) return {};
  return given;
}

function scaleOf(given: unknown): number {
  if (typeof given !== "number" || !Number.isFinite(given) || given <= 0) return DEFAULT_SCALE;
  return Math.max(LEAST_SCALE, Math.min(MOST_SCALE, given));
}

/** `asked`, or the largest scale under it, to a hundredth, at which the image has no more than its most pixels. */
function fittedScale(asked: number, width: number, height: number): number {
  const area = Math.max(1, width) * Math.max(1, height);
  if (area * asked * asked <= MOST_PIXELS) return asked;
  return Math.max(0.01, Math.floor(Math.sqrt(MOST_PIXELS / area) * 100) / 100);
}

/**
 * Whether `svg` is something the engine wrote: one figure, with nothing that would make the rasteriser load a file
 * (an image or a foreign object). Text from a spec is always escaped, so these never appear inside a label.
 */
function drawnByEngine(svg: unknown): svg is string {
  if (typeof svg !== "string" || !svg.startsWith("<svg ")) return false;
  return !/<(image|foreignObject|script|style)[\s>/]/i.test(svg);
}

function rasterise(svg: string, scale: number): Uint8Array {
  // The engine names a stack of system fonts; here every text is set in the font this package brings, whose widths
  // are within the engine's table, so the picture is the same wherever it is made.
  const text = svg.split(`font-family='${LIGHT.font}'`).join(`font-family="${FONT_FAMILY}"`);
  const resvg = new Resvg(text, {
    font: {
      fontFiles: FONT_FILES,
      // The system's fonts take a while to find: only looked for when a text has a character the font lacks.
      loadSystemFonts: !covered(text),
      defaultFontFamily: FONT_FAMILY,
      sansSerifFamily: FONT_FAMILY,
    },
    fitTo: { mode: "zoom", value: scale },
    logLevel: "off",
  });
  return new Uint8Array(resvg.render().asPng());
}

let fontHas: ((code: number) => boolean) | undefined;

/** Whether the bundled font has every character in the text of `svg` (what stands between its tags). */
function covered(svg: string): boolean {
  fontHas ??= characterMap(readFileSync(FONT_FILES[0]!));
  for (const between of svg.matchAll(/>([^<]+)</g)) {
    for (const character of between[1]!) {
      const code = character.codePointAt(0) ?? 0;
      if (code >= 0x80 && !fontHas(code)) return false;
    }
  }
  return true;
}

/**
 * Which characters a TrueType font has a glyph for, read from its `cmap` table (format 12, or else format 4). A font
 * whose table can't be read is taken to have none, so the system's fonts are looked through for every character
 * outside ASCII: slower, never wrong.
 */
function characterMap(font: Uint8Array): (code: number) => boolean {
  const data = new DataView(font.buffer, font.byteOffset, font.byteLength);
  const none = (): boolean => false;
  const tables = data.getUint16(4);
  let cmap = -1;
  for (let k = 0; k < tables; k++) {
    const record = 12 + 16 * k;
    if (data.getUint32(record) === 0x636d6170) cmap = data.getUint32(record + 8);
  }
  if (cmap < 0) return none;
  let format4 = -1;
  let format12 = -1;
  for (let k = 0; k < data.getUint16(cmap + 2); k++) {
    const record = cmap + 4 + 8 * k;
    const platform = data.getUint16(record);
    const encoding = data.getUint16(record + 2);
    const at = cmap + data.getUint32(record + 4);
    if (platform === 3 && encoding === 10 && data.getUint16(at) === 12) format12 = at;
    if (platform === 3 && encoding === 1 && data.getUint16(at) === 4) format4 = at;
  }
  if (format12 >= 0) return format12Has(data, format12);
  if (format4 >= 0) return format4Has(data, format4);
  return none;
}

function format12Has(data: DataView, at: number): (code: number) => boolean {
  const groups = data.getUint32(at + 12);
  return (code) => {
    for (let k = 0; k < groups; k++) {
      const group = at + 16 + 12 * k;
      if (code >= data.getUint32(group) && code <= data.getUint32(group + 4)) return data.getUint32(group + 8) + code - data.getUint32(group) !== 0;
    }
    return false;
  };
}

function format4Has(data: DataView, at: number): (code: number) => boolean {
  const segments = data.getUint16(at + 6) / 2;
  const ends = at + 14;
  const starts = ends + 2 * segments + 2;
  const deltas = starts + 2 * segments;
  const offsets = deltas + 2 * segments;
  return (code) => {
    if (code > 0xffff) return false;
    for (let k = 0; k < segments; k++) {
      if (code > data.getUint16(ends + 2 * k)) continue;
      const start = data.getUint16(starts + 2 * k);
      if (code < start) return false;
      const offset = data.getUint16(offsets + 2 * k);
      if (offset === 0) return ((code + data.getUint16(deltas + 2 * k)) & 0xffff) !== 0;
      const glyph = data.getUint16(offsets + 2 * k + offset + 2 * (code - start));
      return glyph !== 0;
    }
    return false;
  };
}
