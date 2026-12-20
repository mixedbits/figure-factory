import { fileURLToPath } from "node:url";
import { LIGHT, renderFigure, type RenderOptions, type RenderResult } from "figurefactory";
import { shapeOf } from "./allow.ts";
import { fontsFor, has, rangesOfFile } from "./fonts.ts";
import { drawApart } from "./pool.ts";

/**
 * FigureFactory's figures as PNG images, for a host that can only show a picture. The engine draws the SVG; resvg
 * turns it into pixels, locally, with the font that comes with this package, so a PNG looks the same on every
 * machine and no label runs past the room the engine measured for it. The pixels are made in a process apart, so the
 * caller's event loop is never held and a picture that takes too long is stopped.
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
  /** How long the pixels may take, in milliseconds: 10,000 by default, from 100 to 120,000. */
  timeout?: number;
}

export type PngResult =
  | {
      ok: true;
      /** The picture, as the bytes of a PNG file; missing when it took longer than `timeout`, which `mustFix` says. */
      png: Uint8Array | undefined;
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
const DEFAULT_TIMEOUT = 10_000;
const LEAST_TIMEOUT = 100;
const MOST_TIMEOUT = 120_000;
/**
 * The most pixels one image may have: 8 million, 32 MB as RGBA while it is drawn. Beside memory it bounds time: a
 * diagram's soft shadow is the costliest thing resvg draws, and the densest diagram the limits allow takes seconds.
 */
const MOST_PIXELS = 8_000_000;

const FONT_FAMILY = "Liberation Sans";
const FONT_FILES = ["LiberationSans-Regular.ttf", "LiberationSans-Bold.ttf", "LiberationSans-Italic.ttf"].map((name) =>
  fileURLToPath(new URL(`../fonts/${name}`, import.meta.url)),
);
/** The characters the bundled font has; its faces have the same. */
const BUNDLED = rangesOfFile(FONT_FILES[0]!);

const COULD_NOT = "png: could not be drawn";
const NOT_THE_ENGINES = "png: only a figure the engine drew can be made a PNG";

/**
 * Draws a figure from a spec, as `renderFigure` does, and makes it a PNG. Never throws and never rejects: a spec that
 * is refused, or an image that could not be made, comes back with the errors.
 */
export async function renderPng(input: unknown, given: PngOptions = {}): Promise<PngResult> {
  try {
    const options = optionsOf(given);
    const figureOptions: RenderOptions = {
      theme: options.theme,
      maxWidth: options.maxWidth,
      step: options.step,
      stepsAsPanels: options.stepsAsPanels,
      print: options.print,
    };
    return await toPng(renderFigure(input, figureOptions), { scale: options.scale, timeout: options.timeout });
  } catch {
    return { ok: false, errors: [COULD_NOT], warnings: [] };
  }
}

/**
 * A result of `renderFigure` as a PNG. Never throws and never rejects. Only what the engine could have drawn is
 * taken: an SVG with anything the engine never writes, or with more of anything than it writes, or whose size is not
 * the size the result gives, is refused.
 */
export async function toPng(result: RenderResult, given: { scale?: number; timeout?: number } = {}): Promise<PngResult> {
  try {
    return await makePng(result, given);
  } catch {
    return { ok: false, errors: [COULD_NOT], warnings: [] };
  }
}

async function makePng(result: RenderResult, given: { scale?: number; timeout?: number }): Promise<PngResult> {
  if (typeof result !== "object" || result === null) return { ok: false, errors: [NOT_THE_ENGINES], warnings: [] };
  const warnings = strings(result.warnings);
  if (result.ok !== true) return { ok: false, errors: strings((result as { errors?: unknown }).errors), warnings };
  const { svg, width, height } = result;
  const shape = typeof svg === "string" ? shapeOf(svg) : undefined;
  if (shape === undefined || !sameSize(shape.width, width) || !sameSize(shape.height, height)) return { ok: false, errors: [NOT_THE_ENGINES], warnings };
  const mustFix = strings(result.mustFix);
  const advice = strings(result.advice);
  const notes = strings(result.notes);
  const options = optionsOf(given);
  const asked = within(options.scale, DEFAULT_SCALE, LEAST_SCALE, MOST_SCALE);
  const timeout = within(options.timeout, DEFAULT_TIMEOUT, LEAST_TIMEOUT, MOST_TIMEOUT);
  const deadline = Date.now() + timeout;
  const scale = fittedScale(asked, width, height);
  if (scale < asked) note(`png: drawn at scale ${scale}, not ${asked}, to keep the image within ${MOST_PIXELS / 1_000_000} million pixels`, advice, notes);
  const fonts = fontsOf(shape.text);
  if (fonts.none.length > 0) {
    const more = fonts.none.length > 5 ? " and more" : "";
    note(`png: no font on this machine has ${fonts.none.slice(0, 5).map(named).join(", ")}${more}; drawn as boxes`, advice, notes);
  }
  // The engine names a stack of system fonts; here every text is set in the font this package brings, whose widths
  // are within the engine's table, so the picture is the same wherever it is made.
  const text = svg.split(`font-family='${LIGHT.font}'`).join(`font-family="${FONT_FAMILY}"`);
  const job = { svg: text, scale, width, height, fonts: FONT_FILES, more: fonts.files, family: FONT_FAMILY };
  const outcome = await drawApart(job, deadline);
  if (outcome === "failed") return { ok: false, errors: [COULD_NOT], warnings };
  if (outcome === "late") {
    const message = `png: took more than ${timeout} ms to draw, so there is no PNG; the SVG is whole: use fewer or simpler parts, or a smaller scale`;
    return { ok: true, png: undefined, svg, width, height, scale, warnings, mustFix: [...mustFix, message], advice, notes: [...notes, message] };
  }
  return { ok: true, png: outcome.png, svg, width, height, scale, warnings, mustFix, advice, notes };
}

function note(message: string, advice: string[], notes: string[]): void {
  advice.push(message);
  notes.push(message);
}

function named(code: number): string {
  return `«${String.fromCodePoint(code)}» (U+${code.toString(16).toUpperCase().padStart(4, "0")})`;
}

/** The system's font files for the characters of `text` the bundled font lacks, and the characters none has. */
function fontsOf(text: string): { files: string[]; none: number[] } {
  const missing = new Set<number>();
  for (const character of text) {
    const code = character.codePointAt(0) ?? 0;
    // Joiners and variation selectors belong to the character before them: no font is looked for for them.
    const joining = code === 0x200d || (code >= 0xfe00 && code <= 0xfe0f);
    if (code >= 0x80 && !joining && !has(BUNDLED, code)) missing.add(code);
  }
  if (missing.size === 0) return { files: [], none: [] };
  return fontsFor(missing);
}

/** The engine writes a size to a hundredth. */
function sameSize(written: number, given: unknown): given is number {
  return typeof given === "number" && Number.isFinite(given) && given > 0 && Math.abs(written - given) < 0.01;
}

/** The most notes of one kind a result is read for: the engine gives a few dozen at most. */
const MOST_NOTES = 1000;

/** The strings of a list a result holds, its first few hundred at most; nothing for anything else. */
function strings(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const found: string[] = [];
  const length = Math.min(Number(value.length) || 0, MOST_NOTES);
  for (let k = 0; k < length; k++) {
    const item: unknown = value[k];
    if (typeof item === "string") found.push(item);
  }
  return found;
}

function optionsOf<T extends object>(given: T | undefined): Partial<T> {
  if (typeof given !== "object" || given === null || Array.isArray(given)) return {};
  return given;
}

function within(given: unknown, fallback: number, least: number, most: number): number {
  if (typeof given !== "number" || !Number.isFinite(given) || given <= 0) return fallback;
  return Math.max(least, Math.min(most, given));
}

/** `asked`, or the largest scale under it, to a hundredth, at which the image has no more than its most pixels. */
function fittedScale(asked: number, width: number, height: number): number {
  const area = Math.max(1, width) * Math.max(1, height);
  if (area * asked * asked <= MOST_PIXELS) return asked;
  return Math.max(0.01, Math.floor(Math.sqrt(MOST_PIXELS / area) * 100) / 100);
}
