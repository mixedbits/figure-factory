import { compileLibrary } from "./library.ts";
import { renderChart } from "./charts.ts";
import { renderDiagram } from "./diagram.ts";
import { renderIllustration } from "./figure/render.ts";
import type { Figure } from "./figure/types.ts";
import { beginMarks, endMarks, marking, Marks } from "./motion/marks.ts";
import { type PanelPicture, renderStepPanels } from "./motion/panels.ts";
import { bodyKey, type Plan, planMotion } from "./motion/plan.ts";
import { applyStates, buildTimeline, stateAt, type Timeline } from "./motion/timeline.ts";
import { planCycle } from "./motion/cycle.ts";
import { buildLoop, loopStateAt, stillTime } from "./motion/loop.ts";
import { Report } from "./report.ts";
import { cameraFor, renderBalls } from "./molecule/balls.ts";
import type { FigureKind } from "./kind.ts";
import { drawAdded, KindFailure, Kinds, namesSomething, NO_KINDS, tooLarge } from "./kinds.ts";
import { helpWith, HELP_KINDS } from "./help-for.ts";
import { checkWith, normaliseWith, type Normalised } from "./normalise.ts";
import { renderMolecule } from "./molecule/render.ts";
import { renderSequence } from "./sequence.ts";
import type { Kept } from "./solid/labels.ts";
import { renderSolid, type Turn } from "./solid/render.ts";
import { setPrinting } from "./print.ts";
import { beginWork, endWork, Work } from "./solid/work.ts";
import { Stage } from "./solid/stage.ts";
import type { Scene3 } from "./solid/types.ts";
import type { MoleculeSpec } from "./molecule/types.ts";
import { type AddedSpec, type FigureSpec, type Parsed, parseWith, readSpec } from "./spec.ts";
import { type Box, esc, hashId, isPlainId } from "./svg.ts";
import { wellFormed } from "./text.ts";
import { READABLE, SPACE, type Theme, themeOf, TYPE } from "./theme.ts";

/**
 * Figures from FigureScript or JSON: diagrams (architecture, state, flow, sequence), charts, and illustrations, all drawn
 * from one theme as one SVG string. `HELP.md` is the spec as a model is told to write it; `help.ts` has the same
 * text as a string for a prompt.
 */
export { FIGURES_BRIEF, FIGURES_HELP } from "./help.ts";
export { EDIT_HELP, editLines, numberLines } from "./edit.ts";
export type { Edited } from "./edit.ts";
export { HELP_KINDS, helpFor, helpForKinds, LAID_OUT_KINDS } from "./help-for.ts";
export { RECIPE_SUBJECTS, recipeFor } from "./recipe-for.ts";
export { FORMAT_VERSION, VERSIONS_READ } from "./format.ts";
export { LIMITS } from "./limits.ts";
export { checkSpec, formatSpec, normalise } from "./normalise.ts";
export { Entry } from "./reading.ts";
export type { Formatted, Normalised } from "./normalise.ts";
export { FIGURE_SCHEMA } from "./schema.ts";
export { WRITTEN_SVG } from "./written.ts";
export { parseSpec } from "./spec.ts";
export type { FigureSpec } from "./spec.ts";
export type { FigureKind } from "./kind.ts";
export { DARK, LIGHT } from "./theme.ts";
export type { Theme } from "./theme.ts";
export type { Timeline } from "./motion/timeline.ts";

export interface RenderOptions {
  theme?: "light" | "dark";
  /**
   * The width the figure will be shown at, 860 by default. A diagram too wide for it is laid out the other way if
   * that is narrower, a chart is drawn narrower, and an illustration is laid out to it exactly (under 560 its labels
   * go in a numbered key below).
   */
  maxWidth?: number;
  /** A prefix for the ids inside the SVG; by default one made from the spec, so figures on one page do not clash. */
  id?: string;
  /**
   * For a figure with steps: the step to draw it at, counted from 1 (0 is before the first). Without it the figure
   * is drawn as it stands after its last step, and carries its timeline for `mount` to play.
   */
  step?: number;
  /** For a figure with steps: draws every step as a lettered panel with its caption, for print or a still image. */
  stepsAsPanels?: boolean;
  /**
   * For paper: a figure that needs no filter to read well. Converters to PDF commonly drop filters, and with them
   * every soft shadow; with `print` the engine draws none and gives what stood on a shadow an outline instead.
   */
  print?: boolean;
}

export type RenderResult =
  | {
      ok: true;
      svg: string;
      width: number;
      height: number;
      /** What in the spec was ignored, left out, replaced or repaired. */
      warnings: string[];
      /**
       * What makes the picture wrong to show as it is: something the spec asked for was left out, is cut or is
       * hidden, or the text is too small to read at `maxWidth`.
       */
      mustFix: string[];
      /** What could be better in a picture that can be shown as it is. */
      advice: string[];
      /** Every warning and note once: all a revised spec could fix. */
      notes: string[];
      /** For a figure with steps: what happens in each, as data for `mount` to play. The SVG carries the same. */
      timeline?: Timeline;
      /** For a kind from an add-on that says so: where its things are in the drawing, in its pixels, by the add-on's names. */
      places?: Readonly<Record<string, Box>>;
      /** For a 3D figure that can be turned: where it is first seen from, in degrees round and degrees up. */
      view?: { azimuth: number; elevation: number };
      /**
       * For a 3D figure: its SVG once `played` steps have played (a fraction is part-way through the next), seen
       * from `azimuth` and `elevation`. `mount` calls it to turn the figure and to play steps that move solids;
       * with `holding`, labels keep the sides they had in the frame before, as they should while it is dragged.
       */
      frame?: (played: number, azimuth: number, elevation: number, holding?: boolean) => string;
    }
  | { ok: false; errors: string[]; warnings: string[] };

/** Bind compact use calls to an isolated set of reusable figures. */
export function createFigureLibrary(definitions: Record<string, unknown>) {
  const library = compileLibrary(definitions);
  return {
    formatSpec: library.format,
    renderFigure(input: unknown, options?: RenderOptions): RenderResult {
      const result = library.resolve(input);
      return result.ok ? renderFigure(result.value, options) : result;
    },
  };
}

/**
 * An engine that also knows the kinds of `kinds` (add-ons, see `figurefactory/kind`) and the named figures of
 * `library`. Bound to what it is given: nothing is registered for `renderFigure` on its own, or for another engine.
 * Throws when an add-on can't be used: it takes a name another kind has, or its rows and schema don't agree.
 */
export function createFigures(options: { kinds?: readonly FigureKind[]; library?: Record<string, unknown> } = {}) {
  const kinds = new Kinds(options.kinds);
  const library = compileLibrary(options.library ?? {}, kinds);
  return {
    /** The schema of a spec this engine reads. Treat it as read-only. */
    schema: kinds.schema,
    helpKinds: [...HELP_KINDS, ...kinds.types] as readonly string[],
    helpFor: (kind: unknown): string => helpWith(kind, kinds),
    formatSpec: library.format,
    checkSpec: (value: unknown): string[] => checkWith(value, kinds),
    normalise(input: unknown): Normalised {
      const result = library.resolve(input);
      return result.ok ? normaliseWith(result.value, kinds) : result;
    },
    parseSpec(input: unknown): Parsed {
      const result = library.resolve(input);
      return result.ok ? parseWith(result.value, kinds) : { spec: undefined, errors: result.errors, warnings: result.warnings };
    },
    renderFigure(input: unknown, given?: RenderOptions): RenderResult {
      const result = library.resolve(input);
      return result.ok ? render(result.value, given, kinds) : result;
    },
  };
}

export type Figures = ReturnType<typeof createFigures>;

interface Drawn {
  svg: string;
  width: number;
  height: number;
  places?: Readonly<Record<string, Box>>;
}

const DEFAULT_WIDTH = 860;

function drawSpec(spec: FigureSpec, theme: Theme, id: string, maxWidth: number, report: Report, turn?: Turn, played?: number): Drawn {
  if (spec.type === "figure") return renderIllustration(spec, theme, id, maxWidth, report);
  if (spec.type === "solid") return renderSolid(spec, theme, id, maxWidth, report, turn);
  if (spec.type === "molecule" && spec.view === "3d") return renderBalls(spec, theme, id, maxWidth, report);
  if (spec.type === "molecule") return renderMolecule(spec, theme, id, maxWidth, report);
  if (spec.type === "added") return drawKind(spec, theme, id, maxWidth, report, played);
  if ("nodes" in spec) return renderDiagram(spec, theme, id, maxWidth, report);
  if ("participants" in spec) return renderSequence(spec, theme, id, maxWidth, report);
  return renderChart(spec, theme, id, maxWidth, report);
}

/** A figure of an add-on's kind, under the titles the spec has now: a panel is drawn without them. */
function drawKind(spec: AddedSpec, theme: Theme, id: string, maxWidth: number, report: Report, played: number | undefined): Drawn {
  const { title, subtitle, caption } = spec;
  const drawn = drawAdded(spec.kind, { ...spec.data, title, subtitle, caption }, { theme, id, maxWidth, report, played: played ?? 0 }, MOST_OUTPUT);
  const marks = marking();
  if (marks !== undefined) {
    // With a copy of the engine of its own, an add-on marks what it draws for nobody, and its steps would do nothing.
    if (marks.order.length === 0 && namesSomething(marks.plan)) throw new KindFailure(`${spec.kind.type}: the add-on has steps and marks nothing they could name: it doesn't use mark, or there are two copies of figurefactory here`);
    marks.unit = drawn.unit ?? 1;
  }
  return drawn;
}

const TOO_WIDE_ADVICE = {
  graph: "use fewer nodes or shorter labels",
  sequence: "use fewer participants or shorter labels",
  other: "simplify it",
} as const;

function tooWideAdvice(spec: FigureSpec): string {
  if ("nodes" in spec) return TOO_WIDE_ADVICE.graph;
  if ("participants" in spec) return TOO_WIDE_ADVICE.sequence;
  return TOO_WIDE_ADVICE.other;
}

/**
 * A figure wider than the width it will be shown at is scaled down to fit, and its text with it. Says so when a
 * node's label would come out too small to read.
 */
function noteIfShrunk(spec: FigureSpec, drawn: Drawn, maxWidth: number, report: Report): void {
  if (drawn.width <= maxWidth) return;
  const shown = (TYPE.node * maxWidth) / drawn.width;
  if (shown >= READABLE) return;
  const size = Math.round(shown * 10) / 10;
  report.must("figure", `is ${Math.round(drawn.width)} px wide; shown at ${maxWidth} px its text would be ${size} px (under ${READABLE} px): ${tooWideAdvice(spec)}`);
}

/** A figure more than this many times as tall as the width it is shown at runs well past one screen. */
const TALL = 1.75;

/** Says when a figure, fitted to the width it is shown at, is much taller than a card. */
function noteIfTall(spec: FigureSpec, drawn: Drawn, maxWidth: number, report: Report): void {
  const shownHeight = drawn.height * Math.min(1, maxWidth / drawn.width);
  if (shownHeight <= maxWidth * TALL) return;
  report.note("figure", `is ${Math.round(shownHeight)} px tall at ${maxWidth} px wide, more than a screen: ${tooTallAdvice(spec)}`);
}

function tooTallAdvice(spec: FigureSpec): string {
  if (spec.type === "figure") return "use fewer panels or fewer labels";
  if ("nodes" in spec) return "use fewer nodes, or split it into two diagrams";
  if ("participants" in spec) return "use fewer messages, or split it into two diagrams";
  return "simplify it";
}

/** The narrowest and the widest a figure is ever laid out for, whatever a host asks. */
const LEAST_WIDTH = 160;
const MOST_WIDTH = 4000;

function widthOf(options: RenderOptions): number {
  const given: unknown = options.maxWidth;
  if (typeof given !== "number" || !Number.isFinite(given) || given <= 0) return DEFAULT_WIDTH;
  return Math.max(LEAST_WIDTH, Math.min(MOST_WIDTH, Math.round(given)));
}

/** What a host passed beside the spec, when it is anything a host may pass: otherwise nothing. */
function optionsOf(given: unknown): RenderOptions {
  if (typeof given !== "object" || given === null || Array.isArray(given)) return {};
  return given as RenderOptions;
}

/** The step a host asked for, as a whole number within the figure's steps; nothing when it asked for none. */
function stepOf(options: RenderOptions, steps: number): number | undefined {
  const given: unknown = options.step;
  if (given === undefined || given === null) return undefined;
  const number = typeof given === "number" || typeof given === "string" ? Number(given) : Number.NaN;
  if (!Number.isFinite(number)) return 0;
  return Math.max(0, Math.min(steps, Math.round(number)));
}

/**
 * The text a figure's own id is made from: the spec and everything else that changes the drawing. The same spec
 * drawn twice on one page, at two widths or at two steps, then never shares an id between the two drawings.
 */
function idSource(input: unknown, themeName: string, maxWidth: number, options: RenderOptions): string {
  let source: string;
  try {
    source = typeof input === "string" ? input : JSON.stringify(input, (_key, value: unknown) => (typeof value === "bigint" ? String(value) : value));
  } catch {
    source = "";
  }
  const step = options.step === undefined ? "" : String(Number(options.step));
  return `${source}|${themeName}|${maxWidth}|${step}|${options.stepsAsPanels === true ? "panels" : ""}|${options.print === true ? "print" : ""}`;
}

/**
 * Draws a figure of any kind from a spec (JSON text, or the value parsed from it) as an SVG string. Never throws on
 * a bad spec: it answers with the errors, worded for whoever wrote the spec to fix it.
 */
export function renderFigure(input: unknown, given: RenderOptions = {}): RenderResult {
  return render(input, given, NO_KINDS);
}

function render(input: unknown, given: RenderOptions | undefined, kinds: Kinds): RenderResult {
  try {
    return drawFigure(input, optionsOf(given), kinds);
  } catch (error) {
    if (error instanceof KindFailure) return { ok: false, errors: [error.message], warnings: [] };
    // Nothing a spec or a host can say should get here; if something does, the answer is still an answer.
    return { ok: false, errors: ["spec: could not be drawn"], warnings: [] };
  }
}

/**
 * The most panels a figure's steps are drawn as: each panel is the whole figure again. A 3D figure is drawn afresh
 * for every panel, from its solids up, so it gets fewer.
 */
const MOST_PANELS = 8;
const MOST_SOLID_PANELS = 6;

function mostPanels(spec: FigureSpec): number {
  if (spec.type === "solid") return MOST_SOLID_PANELS;
  return MOST_PANELS;
}
/** How many panels a figure's motion makes: one a step, or one a phase of its cycle (four without phases). */
function panelCount(spec: FigureSpec): number {
  if (spec.type === "figure" && spec.drive !== undefined) return Math.max(spec.drive.phases.length, QUARTERS.length);
  if (spec.type === "added") return spec.plan?.steps.length ?? 1;
  return spec.motion?.steps.length ?? 1;
}

/** The times the panels of a cycle without phases show. */
const QUARTERS = [0, 0.25, 0.5, 0.75];

/** The most a figure's SVG may be, in characters: what a page, a PDF or a model's context can be handed. */
const MOST_OUTPUT = 3_000_000;

/** Which steps are drawn when there are more than there are panels: spread evenly, the first and the last among them. */
function panelSteps(steps: number, panels: number): number[] {
  if (steps <= panels) return Array.from({ length: steps }, (_, k) => k);
  if (panels <= 1) return [steps - 1];
  const chosen: number[] = [];
  for (let k = 0; k < panels; k++) chosen.push(Math.round((k * (steps - 1)) / (panels - 1)));
  return chosen;
}

function drawFigure(input: unknown, options: RenderOptions, kinds: Kinds): RenderResult {
  const report = new Report();
  const spec = readSpec(input, report, kinds);
  if (spec === undefined) return { ok: false, errors: report.errors, warnings: report.warnings };
  // Everything this call draws shares one count of its work, however many views and panels that is.
  const panels = options.stepsAsPanels === true ? Math.min(mostPanels(spec), panelCount(spec)) : 1;
  beginWork(new Work(panels));
  setPrinting(options.print === true);
  try {
    const first = drawRead(spec, input, options, report);
    if (!first.ok || first.svg.length <= MOST_OUTPUT || spec.type !== "solid") return bounded(first);
  } finally {
    setPrinting(false);
    endWork();
  }
  // A 3D figure that came out too large is drawn once more as plainly as the engine draws anything.
  return drawPlainly(input, options, panels);
}

function drawPlainly(input: unknown, options: RenderOptions, panels: number): RenderResult {
  const report = new Report();
  const spec = readSpec(input, report);
  if (spec === undefined) return { ok: false, errors: report.errors, warnings: report.warnings };
  const plain = new Work(panels);
  plain.plain = true;
  beginWork(plain);
  setPrinting(options.print === true);
  try {
    report.note("figure", "has so much in it that it is drawn plainly, without soft shading or shadows, to keep it small enough to show");
    return bounded(drawRead(spec, input, options, report));
  } finally {
    setPrinting(false);
    endWork();
  }
}

/** A figure too large to hand to anything is not handed over: it is refused, saying how large it would be. */
function bounded(result: RenderResult): RenderResult {
  if (!result.ok || result.svg.length <= MOST_OUTPUT) return result;
  return { ok: false, errors: [tooLarge(result.svg.length, MOST_OUTPUT)], warnings: result.warnings };
}

function drawRead(spec: FigureSpec, input: unknown, options: RenderOptions, report: Report): RenderResult {
  const themeName = options.theme === "dark" ? "dark" : "light";
  const maxWidth = widthOf(options);
  let id: unknown = options.id;
  if (typeof id !== "string" || !isPlainId(id)) id = hashId(idSource(input, themeName, maxWidth, options));
  if (typeof id !== "string") throw new Error("a figure has an id");
  const theme: Theme = options.print === true ? { ...themeOf(themeName), print: true } : themeOf(themeName);
  let plan: Plan | undefined;
  if (spec.type === "added") plan = spec.plan;
  else plan = spec.type === "figure" && spec.drive !== undefined ? planCycle(spec, report) : planMotion(spec, spec.motion, report);
  const setting: Setting = { spec, plan, stage: undefined, theme, id, maxWidth };
  if (spec.type === "solid" && plan !== undefined) setting.stage = new Stage(spec, plan);
  if (plan === undefined) {
    const drawn = drawSpec(spec, theme, id, maxWidth, report);
    return turnable(finished(spec, drawn, maxWidth, report), setting);
  }
  if (plan.cycle !== undefined) return drawCycle(setting, options, report);
  const steps = plan.steps.length;
  if (options.stepsAsPanels === true) {
    const drawn = drawPanels(setting, report);
    const { warnings, mustFix, advice, notes } = report;
    return { ok: true, ...drawn, warnings, mustFix, advice, notes };
  }
  let svg: string;
  let moving: Moving;
  const asked = stepOf(options, steps);
  if (asked === undefined) {
    // The figure as it ends, with its timeline: a still to anything that only shows it, playable to `mount`.
    moving = drawMoving(setting, steps, report);
    svg = withTimeline(applyStates(moving.svg, stateAt(moving.timeline, steps - 1)), moving.timeline);
  } else {
    moving = drawMoving(setting, asked, report);
    svg = applyStates(moving.svg, stateAt(moving.timeline, asked - 1));
  }
  const result = finished(spec, { ...moving, svg }, maxWidth, report);
  if (result.ok) result.timeline = moving.timeline;
  return turnable(result, setting);
}

/**
 * An illustration that moves over time: as it stands at its still (or in the middle of the phase `step` names), with
 * its loop for `mount` to play; or its phases as lettered panels.
 */
function drawCycle(setting: Setting, options: RenderOptions, report: Report): RenderResult {
  const { spec, maxWidth } = setting;
  if (options.stepsAsPanels === true && spec.type === "figure") {
    const drawn = drawCyclePanels(spec, setting, report);
    const { warnings, mustFix, advice, notes } = report;
    return { ok: true, ...drawn, warnings, mustFix, advice, notes };
  }
  const moving = drawMoving(setting, 0, report);
  const loop = moving.timeline.loop!;
  const asked = stepOf(options, loop.ph.length);
  const states = loopStateAt(loop, stillTime(loop, asked));
  const svg = asked === undefined ? withTimeline(applyStates(moving.svg, states), moving.timeline) : applyStates(moving.svg, states);
  const result = finished(spec, { ...moving, svg }, maxWidth, report);
  if (result.ok && asked === undefined) result.timeline = moving.timeline;
  return result;
}

/** What one figure is drawn from, however many times it is drawn. */
interface Setting {
  spec: FigureSpec;
  plan: Plan | undefined;
  /** For a 3D figure with steps: where its solids and its camera are after each. */
  stage: Stage | undefined;
  theme: Theme;
  id: string;
  maxWidth: number;
}

function canTurn(scene: Scene3): boolean {
  // Three views and a net are laid out for the page: the picture in them is one view among several.
  return !scene.threeViews && scene.net === undefined;
}

/**
 * A 3D figure's result with what `mount` needs to turn it and to play steps that move its solids: the figure
 * drawn again from any camera at any point of its steps. Nothing is added for any other kind.
 */
function turnable(result: RenderResult, setting: Setting): RenderResult {
  const { spec, plan, stage, theme, id, maxWidth } = setting;
  if (result.ok && spec.type === "molecule" && spec.view === "3d") return turnableMolecule(result, spec, theme, id, maxWidth);
  if (!result.ok || spec.type !== "solid") return result;
  const turns = canTurn(spec);
  if (turns) result.view = { ...spec.camera };
  const kept: Kept = { hold: false, turns: new Map(), sides: new Map(), anchors: new Map() };
  result.frame = (played, azimuth, elevation, holding) => {
    kept.hold = holding === true;
    const at = Number.isFinite(played) ? played : 0;
    const scene = stage === undefined ? spec : stage.sceneAt(at);
    const turn: Turn | undefined = turns && Number.isFinite(azimuth) && Number.isFinite(elevation) ? { azimuth, elevation, kept } : undefined;
    // While it is held and dragged a frame is drawn coarsely and fast; let go, it is drawn in full.
    const frameWork = new Work();
    frameWork.held = holding === true;
    beginWork(frameWork);
    setPrinting(theme.print === true);
    if (plan !== undefined) beginMarks(new Marks(plan, theme, id));
    try {
      return renderSolid(scene, theme, id, maxWidth, new Report(), turn).svg;
    } finally {
      if (plan !== undefined) endMarks();
      setPrinting(false);
      endWork();
    }
  };
  return result;
}

/**
 * A molecule's 3D model with what `mount` needs to turn it: the model drawn again from any camera. It has no steps,
 * and its shape was worked out when the spec was read, so a frame only paints.
 */
function turnableMolecule(result: RenderResult & { ok: true }, spec: MoleculeSpec, theme: Theme, id: string, maxWidth: number): RenderResult {
  result.view = { ...cameraFor(spec.model!) };
  result.frame = (_played, azimuth, elevation) => {
    const turn = Number.isFinite(azimuth) && Number.isFinite(elevation) ? { azimuth, elevation } : undefined;
    setPrinting(theme.print === true);
    try {
      return renderBalls(spec, theme, id, maxWidth, new Report(), turn).svg;
    } finally {
      setPrinting(false);
    }
  };
  return result;
}

function finished(spec: FigureSpec, drawn: Drawn, maxWidth: number, report: Report): RenderResult {
  noteIfShrunk(spec, drawn, maxWidth, report);
  noteIfTall(spec, drawn, maxWidth, report);
  const { svg, width, height } = drawn;
  const { warnings, mustFix, advice, notes } = report;
  const result: RenderResult = { ok: true, svg, width, height, warnings, mustFix, advice, notes };
  if (drawn.places !== undefined) result.places = drawn.places;
  return result;
}

type Moving = Drawn & { timeline: Timeline };

/**
 * Draws a figure that has steps: everything in it marked, as drawn (no step applied), with its timeline. A 3D
 * figure is drawn as it stands once `played` steps have played: its solids where they have moved to, seen from
 * where the camera has turned to.
 */
function drawMoving(setting: Setting, played: number, report: Report, bare: boolean = false): Moving {
  const { plan, stage, theme, id, maxWidth } = setting;
  if (plan === undefined) throw new Error("a figure without steps has no timeline");
  let spec = setting.spec;
  let turn: Turn | undefined;
  if (stage !== undefined) {
    spec = stage.sceneAt(played);
    // A figure whose solids or camera move keeps one scale through every step, as one turned by hand does.
    if (stage.moving && canTurn(stage.sceneAt(0))) turn = stage.cameraAfter(played);
  }
  if (bare) spec = { ...spec, title: "", subtitle: "", caption: "" };
  const marks = new Marks(plan, theme, id);
  beginMarks(marks);
  let drawn: Drawn;
  try {
    drawn = drawSpec(spec, theme, id, maxWidth, report, turn, played);
  } finally {
    endMarks();
  }
  return { ...drawn, timeline: buildTimeline(plan, marks, theme) };
}

const IN_SINGLE_QUOTES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;" };

/** The timeline as an attribute of the SVG: data, escaped like any text, that only `mount` reads. */
function withTimeline(svg: string, timeline: Timeline): string {
  // JSON is mostly double quotes: inside single quotes they can stay as they are, which halves the attribute.
  // JSON writes control characters as escapes, so beside these four only what XML has no place for is left to drop.
  const data = wellFormed(JSON.stringify(timeline)).replace(/[&<>'\u007f\ufffe\uffff]/g, (character) => IN_SINGLE_QUOTES[character] ?? "");
  // Put in by a function: as text to put in, `$&` and its like in a caption would be read as patterns.
  return svg.replace("<svg ", () => `<svg data-timeline='${data}' `);
}

/**
 * Every step as a panel. An illustration is laid out as one with panels is, each step a panel of the same grid; any
 * other kind is drawn once for each step, without its own heading, at the width of a panel.
 */
function drawPanels(setting: Setting, report: Report): Drawn {
  const { spec, plan, theme, id, maxWidth } = setting;
  if (plan === undefined) throw new Error("a figure without steps has no panels");
  if (spec.type === "figure") return drawFigurePanels(spec, plan, setting, report);
  let noted = false;
  const drawn = new Map<string, PanelPicture>();
  /** The figure as it is drawn at one width, before any step is applied: the same for every panel but a 3D one. */
  const bases = new Map<number, Moving>();
  const baseId = `${id}sx`;
  const movingAt = (step: number, width: number): Moving => {
    // Notes about the drawing are the same for every panel: only the first draw's are kept.
    const quiet = !noted ? report : new Report();
    noted = true;
    // A 3D figure's solids are somewhere else after each step: it is drawn again for each.
    if (spec.type === "solid") return drawMoving({ ...setting, id: `${id}s${step}`, maxWidth: width }, step + 1, quiet, true);
    let base = bases.get(width);
    if (base === undefined) bases.set(width, (base = drawMoving({ ...setting, id: baseId, maxWidth: width }, step + 1, quiet, true)));
    // Laid out once and used for every panel, each under ids of its own.
    return { ...base, svg: withIds(base.svg, baseId, `${id}s${step}`) };
  };
  const draw = (step: number, width: number): PanelPicture => {
    const moving = movingAt(step, width);
    const svg = applyStates(moving.svg, stateAt(moving.timeline, step));
    return { svg, width: moving.width, height: moving.height, caption: moving.timeline.steps[step]?.c ?? "" };
  };
  const most = mostPanels(spec);
  let shown = panelSteps(plan.steps.length, most);
  /** A panel's picture, drawn once for each width it is tried at however often the panels are laid out. */
  const pictureAt = (panel: number, width: number): PanelPicture => {
    const step = shown[panel] ?? 0;
    const key = `${step}:${Math.round(width)}`;
    let picture = drawn.get(key);
    if (picture === undefined) drawn.set(key, (picture = draw(step, width)));
    return picture;
  };
  // One panel says how large the rest will be: only as many are drawn as the figure has room for.
  // Drawn at the width of a panel that has a row to itself, which is where a figure this large ends up: the
  // drawing is then the one the layout asks for, and is not made twice.
  const alone = Math.floor(Math.max(280, Math.round(maxWidth)) - 2 * SPACE.margin);
  // The last step, which is drawn however few panels there turn out to be room for.
  const one = pictureAt(shown.length - 1, alone).svg.length;
  let room = Math.max(1, Math.floor(MOST_OUTPUT / Math.max(1, one)));
  for (let attempt = 0; attempt < MOST_ATTEMPTS; attempt++) {
    if (room < shown.length) shown = panelSteps(plan.steps.length, room);
    const quiet = new Report();
    const figure = renderStepPanels(theme, id, maxWidth, spec, shown.length, pictureAt, spec.type === "added" ? { leastPanel: 250, captionLines: 12 } : { leastPanel: 250 }, quiet);
    const fits = figure.svg.length <= MOST_OUTPUT;
    if (fits || shown.length === 1 || attempt === MOST_ATTEMPTS - 1) {
      for (const message of quiet.mustFix) report.mustFix.push(message);
      for (const message of quiet.advice) report.advice.push(message);
      notePanelsLeftOut(plan.steps.length, shown.length, most, report);
      return figure;
    }
    // Too large with this many: as many fewer as it is too large by, and one fewer for good measure.
    room = Math.max(1, Math.floor((shown.length * MOST_OUTPUT) / figure.svg.length) - 1);
  }
  throw new Error("the panels are drawn within their attempts");
}

/** How often the panels are laid out again with fewer of them, to come under the most a figure may be. */
const MOST_ATTEMPTS = 4;

/** `svg` with every id the engine made under `from` made under `to` instead: where one is given, and where one is referred to. */
function withIds(svg: string, from: string, to: string): string {
  return svg.replace(new RegExp(`(id="|#)${from}(?=[-")])`, "g"), (_whole, lead: string) => lead + to);
}

/** Says when a figure's steps are not all drawn as panels, and why. */
function notePanelsLeftOut(steps: number, panels: number, most: number, report: Report): void {
  if (panels >= steps) return;
  const which = `${panels} of its ${steps} steps are drawn as panels, spread evenly from the first to the last`;
  // Fewer than a page holds: the figure itself is too large for more. That is for whoever wrote it to fix.
  if (panels < Math.min(most, steps)) report.must("steps as panels", `${which}: every panel is the whole figure again, and this one is too large to draw more; use fewer or simpler parts`);
  else report.note("steps as panels", `${which}: this kind of figure is drawn as ${most} panels at most; for every step on paper, use ${most} steps or fewer`);
}

/** The step at which each key of an illustration is first there: 0 for what is there from the start. */
function firstShown(plan: Plan): (key: string) => number {
  const first = new Map<string, number>();
  plan.steps.forEach((step, k) => {
    for (const key of step.show) if (plan.hidden.has(key) && !first.has(key)) first.set(key, k);
  });
  return (key) => {
    if (!plan.hidden.has(key)) return 0;
    return first.get(key) ?? -1;
  };
}

/**
 * An illustration's steps as the panels of one figure: the scene once for each step under the step's caption, all
 * to one scale. A label is written in the panel where its part first appears and not again, which leaves the later
 * panels to show what changed.
 */
function drawFigurePanels(spec: Figure, plan: Plan, setting: Setting, report: Report): Drawn {
  const { theme, id, maxWidth } = setting;
  const scene = spec.scenes[0]!;
  const first = firstShown(plan);
  const shown = panelSteps(plan.steps.length, MOST_PANELS);
  notePanelsLeftOut(plan.steps.length, shown.length, MOST_PANELS, report);
  /** The panel a thing's label is written in: the first drawn at or after the step the thing first appears in. */
  const labelled = (key: string): number => shown.findIndex((step) => step >= first(key));
  const scenes = shown.map((step, panel) => ({
    note: plan.steps[step]!.caption,
    parts: scene.parts.map((part, index) => (labelled(bodyKey(scene.parts, index)) === panel ? part : { ...part, label: undefined, note: undefined })),
    flows: scene.flows.map((flow, index) => (labelled(`f${index}`) === panel ? flow : { ...flow, label: undefined, note: undefined })),
  }));
  const marks = new Marks(plan, theme, id);
  marks.panelDone = (index, markup) => {
    // The timeline is worked out from this panel's own drawing: where its parts' middles are, how long its flows.
    const states = stateAt(buildTimeline(plan, marks, theme), shown[index] ?? index);
    marks.forget();
    return applyStates(markup, states);
  };
  beginMarks(marks);
  try {
    return renderIllustration({ ...spec, panelled: true, scenes }, theme, id, maxWidth, report);
  } finally {
    endMarks();
  }
}

/**
 * A cycle as the panels of one figure: one for each phase, at its middle and under its caption, or one for each
 * quarter of the cycle, under its time. Labels are written in the first panel only, as for steps.
 */
function drawCyclePanels(spec: Figure, setting: Setting, report: Report): Drawn {
  const { plan, theme, id, maxWidth } = setting;
  const cycle = plan!.cycle!;
  const phased = cycle.phases.length > 0;
  const times = phased ? cycle.phases.map((phase) => (phase.from + phase.to) / 2) : QUARTERS;
  const captionOf = (t: number, panel: number): string => {
    if (phased) return cycle.phases[panel]!.caption;
    return `${Math.round(t * cycle.period) / 1000} s`;
  };
  const scene = spec.scenes[0]!;
  const scenes = times.map((t, panel) => ({
    note: captionOf(t, panel),
    parts: panel === 0 ? scene.parts : scene.parts.map((part) => ({ ...part, label: undefined, note: undefined })),
    flows: panel === 0 ? scene.flows : scene.flows.map((flow) => ({ ...flow, label: undefined, note: undefined })),
  }));
  const marks = new Marks(plan!, theme, id);
  marks.panelDone = (index, markup) => {
    // The loop is worked out from this panel's own drawing: where its parts' middles are.
    const states = loopStateAt(buildLoop(cycle, marks), times[index] ?? 0);
    marks.forget();
    return applyStates(markup, states);
  };
  beginMarks(marks);
  try {
    return renderIllustration({ ...spec, panelled: true, scenes }, theme, id, maxWidth, report);
  } finally {
    endMarks();
  }
}

/**
 * Whether a figure should go back to whoever wrote its spec: it was refused, or it was drawn but is wrong to show
 * as it is. Advice alone is not worth another round: a live run with a real model showed revising on it changes
 * little and sometimes loses content.
 */
export function needsRevision(result: RenderResult): boolean {
  if (!result.ok) return true;
  return result.mustFix.length > 0;
}
