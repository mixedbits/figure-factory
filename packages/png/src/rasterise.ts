import { readFileSync } from "node:fs";
import { isMainThread, parentPort, Worker } from "node:worker_threads";
import { Resvg } from "@resvg/resvg-js";
import { initWasm, Resvg as ResvgWasm } from "@resvg/resvg-wasm";
import { fontsFor } from "./fonts.ts";

/**
 * The process that draws: it takes an SVG that has been checked, the scale and the characters the bundled font
 * lacks, finds the system's fonts for them, and sends back the PNG. It runs apart from the caller so that a picture
 * that takes too long, or grows too large, can be stopped whatever resvg is doing. Its main thread only passes
 * messages and keeps watch: the work is done in a worker thread, so the watch is kept even while resvg draws. It
 * ends itself when its caller goes, when a job runs past its time, and when it holds more memory than it may.
 */

export interface Job {
  id: number;
  svg: string;
  scale: number;
  /** The size the SVG was checked to have: resvg must read the same, or nothing is drawn. */
  width: number;
  height: number;
  /** The bundled font's files. */
  fonts: string[];
  /** The characters the bundled font lacks, to find the system's fonts for: none for most figures. */
  missing: number[];
  family: string;
  /** How long finding the fonts may take, and then how long the drawing, in milliseconds. */
  fontTime: number;
  drawTime: number;
}

export type Answer =
  /** The process has started and loaded resvg: a job's time starts from here, not from its start. */
  | { ready: true }
  | { id: number; fonts: true }
  | { id: number; png: Uint8Array; none: number[] }
  | { id: number; failed: true }
  /** The process is ending itself: its job ran past its time, or it held more memory than it may. */
  | { id: number; ended: "time" | "memory" };

/** The most memory a drawing process may hold, all of it: past this it ends itself. */
export const MOST_MEMORY = 1_500_000_000;
/** How long past its time a job may run before the process ends itself, if its caller has not stopped it. */
const GRACE = 1000;

/** The system's fonts for the characters, and the characters none has. */
function findFonts(job: Job): { files: string[]; none: number[] } {
  if (job.missing.length === 0) return { files: [], none: [] };
  return fontsFor(job.missing);
}

export async function draw(job: Job, files: string[]): Promise<Uint8Array | undefined> {
  // A text with characters from the system's fonts is first set as outlines; then only the bundled font is needed.
  const svg = files.length === 0 ? job.svg : await outlined(job, files);
  const resvg = new Resvg(svg, {
    font: { fontFiles: job.fonts, loadSystemFonts: false, defaultFontFamily: job.family, sansSerifFamily: job.family },
    fitTo: { mode: "zoom", value: job.scale },
    logLevel: "off",
  });
  // resvg gives the size it read rounded to a whole pixel.
  if (Math.abs(resvg.width - job.width) > 1 || Math.abs(resvg.height - job.height) > 1) return undefined;
  return new Uint8Array(resvg.render().asPng());
}

let ready: Promise<void> | undefined;
/** Font files read so far, kept for the next figure: a system's CJK font is tens of megabytes. */
const read = new Map<string, Uint8Array>();
const MOST_KEPT = 8;

/**
 * The SVG with every text set as outlines, by resvg's WebAssembly build, which takes fonts as bytes. The native
 * build reads a font file again for every text it sets, which for a large font (a CJK one) takes seconds a figure;
 * the outlines are the same either way.
 */
async function outlined(job: Job, files: string[]): Promise<string> {
  ready ??= initWasm(readFileSync(new URL(import.meta.resolve("@resvg/resvg-wasm/index_bg.wasm"))));
  await ready;
  const fontBuffers = [...job.fonts, ...files].map((path) => {
    let bytes = read.get(path);
    if (bytes === undefined) {
      if (read.size >= MOST_KEPT) read.clear();
      bytes = new Uint8Array(readFileSync(path));
      read.set(path, bytes);
    }
    return bytes;
  });
  const resvg = new ResvgWasm(job.svg, { font: { fontBuffers, defaultFontFamily: job.family, sansSerifFamily: job.family } });
  try {
    return resvg.toString();
  } finally {
    resvg.free();
  }
}

/** The worker thread: says it is ready once resvg is loaded; then finds the fonts, says so, draws, and answers. */
function work(): void {
  parentPort!.postMessage({ ready: true } satisfies Answer);
  parentPort!.on("message", (job: Job) => {
    void (async (): Promise<Answer> => {
      try {
        const fonts = findFonts(job);
        parentPort!.postMessage({ id: job.id, fonts: true } satisfies Answer);
        const png = await draw(job, fonts.files);
        return png === undefined ? { id: job.id, failed: true } : { id: job.id, png, none: fonts.none };
      } catch {
        return { id: job.id, failed: true };
      }
    })().then((answer) => parentPort!.postMessage(answer));
  });
}

/**
 * Ends this process at once. `process.exit` would wait for the worker thread, and a worker thread inside resvg can't be
 * stopped until resvg returns; a process killed is gone whatever its threads are doing.
 */
function end(): never {
  process.kill(process.pid, "SIGKILL");
  throw new Error("killed");
}

/** The process's main thread: passes jobs to the worker and answers back, and keeps watch over time and memory. */
function watch(): void {
  const worker = new Worker(new URL(import.meta.url));
  let job: Job | undefined;
  let deadline: NodeJS.Timeout | undefined;
  /** Says why it ends, if its caller is still there to hear, and ends. */
  const endFor = (ended: "time" | "memory"): void => {
    if (job !== undefined && process.connected) process.send?.({ id: job.id, ended } satisfies Answer, () => end());
    else end();
    // Ended in any case soon after, even if the message never goes.
    setTimeout(end, 200);
  };
  const endBy = (ms: number): void => {
    clearTimeout(deadline);
    deadline = setTimeout(() => endFor("time"), ms + GRACE);
  };
  // The caller is gone (it ended, or was killed): so is this.
  process.on("disconnect", end);
  worker.on("error", end);
  worker.on("exit", end);
  setInterval(() => {
    if (process.memoryUsage.rss() > MOST_MEMORY) endFor("memory");
  }, 25).unref();
  let ready = false;
  const begin = (next: Job): void => {
    endBy(next.missing.length > 0 ? next.fontTime : next.drawTime);
    worker.postMessage(next);
  };
  worker.on("message", (answer: Answer) => {
    if ("ready" in answer) {
      ready = true;
      // A job that came while resvg was loading starts now: the loading is not counted against it.
      if (job !== undefined) begin(job);
    } else if ("fonts" in answer && job !== undefined) endBy(job.drawTime);
    else clearTimeout(deadline);
    process.send?.(answer);
  });
  process.on("message", (next: Job) => {
    job = next;
    if (ready) begin(next);
  });
}

if (!isMainThread && parentPort !== null) work();
else if (process.send !== undefined) watch();
