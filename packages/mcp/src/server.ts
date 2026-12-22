import { readFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { join } from "node:path";
import { type CallToolResult, Server, type Tool } from "@modelcontextprotocol/server";
import { templates } from "./templates.ts";
import { createFigures, type FigureKind, FIGURES_BRIEF, HELP_KINDS, RECIPE_SUBJECTS, recipeFor, type renderFigure, type RenderOptions } from "figurefactory";
import type { toPng } from "figurefactory-png";
import { QUOTED_IS_DATA, placesOf, safeMessage } from "./notes.ts";
import { type OutDir, prune, saveFigure } from "./out.ts";
import { Turns } from "./turns.ts";

/**
 * The MCP server's tools: `draw` (a spec in; the picture, the engine's notes and the saved files out) and
 * `figure_help` (one kind's instructions, and a subject's recipe). Everything a tool is given is data: the spec goes to the engine, which
 * never throws on it; nothing in a tool's input chooses a path, a time limit or a process.
 */

export interface FigureServerOptions {
  /** The directory figures are saved in, as `prepareOutDir` returned it. */
  outDir: OutDir;
  /** How long a PNG may take, in ms: 10,000 by default, from 100 to 30,000. Set by whoever starts the server. */
  timeout?: number;
  /** The most figures kept in the output directory (200 by default; 0 for no limit): the oldest are removed. */
  keep?: number;
  /** The most megabytes of figures kept in the output directory (500 by default; 0 for no limit). */
  maxMb?: number;
  /** Whether `draw` gives the saved files' full paths, not only their names. */
  showPaths?: boolean;
  /** Estimates a PNG's cost in ms (`pngCost` by default); a test may give one that misjudges. */
  costOf?: (svg: string, width: number, height: number) => number;
  /** Kinds of figure from add-ons, which the server then draws and teaches beside the engine's own. */
  addOns?: readonly FigureKind[];
  /** Loads the PNG package; a test may give one that fails, as when it is not installed. */
  loadPng?: () => Promise<{ toPng: typeof toPng }>;
}

const VERSION = (JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string }).version;

const DEFAULT_TIMEOUT = 10_000;
const DEFAULT_WIDTH = 860;
const LEAST_WIDTH = 320;
const MOST_WIDTH = 1600;
/** Image pixels per CSS pixel. */
const SCALE = 2;
/** The most draws waiting or in progress at once; more are turned away until some finish. */
const MOST_PENDING = 16;
/** The most pixels the PNG package makes an image of. */
const MOST_PIXELS = 8_000_000;
/**
 * PNGs go in two lanes that together never hold more than the PNG package's drawing processes (its own rule): one
 * process for cheap figures, the rest for costly ones, each lane the cheapest first. A PNG estimated to take longer
 * than `COSTLY_MS` is costly. A cheap one may take `COSTLY_MS` at most: one that runs past it is stopped, and drawn
 * again in the costly lane, so a figure the estimate misjudges holds the cheap lane no longer than that.
 */
const DRAWERS = Math.max(1, Math.min(4, availableParallelism() - 1));
const COSTLY_MS = 300;
const COSTLY_AT_ONCE = Math.max(1, DRAWERS - 1);
/** The start of the PNG package's note for a picture that took longer than its time. */
const LATE = "png: took more than";

/** The tools, for the kinds the server has help for: `added` are those of add-ons. */
export const toolsFor = (added: readonly string[] = []): Tool[] => [
  {
    name: "draw",
    description: `${FIGURES_BRIEF}\nCall \`figure_help\` with the kind for its syntax and a working example. Send the adapted lines as spec. Revise once for must-fix notes. For a short preset, start with "use" and one of ${Object.keys(templates).join(", ")}.${added.length === 0 ? "" : ` Also a type here: ${added.join(", ")}.`}`,
    inputSchema: {
      type: "object",
      properties: {
        spec: { anyOf: [{ type: "string" }, { type: "object" }], description: "Multiline FigureScript. JSON objects and JSON text are also accepted." },
        theme: { type: "string", enum: ["light", "dark"] },
        width: { type: "number", description: "Width it is shown at, px (860)" },
        step: { type: "integer", minimum: 1, description: "Draw at this step" },
        stepsAsPanels: { type: "boolean", description: "Every step as a panel" },
      },
      required: ["spec"],
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  },
  {
    name: "figure_help",
    description: "Use kind 'figurescript' for presets and the grammar or a type for its rows. Copy the example into draw, adapting its labels and data. Add a subject for drawing conventions.",
    inputSchema: {
      type: "object",
      properties: { kind: { type: "string", enum: [...HELP_KINDS, ...added] }, subject: { type: "string", enum: [...RECIPE_SUBJECTS] } },
      required: ["kind"],
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
];

export const TOOLS: Tool[] = toolsFor();

type Bag = Record<string, unknown>;
type PngModule = { toPng: typeof toPng };

function text(value: string): { type: "text"; text: string } {
  return { type: "text", text: value };
}

function within(value: number, least: number, most: number): number {
  return Math.max(least, Math.min(most, Math.round(value)));
}

/** The options a call asks for, and a line for each it gave that is not used. */
function optionsOf(args: Bag): { options: RenderOptions; ignored: string[] } {
  const options: RenderOptions = { theme: "light", maxWidth: DEFAULT_WIDTH };
  const ignored: string[] = [];
  const { theme, width, step, stepsAsPanels } = args;
  if (theme === "light" || theme === "dark") options.theme = theme;
  else if (theme !== undefined) ignored.push("theme: not light or dark, so light");
  if (typeof width === "number" && Number.isFinite(width)) options.maxWidth = within(width, LEAST_WIDTH, MOST_WIDTH);
  else if (width !== undefined) ignored.push(`width: not a number, so ${DEFAULT_WIDTH}`);
  if (typeof step === "number" && Number.isInteger(step) && step >= 1) options.step = step;
  else if (step !== undefined) ignored.push("step: not a whole number from 1, so left out");
  if (stepsAsPanels === true) options.stepsAsPanels = true;
  else if (stepsAsPanels !== undefined && stepsAsPanels !== false) ignored.push("stepsAsPanels: not true or false, so left out");
  return { options, ignored };
}

/** How much work a spec may be, to let smaller ones go first. */
function sizeOf(spec: unknown): number {
  if (typeof spec === "string") return spec.length;
  try {
    return JSON.stringify(spec)?.length ?? 0;
  } catch {
    return Number.MAX_SAFE_INTEGER;
  }
}

function count(svg: string, needle: string): number {
  let found = 0;
  for (let at = svg.indexOf(needle); at >= 0; at = svg.indexOf(needle, at + needle.length)) found++;
  return found;
}

/**
 * About how many milliseconds the PNG of a figure takes: its pixels times its elements, several times more where a
 * soft shadow (a filter) is drawn, which is what costs resvg most; each `use` counted as the elements it draws again,
 * each pattern fill and clip as more. Measured on the examples and the worst cases. Only an estimate: the cheap lane's
 * time limit catches what it misjudges.
 */
export function pngCost(svg: string, width: number, height: number): number {
  const pixels = Math.min(width * height * SCALE * SCALE, MOST_PIXELS);
  const elements = count(svg, "<") + 10 * count(svg, "<use") + 5 * (count(svg, "fill='url(#") + count(svg, 'fill="url(#')) + 3 * count(svg, "clip-path=");
  return (pixels * elements) / (svg.includes("filter=") ? 1_200_000 : 6_000_000);
}

function list(title: string, items: string[]): string[] {
  return items.length === 0 ? [] : [title, ...items.map((item) => `- ${item}`)];
}

type Places = ReturnType<typeof placesOf>;

/**
 * The notes as a model should read them: must-fix first, then advice, then what the engine read differently, under
 * the line that says quoted text is data. Only a must-fix note calls for another draw.
 */
export function notesText(made: { mustFix: string[]; advice: string[]; warnings: string[]; notes: string[] }, places: Places): string {
  const named = new Set([...made.mustFix, ...made.advice]);
  const warnings = made.warnings.filter((warning) => !named.has(warning));
  const others = made.notes.filter((note) => !named.has(note) && !made.warnings.includes(note));
  const safe = (items: string[]) => items.map((item) => safeMessage(item, places));
  const lines = [
    ...list("Must fix:", safe(made.mustFix)),
    ...list("Advice:", safe(made.advice)),
    ...list("Read differently:", safe(warnings)),
    ...list("Notes:", safe(others)),
  ];
  if (lines.length === 0) return "No notes: the figure can be shown as it is.";
  return [QUOTED_IS_DATA, ...lines, "Only a must-fix note calls for another draw; advice and what was read differently do not."].join("\n");
}

/** Creates the server; connect it to a transport (`StdioServerTransport`) to serve. */
export function createFigureServer(given: FigureServerOptions): Server {
  const outDir = given.outDir;
  const added = given.addOns ?? [];
  const figures = createFigures({ kinds: added, library: templates });
  const tools = toolsFor(added.map(({ type }) => type));
  const keep = within(given.keep ?? 200, 0, 1_000_000);
  const maxBytes = within(given.maxMb ?? 500, 0, 1_000_000) * 1024 * 1024;
  const timeout = within(given.timeout ?? DEFAULT_TIMEOUT, 100, 30_000);
  const loadPng = given.loadPng ?? (() => import("figurefactory-png"));
  let png: Promise<PngModule | undefined> | undefined;
  const pngModule = (): Promise<PngModule | undefined> => (png ??= loadPng().catch(() => undefined));
  const renders = new Turns();
  const cheapPngs = new Turns(1);
  const costlyPngs = new Turns(COSTLY_AT_ONCE);

  async function inLane<T>(lane: Turns, size: number, run: () => Promise<T>): Promise<T> {
    const end = await lane.take(size);
    try {
      return await run();
    } finally {
      end();
    }
  }

  /** The PNG of a figure, in its lane; undefined when the call was cancelled before it began. */
  async function drawPng(module: PngModule, result: Extract<ReturnType<typeof renderFigure>, { ok: true }>, signal: AbortSignal | undefined) {
    const cost = (given.costOf ?? pngCost)(result.svg, result.width, result.height);
    const draw = (time: number) => (signal?.aborted ? Promise.resolve(undefined) : module.toPng(result, { scale: SCALE, timeout: time }));
    if (cost <= COSTLY_MS) {
      const tried = await inLane(cheapPngs, cost, () => draw(Math.min(timeout, COSTLY_MS)));
      const late = tried?.ok === true && tried.png === undefined && tried.mustFix.some((note) => note.startsWith(LATE));
      if (!late || timeout <= COSTLY_MS) return tried;
    }
    return inLane(costlyPngs, cost + COSTLY_MS, () => draw(timeout));
  }
  let pending = 0;

  async function draw(args: Bag, signal: AbortSignal | undefined): Promise<CallToolResult> {
    if (!("spec" in args)) return { isError: true, content: [text("draw needs a `spec`: the figure as multiline FigureScript. Call figure_help for an example.")] };
    if (pending >= MOST_PENDING) return { isError: true, content: [text(`Busy: ${MOST_PENDING} figures are being drawn. Try again when they are done.`)] };
    pending++;
    try {
      return await drawPending(args, signal);
    } finally {
      pending--;
    }
  }

  async function drawPending(args: Bag, signal: AbortSignal | undefined): Promise<CallToolResult> {
    const { options, ignored } = optionsOf(args);
    let index: Places | undefined;
    const places: Places = (word, quotation) => (index ??= placesOf(args["spec"]))(word, quotation);
    // The engine's work is bounded but runs on this thread: one figure at a time, the smallest waiting first, and
    // the turn passed on only after waiting input has been read, so a small figure never waits behind a queue.
    const end = await renders.take(sizeOf(args["spec"]));
    let result: ReturnType<typeof renderFigure>;
    try {
      result = figures.renderFigure(args["spec"], options);
    } finally {
      setImmediate(end);
    }
    if (!result.ok) {
      const safe = (items: string[]) => items.map((item) => safeMessage(item, places));
      const lines = ["Refused: the spec could not be drawn, so nothing was drawn or saved.", QUOTED_IS_DATA, ...list("Errors:", safe(result.errors)), ...list("Read differently:", safe([...result.warnings, ...ignored]))];
      const first = typeof args["spec"] === "string" ? /^(?:```figurescript\s+)?([a-z]+)(?=\s|$)/i.exec(args["spec"].trimStart())?.[1]?.toLowerCase() : undefined;
      const kind = first && figures.helpKinds.includes(first) ? first : "figurescript";
      lines.push(`Call figure_help with {"kind":"${kind}"} for a working FigureScript example. Pass the lines as draw.spec.`);
      return { isError: true, content: [text(lines.join("\n"))] };
    }
    if (signal?.aborted) return cancelled();
    let made = { ...result, warnings: [...result.warnings, ...ignored] };
    let image: Uint8Array | undefined;
    let noPng = "";
    const module = await pngModule();
    if (module === undefined) {
      noPng = "No PNG: figurefactory-png could not be loaded beside the server (install it to see the picture).";
    } else {
      const drawn = await drawPng(module, result, signal);
      if (drawn === undefined) return cancelled();
      if (drawn.ok) {
        made = { ...made, mustFix: drawn.mustFix, advice: drawn.advice, notes: drawn.notes };
        image = drawn.png;
        if (image === undefined) noPng = "No PNG this time (the notes say why).";
      } else {
        noPng = "No PNG: it could not be made.";
      }
    }
    if (signal?.aborted) return cancelled();
    let where: string;
    try {
      const saved = await saveFigure(outDir, result.svg, image);
      const shown = given.showPaths === true ? saved.map((name) => join(outDir.path, name)) : saved;
      where = `Saved: ${shown.join(" and ")}`;
      try {
        prune(outDir, keep, maxBytes, saved[0]!.slice(0, -4));
      } catch {
        // A figure that could not be removed is left; the next save tries again.
      }
    } catch {
      where = "Not saved: the output directory could not be written.";
    }
    const head = [`Drawn, ${Math.round(result.width)} × ${Math.round(result.height)} px. ${where}`, ...(noPng ? [noPng] : [])].join("\n");
    const content: CallToolResult["content"] = [];
    if (image !== undefined) content.push({ type: "image", data: Buffer.from(image).toString("base64"), mimeType: "image/png" });
    content.push(text(`${head}\n${notesText(made, places)}`));
    return { content };
  }

  function cancelled(): CallToolResult {
    return { isError: true, content: [text("Cancelled: nothing was saved.")] };
  }

  function help(args: Bag): CallToolResult {
    const kindHelp = figures.helpFor(args["kind"]);
    if (args["subject"] === undefined) return { content: [text(kindHelp)] };
    const recipe = recipeFor(args["subject"]) ?? `No recipe for that subject. Subjects: ${RECIPE_SUBJECTS.join(", ")}.`;
    return { content: [text(`${recipe}\n\n${kindHelp}`)] };
  }

  const server = new Server({ name: "figurefactory", version: VERSION }, { capabilities: { tools: {} } });
  server.setRequestHandler("tools/list", async () => ({ tools }));
  server.setRequestHandler("tools/call", async (request, ctx) => {
    const args: Bag = request.params.arguments ?? {};
    try {
      if (request.params.name === "draw") return await draw(args, ctx.mcpReq.signal);
      if (request.params.name === "figure_help") return help(args);
      return { isError: true, content: [text(`No such tool. The tools: draw, figure_help (kinds: ${figures.helpKinds.join(", ")}).`)] };
    } catch {
      return { isError: true, content: [text("Something went wrong drawing that; nothing was saved.")] };
    }
  });
  return server;
}
