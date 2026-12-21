/**
 * PNG output, checked against a browser and timed (`pnpm png-check` from the repository's root). Not shipped.
 *
 * - Pictures: figures of every kind, light and dark, made as PNGs here and shot in Chromium from the same SVG, once
 *   with the browser's own fonts and once with the bundled font. Compared pixel by pixel; the PNG, the shot and their
 *   difference are written side by side to `out/png/`. Fails when a PNG differs from the shot in the same font by
 *   more than the tolerance.
 * - Time: the median time of every example as a PNG at scale 2, the engine's part and the rasteriser's apart.
 * - The worst: each of the costliest specs the limits allow (`scripts/worst.ts`) as a PNG, its time and the most
 *   memory its process held.
 * - The shape: every figure the engine draws from the examples and the live specs, in every option, measured as the
 *   check of a forged SVG measures it; fails when one is refused, and shows how far each bound is above them.
 *
 *   node packages/png/scripts/check.ts [shape|pictures|time|worst]
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { chromium, type Page } from "playwright-core";
import { LIGHT, renderFigure, type RenderOptions } from "figurefactory";
import { cases } from "../../../scripts/worst.ts";
import { BOUNDS, shapeOf } from "../src/allow.ts";
import { renderPng } from "../src/index.ts";
import { draw } from "../src/rasterise.ts";

const ROOT = new URL("../../../", import.meta.url).pathname;
const OUT = `${ROOT}out/png/`;
const FONTS = new URL("../fonts/", import.meta.url).pathname;
const SCALE = 2;

/** A pixel differs when one of its channels is this far apart (of 255), over white. */
const CHANNEL = 48;
/** The most of a picture's pixels that may differ from the shot in the same font. */
const SAME_FONT_TOLERANCE = 0.02;

const PICTURES = [
  ["flowchart", "light"],
  ["flowchart", "dark"],
  ["web-app", "light"],
  ["login-sequence", "dark"],
  ["tcp-states", "light"],
  ["chart-bar", "light"],
  ["chart-donut", "dark"],
  ["chart-plot", "light"],
  ["figure-02-heart", "light"],
  ["figure-06-water-cycle", "dark"],
  ["solid-02-cone-in-cylinder", "light"],
  ["solid-05-earth", "dark"],
  ["solid-06-atom", "light"],
  ["molecule-01-caffeine", "light"],
  ["molecule-06-esterification", "dark"],
  ["molecule-08-water-hydrogen-bond-3d", "light"],
  ["molecule-09-glucose-3d", "dark"],
  ["loops/1-pendulum", "dark"],
  ["loops/3-four-stroke-cycle", "light"],
  ["loops/5-four-bar-linkage", "dark"],
  ["loops/6-bouncing-ball", "light"],
  ["loops/8-damped-spring", "dark"],
  ["loops/11-rolling-down-a-ramp", "light"],
] as const;

function example(name: string): string {
  return readFileSync(`${ROOT}examples/${name}.json`, "utf8");
}

/** The SVG as Chromium shows it, at `SCALE`; with `bundled`, its text in the bundled font, as the PNG sets it. */
async function shoot(page: Page, svg: string, width: number, bundled: boolean): Promise<Buffer> {
  const faces = [
    ["Regular", 400, "normal"],
    ["Bold", 700, "normal"],
    ["Italic", 400, "italic"],
  ]
    .map(([face, weight, style]) => {
      const data = readFileSync(`${FONTS}LiberationSans-${face}.ttf`).toString("base64");
      return `@font-face{font-family:"Liberation Sans";font-weight:${weight};font-style:${style};src:url(data:font/ttf;base64,${data})}`;
    })
    .join("");
  const shown = bundled ? svg.split(`font-family='${LIGHT.font}'`).join(`font-family="Liberation Sans"`) : svg;
  await page.setViewportSize({ width: Math.ceil(width) + 40, height: 200 });
  await page.setContent(`<style>${bundled ? faces : ""}body{margin:0}</style>${shown}`);
  await page.evaluate(() => document.fonts.ready);
  return page.locator("svg").first().screenshot({ omitBackground: true });
}

interface Difference {
  share: number;
  mean: number;
  sides: string;
  picture: string;
}

/** How far two pictures are apart over white, and the two beside their difference as a PNG (base64). */
async function compare(page: Page, made: Uint8Array, shot: Buffer): Promise<Difference> {
  return page.evaluate(
    async ({ a, b, channel }) => {
      const load = async (data: string): Promise<HTMLImageElement> => {
        const image = new Image();
        image.src = `data:image/png;base64,${data}`;
        await image.decode();
        return image;
      };
      const [left, right] = [await load(a), await load(b)];
      const width = Math.min(left.width, right.width);
      const height = Math.min(left.height, right.height);
      const pixels = (image: HTMLImageElement): Uint8ClampedArray => {
        const canvas = new OffscreenCanvas(width, height);
        const context = canvas.getContext("2d")!;
        context.fillStyle = "#fff";
        context.fillRect(0, 0, width, height);
        context.drawImage(image, 0, 0);
        return context.getImageData(0, 0, width, height).data;
      };
      const [p, q] = [pixels(left), pixels(right)];
      const sheet = new OffscreenCanvas(width * 3, height);
      const context = sheet.getContext("2d")!;
      context.fillStyle = "#fff";
      context.fillRect(0, 0, width * 3, height);
      context.drawImage(left, 0, 0);
      context.drawImage(right, width, 0);
      const marks = context.createImageData(width, height);
      let differing = 0;
      let total = 0;
      for (let k = 0; k < p.length; k += 4) {
        const most = Math.max(Math.abs(p[k]! - q[k]!), Math.abs(p[k + 1]! - q[k + 1]!), Math.abs(p[k + 2]! - q[k + 2]!));
        total += most;
        const off = most > channel;
        if (off) differing++;
        marks.data[k] = off ? 220 : 255 - most;
        marks.data[k + 1] = off ? 30 : 255 - most;
        marks.data[k + 2] = off ? 30 : 255 - most;
        marks.data[k + 3] = 255;
      }
      context.putImageData(marks, width * 2, 0);
      const blob = await sheet.convertToBlob({ type: "image/png" });
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let binary = "";
      for (const byte of bytes) binary += String.fromCharCode(byte);
      const count = width * height;
      return { share: differing / count, mean: total / count, sides: `${left.width}x${left.height} vs ${right.width}x${right.height}`, picture: btoa(binary) };
    },
    { a: Buffer.from(made).toString("base64"), b: shot.toString("base64"), channel: CHANNEL },
  );
}

async function pictures(): Promise<boolean> {
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage({ deviceScaleFactor: SCALE });
  let passed = true;
  console.log("figure".padEnd(34), "sizes".padEnd(24), "same font: differ  mean", "  browser's font: differ  mean");
  for (const [name, theme] of PICTURES) {
    const result = await renderPng(example(name), { theme, scale: SCALE });
    if (!result.ok || result.png === undefined) throw new Error(`${name}: ${result.ok ? "too slow" : result.errors.join(" ")}`);
    const file = `${OUT}${name.replace("/", "-")}-${theme}`;
    writeFileSync(`${file}.png`, result.png);
    const bundled = await compare(page, result.png, await shoot(page, result.svg, result.width, true));
    const browsers = await compare(page, result.png, await shoot(page, result.svg, result.width, false));
    writeFileSync(`${file}-same-font.png`, Buffer.from(bundled.picture, "base64"));
    writeFileSync(`${file}-browser-font.png`, Buffer.from(browsers.picture, "base64"));
    const percent = (share: number): string => `${(share * 100).toFixed(2)}%`.padStart(7);
    const fails = bundled.share > SAME_FONT_TOLERANCE;
    if (fails) passed = false;
    console.log(`${name} ${theme}`.padEnd(34), bundled.sides.padEnd(24), percent(bundled.share).padStart(18), bundled.mean.toFixed(2).padStart(5), percent(browsers.share).padStart(23), browsers.mean.toFixed(2).padStart(5), fails ? "  over the tolerance" : "");
  }
  await browser.close();
  console.log(`A pixel differs when a channel is more than ${CHANNEL} apart over white; the tolerance in the same font is ${SAME_FONT_TOLERANCE * 100}%. Pictures in out/png/: the PNG, the browser's shot, the difference.`);
  return passed;
}

function median(values: number[]): number {
  return [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;
}

async function time(): Promise<void> {
  const names = readdirSync(`${ROOT}examples`).filter((name) => name.endsWith(".json")).sort();
  console.log("example".padEnd(30), "pixels".padStart(11), "engine ms".padStart(10), "PNG ms".padStart(8), "KB".padStart(6));
  const all: number[] = [];
  for (const name of names) {
    const text = readFileSync(`${ROOT}examples/${name}`, "utf8");
    await renderPng(text);
    const engine: number[] = [];
    const whole: number[] = [];
    let size = "";
    let bytes = 0;
    for (let k = 0; k < 5; k++) {
      let started = performance.now();
      renderFigure(text);
      engine.push(performance.now() - started);
      started = performance.now();
      const result = await renderPng(text);
      whole.push(performance.now() - started);
      if (result.ok) {
        size = `${Math.round(result.width * result.scale)}x${Math.round(result.height * result.scale)}`;
        bytes = result.png?.length ?? 0;
      }
    }
    all.push(median(whole));
    console.log(name.replace(".json", "").padEnd(30), size.padStart(11), median(engine).toFixed(1).padStart(10), median(whole).toFixed(0).padStart(8), (bytes / 1000).toFixed(0).padStart(6));
  }
  console.log(`median of the medians: ${median(all).toFixed(0)} ms; the slowest: ${Math.max(...all).toFixed(0)} ms`);
}

/**
 * One worst case, in a process of its own so that the memory it held is its own: the engine, the check and the
 * drawing done here rather than in a drawer, with its time and its peak memory.
 */
async function worstOne(index: number): Promise<void> {
  const [, spec, options] = cases[index]!;
  const started = performance.now();
  const result = renderFigure(spec, options);
  let size = result.ok ? "" : `refused: ${result.errors.join(" ")}`;
  if (result.ok) {
    const shape = shapeOf(result.svg);
    const scale = Math.min(SCALE, Math.floor(Math.sqrt(8_000_000 / (result.width * result.height)) * 100) / 100);
    const fonts = ["Regular", "Bold", "Italic"].map((face) => `${FONTS}LiberationSans-${face}.ttf`);
    const svg = result.svg.split(`font-family='${LIGHT.font}'`).join('font-family="Liberation Sans"');
    const png = shape === undefined ? undefined : await draw({ id: 0, svg, scale, width: result.width, height: result.height, fonts, missing: [], family: "Liberation Sans", fontTime: 0, drawTime: 0 }, []);
    size = shape === undefined ? "refused by the check" : `${Math.round(result.width * scale)}x${Math.round(result.height * scale)} at ${scale}${png === undefined ? ", not drawn" : ""}`;
  }
  const ms = performance.now() - started;
  console.log(JSON.stringify({ ms, mb: process.resourceUsage().maxRSS / 1024, size }));
}

/** What the engine's own figures come to, measured as the check measures them: what its bounds must stay above. */
function shape(): void {
  const most: Record<string, number> = {};
  const least: Record<string, number> = {};
  let drawnFigures = 0;
  const all: [string, unknown, RenderOptions][] = [...cases];
  for (const directory of ["examples", "examples/motion", "examples/loops", "examples/live", "examples/live3d"]) {
    for (const name of readdirSync(`${ROOT}${directory}`).filter((file) => /\.(json|txt)$/.test(file))) {
      const text = readFileSync(`${ROOT}${directory}/${name}`, "utf8");
      for (const options of [{}, { theme: "dark" }, { print: true }, { stepsAsPanels: true }, { step: 1 }, { maxWidth: 400 }, { maxWidth: 4000 }] as RenderOptions[]) all.push([`${directory}/${name}`, text, options]);
    }
  }
  for (const [name, spec, options] of all) {
    const result = renderFigure(spec, options);
    if (!result.ok) continue;
    const measured = shapeOf(result.svg);
    if (measured === undefined) throw new Error(`refused: ${name} ${JSON.stringify(options)}`);
    drawnFigures++;
    for (const key of ["drawn", "depth", "layers", "filtered", "masked", "faded", "enlarged", "blur", "stroke", "font", "dashes", "largestTile", "largest"] as const) most[key] = Math.max(most[key] ?? 0, measured[key]);
    least.tile = Math.min(least.tile ?? Infinity, measured.tile);
    most.elements = Math.max(most.elements ?? 0, (result.svg.match(/<[a-zA-Z]/g) ?? []).length);
    most.chars = Math.max(most.chars ?? 0, result.svg.length);
  }
  console.log(`${drawnFigures} figures, every one within the bounds. The most of each:`, most, "the least:", least, "the bounds:", BOUNDS);
}

function worst(): void {
  console.log("case".padEnd(44), "ms".padStart(7), "peak MB".padStart(8), " image");
  for (let index = 0; index < cases.length; index++) {
    const output = execFileSync(process.execPath, [new URL(import.meta.url).pathname, "worst-one", String(index)], { encoding: "utf8" });
    const { ms, mb, size } = JSON.parse(output.trim().split("\n").at(-1)!) as { ms: number; mb: number; size: string };
    console.log(cases[index]![0].padEnd(44), ms.toFixed(0).padStart(7), mb.toFixed(0).padStart(8), ` ${size}`);
  }
}

const [what, index] = process.argv.slice(2);
if (what === "worst-one") await worstOne(Number(index));
else {
  let passed = true;
  if (what === undefined || what === "shape") shape();
  if (what === undefined || what === "pictures") passed = await pictures();
  if (what === undefined || what === "time") await time();
  if (what === undefined || what === "worst") worst();
  if (!passed) process.exitCode = 1;
}
