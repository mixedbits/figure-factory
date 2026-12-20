import { compile, type Fn } from "../expr.ts";
import { BOUNDS, type Bounds, MATERIAL_ALIASES, MATERIALS, OBJECTS } from "../format.ts";
import { LIMITS } from "../limits.ts";
import { type Bag, isBag, listOf, numberOf, textOf } from "../read.ts";
import { clamped, Entry, nameIn } from "../reading.ts";
import { quoted, type Report } from "../report.ts";
import type { Pt } from "../svg.ts";

/**
 * Reading `motion`: an illustration that moves on its own, again and again, instead of in steps. Time `t` runs from
 * 0 to 1 over each `period`; each part the motion names says where it is as a formula of `t` (or a number), and
 * `phases` cut the cycle into stages a reader can walk through. Here everything is still the spec's own text and
 * numbers: `cycle.ts` looks the names up and works out where each part is.
 *
 * A formula is read by the engine's own small reader (`expr.ts`) into a tree of closures; nothing is ever run as
 * code. A formula that cannot be read leaves out what it was for, and says where it stopped.
 */

/** A value of the cycle: a formula of `t`, as written and as read. A number is a formula that says only itself. */
export interface Formula {
  text: string;
  fn: Fn;
}

/** Where a part turns and grows about: a part's middle (or the middle of one of its sides), or a point. */
export type AboutDraft = { ref: string } | { at: Pt };

export interface DrivenDraft {
  ref: string;
  where: string;
  move?: [Formula, Formula];
  turn?: Formula;
  grow?: Formula;
  about?: AboutDraft;
  /** Slides along this direction, keeping the rods (links) fastened to it at their length: a piston. */
  slide?: Pt;
  /** Swings about this point, keeping the rods fastened to it at their length: a rocker. */
  swing?: AboutDraft;
  /** The ranges of the cycle in which the thing is seen; outside them it is not there. */
  show?: [number, number][];
  /** From each time on, the material the part is drawn in; before the first, its own. */
  set?: { t: number; material: string }[];
  /** Physics (`physics.ts`): what is said of a body, a fixed part or a spring. */
  body?: BodyDraft;
}

/**
 * What a part says of itself for physics. A `mass` makes it a body that moves under forces; `fixed` makes it
 * something bodies hit and stop against; on a link, `stiffness` makes it a spring (a link joined to a body and given
 * none is a rod). Units: kg, m/s, kg/m, N/m and N·s/m; `length` in the figure's units.
 */
export interface BodyDraft {
  mass?: number;
  velocity?: Pt;
  bounce?: number;
  friction?: number;
  drag?: number;
  fixed?: boolean;
  stiffness?: number;
  damping?: number;
  length?: number;
}

export interface PhaseDraft {
  from: number;
  to: number;
  caption: string;
}

export interface DriveDraft {
  /** Seconds of one cycle. */
  period: number;
  /** Whether it plays again and again (by default) or once. */
  loop: boolean;
  /** The time of the cycle a still shows. */
  still: number;
  parts: DrivenDraft[];
  phases: PhaseDraft[];
  /** Physics: gravity, in m/s² downward, when the motion says. */
  gravity?: number;
  /** Physics: how many of the figure's units make a metre, when the motion says. */
  scale?: number;
  /** Whether `loop` was said; a simulation that was not told to loop plays once. */
  loopSaid: boolean;
}

const PERIOD = 4;

/** A formula as written: a number, or text read as a function of t. Nothing, with a word, when it can't be read. */
function readFormula(value: unknown, where: string, out: Report): Formula | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return { text: String(value), fn: () => value };
  if (typeof value !== "string") {
    out.leftOut(where, "must be a number or a formula of t, such as \"30*sin(2*pi*t)\"; left out");
    return undefined;
  }
  if ([...value].length > LIMITS.expression) {
    out.leftOut(where, `is longer than ${LIMITS.expression} characters; left out`);
    return undefined;
  }
  const text = value.trim();
  const compiled = compile(text, "t");
  if (compiled.fn === undefined) {
    out.leftOut(where, `"${quoted(text)}" can't be read: ${compiled.error}; left out`);
    return undefined;
  }
  return { text, fn: compiled.fn };
}

/** A formula as the format writes it: a number stays a number. */
function writtenFormula(formula: Formula): string | number {
  const value = Number(formula.text);
  return formula.text !== "" && Number.isFinite(value) && String(value) === formula.text ? value : formula.text;
}

/** A time of the cycle, from 0 to 1. */
function timeOf(value: unknown): number | undefined {
  const t = numberOf(value);
  if (t === undefined || t < BOUNDS.cycleTime[0] || t > BOUNDS.cycleTime[1]) return undefined;
  return t;
}

function readAbout(entry: Entry, out: Report, key: "about" | "swing" = "about"): AboutDraft | undefined {
  const value = entry.raw(key);
  if (value === undefined) return undefined;
  const where = `${entry.where}.${key}`;
  if (typeof value === "string" && textOf(value, LIMITS.label) !== "") {
    const ref = textOf(value, LIMITS.label);
    const dot = ref.lastIndexOf(".");
    const id = out.ids.has(ref) || dot <= 0 ? ref : ref.slice(0, dot);
    entry.put(key, out.ids.has(id) ? out.ids.declare(id) + ref.slice(id.length) : ref);
    return { ref };
  }
  const x = Array.isArray(value) && value.length === 2 ? numberOf(value[0]) : undefined;
  const y = Array.isArray(value) && value.length === 2 ? numberOf(value[1]) : undefined;
  if (x === undefined || y === undefined || Math.abs(x) > LIMITS.coordMax - LIMITS.coordMin || Math.abs(y) > LIMITS.coordMax - LIMITS.coordMin) {
    out.warn(where, 'must be the id of a part ("id", or "id.left", .right, .top, .bottom) or a point [x, y]; ignored');
    return undefined;
  }
  entry.put(key, [x, y]);
  return { at: { x, y } };
}

/** A direction to slide along, [dx, dy], not both 0. */
function readSlide(entry: Entry, out: Report): Pt | undefined {
  const value = entry.raw("slide");
  if (value === undefined) return undefined;
  const x = Array.isArray(value) && value.length === 2 ? numberOf(value[0]) : undefined;
  const y = Array.isArray(value) && value.length === 2 ? numberOf(value[1]) : undefined;
  const reach = LIMITS.coordMax - LIMITS.coordMin;
  if (x === undefined || y === undefined || Math.abs(x) > reach || Math.abs(y) > reach || Math.hypot(x, y) < 1e-6) {
    out.leftOut(`${entry.where}.slide`, "must be a direction [dx, dy] to slide along, such as [0, 1] (up and down); left out");
    return undefined;
  }
  entry.put("slide", [x, y]);
  return { x, y };
}

/** The ranges a thing is seen in, in order, each from one time to a later one; one out of order is ignored. */
function readShow(entry: Entry, out: Report): [number, number][] | undefined {
  const value = entry.raw("show");
  if (value === undefined) return undefined;
  const where = `${entry.where}.show`;
  // One range may be written without the list round it.
  const raw = Array.isArray(value) && value.length === 2 && !Array.isArray(value[0]) ? [value] : listOf(value);
  const ranges: [number, number][] = [];
  for (const pair of raw.slice(0, LIMITS.cycleEntries)) {
    const from = Array.isArray(pair) ? timeOf(pair[0]) : undefined;
    const to = Array.isArray(pair) ? timeOf(pair[1]) : undefined;
    const before = ranges[ranges.length - 1];
    if (from === undefined || to === undefined || to <= from || (before !== undefined && from < before[0])) {
      out.warn(where, "must be ranges of t in order, [[from, to], …], each within 0 to 1 and from before to; one is ignored");
      continue;
    }
    ranges.push([from, to]);
  }
  if (raw.length > LIMITS.cycleEntries) out.warn(where, `has ${raw.length} ranges; only the first ${LIMITS.cycleEntries} are read`);
  if (ranges.length === 0) return undefined;
  entry.put("show", ranges);
  return ranges;
}

/** The changes of material of one part, in order of time; one out of order is ignored. */
function readSet(entry: Entry, out: Report): DrivenDraft["set"] {
  const value = entry.raw("set");
  if (value === undefined) return undefined;
  const where = `${entry.where}.set`;
  const raw = Array.isArray(value) && value.length === 2 && !Array.isArray(value[0]) ? [value] : listOf(value);
  const set: { t: number; material: string }[] = [];
  for (const pair of raw.slice(0, LIMITS.cycleEntries)) {
    const t = Array.isArray(pair) ? timeOf(pair[0]) : undefined;
    const material = Array.isArray(pair) ? nameIn(pair[1], MATERIALS, MATERIAL_ALIASES) : undefined;
    const before = set[set.length - 1];
    if (t === undefined || material === undefined || (before !== undefined && t < before.t)) {
      out.warn(where, 'must be [[t, "material"], …] in order, each t within 0 to 1 and a material; one is ignored');
      continue;
    }
    set.push({ t, material });
  }
  if (raw.length > LIMITS.cycleEntries) out.warn(where, `has ${raw.length} changes; only the first ${LIMITS.cycleEntries} are read`);
  if (set.length === 0) return undefined;
  entry.put("set", set.map(({ t, material }) => [t, material]));
  return set;
}

/** A number within its bounds (held to them with a word), written down; nothing when it is not a number. */
function readNumber(entry: Entry, key: string, bounds: Bounds, out: Report): number | undefined {
  const raw = entry.raw(key);
  if (raw === undefined) return undefined;
  const value = numberOf(raw);
  if (value === undefined) {
    out.warn(`${entry.where}.${key}`, `must be a number from ${bounds[0]} to ${bounds[1]}; ignored`);
    return undefined;
  }
  const kept = clamped(value, bounds, `${entry.where}.${key}`, out);
  entry.put(key, kept);
  return kept;
}

/** What a part says of itself for physics, or nothing when it says nothing. */
function readBody(entry: Entry, out: Report): BodyDraft | undefined {
  const body: BodyDraft = {};
  const numbers = [
    ["mass", BOUNDS.mass],
    ["bounce", BOUNDS.bounce],
    ["friction", BOUNDS.friction],
    ["drag", BOUNDS.drag],
    ["stiffness", BOUNDS.stiffness],
    ["damping", BOUNDS.damping],
    ["length", BOUNDS.springLength],
  ] as const;
  for (const [key, bounds] of numbers) {
    const value = readNumber(entry, key, bounds, out);
    if (value !== undefined) body[key] = value;
  }
  const velocity = entry.raw("velocity");
  if (velocity !== undefined) {
    const x = Array.isArray(velocity) && velocity.length === 2 ? numberOf(velocity[0]) : undefined;
    const y = Array.isArray(velocity) && velocity.length === 2 ? numberOf(velocity[1]) : undefined;
    if (x === undefined || y === undefined) out.warn(`${entry.where}.velocity`, "must be [vx, vy] in metres a second (down is +vy); ignored");
    else {
      body.velocity = { x: clamped(x, BOUNDS.velocity, `${entry.where}.velocity[0]`, out), y: clamped(y, BOUNDS.velocity, `${entry.where}.velocity[1]`, out) };
      entry.put("velocity", [body.velocity.x, body.velocity.y]);
    }
  }
  const fixed = entry.raw("fixed");
  if (typeof fixed === "boolean") {
    body.fixed = fixed;
    entry.put("fixed", fixed);
  } else if (fixed !== undefined) out.warn(`${entry.where}.fixed`, "must be true or false; ignored");
  return Object.keys(body).length > 0 ? body : undefined;
}

function readDriven(ref: string, raw: Bag, out: Report): { draft: DrivenDraft; written: Bag | undefined } {
  const where = `motion.parts.${quoted(ref)}`;
  const entry = new Entry(raw, OBJECTS.driven, where, out);
  const draft: DrivenDraft = { ref, where };
  const move = entry.raw("move");
  if (move !== undefined) {
    const pair = Array.isArray(move) && move.length === 2 ? move.map((value, k) => readFormula(value, `${where}.move[${k}]`, out)) : undefined;
    if (pair === undefined) out.leftOut(`${where}.move`, 'must be [dx, dy], each a number or a formula of t, such as [0, "5*sin(2*pi*t)"]; left out');
    else if (pair[0] !== undefined && pair[1] !== undefined) {
      draft.move = [pair[0], pair[1]];
      entry.put("move", draft.move.map(writtenFormula));
    }
  }
  for (const key of ["turn", "grow"] as const) {
    const value = entry.raw(key);
    if (value === undefined) continue;
    const formula = readFormula(value, `${where}.${key}`, out);
    if (formula === undefined) continue;
    draft[key] = formula;
    entry.put(key, writtenFormula(formula));
  }
  const about = readAbout(entry, out);
  if (about !== undefined) draft.about = about;
  const slide = readSlide(entry, out);
  if (slide !== undefined) draft.slide = slide;
  const swing = readAbout(entry, out, "swing");
  if (swing !== undefined) draft.swing = swing;
  const show = readShow(entry, out);
  if (show !== undefined) draft.show = show;
  const set = readSet(entry, out);
  if (set !== undefined) draft.set = set;
  const body = readBody(entry, out);
  if (body !== undefined) draft.body = body;
  return { draft, written: entry.canon };
}

/** The phases in order; one that names no `from` starts where the one before ended. */
function readPhases(motion: Entry, out: Report): { phases: PhaseDraft[]; written: Bag[] } {
  const value = motion.raw("phases");
  const phases: PhaseDraft[] = [];
  const written: Bag[] = [];
  if (value === undefined) return { phases, written };
  const raw = listOf(value);
  if (raw.length > LIMITS.phases) out.leftOut("motion.phases", `has ${raw.length} entries; only the first ${LIMITS.phases} are read`);
  let end = 0;
  raw.slice(0, LIMITS.phases).forEach((item, k) => {
    const where = `motion.phases[${k}]`;
    if (!isBag(item)) {
      out.leftOut(where, 'is not an object like {"to": 0.25, "caption": "…"}; left out');
      return;
    }
    const entry = new Entry(item, OBJECTS.phase, where, out);
    const given = entry.raw("from");
    const from = given === undefined ? end : timeOf(given);
    const to = timeOf(entry.raw("to"));
    if (from === undefined || to === undefined || to <= from || from < end - 1e-9) {
      out.leftOut(where, `must say "to" (and may say "from"), times within 0 to 1, each phase after the one before; left out`);
      return;
    }
    const caption = entry.text("caption", LIMITS.note);
    if (given !== undefined) entry.put("from", from);
    entry.put("to", to);
    phases.push({ from, to, caption });
    if (entry.canon !== undefined) written.push(entry.canon);
    end = to;
  });
  return { phases, written };
}

/** What `readDrive` found: the motion, and how the format writes it. */
export interface Drive {
  draft: DriveDraft | undefined;
  written: Bag | undefined;
}

/** The motion over time an illustration asks for under `motion`, or nothing when it asks for none. */
export function readDrive(bag: Bag, out: Report): Drive {
  const value = bag["motion"];
  if (value === undefined || value === null) return { draft: undefined, written: undefined };
  if (!isBag(value)) {
    out.leftOut("motion", 'must be an object like {"period": 2, "parts": {"id": {"turn": "-360*t"}}}; left out');
    return { draft: undefined, written: undefined };
  }
  const motion = new Entry(value, OBJECTS.motion, "motion", out);
  const draft: DriveDraft = { period: PERIOD, loop: true, still: 0, parts: [], phases: [], loopSaid: false };
  const period = numberOf(motion.raw("period"));
  if (period !== undefined) {
    draft.period = clamped(period, BOUNDS.period, "motion.period", out);
    motion.put("period", draft.period);
  }
  const loop = motion.raw("loop");
  if (typeof loop === "boolean") {
    draft.loop = loop;
    draft.loopSaid = true;
    motion.put("loop", loop);
  }
  const gravity = readNumber(motion, "gravity", BOUNDS.gravity, out);
  if (gravity !== undefined) draft.gravity = gravity;
  const scale = readNumber(motion, "scale", BOUNDS.physicsScale, out);
  if (scale !== undefined) draft.scale = scale;
  const still = numberOf(motion.raw("still"));
  if (still !== undefined) {
    draft.still = clamped(still, BOUNDS.cycleTime, "motion.still", out);
    motion.put("still", draft.still);
  }
  const parts = motion.raw("parts");
  const written: Bag = {};
  if (parts !== undefined && !isBag(parts)) out.leftOut("motion.parts", 'must be an object of {"id": {"turn": …, "move": …}}; left out');
  const entries = isBag(parts) ? Object.entries(parts) : [];
  if (entries.length > LIMITS.driven) out.leftOut("motion.parts", `names ${entries.length} parts; only the first ${LIMITS.driven} move`);
  for (const [name, raw] of entries.slice(0, LIMITS.driven)) {
    const ref = textOf(name, LIMITS.label);
    if (ref === "" || !isBag(raw)) {
      out.leftOut(`motion.parts.${quoted(name)}`, 'must be an object such as {"turn": "-360*t"}; left out');
      continue;
    }
    const driven = readDriven(ref, raw, out);
    draft.parts.push(driven.draft);
    const id = out.ids.has(ref) ? out.ids.declare(ref) : ref;
    // Written with `=`, this one name would not be a key at all.
    if (driven.written !== undefined && id !== "__proto__") written[id] = driven.written;
  }
  if (Object.keys(written).length > 0) motion.put("parts", written);
  const phases = readPhases(motion, out);
  draft.phases = phases.phases;
  if (phases.written.length > 0) motion.put("phases", phases.written);
  if (draft.parts.length === 0) out.note("motion", 'moves no part: say what moves under "parts", such as {"wheel": {"turn": "-360*t"}}');
  return { draft, written: motion.canon };
}
