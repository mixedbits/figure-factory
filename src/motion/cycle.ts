import { BOUNDS, type Bounds } from "../format.ts";
import { type BodyPose, buildParts } from "../figure/scene.ts";
import type { Figure, Part, Scene } from "../figure/types.ts";
import { linkSpot, readLinkTarget } from "../figure/validate.ts";
import { LIMITS } from "../limits.ts";
import { quoted, type Report } from "../report.ts";
import type { Pt } from "../svg.ts";
import type { AboutDraft, DrivenDraft, Formula, PhaseDraft } from "./drive.ts";
import { type Joint, solveLinkages } from "./linkage.ts";
import { isPhysical, planPhysics } from "./physics.ts";
import { addVariants, bodyKey, draftStep, figureLookup, type Plan, type Target, variantKey } from "./plan.ts";

/**
 * From an illustration's `motion` to a plan of where everything is through one cycle, in the figure's own units:
 * every formula evaluated at evenly spaced times, and the times each thing is seen. Nothing after this reads a
 * formula: the timeline is made of these numbers, and the player only plays numbers.
 *
 * A pose is about the middle of the body it moves, as a step's is, so a part turned about another point (a pendulum
 * about its pivot) is moved as well as turned.
 */

export interface CyclePlan {
  /** Milliseconds of one cycle. */
  period: number;
  repeat: boolean;
  /** The time of the cycle a still shows, from 0 to 1. */
  still: number;
  /** How many pieces the cycle is cut into: each pose list has one more entry than this, from t = 0 to t = 1. */
  frames: number;
  /** By the key of each body that moves: its pose at each frame, in the figure's units and the page's turn. */
  poses: Map<string, BodyPose[]>;
  /** By key: how seen it is through the cycle, as times and opacities. */
  fades: Map<string, [number, number][]>;
  phases: PhaseDraft[];
  /** Bodies moved by physics, which travel far: their labels go with them, rather than their leaders stretching. */
  carry: Set<string>;
  /** By the key of each body moved by physics that leaves the picture for good: the frame it has left at. */
  left: Map<string, number>;
}

/** Frames of a cycle: enough that a turn between two is a few degrees, few enough to keep the timeline small. */
const FRAMES_PER_SECOND = 24;
const FRAMES = { least: 48, most: 192 } as const;
/** How much of the cycle a thing takes to appear or go, at most. */
const FADE = 0.015;
/** How far a part may be from where it started at the end of a loop, before the jump is worth a note. */
const CLOSE = { offset: 0.5, degrees: 1, scale: 0.01 } as const;

/** How many frames a cycle of `seconds` is cut into. */
export function framesFor(seconds: number): number {
  return Math.max(FRAMES.least, Math.min(FRAMES.most, Math.round(seconds * FRAMES_PER_SECOND)));
}

/** Evaluates a formula over the cycle, kept within bounds; a value that is no number is said once and replaced. */
function sampled(formula: Formula, frames: number, bounds: Bounds, fallback: number, where: string, out: Report): number[] {
  const values: number[] = [];
  let bad: number | undefined;
  let outside = false;
  for (let k = 0; k <= frames; k++) {
    const t = k / frames;
    const value = formula.fn(t);
    if (!Number.isFinite(value)) {
      bad ??= t;
      values.push(fallback);
      continue;
    }
    if (value < bounds[0] || value > bounds[1]) outside = true;
    values.push(Math.max(bounds[0], Math.min(bounds[1], value)));
  }
  if (bad !== undefined) out.leftOut(where, `"${quoted(formula.text)}" gives no number at t = ${round(bad)} (a division by zero, or a root or log of a negative?); ${fallback} used there`);
  if (outside) out.note(where, `"${quoted(formula.text)}" goes outside ${bounds[0]} to ${bounds[1]}; held there`);
  return values;
}

function round(value: number): number {
  return Math.round(value * 1000) / 1000;
}

/** Each body's middle in the figure's units, where a pose turns it about, as the renderer takes it. */
function middlesOf(scene: Scene): Pt[] {
  return buildParts(scene, { scale: 1, dx: 0, dy: 0 }, false).map((part) => ({ x: part.box.x + part.box.w / 2, y: part.box.y + part.box.h / 2 }));
}

/** A point named by `about` or `swing`: a part's middle or the middle of one of its sides, or a point; nothing with a word. */
function aboutPoint(about: AboutDraft | undefined, where: string, scene: Scene, out: Report): Pt | undefined {
  if (about === undefined) return undefined;
  if ("at" in about) return about.at;
  const ids = new Set(scene.parts.flatMap((part) => (part.id === undefined ? [] : [part.id])));
  const named = readLinkTarget(about.ref, ids);
  const index = scene.parts.findIndex((part) => part.id === named.id);
  if (index === -1) {
    out.leftOut(where, `no part has the id "${quoted(named.id)}"; the part turns about its own middle`);
    return undefined;
  }
  const box = buildParts({ parts: [scene.parts[index]!], flows: [] }, { scale: 1, dx: 0, dy: 0 }, false)[0]?.box;
  return box === undefined ? undefined : linkSpot(box, named.side);
}

/** Where one driven body is through the cycle: moved, turned and grown about `about` (its own middle by default). */
function posesOf(draft: DrivenDraft, middle: Pt, about: Pt, frames: number, repeat: boolean, out: Report): BodyPose[] {
  const reach = LIMITS.coordMax - LIMITS.coordMin;
  const offset: Bounds = [-reach, reach];
  const zero = new Array<number>(frames + 1).fill(0);
  const dx = draft.move ? sampled(draft.move[0], frames, offset, 0, `${draft.where}.move[0]`, out) : zero;
  const dy = draft.move ? sampled(draft.move[1], frames, offset, 0, `${draft.where}.move[1]`, out) : zero;
  const turn = draft.turn ? sampled(draft.turn, frames, BOUNDS.driveTurn, 0, `${draft.where}.turn`, out) : zero;
  const grow = draft.grow ? sampled(draft.grow, frames, BOUNDS.driveGrow, 1, `${draft.where}.grow`, out) : new Array<number>(frames + 1).fill(1);
  const poses: BodyPose[] = [];
  for (let k = 0; k <= frames; k++) {
    // Anticlockwise, as every angle of the format is; the page counts clockwise.
    const rot = -turn[k]!;
    const angle = (rot * Math.PI) / 180;
    const scale = grow[k]!;
    // The middle turned and grown about `about`, then moved: P → about + R·s·(P − about) + move.
    const x = (middle.x - about.x) * scale;
    const y = (middle.y - about.y) * scale;
    const at = { x: about.x + x * Math.cos(angle) - y * Math.sin(angle), y: about.y + x * Math.sin(angle) + y * Math.cos(angle) };
    poses.push({ dx: at.x - middle.x + dx[k]!, dy: at.y - middle.y + dy[k]!, rot, scale });
  }
  if (repeat) noteIfOpen(poses, draft.where, out);
  return poses;
}

/** A loop that does not come back to where it began jumps at the end of every cycle: worth a note. */
function noteIfOpen(poses: readonly BodyPose[], where: string, out: Report): void {
  const first = poses[0]!;
  const last = poses[poses.length - 1]!;
  const turned = Math.abs((((last.rot - first.rot) % 360) + 540) % 360 - 180);
  const open = Math.hypot(last.dx - first.dx, last.dy - first.dy) > CLOSE.offset || turned > CLOSE.degrees || Math.abs(last.scale - first.scale) > CLOSE.scale;
  if (open) out.note(where, "is not back where it started at t = 1, so every loop jumps; make it come back (sin(2*pi*t), or a whole number of turns: -360*t)");
}

/**
 * How seen a thing is through the cycle when it is seen only within `ranges`: it comes in and goes out quickly at
 * each end of a range, except at the start and the end of the cycle, where a loop carries straight on.
 */
export function fadeOf(ranges: readonly [number, number][]): [number, number][] {
  const opacity = (t: number): number => {
    let most = 0;
    for (const [from, to] of ranges) {
      if (t < from || t > to) continue;
      const ramp = Math.min(FADE, (to - from) / 4);
      const rise = from <= 0 ? 1 : (t - from) / ramp;
      const fall = to >= 1 ? 1 : (to - t) / ramp;
      most = Math.max(most, Math.min(1, rise, fall));
    }
    return most;
  };
  const times = new Set<number>([0, 1]);
  for (const [from, to] of ranges) {
    const ramp = Math.min(FADE, (to - from) / 4);
    for (const t of [from - 1e-4, from, from + ramp, to - ramp, to, to + 1e-4]) if (t >= 0 && t <= 1) times.add(Math.round(t * 1e4) / 1e4);
  }
  const fade: [number, number][] = [];
  for (const t of [...times].sort((a, b) => a - b)) {
    const value = round(opacity(t));
    // A point in the middle of a run of the same value says nothing.
    const before = fade[fade.length - 1];
    const twoBefore = fade[fade.length - 2];
    if (before !== undefined && twoBefore !== undefined && before[1] === value && twoBefore[1] === value) before[0] = t;
    else fade.push([t, value]);
  }
  return fade;
}

/** The ranges of the cycle in which a part shows its copy in `material`: from each change to it until the next. */
function rangesIn(set: readonly { t: number; material: string }[], own: string, material: string): [number, number][] {
  const ranges: [number, number][] = [];
  const changes = set[0]!.t > 0 ? [{ t: 0, material: own }, ...set] : [...set];
  changes.forEach((change, k) => {
    const end = changes[k + 1]?.t ?? 1;
    // A copy stays until the next has come in over it, so nothing beneath shows through between them.
    if (change.material === material && end > change.t) ranges.push([change.t, Math.min(1, end + (end < 1 ? FADE : 0))]);
  });
  return ranges;
}

const LINK_MOVES = "is a link: it goes where its ends go, and can only be shown or hidden; the rest is ignored";
const FLOW_SHOWS = "is a flow: it can only be shown or hidden; the rest is ignored";
const FOLLOWS = "slides or swings to follow its rod: its move, turn and grow are ignored";

/** Whether a driven part asks to be moved, turned or grown. */
function moves(draft: DrivenDraft): boolean {
  return draft.move !== undefined || draft.turn !== undefined || draft.grow !== undefined;
}

/** The plan of an illustration's motion over time, or nothing when it has none. */
export function planCycle(figure: Figure, out: Report): Plan | undefined {
  const drive = figure.drive;
  if (drive === undefined) return undefined;
  const scene = figure.scenes[0]!;
  // A part that changes material is drawn once in each, as for steps; the copies are made before anything is looked up.
  const sets = draftStep("");
  for (const draft of drive.parts) for (const change of draft.set ?? []) sets.set.push({ ref: draft.ref, material: change.material });
  if (sets.set.length > 0) addVariants(scene, [sets], out);
  const lookup = figureLookup(scene);
  const frames = framesFor(drive.period);
  const plan: Plan = { steps: [], hidden: new Set(), draw: new Set(), pulse: new Set(), ring: new Set(), solid: false };
  // A simulation does not come back to where it began: a figure with a body that moves plays once unless told to loop.
  const simulates = drive.parts.some((draft) => {
    const part = lookup(draft.ref)?.part;
    return part !== undefined && isPhysical(draft, scene.parts[part]!) && draft.body?.fixed !== true;
  });
  const repeat = drive.loopSaid || !simulates ? drive.loop : false;
  const cycle: CyclePlan = { period: Math.round(drive.period * 1000), repeat, still: drive.still, frames, poses: new Map(), fades: new Map(), phases: drive.phases, carry: new Set(), left: new Map() };
  const middles = middlesOf(scene);
  const joints: Joint[] = [];
  for (const draft of drive.parts) {
    const target = lookup(draft.ref);
    if (target === undefined) {
      out.leftOut(draft.where, `"${quoted(draft.ref)}" is not the id of a part or a flow; left out`);
      continue;
    }
    if (draft.show !== undefined) cycle.fades.set(target.key, fadeOf(draft.show));
    if (target.part === undefined) {
      if (moves(draft) || draft.set !== undefined) out.warn(draft.where, FLOW_SHOWS);
      continue;
    }
    const part = scene.parts[target.part]!;
    if (draft.set !== undefined) planSet(scene, part, target, draft, cycle);
    // A body moves under forces, planned with the others once every driven part is posed.
    if (isPhysical(draft, part)) continue;
    const follows = draft.slide !== undefined || draft.swing !== undefined;
    if (!moves(draft) && !follows) continue;
    if (part.link !== undefined) {
      out.warn(draft.where, LINK_MOVES);
      continue;
    }
    if (cycle.poses.has(target.key) || joints.some((joint) => joint.key === target.key)) {
      out.warn(draft.where, "moves a body another entry already moves (parts fused together move as one); ignored");
      continue;
    }
    const root = Number(target.key.slice(1));
    const middle = middles[root]!;
    if (follows) {
      if (moves(draft)) out.warn(draft.where, FOLLOWS);
      joints.push(jointOf(draft, target.key, middle, scene, out));
      continue;
    }
    const about = aboutPoint(draft.about, `${draft.where}.about`, scene, out) ?? middle;
    cycle.poses.set(target.key, posesOf(draft, middle, about, frames, repeat, out));
  }
  planPhysics(drive, scene, lookup, frames, cycle.poses, new Set(joints.map((joint) => joint.key)), cycle.carry, cycle.left, out);
  solveLinkages(joints, scene, middles, cycle.poses, frames, out);
  // A part's copies in other materials are wherever it is, and leave the picture when it does.
  for (const [key, poses] of [...cycle.poses]) {
    const part = scene.parts[Number(key.slice(1))];
    const left = cycle.left.get(key);
    scene.parts.forEach((entry, index) => {
      if (part === undefined || entry.variantOf !== part) return;
      cycle.poses.set(`p${index}`, poses);
      if (left !== undefined) cycle.left.set(`p${index}`, left);
    });
  }
  scene.parts.forEach((part, index) => {
    if (part.variantOf !== undefined) {
      plan.hidden.add(`p${index}`);
      if (!cycle.fades.has(`p${index}`)) cycle.fades.set(`p${index}`, [[0, 0], [1, 0]]);
    }
  });
  plan.cycle = cycle;
  return plan;
}

/** A part that follows its rod: it slides (`slide` wins when both are said) or swings about its pivot. */
function jointOf(draft: DrivenDraft, key: string, middle: Pt, scene: Scene, out: Report): Joint {
  if (draft.slide !== undefined) {
    if (draft.swing !== undefined) out.warn(`${draft.where}.swing`, "a part slides or swings, not both: it slides");
    return { draft, key, middle };
  }
  return { draft, key, middle, pivot: aboutPoint(draft.swing, `${draft.where}.swing`, scene, out) ?? middle };
}

/** The fades of a part's copies, one shown at a time, as the part's material changes through the cycle. */
function planSet(scene: Scene, part: Part, target: Target, draft: DrivenDraft, cycle: CyclePlan): void {
  const set = draft.set ?? [];
  if (set.length === 0 || scene.parts[target.part!] !== part) return;
  for (const material of new Set(set.map((change) => change.material))) {
    const copy = variantKey(scene, part, material);
    if (copy === undefined || copy.key === bodyKey(scene.parts, target.part!)) continue;
    cycle.fades.set(copy.key, fadeOf(rangesIn(set, part.material, material)));
  }
}


