import { unionBox } from "../figure/geometry.ts";
import { buildParts, type BodyPose } from "../figure/scene.ts";
import type { Part, Scene } from "../figure/types.ts";
import { LIMITS } from "../limits.ts";
import { quoted, type Report } from "../report.ts";
import type { Box, Pt } from "../svg.ts";
import type { BodyDraft, DriveDraft, DrivenDraft } from "./drive.ts";
import { bodyKey, type Lookup } from "./plan.ts";

/**
 * Physics: motion that comes from forces rather than from a formula or a mechanism. Parts with a `mass` are bodies
 * that fall under gravity, are pulled by springs, slowed by drag and friction, and bounce off each other and off
 * parts that are `fixed` (a floor, a wall); a `link` joined to a body is a rod that keeps its drawn length, or a
 * spring when it is given a `stiffness`. Circles spin and roll (friction turns them); boxes slide and fall but do not
 * turn. A fixed part drawn as a convex polygon is a slope bodies meet as it is drawn.
 *
 * The simulation runs when the figure is drawn, in fixed steps of a millisecond, and is sampled into the same poses
 * a formula gives: the player still receives only numbers. It uses only + − × ÷ and square roots, which every
 * platform computes alike, so the same spec gives the same frames everywhere. Each step: forces change the bodies'
 * speeds, the bodies move, rods and contacts put them back where they may be, their speeds are taken from how far
 * they went, and then a contact's bounce and friction change those speeds (position-based dynamics in small steps).
 */

/** Seconds of one step of the simulation. */
export const STEP = 0.001;
/** The fastest a body goes, m/s. */
const TOP_SPEED = 100;
/** Gravity (m/s²) and figure units to a metre, when the motion does not say. */
export const GRAVITY = 9.81;
export const SCALE = 10;
const BOUNCE = 0.5;
const FRICTION = 0.3;
/** The most pieces one step is cut into for a fast body. */
const MOST_PIECES = 64;
/** Rounds of putting rods back to their length in one step. */
const ROUNDS = 4;
/** How fast a spring may ring, as a fraction of a radian a step, for a step to follow it closely. */
const RING = 0.5;

/** A body in the simulation, in metres and seconds. A fixed one has no inverse mass and never moves. */
export interface SimBody {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** 1 / mass; 0 for a fixed part. */
  w: number;
  /** Its radius when it is a circle; a box otherwise. */
  radius?: number;
  /** Half its width and height (a circle's are its radius). */
  hw: number;
  hh: number;
  bounce: number;
  friction: number;
  drag: number;
  /** A fixed body drawn as a convex polygon: its corners and the outward unit normal of each side, in metres. */
  poly?: Outline;
  /** A circle's angle (radians, clockwise on the page) and its turning speed (radians a second). */
  a?: number;
  spin?: number;
}

export interface Outline {
  x: number[];
  y: number[];
  nx: number[];
  ny: number[];
}

/** Where a body was at a time of the run: its middle and, for a circle, the angle it has turned to. */
export type Sample = Pt & { a: number };

/** One end of a tie: a point on a body (offset from its middle), or a point that stays where it is. */
export type TieEnd = { body: number; dx: number; dy: number } | { at: Pt };

/** A rod (no stiffness: it keeps its length) or a spring between two ends. */
export interface SimTie {
  a: TieEnd;
  b: TieEnd;
  /** A rod's length, or a spring's natural length. */
  length: number;
  stiffness?: number;
  damping: number;
}

export interface World {
  bodies: SimBody[];
  ties: SimTie[];
  /** m/s², down. */
  gravity: number;
}

/** A touch between two bodies: the way from the first to the second, and how far they overlap; nothing if apart. */
function touch(a: SimBody, b: SimBody): { nx: number; ny: number; depth: number } | undefined {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  // Too far apart for their boxes to meet.
  if (Math.abs(dx) >= a.hw + b.hw || Math.abs(dy) >= a.hh + b.hh) return undefined;
  if (a.poly !== undefined || b.poly !== undefined) {
    const first = a.poly !== undefined;
    const found = outlineTouch((first ? a : b).poly!, first ? b : a);
    return found === undefined || first ? found : { nx: -found.nx, ny: -found.ny, depth: found.depth };
  }
  if (a.radius !== undefined && b.radius !== undefined) {
    const apart = Math.sqrt(dx * dx + dy * dy);
    const depth = a.radius + b.radius - apart;
    if (depth <= 0) return undefined;
    return apart > 1e-12 ? { nx: dx / apart, ny: dy / apart, depth } : { nx: 0, ny: 1, depth };
  }
  if (a.radius === undefined && b.radius === undefined) {
    const ox = a.hw + b.hw - Math.abs(dx);
    const oy = a.hh + b.hh - Math.abs(dy);
    return ox < oy ? { nx: dx < 0 ? -1 : 1, ny: 0, depth: ox } : { nx: 0, ny: dy < 0 ? -1 : 1, depth: oy };
  }
  // A circle and a box: the way is worked out from the box to the circle, and turned round when the box is second.
  const box = a.radius === undefined ? a : b;
  const circle = a.radius === undefined ? b : a;
  const sign = a.radius === undefined ? 1 : -1;
  const radius = circle.radius!;
  const cx = circle.x - box.x;
  const cy = circle.y - box.y;
  let found: { nx: number; ny: number; depth: number };
  if (Math.abs(cx) <= box.hw && Math.abs(cy) <= box.hh) {
    // Its middle is inside the box: out by the nearer side.
    const ox = box.hw - Math.abs(cx) + radius;
    const oy = box.hh - Math.abs(cy) + radius;
    found = ox < oy ? { nx: cx < 0 ? -1 : 1, ny: 0, depth: ox } : { nx: 0, ny: cy < 0 ? -1 : 1, depth: oy };
  } else {
    const ex = cx - Math.max(-box.hw, Math.min(box.hw, cx));
    const ey = cy - Math.max(-box.hh, Math.min(box.hh, cy));
    const apart = Math.sqrt(ex * ex + ey * ey);
    if (apart >= radius) return undefined;
    found = { nx: ex / apart, ny: ey / apart, depth: radius - apart };
  }
  return { nx: found.nx * sign, ny: found.ny * sign, depth: found.depth };
}

/** A circle or an upright box against a convex outline: the way from the outline out to it, and how far it is in. */
export function outlineTouch(poly: Outline, other: SimBody): { nx: number; ny: number; depth: number } | undefined {
  const count = poly.x.length;
  if (other.radius !== undefined) {
    const radius = other.radius;
    let best = -Infinity;
    let at = 0;
    for (let i = 0; i < count; i++) {
      const away = poly.nx[i]! * (other.x - poly.x[i]!) + poly.ny[i]! * (other.y - poly.y[i]!);
      if (away > best) {
        best = away;
        at = i;
      }
    }
    if (best >= radius) return undefined;
    if (best < 0) return { nx: poly.nx[at]!, ny: poly.ny[at]!, depth: radius - best };
    const next = (at + 1) % count;
    const ex = poly.x[next]! - poly.x[at]!;
    const ey = poly.y[next]! - poly.y[at]!;
    const along = ((other.x - poly.x[at]!) * ex + (other.y - poly.y[at]!) * ey) / (ex * ex + ey * ey);
    if (along >= 0 && along <= 1) return { nx: poly.nx[at]!, ny: poly.ny[at]!, depth: radius - best };
    const corner = along < 0 ? at : next;
    const cx = other.x - poly.x[corner]!;
    const cy = other.y - poly.y[corner]!;
    const apart = Math.sqrt(cx * cx + cy * cy);
    if (apart >= radius || apart < 1e-12) return apart < 1e-12 ? { nx: poly.nx[at]!, ny: poly.ny[at]!, depth: radius } : undefined;
    return { nx: cx / apart, ny: cy / apart, depth: radius - apart };
  }
  // An upright box: the way of least overlap among the outline's sides and the box's own two axes.
  let depth = Infinity;
  let nx = 0;
  let ny = 0;
  for (let i = 0; i < count; i++) {
    const sideX = poly.nx[i]!;
    const sideY = poly.ny[i]!;
    const reach = other.hw * Math.abs(sideX) + other.hh * Math.abs(sideY);
    const overlap = reach - (sideX * (other.x - poly.x[i]!) + sideY * (other.y - poly.y[i]!));
    if (overlap <= 0) return undefined;
    if (overlap < depth) {
      depth = overlap;
      nx = sideX;
      ny = sideY;
    }
  }
  let left = Infinity;
  let right = -Infinity;
  let top = Infinity;
  let bottom = -Infinity;
  for (let i = 0; i < count; i++) {
    left = Math.min(left, poly.x[i]!);
    right = Math.max(right, poly.x[i]!);
    top = Math.min(top, poly.y[i]!);
    bottom = Math.max(bottom, poly.y[i]!);
  }
  const toRight = right - (other.x - other.hw);
  const toLeft = other.x + other.hw - left;
  const toDown = bottom - (other.y - other.hh);
  const toUp = other.y + other.hh - top;
  if (toRight <= 0 || toLeft <= 0 || toDown <= 0 || toUp <= 0) return undefined;
  // The box's own axes, each way: the box is pushed right by `toRight`, left by `toLeft`, and so on.
  if (toRight < depth) [depth, nx, ny] = [toRight, 1, 0];
  if (toLeft < depth) [depth, nx, ny] = [toLeft, -1, 0];
  if (toDown < depth) [depth, nx, ny] = [toDown, 0, 1];
  if (toUp < depth) [depth, nx, ny] = [toUp, 0, -1];
  return { nx, ny, depth };
}

function endWeight(end: TieEnd, bodies: readonly SimBody[]): number {
  return "at" in end ? 0 : bodies[end.body]!.w;
}

/**
 * The work of one run, laid out once in flat arrays, so that a step makes nothing new. A tie's end is a body (its
 * index, and the end's offset from the body's middle) or, when the index is −1, a point that stays where it is.
 */
class Run {
  readonly n: number;
  readonly fx: Float64Array;
  readonly fy: Float64Array;
  /** Speeds at the start of the step, and after the forces, before anything put the bodies back. */
  readonly sx: Float64Array;
  readonly sy: Float64Array;
  readonly mx: Float64Array;
  readonly my: Float64Array;
  /** Where each body was at the start of the step. */
  readonly px: Float64Array;
  readonly py: Float64Array;
  /** By pair (i·n + j): 1 when the two are tied together and do not collide. */
  readonly tied: Uint8Array;
  readonly ties: number;
  readonly ta: Int32Array;
  readonly tb: Int32Array;
  readonly tax: Float64Array;
  readonly tay: Float64Array;
  readonly tbx: Float64Array;
  readonly tby: Float64Array;
  readonly length: Float64Array;
  /** A spring's stiffness, or −1 for a rod. */
  readonly stiffness: Float64Array;
  readonly damping: Float64Array;
  /** Each rod's line at the start of the step. */
  readonly lx: Float64Array;
  readonly ly: Float64Array;
  /** The contacts of a step: the pair, the way from the first to the second, the overlap, the speed they met at. */
  contacts = 0;
  readonly ci: Int32Array;
  readonly cj: Int32Array;
  readonly cnx: Float64Array;
  readonly cny: Float64Array;
  readonly depth: Float64Array;
  readonly met: Float64Array;

  constructor(world: World) {
    const n = world.bodies.length;
    const t = world.ties.length;
    const pairs = Math.max(1, (n * (n - 1)) / 2);
    this.n = n;
    this.ties = t;
    const bodies = (): Float64Array => new Float64Array(n);
    const ties = (): Float64Array => new Float64Array(t);
    const contacts = (): Float64Array => new Float64Array(pairs);
    this.fx = bodies();
    this.fy = bodies();
    this.sx = bodies();
    this.sy = bodies();
    this.mx = bodies();
    this.my = bodies();
    this.px = bodies();
    this.py = bodies();
    for (const body of world.bodies) {
      body.a ??= 0;
      body.spin ??= 0;
    }
    this.tax = ties();
    this.tay = ties();
    this.tbx = ties();
    this.tby = ties();
    this.length = ties();
    this.stiffness = ties();
    this.damping = ties();
    this.lx = ties();
    this.ly = ties();
    this.ta = new Int32Array(t);
    this.tb = new Int32Array(t);
    this.tied = new Uint8Array(n * n);
    world.ties.forEach((tie, k) => {
      for (const [end, index, x, y] of [[tie.a, this.ta, this.tax, this.tay], [tie.b, this.tb, this.tbx, this.tby]] as const) {
        index[k] = "at" in end ? -1 : end.body;
        x[k] = "at" in end ? end.at.x : end.dx;
        y[k] = "at" in end ? end.at.y : end.dy;
      }
      this.length[k] = tie.length;
      this.stiffness[k] = tie.stiffness ?? -1;
      this.damping[k] = tie.damping;
      const [a, b] = [this.ta[k]!, this.tb[k]!];
      if (a !== -1 && b !== -1) this.tied[Math.min(a, b) * n + Math.max(a, b)] = 1;
    });
    this.ci = new Int32Array(pairs);
    this.cj = new Int32Array(pairs);
    this.cnx = contacts();
    this.cny = contacts();
    this.depth = contacts();
    this.met = contacts();
  }
}

/** One step of `dt` seconds. The world's bodies are changed in place. */
function step(world: World, run: Run, dt: number): void {
  const bodies = world.bodies;
  const n = run.n;
  const { fx, fy, ta, tb, tax, tay, tbx, tby } = run;
  for (let k = 0; k < n; k++) {
    const body = bodies[k]!;
    fx[k] = 0;
    fy[k] = 0;
    run.sx[k] = body.vx;
    run.sy[k] = body.vy;
    run.px[k] = body.x;
    run.py[k] = body.y;
  }
  // Springs pull both ends toward their natural length, and their damping resists the ends' moving apart.
  for (let k = 0; k < run.ties; k++) {
    const stiffness = run.stiffness[k]!;
    if (stiffness < 0) continue;
    const a = ta[k]!;
    const b = tb[k]!;
    const ax = a === -1 ? tax[k]! : bodies[a]!.x + tax[k]!;
    const ay = a === -1 ? tay[k]! : bodies[a]!.y + tay[k]!;
    const bx = b === -1 ? tbx[k]! : bodies[b]!.x + tbx[k]!;
    const by = b === -1 ? tby[k]! : bodies[b]!.y + tby[k]!;
    const dx = bx - ax;
    const dy = by - ay;
    const length = Math.sqrt(dx * dx + dy * dy);
    if (length < 1e-12) continue;
    const nx = dx / length;
    const ny = dy / length;
    const rvx = (b === -1 ? 0 : bodies[b]!.vx) - (a === -1 ? 0 : bodies[a]!.vx);
    const rvy = (b === -1 ? 0 : bodies[b]!.vy) - (a === -1 ? 0 : bodies[a]!.vy);
    const force = stiffness * (length - run.length[k]!) + run.damping[k]! * (nx * rvx + ny * rvy);
    if (a !== -1) {
      fx[a] = fx[a]! + force * nx;
      fy[a] = fy[a]! + force * ny;
    }
    if (b !== -1) {
      fx[b] = fx[b]! - force * nx;
      fy[b] = fy[b]! - force * ny;
    }
  }
  for (let k = 0; k < n; k++) {
    const body = bodies[k]!;
    if (body.w !== 0) {
      body.vx += fx[k]! * body.w * dt;
      body.vy += (fy[k]! * body.w + world.gravity) * dt;
      // Drag (−drag·|v|·v), taken as a share of the speed so that it slows a body and never turns it round.
      let speed = Math.sqrt(body.vx * body.vx + body.vy * body.vy);
      if (body.drag > 0) {
        const keep = 1 / (1 + body.drag * speed * body.w * dt);
        body.vx *= keep;
        body.vy *= keep;
        speed *= keep;
      }
      if (speed > TOP_SPEED) {
        body.vx *= TOP_SPEED / speed;
        body.vy *= TOP_SPEED / speed;
      }
      body.x += body.vx * dt;
      body.y += body.vy * dt;
      body.a! += body.spin! * dt;
    }
    run.mx[k] = body.vx;
    run.my[k] = body.vy;
  }
  // Rods put their ends back at their length, each end moved in proportion to how light it is, along the line the
  // rod lay on at the start of the step (SHAKE): moved along the new line instead, a pendulum would slowly lose its
  // swing. A few rounds, so that rods joined in a chain all come right.
  let rods = false;
  for (let k = 0; k < run.ties; k++) {
    if (run.stiffness[k]! >= 0) continue;
    rods = true;
    const a = ta[k]!;
    const b = tb[k]!;
    run.lx[k] = (b === -1 ? tbx[k]! : run.px[b]! + tbx[k]!) - (a === -1 ? tax[k]! : run.px[a]! + tax[k]!);
    run.ly[k] = (b === -1 ? tby[k]! : run.py[b]! + tby[k]!) - (a === -1 ? tay[k]! : run.py[a]! + tay[k]!);
  }
  for (let round = 0; rods && round < ROUNDS; round++) {
    let worst = 0;
    for (let k = 0; k < run.ties; k++) {
      if (run.stiffness[k]! >= 0) continue;
      const a = ta[k]!;
      const b = tb[k]!;
      const wa = a === -1 ? 0 : bodies[a]!.w;
      const wb = b === -1 ? 0 : bodies[b]!.w;
      if (wa + wb === 0) continue;
      const dx = (b === -1 ? tbx[k]! : bodies[b]!.x + tbx[k]!) - (a === -1 ? tax[k]! : bodies[a]!.x + tax[k]!);
      const dy = (b === -1 ? tby[k]! : bodies[b]!.y + tby[k]!) - (a === -1 ? tay[k]! : bodies[a]!.y + tay[k]!);
      const length = Math.sqrt(dx * dx + dy * dy);
      const goal = run.length[k]!;
      worst = Math.max(worst, Math.abs(length - goal));
      const lx = run.lx[k]!;
      const ly = run.ly[k]!;
      const across = Math.sqrt(lx * lx + ly * ly);
      if (length < 1e-12 && across < 1e-12) continue;
      // How far to bring the ends together along the old line: the nearer root of |d − s·u| = length. Where the
      // old line can't reach (or there is none), along the new one.
      let ux = length < 1e-12 ? lx / across : dx / length;
      let uy = length < 1e-12 ? ly / across : dy / length;
      let shift = length - goal;
      if (across >= 1e-12) {
        const along = (dx * lx + dy * ly) / across;
        const room = along * along - length * length + goal * goal;
        if (room >= 0) {
          ux = lx / across;
          uy = ly / across;
          shift = along - Math.sqrt(room);
        }
      }
      const share = shift / (wa + wb);
      if (a !== -1 && wa !== 0) {
        bodies[a]!.x += ux * share * wa;
        bodies[a]!.y += uy * share * wa;
      }
      if (b !== -1 && wb !== 0) {
        bodies[b]!.x -= ux * share * wb;
        bodies[b]!.y -= uy * share * wb;
      }
    }
    if (worst < 1e-9) break;
  }
  // Bodies that overlap are pushed apart, each in proportion to how light it is.
  run.contacts = 0;
  for (let i = 0; i < n; i++) {
    const a = bodies[i]!;
    for (let j = i + 1; j < n; j++) {
      const b = bodies[j]!;
      const weight = a.w + b.w;
      if (weight === 0 || run.tied[i * n + j] === 1) continue;
      const found = touch(a, b);
      if (found === undefined) continue;
      const share = found.depth / weight;
      a.x -= found.nx * share * a.w;
      a.y -= found.ny * share * a.w;
      b.x += found.nx * share * b.w;
      b.y += found.ny * share * b.w;
      // How fast they met: their speeds at the start and the end of the step, taken at the moment in the step
      // they began to overlap, worked out from how far into each other they went.
      const first = -(found.nx * (run.sx[j]! - run.sx[i]!) + found.ny * (run.sy[j]! - run.sy[i]!));
      const last = -(found.nx * (run.mx[j]! - run.mx[i]!) + found.ny * (run.my[j]! - run.my[i]!));
      const closed = ((first + last) / 2) * dt;
      const into = closed > 1e-12 ? Math.max(0, Math.min(1, 1 - found.depth / closed)) : 0;
      const c = run.contacts++;
      run.ci[c] = i;
      run.cj[c] = j;
      run.cnx[c] = found.nx;
      run.cny[c] = found.ny;
      run.depth[c] = found.depth;
      run.met[c] = -(first + (last - first) * into);
    }
  }
  for (let k = 0; k < n; k++) {
    const body = bodies[k]!;
    if (body.w === 0) continue;
    body.vx = (body.x - run.px[k]!) / dt;
    body.vy = (body.y - run.py[k]!) / dt;
  }
  // A contact's bounce sends the bodies apart at a share of the speed they met at; a slow touch does not bounce.
  // Friction slows their sliding past each other by at most its coefficient times how hard they pressed together.
  const slow = 2 * Math.abs(world.gravity) * dt + 1e-9;
  for (let c = 0; c < run.contacts; c++) {
    const a = bodies[run.ci[c]!]!;
    const b = bodies[run.cj[c]!]!;
    const nx = run.cnx[c]!;
    const ny = run.cny[c]!;
    const depth = run.depth[c]!;
    const met = run.met[c]!;
    const weight = a.w + b.w;
    // The two bodies' speeds, and the speed of what touches at the contact: a circle's edge also moves with its turn.
    const turnA = a.radius !== undefined && a.w !== 0;
    const turnB = b.radius !== undefined && b.w !== 0;
    const rolling = (turnB ? b.spin! * b.radius! : 0) + (turnA ? a.spin! * a.radius! : 0);
    const rx = b.vx - a.vx;
    const ry = b.vy - a.vy;
    const normal = nx * rx + ny * ry;
    const bounce = Math.max(a.bounce, b.bounce);
    const wanted = met < -slow ? -bounce * met : 0;
    const change = wanted - normal;
    // A bounce began within the step: by its end the bodies are already apart by the bounce's share of the overlap.
    if (wanted > 0) {
      const share = (bounce * depth) / weight;
      a.x -= nx * share * a.w;
      a.y -= ny * share * a.w;
      b.x += nx * share * b.w;
      b.y += ny * share * b.w;
    }
    a.vx -= nx * change * (a.w / weight);
    a.vy -= ny * change * (a.w / weight);
    b.vx += nx * change * (b.w / weight);
    b.vy += ny * change * (b.w / weight);
    const tx = rx + ny * rolling - nx * normal;
    const ty = ry - nx * rolling - ny * normal;
    const sliding = Math.sqrt(tx * tx + ty * ty);
    if (sliding < 1e-12) continue;
    const friction = Math.sqrt(a.friction * b.friction);
    // A circle's turn adds to what a push at its edge moves: a disk has three times the mass it has when it only slides.
    const stiff = a.w * (turnA ? 3 : 1) + b.w * (turnB ? 3 : 1);
    const press = (depth / dt + Math.abs(change)) / weight;
    const push = Math.min(sliding / stiff, friction * press);
    const ux = tx / sliding;
    const uy = ty / sliding;
    a.vx += ux * push * a.w;
    a.vy += uy * push * a.w;
    b.vx -= ux * push * b.w;
    b.vy -= uy * push * b.w;
    const twist = nx * uy - ny * ux;
    if (turnA) a.spin! += (2 * a.w * push * twist) / a.radius!;
    if (turnB) b.spin! += (2 * b.w * push * twist) / b.radius!;
  }
}

/**
 * How many pieces a step of `dt` must be cut into so that no body gets past the middle of another it may meet: for
 * every pair that could meet within the step (their boxes, grown by how far each goes in it, overlap), enough that
 * between two looks they close by at most half the sum of their smaller half-sizes: one gets past the other's middle
 * only by closing further than that sum in a single look.
 */
function piecesFor(bodies: readonly SimBody[], dt: number): number {
  let pieces = 1;
  for (let i = 0; i < bodies.length; i++) {
    const a = bodies[i]!;
    const goes = Math.sqrt(a.vx * a.vx + a.vy * a.vy) * dt;
    for (let j = i + 1; j < bodies.length; j++) {
      const b = bodies[j]!;
      if (a.w + b.w === 0) continue;
      const closing = goes + Math.sqrt(b.vx * b.vx + b.vy * b.vy) * dt;
      if (Math.abs(b.x - a.x) >= a.hw + b.hw + closing || Math.abs(b.y - a.y) >= a.hh + b.hh + closing) continue;
      const reach = (Math.min(a.hw, a.hh) + Math.min(b.hw, b.hh)) / 2;
      if (reach > 0) pieces = Math.max(pieces, Math.ceil(closing / reach - 1e-9));
    }
  }
  return pieces;
}

/**
 * Runs the world for `seconds` and gives each body's middle at `samples` + 1 evenly spaced times, from the start to
 * the end. Each sample is reached in whole steps of at most a millisecond.
 */
export function simulate(world: World, seconds: number, samples: number, seen: { tooFast?: boolean } = {}): Sample[][] {
  const perSample = Math.max(1, Math.ceil(seconds / samples / STEP - 1e-9));
  const dt = seconds / samples / perSample;
  const run = new Run(world);
  const track = world.bodies.map((body): Sample[] => [{ x: body.x, y: body.y, a: body.a ?? 0 }]);
  // Steps a fast body is cut into, beyond the ordinary ones: at most this many over the whole run, to bound the work.
  let spare = Math.max(2 * samples * perSample, 60_000);
  for (let sample = 1; sample <= samples; sample++) {
    for (let k = 0; k < perSample; k++) {
      let pieces = piecesFor(world.bodies, dt);
      if (pieces > MOST_PIECES || pieces - 1 > spare) {
        seen.tooFast = true;
        pieces = Math.max(1, Math.min(MOST_PIECES, spare + 1));
      }
      pieces = Math.max(1, pieces);
      spare -= pieces - 1;
      for (let piece = 0; piece < pieces; piece++) step(world, run, dt / pieces);
    }
    world.bodies.forEach((body, index) => track[index]!.push({ x: body.x, y: body.y, a: body.a ?? 0 }));
  }
  return track;
}

// ---------------------------------------------------------------------------------------------------------------
// From a figure's motion to a world, and back to poses.

/** A part the motion makes physical: a body that moves, or a fixed one. */
interface Physical {
  draft: DrivenDraft;
  key: string;
  part: Part;
}

/** Whether a part's entry makes it a body (it has a mass or is fixed), rather than something driven by formulas. */
export function isPhysical(draft: DrivenDraft, part: Part): boolean {
  return part.link === undefined && (draft.body?.mass !== undefined || draft.body?.fixed === true);
}

/** Its shape for collisions, in the figure's units: a circle for a round ellipse, its bounding box for the rest. */
function shapeOf(part: Part, fixed: boolean, where: string, out: Report): { middle: Pt; radius?: number; hw: number; hh: number; poly?: Pt[] } | undefined {
  const shape = part.shape;
  if (shape.kind === "ellipse" && Math.abs(shape.rx - shape.ry) <= 1e-6 * Math.max(shape.rx, shape.ry)) {
    return { middle: { x: shape.cx, y: shape.cy }, radius: shape.rx, hw: shape.rx, hh: shape.rx };
  }
  const box = buildParts({ parts: [part], flows: [] }, { scale: 1, dx: 0, dy: 0 }, false)[0]?.box;
  if (box === undefined) return undefined;
  const found = { middle: { x: box.x + box.w / 2, y: box.y + box.h / 2 }, hw: box.w / 2, hh: box.h / 2 };
  if (shape.kind === "rect") return found;
  if (shape.kind === "poly" && fixed && shape.points.length > MOST_CORNERS) {
    out.note(where, `has more than ${MOST_CORNERS} corners: it collides as the box around it (a fixed, convex polygon of at most ${MOST_CORNERS} corners collides as drawn)`);
    return found;
  }
  const corners = withoutRepeats(shape.kind === "poly" ? shape.points : []);
  if (shape.kind === "poly" && fixed && isConvex(corners)) return { ...found, poly: corners };
  out.note(where, "is not a circle or an upright rectangle: it collides as the box around it (only a fixed, convex polygon of at most 32 corners, such as a ramp, collides as drawn)");
  return found;
}

/** Degrees in a radian. */
const DEGREES = 57.29577951308232;

/** The most corners a polygon may have to collide as drawn. */
const MOST_CORNERS = 32;

/** The points with a corner written twice in a row (or last and first) taken once. */
function withoutRepeats(points: readonly Pt[]): Pt[] {
  const kept = points.filter((p, i) => i === 0 || p.x !== points[i - 1]!.x || p.y !== points[i - 1]!.y);
  while (kept.length > 1 && kept[0]!.x === kept[kept.length - 1]!.x && kept[0]!.y === kept[kept.length - 1]!.y) kept.pop();
  return kept;
}

/**
 * Whether the points are the corners of a convex polygon, whichever way round they go: no corner twice, an area, and
 * every corner on the same side of (or on) every side. A star, or a polygon wound twice, fails; so does a repeated corner.
 */
function isConvex(points: readonly Pt[]): boolean {
  const count = points.length;
  if (count < 3) return false;
  let area = 0;
  for (let i = 0; i < count; i++) {
    const p = points[i]!;
    const q = points[(i + 1) % count]!;
    area += p.x * q.y - q.x * p.y;
    for (let j = i + 1; j < count; j++) if (p.x === points[j]!.x && p.y === points[j]!.y) return false;
  }
  if (Math.abs(area) <= 1e-9) return false;
  for (let i = 0; i < count; i++) {
    const p = points[i]!;
    const q = points[(i + 1) % count]!;
    for (let j = 0; j < count; j++) {
      const side = (q.x - p.x) * (points[j]!.y - p.y) - (q.y - p.y) * (points[j]!.x - p.x);
      if (side * area < 0) return false;
    }
  }
  return true;
}

/** A convex polygon's outline in metres, with each side's outward normal. */
export function outlineOf(points: readonly Pt[], scale: number): Outline {
  const count = points.length;
  const x = points.map((p) => p.x / scale);
  const y = points.map((p) => p.y / scale);
  let area = 0;
  for (let i = 0; i < count; i++) area += x[i]! * y[(i + 1) % count]! - x[(i + 1) % count]! * y[i]!;
  const nx: number[] = [];
  const ny: number[] = [];
  for (let i = 0; i < count; i++) {
    const ex = x[(i + 1) % count]! - x[i]!;
    const ey = y[(i + 1) % count]! - y[i]!;
    const length = Math.sqrt(ex * ex + ey * ey) || 1;
    nx.push((area > 0 ? ey : -ey) / length);
    ny.push((area > 0 ? -ex : ex) / length);
  }
  return { x, y, nx, ny };
}

const IGNORED_ON_BODY = "moves under forces: its move, turn, grow, slide and swing are ignored";

/**
 * Plans the physics of an illustration's motion: the bodies, the fixed parts and the ties between them, simulated
 * through one period and sampled into `poses` (by body key) at `frames` + 1 times, each moving body's key added to
 * `carry`. A body that leaves the picture and doesn't come back has the frame it leaves at set in `left`, so the
 * figure is not framed to follow it. Returns whether anything was simulated. `poses` already holds the bodies moved by formulas, and `joints`
 * the keys of those solved from their rods: a tie to one of those is not physics.
 */
export function planPhysics(
  drive: DriveDraft,
  scene: Scene,
  lookup: Lookup,
  frames: number,
  poses: Map<string, BodyPose[]>,
  joints: ReadonlySet<string>,
  carry: Set<string>,
  left: Map<string, number>,
  out: Report,
): boolean {
  const physical: Physical[] = [];
  /** By the index of a link part: what makes it a spring. */
  const springs = new Map<number, { draft: DrivenDraft; body: BodyDraft }>();
  for (const draft of drive.parts) {
    const body = draft.body;
    if (body === undefined) continue;
    const target = lookup(draft.ref);
    if (target === undefined) continue;
    if (target.part === undefined) {
      out.warn(draft.where, "is a flow: it has no mass and nothing hits it; its physics is ignored");
      continue;
    }
    const part = scene.parts[target.part]!;
    if (part.link !== undefined) {
      if (body.stiffness !== undefined) springs.set(target.part, { draft, body });
      else if (body.length !== undefined || body.damping !== undefined || body.bounce !== undefined || body.friction !== undefined || body.drag !== undefined) {
        out.warn(draft.where, 'is a rod: it keeps its drawn length (draw it as long as it should be); its length, damping, bounce, friction and drag are ignored; give it a "stiffness" to make it a spring');
      }
      if (body.mass !== undefined || body.fixed !== undefined || body.velocity !== undefined) {
        out.warn(draft.where, "is a link: a rod, or a spring with \"stiffness\"; its mass, velocity and fixed are ignored");
      }
      continue;
    }
    if (!isPhysical(draft, part)) {
      out.leftOut(draft.where, 'has no "mass": give it one to make it move under forces, or "fixed": true for something bodies hit; its physics is ignored');
      continue;
    }
    if (body.stiffness !== undefined || body.damping !== undefined || body.length !== undefined) out.warn(draft.where, "is not a link: stiffness, damping and length are a spring's; ignored");
    if (draft.move !== undefined || draft.turn !== undefined || draft.grow !== undefined || draft.slide !== undefined || draft.swing !== undefined) out.warn(draft.where, IGNORED_ON_BODY);
    if (poses.has(target.key) || joints.has(target.key)) {
      out.warn(draft.where, "is part of a body another entry already moves by formulas or a rod (parts fused together move as one); its physics is ignored");
      continue;
    }
    if (physical.some((one) => one.key === target.key)) {
      out.warn(draft.where, "is part of a body another entry already makes physical (parts fused together move as one); ignored");
      continue;
    }
    if (physical.length >= LIMITS.bodies) {
      out.leftOut(draft.where, `is one body too many: at most ${LIMITS.bodies} bodies, moving and fixed; left out`);
      continue;
    }
    if (body.fixed === true && body.mass !== undefined) out.warn(draft.where, "is fixed: it never moves, so its mass is ignored");
    physical.push({ draft, key: target.key, part });
  }
  if (!physical.some((one) => one.draft.body?.fixed !== true)) {
    if (physical.length > 0 || springs.size > 0) out.note("motion.parts", 'nothing has a "mass", so nothing moves under forces');
    return false;
  }
  const scale = drive.scale ?? SCALE;
  const bodies: SimBody[] = [];
  const middles: Pt[] = [];
  const keys: string[] = [];
  /** The entry each body is from, in the bodies' order. */
  const owners: Physical[] = [];
  for (const one of physical) {
    const shape = shapeOf(one.part, one.draft.body?.fixed === true, one.draft.where, out);
    if (shape === undefined) continue;
    const body = one.draft.body!;
    const fixed = body.fixed === true;
    bodies.push({
      x: shape.middle.x / scale,
      y: shape.middle.y / scale,
      vx: fixed ? 0 : (body.velocity?.x ?? 0),
      vy: fixed ? 0 : (body.velocity?.y ?? 0),
      w: fixed ? 0 : 1 / body.mass!,
      ...(shape.radius === undefined ? {} : { radius: shape.radius / scale }),
      ...(shape.poly === undefined ? {} : { poly: outlineOf(shape.poly, scale) }),
      hw: shape.hw / scale,
      hh: shape.hh / scale,
      bounce: body.bounce ?? (fixed ? 0 : BOUNCE),
      friction: body.friction ?? FRICTION,
      drag: fixed ? 0 : (body.drag ?? 0),
    });
    middles.push(shape.middle);
    keys.push(one.key);
    owners.push(one);
  }
  const ties = tiesOf(scene, keys, middles, bodies, springs, scale, poses, joints, out);
  bodies.forEach((body, i) => {
    if (body.w === 0) return;
    const inside = bodies.findIndex((other, j) => j !== i && (other.w === 0 || j < i) && (touch(body, other)?.depth ?? 0) > 1e-9);
    if (inside !== -1) out.note(owners[i]!.draft.where, `starts overlapping "${quoted(owners[inside]!.draft.ref)}" and is pushed out at once: draw it clear (a floor and walls are parts of their own)`);
  });
  const world: World = { bodies, ties, gravity: drive.gravity ?? GRAVITY };
  const seen: { tooFast?: boolean } = {};
  const track = simulate(world, drive.period, frames, seen);
  if (seen.tooFast) out.note("motion.parts", "a body moves too fast for its size, or for the thinnest part it may hit, to be followed every step: it may pass through; make the thin parts thicker, the speeds lower or the scale smaller");
  const reach = LIMITS.coordMax - LIMITS.coordMin;
  const picture = pictureOf(scene);
  const held = heldOf(bodies, ties);
  const within = (value: number): number => Math.max(-reach, Math.min(reach, value));
  bodies.forEach((body, index) => {
    if (body.w === 0) return;
    const path = track[index]!;
    const start = path[0]!;
    const list: BodyPose[] = path.map((at) => ({ dx: within((at.x - start.x) * scale), dy: within((at.y - start.y) * scale), rot: body.radius === undefined ? 0 : at.a * DEGREES, scale: 1 }));
    let last = list.length - 1;
    while (last > 0 && !held[index] && !inside(picture, { x: middles[index]!.x + list[last]!.dx, y: middles[index]!.y + list[last]!.dy })) last--;
    if (last < list.length - 1) {
      left.set(keys[index]!, last + 1);
      out.note(owners[index]!.draft.where, `leaves the picture at t = ${Math.round(((last + 1) / frames) * 1000) / 1000} and doesn't come back: give it a floor or a wall ("fixed": true) to stop against`);
    }
    poses.set(keys[index]!, list);
    carry.add(keys[index]!);
  });
  return true;
}

/** How far past the drawing a body may go and still be framed: a weight hanging a little low, not a body falling away. */
const ROOM = 30;

/** The canvas a figure is drawn on, 0–100 wide and 60 high, widened to hold every part as drawn, with `ROOM` around it. */
function pictureOf(scene: Scene): Box {
  let box: Box = { x: 0, y: 0, w: 100, h: 60 };
  for (const part of buildParts(scene, { scale: 1, dx: 0, dy: 0 }, false)) if (part.filled.length > 0) box = unionBox(box, part.box);
  return { x: box.x - ROOM, y: box.y - ROOM, w: box.w + 2 * ROOM, h: box.h + 2 * ROOM };
}

/** By body: whether rods and springs tie it, through other bodies or not, to something fixed: it never falls away. */
function heldOf(bodies: readonly SimBody[], ties: readonly SimTie[]): boolean[] {
  const held = bodies.map((body) => body.w === 0);
  for (const tie of ties) {
    for (const [one, other] of [[tie.a, tie.b], [tie.b, tie.a]] as const) if ("body" in one && !("body" in other)) held[one.body] = true;
  }
  let grew = true;
  while (grew) {
    grew = false;
    for (const tie of ties) {
      if (!("body" in tie.a) || !("body" in tie.b) || held[tie.a.body] === held[tie.b.body]) continue;
      held[tie.a.body] = held[tie.b.body] = true;
      grew = true;
    }
  }
  return held;
}

function inside(box: Box, at: Pt): boolean {
  return at.x >= box.x && at.x <= box.x + box.w && at.y >= box.y && at.y <= box.y + box.h;
}

/** The rods and springs: every link with a moving body at one end at least. */
function tiesOf(
  scene: Scene,
  keys: readonly string[],
  middles: readonly Pt[],
  bodies: readonly SimBody[],
  springs: ReadonlyMap<number, { draft: DrivenDraft; body: BodyDraft }>,
  scale: number,
  poses: ReadonlyMap<string, BodyPose[]>,
  joints: ReadonlySet<string>,
  out: Report,
): SimTie[] {
  const ties: SimTie[] = [];
  const used = new Set<number>();
  const softened: { tie: SimTie; draft: DrivenDraft }[] = [];
  scene.parts.forEach((part, index) => {
    const link = part.link;
    if (link === undefined || part.variantOf !== undefined) return;
    const ends = [link.from, link.to].map((end) => {
      const key = end.part === undefined ? undefined : bodyKey(scene.parts, end.part);
      const body = key === undefined ? -1 : keys.indexOf(key);
      return { end, key, body };
    });
    const moving = ends.filter((one) => one.body !== -1 && bodies[one.body]!.w > 0);
    if (moving.length === 0) return;
    // A link to a part solved from its rods belongs to the linkage, which follows the body.
    if (ends.some((one) => one.key !== undefined && joints.has(one.key))) {
      if (springs.has(index)) {
        used.add(index);
        out.warn(springs.get(index)!.draft.where, "is fastened to a part that slides or swings to follow its rod: it is drawn between them, and is not a spring");
      }
      return;
    }
    if (ends[0]!.key !== undefined && ends[0]!.key === ends[1]!.key) return;
    const where = springs.get(index)?.draft.where ?? `parts[${index}]`;
    if (ties.length >= LIMITS.ties) {
      out.leftOut(where, `is one rod or spring too many: at most ${LIMITS.ties}; left out`);
      return;
    }
    const tieEnds = ends.map((one): TieEnd => {
      if (one.body !== -1) return { body: one.body, dx: (one.end.at.x - middles[one.body]!.x) / scale, dy: (one.end.at.y - middles[one.body]!.y) / scale };
      if (one.key !== undefined && poses.has(one.key)) out.warn(where, "is fastened to a part moved by formulas: physics holds that end where it is drawn");
      return { at: { x: one.end.at.x / scale, y: one.end.at.y / scale } };
    });
    const lx = link.to.at.x - link.from.at.x;
    const ly = link.to.at.y - link.from.at.y;
    const drawn = Math.sqrt(lx * lx + ly * ly) / scale;
    const spring = springs.get(index);
    used.add(index);
    if (spring === undefined) {
      ties.push({ a: tieEnds[0]!, b: tieEnds[1]!, length: drawn, damping: 0 });
      return;
    }
    const tie: SimTie = { a: tieEnds[0]!, b: tieEnds[1]!, length: spring.body.length === undefined ? drawn : spring.body.length / scale, stiffness: spring.body.stiffness!, damping: spring.body.damping ?? 0 };
    ties.push(tie);
    softened.push({ tie, draft: spring.draft });
  });
  soften(softened, bodies, out);
  for (const [index, spring] of springs) if (!used.has(index)) out.leftOut(spring.draft.where, `"${quoted(spring.draft.ref)}" joins no body with a mass: a spring moves nothing here`);
  return ties;
}

/**
 * Springs stiffer, or more damped, than a step can follow are softened to what it can, with a word. What a step
 * can follow is a body's total over every spring on it (each spring weighed by how light its two ends are), so
 * several springs on one body are softened together, by the same share.
 */
function soften(springs: readonly { tie: SimTie; draft: DrivenDraft }[], bodies: readonly SimBody[], out: Report): void {
  const stiffest = (RING / STEP) * (RING / STEP);
  const most = RING / STEP;
  const weightOf = (tie: SimTie): number => endWeight(tie.a, bodies) + endWeight(tie.b, bodies);
  const totals = bodies.map(() => ({ stiffness: 0, damping: 0 }));
  for (const { tie } of springs) {
    for (const end of [tie.a, tie.b]) {
      if ("at" in end) continue;
      totals[end.body]!.stiffness += tie.stiffness! * weightOf(tie);
      totals[end.body]!.damping += tie.damping * weightOf(tie);
    }
  }
  for (const { tie, draft } of springs) {
    let stiffShare = 1;
    let dampShare = 1;
    for (const end of [tie.a, tie.b]) {
      if ("at" in end) continue;
      const total = totals[end.body]!;
      if (total.stiffness > stiffest) stiffShare = Math.min(stiffShare, stiffest / total.stiffness);
      if (total.damping > most) dampShare = Math.min(dampShare, most / total.damping);
    }
    if (stiffShare < 1) {
      out.note(draft.where, `is too stiff for its masses to follow (${tie.stiffness} N/m); ${Math.round(tie.stiffness! * stiffShare)} N/m used`);
      tie.stiffness = tie.stiffness! * stiffShare;
    }
    if (dampShare < 1) {
      out.note(draft.where, `is damped more than its masses can follow (${tie.damping} N·s/m); ${Math.round(tie.damping * dampShare)} N·s/m used`);
      tie.damping *= dampShare;
    }
  }
}
