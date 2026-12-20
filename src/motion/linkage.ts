import type { BodyPose } from "../figure/scene.ts";
import type { Part, Scene } from "../figure/types.ts";
import { quoted, type Report } from "../report.ts";
import type { Pt } from "../svg.ts";
import type { DrivenDraft } from "./drive.ts";
import { bodyKey } from "./plan.ts";

/**
 * Linkages: parts that follow others through rods. A part that `slide`s moves along a line, and one that `swing`s
 * turns about a point, each just so far that a rod (a `link`) fastened to it keeps the length it is drawn with while
 * its other end is carried by a part already posed: a crank's pin, or another solved part. Each is solved frame by
 * frame in closed form (a line or a circle met by a circle), taking at each frame the answer nearest the one
 * before, so a piston does not jump to the other side of its crank.
 */

/** A part to solve: what the spec says of it, its body's key, and the point it slides along or swings about. */
export interface Joint {
  draft: DrivenDraft;
  key: string;
  /** Its body's middle, which its poses are about. */
  middle: Pt;
  /** The point it swings about; nothing when it slides. */
  pivot?: Pt;
}

/** A rod fastened to a joint: its end on the joint, the other end, and the key of the body that carries that one. */
interface Rod {
  near: Pt;
  far: Pt;
  carrier: string | undefined;
  /** The other end's body's middle, which its poses are about. */
  carrierMiddle: Pt | undefined;
  length: number;
}

/** Where `point`, on a body whose middle is `middle`, is in `pose`. */
export function posedPoint(point: Pt, middle: Pt, pose: BodyPose): Pt {
  const angle = (pose.rot * Math.PI) / 180;
  const x = (point.x - middle.x) * pose.scale;
  const y = (point.y - middle.y) * pose.scale;
  return { x: middle.x + x * Math.cos(angle) - y * Math.sin(angle) + pose.dx, y: middle.y + x * Math.sin(angle) + y * Math.cos(angle) + pose.dy };
}

/** The rods fastened to the body `key` by one end and to something else by the other. */
function rodsOf(key: string, parts: readonly Part[], middles: readonly Pt[]): Rod[] {
  const rods: Rod[] = [];
  const keyOf = (index: number | undefined): string | undefined => (index === undefined ? undefined : bodyKey(parts, index));
  for (const part of parts) {
    const link = part.link;
    if (link === undefined) continue;
    const ends = [link.from, link.to];
    ends.forEach((end, k) => {
      const other = ends[1 - k]!;
      if (keyOf(end.part) !== key || keyOf(other.part) === key) return;
      const carrier = keyOf(other.part);
      const carrierMiddle = carrier === undefined ? undefined : middles[Number(carrier.slice(1))];
      rods.push({ near: end.at, far: other.at, carrier, carrierMiddle, length: Math.hypot(end.at.x - other.at.x, end.at.y - other.at.y) });
    });
  }
  return rods;
}

/** The value of `candidates` nearest `before`. */
function nearest(candidates: readonly number[], before: number): number {
  let best = candidates[0]!;
  for (const value of candidates) if (Math.abs(value - before) < Math.abs(best - before)) best = value;
  return best;
}

/** An angle in degrees, as near `before` as a whole number of turns allows. */
function unwrapped(degrees: number, before: number): number {
  return degrees + 360 * Math.round((before - degrees) / 360);
}

/** How far along `direction` (a unit) the point `near` must slide to be `length` from `far`: both answers, or none. */
function slideTo(near: Pt, direction: Pt, far: Pt, length: number): number[] {
  const wx = near.x - far.x;
  const wy = near.y - far.y;
  const along = direction.x * wx + direction.y * wy;
  const room = along * along - (wx * wx + wy * wy) + length * length;
  if (room < 0) return [];
  const root = Math.sqrt(room);
  return [-along - root, -along + root];
}

/** How far (degrees, the page's turn) `near` must swing about `pivot` to be `length` from `far`: both, or none. */
function swingTo(near: Pt, pivot: Pt, far: Pt, length: number): number[] {
  const radius = Math.hypot(near.x - pivot.x, near.y - pivot.y);
  const apart = Math.hypot(far.x - pivot.x, far.y - pivot.y);
  if (radius < 1e-9 || apart < 1e-9 || apart > radius + length || apart < Math.abs(radius - length)) return [];
  // Where the circle the end swings on meets the circle of the rod's reach about its other end.
  const a = (radius * radius - length * length + apart * apart) / (2 * apart);
  const h = Math.sqrt(Math.max(0, radius * radius - a * a));
  const ux = (far.x - pivot.x) / apart;
  const uy = (far.y - pivot.y) / apart;
  const baseX = pivot.x + a * ux;
  const baseY = pivot.y + a * uy;
  const home = Math.atan2(near.y - pivot.y, near.x - pivot.x);
  return [1, -1].map((side) => ((Math.atan2(baseY + side * h * ux - pivot.y, baseX - side * h * uy - pivot.x) - home) * 180) / Math.PI);
}

/** The poses of one joint through the cycle, from its rod; where it can't close, it is held and that is said once. */
function solveJoint(joint: Joint, rod: Rod, poses: ReadonlyMap<string, BodyPose[]>, frames: number, out: Report): BodyPose[] {
  const carried = rod.carrier === undefined ? undefined : poses.get(rod.carrier);
  const slide = joint.draft.slide;
  const unit = slide === undefined ? undefined : { x: slide.x / Math.hypot(slide.x, slide.y), y: slide.y / Math.hypot(slide.x, slide.y) };
  const result: BodyPose[] = [];
  let before = 0;
  let stuck: number | undefined;
  for (let k = 0; k <= frames; k++) {
    const pose = carried?.[k];
    const far = pose === undefined || rod.carrierMiddle === undefined ? rod.far : posedPoint(rod.far, rod.carrierMiddle, pose);
    if (unit !== undefined) {
      const answers = slideTo(rod.near, unit, far, rod.length);
      if (answers.length === 0) stuck ??= k / frames;
      else before = nearest(answers, before);
      result.push({ dx: before * unit.x, dy: before * unit.y, rot: 0, scale: 1 });
      continue;
    }
    const pivot = joint.pivot!;
    const answers = swingTo(rod.near, pivot, far, rod.length).map((angle) => unwrapped(angle, before));
    if (answers.length === 0) stuck ??= k / frames;
    else before = nearest(answers, before);
    const middle = posedPoint(joint.middle, pivot, { dx: 0, dy: 0, rot: before, scale: 1 });
    result.push({ dx: middle.x - joint.middle.x, dy: middle.y - joint.middle.y, rot: before, scale: 1 });
  }
  if (stuck !== undefined) {
    const t = Math.round(stuck * 1000) / 1000;
    out.leftOut(joint.draft.where, `can't keep its rod's length at t = ${t}: the rod is too short or too long to reach; it is held where it last was`);
  }
  return result;
}

/**
 * Solves every joint, each from a rod whose other end is carried by a body already posed (or by nothing that
 * moves), adding its poses to `poses`. A joint whose rods all lead to joints not yet solved waits for them; one
 * left waiting, or with no rod, stays where it is drawn, with a word.
 */
export function solveLinkages(joints: readonly Joint[], scene: Scene, middles: readonly Pt[], poses: Map<string, BodyPose[]>, frames: number, out: Report): void {
  const waiting = new Set(joints.map((joint) => joint.key));
  let pending = [...joints];
  // Each pass solves at least one joint, or the rest wait on each other.
  while (pending.length > 0) {
    const left: Joint[] = [];
    for (const joint of pending) {
      const rods = rodsOf(joint.key, scene.parts, middles);
      if (rods.length === 0) {
        out.leftOut(joint.draft.where, `"${quoted(joint.draft.ref)}" has no rod: fasten a link from it to a part that moves, such as {"link": ["${quoted(joint.draft.ref)}", "pin"]}; it stays where drawn`);
        waiting.delete(joint.key);
        continue;
      }
      const ready = rods.filter((rod) => rod.carrier === undefined || !waiting.has(rod.carrier));
      // A rod to a part that moves is the one to follow; one to something still holds it in place.
      const rod = ready.find((one) => one.carrier !== undefined && poses.has(one.carrier)) ?? ready[0];
      if (rod === undefined) {
        left.push(joint);
        continue;
      }
      if (rods.length > 1) out.warn(joint.draft.where, `"${quoted(joint.draft.ref)}" has ${rods.length} rods; it follows one and the others are not kept to their length`);
      poses.set(joint.key, solveJoint(joint, rod, poses, frames, out));
      waiting.delete(joint.key);
    }
    if (left.length === pending.length) {
      for (const joint of left) out.leftOut(joint.draft.where, `"${quoted(joint.draft.ref)}" is fastened only to parts that are solved from it; it stays where drawn`);
      return;
    }
    pending = left;
  }
}
