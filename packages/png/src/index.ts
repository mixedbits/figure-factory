import { fileURLToPath } from "node:url";
import { LIGHT, renderFigure, type RenderOptions, type RenderResult } from "figurefactory";
import { shapeOf } from "./allow.ts";
import { has, rangesOfFile } from "./fonts.ts";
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
  /**
   * How long the pixels may take, in milliseconds: 10,000 by default, from 100 to 30,000. A host that draws for a
   * model (the MCP server) sets this itself and does not let the model choose it.
   */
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
const MOST_TIMEOUT = 30_000;
/** How long finding the system's fonts for a figure may take, apart from its `timeout`: the first time, they are listed. */
const FONT_TIME = 20_000;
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
  const scale = fittedScale(asked, width, height);
  if (scale < asked) note(`png: drawn at scale ${scale}, not ${asked}, to keep the image within ${MOST_PIXELS / 1_000_000} million pixels`, advice, notes);
  // The engine names a stack of system fonts; here every text is set in the font this package brings, whose widths
  // are within the engine's table, so the picture is the same wherever it is made.
  const text = svg.split(`font-family='${LIGHT.font}'`).join(`font-family="${FONT_FAMILY}"`);
  const missing = missingFrom(shape.text);
  const job = { svg: text, scale, width, height, fonts: FONT_FILES, missing, family: FONT_FAMILY, fontTime: FONT_TIME, drawTime: timeout };
  const outcome = await drawApart(job, Date.now() + timeout);
  const answered = { ok: true as const, svg, width, height, scale, warnings, mustFix, advice, notes };
  if (outcome === "failed") return { ok: false, errors: [COULD_NOT], warnings };
  if (typeof outcome === "object") {
    if (outcome.none.length > 0) {
      const more = outcome.none.length > 5 ? " and more" : "";
      note(`png: no font on this machine has ${outcome.none.slice(0, 5).map(named).join(", ")}${more}; drawn as boxes`, advice, notes);
    }
    return { ...answered, png: outcome.png };
  }
  // The figure is at fault only when drawing it took too long or too much: then it is a must-fix.
  const blame = BLAME[outcome].replace("{timeout}", String(timeout));
  if (outcome === "late" || outcome === "too large") return { ...answered, png: undefined, mustFix: [...mustFix, blame], notes: [...notes, blame] };
  return { ...answered, png: undefined, notes: [...notes, blame] };
}

/** What each way of not getting a PNG says. */
const BLAME = {
  late: "png: took more than {timeout} ms to draw, so there is no PNG; the SVG is whole: use fewer or simpler parts, or a smaller scale",
  "too large": "png: needed more memory to draw than it may have, so there is no PNG; the SVG is whole: use fewer or simpler parts, or a smaller scale",
  "fonts late": "png: finding this machine's fonts for the figure's text took too long, so there is no PNG this time; the SVG is whole",
  busy: "png: every drawing process was busy for {timeout} ms, so there is no PNG this time; the SVG is whole",
} as const;

function note(message: string, advice: string[], notes: string[]): void {
  advice.push(message);
  notes.push(message);
}

function named(code: number): string {
  return `«${String.fromCodePoint(code)}» (U+${code.toString(16).toUpperCase().padStart(4, "0")})`;
}

/** The characters of `text` the bundled font lacks: the system's fonts are looked through for them. */
function missingFrom(text: string): number[] {
  const missing = new Set<number>();
  for (const character of text) {
    const code = character.codePointAt(0) ?? 0;
    // Joiners and variation selectors belong to the character before them: no font is looked for for them.
    const joining = code === 0x200d || (code >= 0xfe00 && code <= 0xfe0f);
    if (code >= 0x80 && !joining && !has(BUNDLED, code)) missing.add(code);
  }
  return [...missing];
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
