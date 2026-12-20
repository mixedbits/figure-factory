import type { Pt } from "../svg.ts";
import type { CyclePlan } from "./cycle.ts";
import type { LinkPoint, MarkInfo, Marks } from "./marks.ts";
import { type Action, FADE, flat, HOME, type KeyState, leaderSwing, POSE, type PoseState, posed, round, round3 } from "./timeline.ts";

/**
 * From a cycle's plan to the loop the player plays: for every marked thing that moves, its pose at each frame of the
 * cycle in pixels, and for everything that comes and goes, its opacity through the cycle. What follows a part (its
 * label's leader, a rod on it, what is clipped inside it) is worked out here frame by frame, as the timeline does it
 * for a step. The player interpolates between frames in a straight line and needs nothing else.
 *
 *   [POSE, key, 0, period, 0, originX, originY, …poses]   one pose per frame, from t = 0 to t = 1, evenly spaced
 *   [FADE, key, t, opacity, t, opacity, …]                 times from 0 to 1, in order
 */

export interface TimelineLoop {
  /** Milliseconds of one cycle. */
  p: number;
  /** Whether it plays again and again. */
  r: boolean;
  /** The time a still shows, from 0 to 1. */
  s: number;
  a: Action[];
  /** The phases: from, to and caption. */
  ph: [number, number, string][];
}

function inPixels(pose: PoseState, unit: number): PoseState {
  return { dx: pose.dx * unit, dy: pose.dy * unit, rot: pose.rot, scale: pose.scale };
}

function isStill(poses: readonly number[]): boolean {
  for (let k = 0; k < poses.length; k += 5) {
    if (poses[k] !== 0 || poses[k + 1] !== 0 || poses[k + 2] !== 0 || poses[k + 3] !== 1 || poses[k + 4] !== 1) return false;
  }
  return true;
}

class LoopBuilder {
  private readonly marks: Marks;
  private readonly cycle: CyclePlan;
  /** The pose of each moving key at each frame, in pixels. */
  private readonly poses = new Map<string, PoseState[]>();
  readonly actions: Action[] = [];

  constructor(cycle: CyclePlan, marks: Marks) {
    this.marks = marks;
    this.cycle = cycle;
    for (const [key, list] of cycle.poses) this.poses.set(key, list.map((pose) => inPixels(pose, marks.unit)));
  }

  private poseAt(key: string | undefined, frame: number): PoseState {
    if (key === undefined) return HOME;
    return this.poses.get(key)?.[frame] ?? HOME;
  }

  /** Where a rod's end rides: the pose of what it is on, but a body moved by physics only travels (its rods stay put on it). */
  private travelAt(key: string, frame: number): PoseState {
    const pose = this.poseAt(key, frame);
    return this.cycle.carry.has(key) ? { ...pose, rot: 0, scale: 1 } : pose;
  }

  private add(key: string, origin: Pt, poses: number[]): void {
    if (isStill(poses)) return;
    this.actions.push([POSE, key, 0, this.cycle.period, 0, round(origin.x), round(origin.y), ...poses]);
  }

  /** Each moving part, with what it carries: a clip it holds, its label's leader. */
  parts(): void {
    const carried = new Map<string, MarkInfo[]>();
    for (const info of this.marks.infos.values()) {
      if (info.carrier === undefined) continue;
      carried.set(info.carrier, [...(carried.get(info.carrier) ?? []), info]);
    }
    for (const [key, poses] of this.poses) {
      const info = this.marks.infos.get(key);
      if (info === undefined) continue;
      const origin = info.origin ?? { x: 0, y: 0 };
      this.add(key, origin, poses.flatMap(flat));
      for (const follower of carried.get(key) ?? []) {
        const leader = follower.leader;
        if (leader === undefined) {
          this.add(follower.key, origin, poses.flatMap(flat));
          continue;
        }
        // A body moved by physics only travels: its label goes along, text and leader, as drawn.
        if (this.cycle.carry.has(key)) {
          const text = follower.key.replace(/^l/, "c");
          // The label goes where the body goes but does not turn with it.
          const travel = poses.flatMap((pose) => flat({ ...pose, rot: 0, scale: 1 }));
          for (const one of [follower.key, text]) {
            if (!this.marks.infos.has(one)) continue;
            this.add(one, origin, travel);
            this.fadeAsItLeaves(key, one);
          }
          continue;
        }
        const middle = { x: origin.x, y: origin.y + leader.lift };
        if (Math.hypot(leader.to.x - leader.from.x, leader.to.y - leader.from.y) < 1) continue;
        this.add(follower.key, leader.from, poses.flatMap((pose) => leaderSwing(leader, posed(leader.to, middle, pose))));
      }
    }
  }

  /** A label carried by a body that leaves the drawing for good: it fades out as the body goes, as it is cut off at the frame. */
  private fadeAsItLeaves(body: string, key: string): void {
    const left = this.cycle.left.get(body);
    if (left === undefined || this.cycle.fades.has(body)) return;
    const info = this.marks.infos.get(key)!;
    this.actions.push([FADE, info.wrapper ?? key, 0, 1, round3((left - 1) / this.cycle.frames), 1, round3(left / this.cycle.frames), 0, 1, 0]);
  }

  /** Where one end of a rod is at a frame: on the part it is on, moved by that part and by what holds it. */
  private endAt(end: LinkPoint, frame: number): Pt {
    if (end.on === undefined) return end.at;
    const origin = this.marks.infos.get(end.on)?.origin ?? end.at;
    const own = posed(end.at, origin, this.travelAt(end.on, frame));
    if (end.within === undefined) return own;
    const holder = this.marks.infos.get(end.within)?.origin ?? end.at;
    return posed(own, holder, this.travelAt(end.within, frame));
  }

  /** Every rod with an end on something that moves: carried to its first end, turned and stretched to its second. */
  links(): void {
    for (const info of this.marks.infos.values()) {
      const link = info.link;
      if (link === undefined) continue;
      const ends = [link.from.on, link.from.within, link.to.on, link.to.within];
      if (!ends.some((key) => key !== undefined && this.poses.has(key))) continue;
      const home = Math.atan2(link.to.at.y - link.from.at.y, link.to.at.x - link.from.at.x);
      const length = Math.hypot(link.to.at.x - link.from.at.x, link.to.at.y - link.from.at.y);
      if (length < 0.5) continue;
      const leaders = [...this.marks.infos.values()].filter((other) => other.carrier === link.inner && other.leader !== undefined);
      const carry: number[] = [];
      const stretch: number[] = [];
      const swings: number[][] = leaders.map(() => []);
      let turned = 0;
      for (let frame = 0; frame <= this.cycle.frames; frame++) {
        const from = this.endAt(link.from, frame);
        const to = this.endAt(link.to, frame);
        const angle = Math.atan2(to.y - from.y, to.x - from.x);
        const degrees = ((angle - home) * 180) / Math.PI;
        // The turn nearest the one before: a rod never swings the long way round between two frames.
        turned += ((((degrees - turned) % 360) + 540) % 360) - 180;
        const reach = Math.hypot(to.x - from.x, to.y - from.y) / length;
        carry.push(round(from.x - link.from.at.x), round(from.y - link.from.at.y), round(turned), 1, 1);
        stretch.push(0, 0, 0, round3(Math.max(0.02, reach)), 1);
        leaders.forEach((follower, k) => {
          const leader = follower.leader!;
          const spot = { x: leader.to.x - link.from.at.x, y: leader.to.y - leader.lift - link.from.at.y };
          const along = (spot.x * Math.cos(home) + spot.y * Math.sin(home)) * reach;
          const aside = -spot.x * Math.sin(home) + spot.y * Math.cos(home);
          const end = {
            x: from.x + along * Math.cos(angle) - aside * Math.sin(angle),
            y: from.y + along * Math.sin(angle) + aside * Math.cos(angle) + leader.lift,
          };
          swings[k]!.push(...leaderSwing(leader, end));
        });
      }
      this.add(info.key, link.from.at, carry);
      this.add(link.inner, link.from.at, stretch);
      leaders.forEach((follower, k) => this.add(follower.key, follower.leader!.from, swings[k]!));
    }
  }

  /** Everything that comes and goes, with its label and leader. */
  fades(): void {
    const followers = new Map<string, MarkInfo[]>();
    for (const info of this.marks.infos.values()) {
      if (info.parent === undefined) continue;
      followers.set(info.parent, [...(followers.get(info.parent) ?? []), info]);
    }
    const faded = new Set<string>();
    const fade = (key: string, times: readonly [number, number][]): void => {
      const info = this.marks.infos.get(key);
      if (info === undefined) return;
      const own = info.wrapper ?? key;
      if (faded.has(own)) return;
      faded.add(own);
      this.actions.push([FADE, own, ...times.flat()]);
    };
    for (const [key, times] of this.cycle.fades) {
      fade(key, times);
      for (const follower of followers.get(key) ?? []) fade(follower.key, times);
    }
  }
}

/** The loop of a cycle, worked out from where the draw noted everything in `marks`. */
export function buildLoop(cycle: CyclePlan, marks: Marks): TimelineLoop {
  const builder = new LoopBuilder(cycle, marks);
  builder.parts();
  builder.links();
  builder.fades();
  return {
    p: cycle.period,
    r: cycle.repeat,
    s: cycle.still,
    a: builder.actions,
    ph: cycle.phases.map((phase) => [phase.from, phase.to, phase.caption]),
  };
}

/** How a list of (time, value) pairs stands at `t`: in a straight line between the two either side. */
function between(pairs: readonly number[], t: number): number {
  if (pairs.length < 2) return 1;
  let k = 0;
  while (k + 2 < pairs.length && pairs[k + 2]! <= t) k += 2;
  const [at, value] = [pairs[k]!, pairs[k + 1]!];
  if (t <= at || k + 3 >= pairs.length) return value;
  const [next, then] = [pairs[k + 2]!, pairs[k + 3]!];
  return next > at ? value + ((then - value) * (t - at)) / (next - at) : then;
}

/** How everything stands at time `t` of the loop (0 to 1), for a still. The player interpolates the same way. */
export function loopStateAt(loop: TimelineLoop, t: number): Map<string, KeyState> {
  const states = new Map<string, KeyState>();
  const of = (key: string): KeyState => {
    let state = states.get(key);
    if (state === undefined) states.set(key, (state = { opacity: 1 }));
    return state;
  };
  const time = Math.max(0, Math.min(1, t));
  for (const action of loop.a) {
    const key = String(action[1]);
    if (action[0] === FADE) of(key).opacity = between(action.slice(2).map(Number), time);
    if (action[0] !== POSE) continue;
    const poses = action.slice(7).map(Number);
    const frames = poses.length / 5 - 1;
    if (frames < 1) continue;
    const at = time * frames;
    const k = Math.min(frames - 1, Math.floor(at));
    const part = at - k;
    const pose = [0, 1, 2, 3, 4].map((m) => poses[k * 5 + m]! + (poses[(k + 1) * 5 + m]! - poses[k * 5 + m]!) * part);
    of(key).pose = [Number(action[5]), Number(action[6]), ...pose.map((value, m) => (m < 3 ? round(value) : round3(value)))];
  }
  return states;
}

/** The time of the loop a still of phase `phase` (from 1) shows: its middle; 0 or past the last, the loop's still. */
export function stillTime(loop: TimelineLoop, phase: number | undefined): number {
  const chosen = phase === undefined ? undefined : loop.ph[phase - 1];
  if (chosen === undefined) return loop.s;
  return (chosen[0] + chosen[1]) / 2;
}
