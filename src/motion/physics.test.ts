import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { renderFigure, type RenderResult } from "../index.ts";
import { outlineOf, outlineTouch, STEP, simulate, type SimBody, type World } from "./physics.ts";

/** Physics: motion from forces, simulated when the figure is drawn, checked against solutions worked out apart. */

const G = 9.81;
const R = <T>(count: number, make: (index: number) => T): T[] => Array.from({ length: count }, (_, index) => make(index));

function body(extra: Partial<SimBody> & Pick<SimBody, "x" | "y">): SimBody {
  return { vx: 0, vy: 0, w: 1, hw: 0.1, hh: 0.1, radius: 0.1, bounce: 0, friction: 0, drag: 0, ...extra };
}

const floor = (y: number): SimBody => ({ x: 0, y: y + 1, vx: 0, vy: 0, w: 0, hw: 100, hh: 1, bounce: 0, friction: 0.3, drag: 0 });

/** The values of a list that are higher than both neighbours: the tops of a path's swings or bounces. */
function peaks(values: readonly number[]): number[] {
  const found: number[] = [];
  for (let k = 1; k < values.length - 1; k++) if (values[k]! > values[k - 1]! && values[k]! >= values[k + 1]!) found.push(values[k]!);
  return found;
}

function within(actual: number, expected: number, share = 0.02): void {
  expect(Math.abs(actual - expected), `${actual} against ${expected}`).toBeLessThanOrEqual(Math.abs(expected) * share);
}

describe("the simulator, against solutions worked out apart", () => {
  it("a ball dropped on a floor bounces lower each time, each top a bounce² of the one before", () => {
    // Its middle starts 2 m above where it rests on the floor (the floor's top at y = 0, the ball 0.1 m across).
    const world: World = { bodies: [body({ x: 0, y: -2.1, bounce: 0.8 }), floor(0)], ties: [], gravity: G };
    const samples = 6000;
    const track = simulate(world, 6, samples)[0]!;
    const heights = track.map((at) => -(at.y + 0.1));
    const tops = peaks(heights).filter((height) => height > 0.01);
    expect(tops.length).toBeGreaterThanOrEqual(4);
    tops.slice(0, 4).forEach((top, n) => within(top, 2 * 0.8 ** (2 * (n + 1))));
    for (let n = 1; n < tops.length; n++) expect(tops[n]!).toBeLessThan(tops[n - 1]!);
    // It comes to rest on the floor and stays there.
    expect(Math.abs(heights[heights.length - 1]!)).toBeLessThan(0.002);
  });

  it("two blocks collide and keep their momentum: bouncing apart, and moving on together", () => {
    for (const bounce of [1, 0.5, 0]) {
      // A 1 kg block at 2 m/s meets a 3 kg block at rest, with nothing else acting on them.
      const a = { ...body({ x: 0, y: 0, vx: 2, w: 1, bounce }), radius: undefined, hw: 0.2, hh: 0.2 };
      const b = { ...body({ x: 1, y: 0, w: 1 / 3, bounce }), radius: undefined, hw: 0.2, hh: 0.2 };
      const world: World = { bodies: [a, b], ties: [], gravity: 0 };
      simulate(world, 1.5, 300);
      const [one, two] = world.bodies;
      within(one!.vx * 1 + two!.vx * 3, 2);
      // From the equations of a collision with that coefficient of restitution.
      const after1 = (1 * 2 - 3 * bounce * 2) / 4;
      const after2 = (1 * 2 + 1 * bounce * 2) / 4;
      expect(Math.abs(one!.vx - after1)).toBeLessThanOrEqual(0.02 * 2);
      within(two!.vx, after2);
      expect(Math.abs(one!.vy) + Math.abs(two!.vy)).toBeLessThan(1e-9);
    }
  });

  it("a damped spring rings down and settles, as the equation of a damped oscillator says", () => {
    // 0.5 kg on a spring of 20 N/m with 0.4 N·s/m, fixed at its other end, pushed off at 1 m/s.
    const m = 0.5;
    const k = 20;
    const c = 0.4;
    const mass = body({ x: 1, y: 0, vx: 1, w: 1 / m });
    const world: World = { bodies: [mass], ties: [{ a: { at: { x: 0, y: 0 } }, b: { body: 0, dx: 0, dy: 0 }, length: 1, stiffness: k, damping: c }], gravity: 0 };
    const seconds = 20;
    const samples = 2000;
    const track = simulate(world, seconds, samples)[0]!;
    const omega = Math.sqrt(k / m);
    const zeta = c / (2 * Math.sqrt(k * m));
    const ringing = omega * Math.sqrt(1 - zeta * zeta);
    const amplitude = 1 / ringing;
    let worst = 0;
    track.forEach((at, index) => {
      const t = (index / samples) * seconds;
      const exact = 1 + amplitude * Math.exp(-zeta * omega * t) * Math.sin(ringing * t);
      worst = Math.max(worst, Math.abs(at.x - exact));
    });
    expect(worst).toBeLessThanOrEqual(0.02 * amplitude);
    expect(Math.abs(track[track.length - 1]!.x - 1)).toBeLessThan(0.01 * amplitude);
  });

  it("a pendulum swung wide takes longer than the small-swing formula, as long as the exact period", () => {
    const length = 1;
    for (const degrees of [10, 90, 150]) {
      const angle = (degrees * Math.PI) / 180;
      const bob = body({ x: length * Math.sin(angle), y: length * Math.cos(angle) });
      const world: World = { bodies: [bob], ties: [{ a: { at: { x: 0, y: 0 } }, b: { body: 0, dx: 0, dy: 0 }, length, damping: 0 }], gravity: G };
      const seconds = 12;
      const samples = 12_000;
      // Its angle from straight down; the times of its tops on the side it was let go, from one to the next.
      const angles = simulate(world, seconds, samples)[0]!.map((at) => Math.atan2(at.x, at.y));
      const tops: number[] = [];
      for (let k = 1; k < angles.length - 1; k++) if (angles[k]! > angles[k - 1]! && angles[k]! >= angles[k + 1]! && angles[k]! > 0) tops.push((k / samples) * seconds);
      expect(tops.length).toBeGreaterThanOrEqual(3);
      const period = tops[tops.length - 1]! / tops.length;
      // It keeps its swing: no energy lost to the steps.
      within(Math.max(...angles.slice(-Math.round((samples * period) / seconds))), angle, 0.005);
      // The exact period: 4 √(L/g) K(sin(θ/2)), K by the arithmetic–geometric mean.
      let a = 1;
      let b = Math.cos(angle / 2);
      for (let n = 0; n < 30; n++) [a, b] = [(a + b) / 2, Math.sqrt(a * b)];
      const exact = (2 * Math.PI * Math.sqrt(length / G)) / a;
      within(period, exact);
      if (degrees >= 90) expect(period).toBeGreaterThan(1.1 * 2 * Math.PI * Math.sqrt(length / G));
      // The rod keeps its length.
      const last = world.bodies[0]!;
      within(Math.sqrt(last.x * last.x + last.y * last.y), length, 0.001);
    }
  });

  it("a projectile with drag lands short of one without, as far as a fine reference integration says", () => {
    const speed = 20;
    const angle = Math.PI / 4;
    const range = (drag: number): number => {
      const ball = body({ x: 0, y: 0, vx: speed * Math.cos(angle), vy: -speed * Math.sin(angle), drag, w: 1 / 0.2 });
      const world: World = { bodies: [ball], ties: [], gravity: G };
      const samples = 5000;
      const track = simulate(world, 5, samples)[0]!;
      const landing = track.findIndex((at, k) => k > 0 && at.y >= 0);
      const [before, after] = [track[landing - 1]!, track[landing]!];
      return before.x + ((after.x - before.x) * -before.y) / (after.y - before.y);
    };
    // A reference: the same equations, integrated by fourth-order Runge–Kutta in steps of 10 µs.
    const reference = (drag: number): number => {
      let s = [0, 0, speed * Math.cos(angle), -speed * Math.sin(angle)];
      const f = (v: number[]): number[] => {
        const u = Math.hypot(v[2]!, v[3]!);
        return [v[2]!, v[3]!, (-drag * u * v[2]!) / 0.2, G - (drag * u * v[3]!) / 0.2];
      };
      const h = 1e-5;
      for (;;) {
        const k1 = f(s);
        const k2 = f(s.map((v, i) => v + (h / 2) * k1[i]!));
        const k3 = f(s.map((v, i) => v + (h / 2) * k2[i]!));
        const k4 = f(s.map((v, i) => v + h * k3[i]!));
        const next = s.map((v, i) => v + (h / 6) * (k1[i]! + 2 * k2[i]! + 2 * k3[i]! + k4[i]!));
        if (next[1]! >= 0 && s[1]! < 0) return s[0]! + ((next[0]! - s[0]!) * -s[1]!) / (next[1]! - s[1]!);
        s = next;
      }
    };
    const without = range(0);
    within(without, (speed * speed) / G);
    const drag = 0.01;
    const short = range(drag);
    within(short, reference(drag));
    expect(short).toBeLessThan(0.85 * without);
  });

  it("is the same on every run: only + − × ÷ and square roots, in one fixed order", () => {
    const make = (): World => ({
      bodies: [body({ x: 0, y: -2, vx: 1.3, bounce: 0.7, friction: 0.4, drag: 0.02 }), { ...body({ x: 0.5, y: -1, bounce: 0.6 }), radius: undefined, hw: 0.2, hh: 0.15 }, floor(0)],
      ties: [{ a: { body: 0, dx: 0, dy: 0 }, b: { body: 1, dx: 0, dy: 0 }, length: 0.8, stiffness: 50, damping: 0.5 }],
      gravity: G,
    });
    expect(simulate(make(), 10, 240)).toEqual(simulate(make(), 10, 240));
    // What makes it the same on every platform: the simulator calls nothing IEEE 754 leaves to each engine.
    const source = readFileSync(new URL("./physics.ts", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
    expect([...new Set(source.match(/Math\.[a-z0-9]+/gi))].sort()).toEqual(["Math.abs", "Math.ceil", "Math.max", "Math.min", "Math.round", "Math.sqrt"]);
    expect(source).not.toMatch(/[^*/]\*\*[^*/]/);
  });

  it("softens several springs on one body together, so that the body settles rather than blowing up", () => {
    // Five springs from a point to a 1 kg body, each as damped as one alone could be followed, nothing else acting.
    const result = drawn({
      type: "illustration",
      parts: [{ id: "ball", ellipse: [50, 50, 3], material: "red" }, ...R(5, (k) => ({ id: `s${k}`, link: ["ball", [40, 50]], coils: 6, width: 2, material: "steel" }))],
      motion: { gravity: 0, parts: { ball: { mass: 1, velocity: [0.1, 0] }, ...Object.fromEntries(R(5, (k) => [`s${k}`, { stiffness: 10, damping: 10_000 }])) } },
    });
    expect(result.notes.join("\n")).toMatch(/s0.*damped more than its masses can follow \(10000 N·s\/m\); 100 N·s\/m used/);
    // The ball, if it moves enough to be posed at all, moves a pixel or two, never far.
    const poses = (result.timeline!.loop!.a.find((action) => action[1] === "p0") ?? []).slice(7).filter((_, k) => k % 5 === 0).map(Number);
    expect(Math.max(0, ...poses) - Math.min(0, ...poses)).toBeLessThan(2);
    finite(result);
  });

  it("takes steps of at most a millisecond, landing on every sample", () => {
    expect(STEP).toBe(0.001);
    const world: World = { bodies: [body({ x: 0, y: 0, vx: 1 })], ties: [], gravity: 0 };
    const track = simulate(world, 1, 7)[0]!;
    expect(track).toHaveLength(8);
    track.forEach((at, k) => expect(at.x).toBeCloseTo(k / 7, 9));
  });
});

/** A fixed slope falling to the right at `degrees`, from the corner at the origin: its surface and a way to stand on it. */
function slope(degrees: number, friction: number) {
  const angle = (degrees * Math.PI) / 180;
  const run = 40 * Math.cos(angle);
  const drop = 40 * Math.sin(angle);
  const corners = [{ x: 0, y: 0 }, { x: run, y: drop }, { x: 0, y: drop }];
  const ramp: SimBody = { x: run / 2, y: drop / 2, vx: 0, vy: 0, w: 0, hw: run / 2, hh: drop / 2, bounce: 0, friction, drag: 0, poly: outlineOf(corners, 1) };
  /** The middle of a body of half-size `reach` (its box's, or a circle's radius) resting `along` metres down the surface. */
  const rest = (along: number, reach: number, lift = reach) => ({
    x: along * Math.cos(angle) + Math.sin(angle) * lift,
    y: along * Math.sin(angle) - Math.cos(angle) * lift,
    reach,
  });
  return { ramp, rest, angle, along: (at: { x: number; y: number }, from: { x: number; y: number }) => Math.hypot(at.x - from.x, at.y - from.y) };
}

describe("spin and slopes, against solutions worked out apart", () => {
  it("a disk rolls down a slope at two thirds of what a block would slide, turning exactly as fast as it travels", () => {
    for (const degrees of [15, 30]) {
      const { ramp, rest, angle, along } = slope(degrees, 0.9);
      const start = rest(2, 0.2);
      const ball = body({ x: start.x, y: start.y, radius: 0.2, hw: 0.2, hh: 0.2, friction: 0.9 });
      const track = simulate({ bodies: [ball, ramp], ties: [], gravity: G }, 1.5, 150)[0]!;
      const end = track[150]!;
      within(along(end, track[0]!), 0.5 * (2 / 3) * G * Math.sin(angle) * 1.5 * 1.5);
      within(end.a * 0.2, along(end, track[0]!));
    }
  });

  it("a disk that skids onto rough ground ends up rolling at two thirds of the speed it came with", () => {
    const ball = body({ x: 0, y: -0.2, vx: 3, radius: 0.2, hw: 0.2, hh: 0.2, friction: 0.5 });
    const ground: SimBody = { ...floor(0), friction: 0.5 };
    const track = simulate({ bodies: [ball, ground], ties: [], gravity: G }, 3, 300)[0]!;
    const speed = (track[300]!.x - track[290]!.x) / (3 / 300) / 10;
    within(speed, 2, 0.02);
    within(track[300]!.a * 0.2 - track[290]!.a * 0.2, track[300]!.x - track[290]!.x, 0.02);
  });

  it("turns a rolling ball in the poses, and keeps its label upright", () => {
    const result = drawn(JSON.parse(readFileSync("examples/loops/11-rolling-down-a-ramp.json", "utf8")));
    const poses = result.timeline!.loop!.a.filter((action) => action[0] === 1);
    const turns = (action: (string | number)[]): number[] => action.slice(7).filter((_, k) => k % 5 === 2).map((value) => Math.abs(Number(value)));
    const turning = poses.filter((action) => Math.max(...turns(action)) > 90);
    expect(turning.length, "the ball and the bar and dot fused to it").toBeGreaterThan(0);
    const labels = poses.filter((action) => /^[lc]\d+$/.test(String(action[1])));
    expect(labels.length).toBeGreaterThan(0);
    for (const action of labels) expect(Math.max(...turns(action)), String(action[1])).toBe(0);
  });

  const slopeSpec = (points: number[][], thing: object = { id: "box", rect: [20, 10, 8, 8], material: "blue" }, motion: object = { mass: 1, friction: 0.4 }) => ({
    type: "illustration",
    parts: [{ id: "floor", rect: [0, 84, 100, 6], material: "wood" }, { id: "wall", rect: [96, 40, 4, 50], material: "rock" }, { id: "ramp", poly: points, material: "rock" }, thing],
    motion: { period: 5, parts: { floor: { fixed: true }, wall: { fixed: true }, ramp: { fixed: true }, [(thing as { id: string }).id]: motion } },
  });
  /** How far across the page (px) a thing goes: one that slides down a ramp goes far, one that falls through it stays put. */
  const slides = (result: Drawn, key: string): number => {
    const action = result.timeline!.loop!.a.find((one) => one[0] === 1 && String(one[1]) === key)!;
    return Math.max(...action.slice(7).filter((_, k) => k % 5 === 0).map(Number));
  };

  it("takes a corner written twice as written once, and refuses a star or a polygon wound twice", () => {
    const ramp = [[0, 36], [62, 84], [0, 84]];
    const doubled = drawn(slopeSpec([[0, 36], [0, 36], [62, 84], [0, 84]]));
    const once = drawn(slopeSpec(ramp));
    expect(doubled.notes.join("\n")).not.toMatch(/collides as the box/);
    expect(slides(doubled, "p3")).toBeCloseTo(slides(once, "p3"), 0);
    expect(slides(once, "p3")).toBeGreaterThan(200);
    const star = [0, 2, 4, 1, 3].map((i) => [50 + 20 * Math.sin((2 * Math.PI * i) / 5), 50 - 20 * Math.cos((2 * Math.PI * i) / 5)]);
    expect(drawn(slopeSpec(star, { id: "ball", ellipse: [62, 5, 2], material: "red" }, { mass: 1 })).notes.join("\n")).toMatch(/ramp.*collides as the box around it/);
    expect(drawn(slopeSpec([...ramp, ...ramp])).notes.join("\n")).toMatch(/ramp.*collides as the box around it/);
  });

  it("names the limit of corners when a fixed convex polygon has too many", () => {
    const round = Array.from({ length: 33 }, (_, k) => [50 + 20 * Math.cos((2 * Math.PI * k) / 33), 50 + 20 * Math.sin((2 * Math.PI * k) / 33)]);
    expect(drawn(slopeSpec(round)).notes.join("\n")).toMatch(/ramp.*more than 32 corners/);
  });

  it("a box against a convex polygon is moved out by the way of least overlap, whichever axis it is", () => {
    const poly = outlineOf([{ x: 8.845, y: 3.899 }, { x: 7.295, y: 1.724 }, { x: 7.035, y: 1.557 }, { x: 6.005, y: 1.128 }], 1);
    const box = body({ x: 9.849, y: 5.089, hw: 1.642, hh: 1.593 });
    delete box.radius;
    const found = outlineTouch(poly, box);
    expect(found).toBeDefined();
    expect(found!.depth).toBeCloseTo(0.403, 2);
  });

  it("a spring on a rolling ball's rim stays level: the ball's turn does not swing the end", () => {
    const result = drawn({
      type: "illustration",
      parts: [{ id: "floor", rect: [0, 84, 100, 6], material: "wood" }, { id: "wall", rect: [0, 60, 3, 30], material: "rock" }, { id: "b", ellipse: [50, 80, 4], material: "red" }, { id: "spring", link: [[3, 80], "b.left"], coils: 8, width: 3, material: "steel" }],
      motion: { period: 6, scale: 100, parts: { floor: { fixed: true }, wall: { fixed: true }, b: { mass: 1, friction: 1, velocity: [0.3, 0] }, spring: { stiffness: 20, damping: 0.1 } } },
    });
    const poses = result.timeline!.loop!.a.filter((action) => action[0] === 1);
    const turn = (action: (string | number)[]): number => Math.max(...action.slice(7).filter((_, k) => k % 5 === 2).map((value) => Math.abs(Number(value))));
    expect(Math.max(...poses.filter((action) => String(action[1]).includes("~")).map(turn))).toBeLessThan(0.01);
    expect(Math.max(...poses.map(turn)), "the ball itself does turn").toBeGreaterThan(5);
  });

  it("says that only a fixed convex polygon collides as drawn", () => {
    const spec = (fixed: boolean, points: number[][]) => ({
      type: "illustration",
      parts: [{ id: "wedge", poly: points, material: "rock" }, { id: "ball", ellipse: [20, 10, 3], material: "red" }],
      motion: { period: 2, parts: { wedge: fixed ? { fixed: true } : { mass: 1 }, ball: { mass: 1 }, ...(fixed ? {} : {}) } },
    });
    const convex = [[0, 40], [60, 80], [0, 80]];
    const dented = [[0, 40], [30, 70], [60, 40], [60, 80], [0, 80]];
    expect(drawn(spec(true, convex)).notes.join("\n")).not.toMatch(/collides as the box around it/);
    expect(drawn(spec(false, convex)).notes.join("\n")).toMatch(/wedge.*collides as the box around it/);
    expect(drawn(spec(true, dented)).notes.join("\n")).toMatch(/wedge.*collides as the box around it/);
  });

  it("a ball with no friction under it slides and does not turn", () => {
    const ball = body({ x: 0, y: -0.2, vx: 3, radius: 0.2, hw: 0.2, hh: 0.2 });
    const track = simulate({ bodies: [ball, { ...floor(0), friction: 0 }], ties: [], gravity: G }, 1, 100)[0]!;
    expect(track[100]!.a).toBe(0);
    within(track[100]!.x, 3);
  });

  it("a block slides down a slope at g (sin θ − μ cos θ)", () => {
    for (const [degrees, friction] of [[30, 0.2], [40, 0.35]] as const) {
      const { ramp, rest, angle, along } = slope(degrees, friction);
      const start = rest(2, 0.1);
      const block = body({ x: start.x, y: start.y, hw: 0.1, hh: 0.1, friction });
      delete block.radius;
      const track = simulate({ bodies: [block, ramp], ties: [], gravity: G }, 1.2, 120)[0]!;
      within((2 * along(track[120]!, track[0]!)) / (1.2 * 1.2), G * (Math.sin(angle) - friction * Math.cos(angle)), 0.03);
    }
  });

  it("a ball dropped on a slope bounces off it as light does off a mirror: sideways at v·sin 2θ, up at v·cos 2θ", () => {
    const { ramp, rest, angle } = slope(20, 0);
    const above = rest(8, 0.1);
    // Dropped 2 m straight down onto the surface it would rest on at the same place.
    const ball = body({ x: above.x, y: above.y - 2, bounce: 1 });
    const track = simulate({ bodies: [ball, ramp], ties: [], gravity: G }, 0.9, 900)[0]!;
    const hit = track.findIndex((point, k) => k > 0 && point.y < track[k - 1]!.y);
    expect(hit).toBeGreaterThan(0);
    const speed = Math.sqrt(2 * G * 2);
    const pace = 1 / 1000;
    within((track[hit + 40]!.x - track[hit + 20]!.x) / (20 * pace), speed * Math.sin(2 * angle));
    // Straight after the bounce it goes up at v·cos 2θ (gravity has taken a hundredth of that in the few steps between).
    within(-(track[hit + 12]!.y - track[hit + 2]!.y) / (10 * pace), speed * Math.cos(2 * angle), 0.03);
  });
});

type Drawn = Extract<RenderResult, { ok: true }>;

function drawn(spec: unknown): Drawn {
  const result = renderFigure(spec);
  if (!result.ok) throw new Error(result.errors.join(" | "));
  return result;
}

const bouncing = (extra: object = {}, parts: object = {}) => ({
  type: "illustration",
  title: "A bouncing ball",
  parts: [
    { id: "floor", rect: [0, 90, 100, 6], material: "wood", label: "Floor" },
    { id: "ball", ellipse: [30, 20, 5], material: "red", label: "Ball" },
  ],
  motion: { period: 4, parts: { floor: { fixed: true }, ball: { mass: 0.5, velocity: [2, 0], bounce: 0.75 }, ...parts }, ...extra },
});

describe("physics in a figure", () => {
  it("draws a ball that falls, bounces and plays once, the player given only numbers", () => {
    const result = drawn(bouncing());
    const loop = result.timeline?.loop;
    expect(loop).toBeDefined();
    expect(loop!.r).toBe(false);
    for (const action of loop!.a) action.forEach((entry, k) => k !== 1 && expect(Number.isFinite(entry)).toBe(true));
    expect(result.warnings).toEqual([]);
    expect(result.svg).not.toMatch(/NaN|Infinity/);
  });

  it("loops when told to, and draws the same frames every time", () => {
    const once = drawn(bouncing({ loop: true }));
    expect(once.timeline!.loop!.r).toBe(true);
    expect(drawn(bouncing({ loop: true })).timeline).toEqual(once.timeline);
  });
});


/** Every number the player is given is finite, and every pose list as long as the frames. */
function finite(result: Drawn): void {
  for (const action of result.timeline?.loop?.a ?? []) action.forEach((entry, k) => k !== 1 && expect(Number.isFinite(entry), String(action.slice(0, 6))).toBe(true));
  expect(result.svg).not.toMatch(/NaN|Infinity/);
}

describe("physics, hostile and at the limits", () => {
  it("says what it ignores: numbers outside their bounds, the wrong shapes, physics on a part with no mass", () => {
    const result = drawn(
      bouncing({ gravity: 1e9, scale: -4 }, {
        ball: { mass: -1, velocity: [1e9, "x"], bounce: 7, friction: "lots", drag: -1 },
        floor: { fixed: "yes", bounce: 0.2 },
      }),
    );
    const said = [...result.warnings, ...result.mustFix].join("\n");
    expect(said).toMatch(/motion\.gravity: 1000000000 is outside -100 to 100; 100 used/);
    expect(said).toMatch(/motion\.scale: -4 is outside/);
    expect(said).toMatch(/ball"?\.mass: -1 is outside 0\.001 to 1000/);
    expect(said).toMatch(/velocity: must be \[vx, vy\]/);
    expect(said).toMatch(/bounce: 7 is outside 0 to 1; 1 used/);
    expect(said).toMatch(/friction: must be a number/);
    expect(said).toMatch(/fixed: must be true or false/);
    expect(result.mustFix.join("\n")).toMatch(/floor.*has no "mass"/);
    finite(result);
  });

  it("refers to nothing, to inherited names and to links with care", () => {
    const result = drawn({
      type: "illustration",
      parts: [
        { id: "ball", ellipse: [50, 20, 4], material: "red" },
        { id: "spring", link: ["ball", [50, 2]], coils: 8, width: 3, material: "steel" },
        { id: "loose", link: [[10, 10], [20, 10]], material: "steel" },
      ],
      motion: {
        parts: {
          nothing: { mass: 1 },
          __proto__: { mass: 1 },
          constructor: { mass: 1, fixed: true },
          toString: { stiffness: 3 },
          ball: { mass: 1, turn: "360*t", slide: [0, 1] },
          spring: { stiffness: 30, damping: 0.5, mass: 2 },
          loose: { stiffness: 10 },
        },
      },
    });
    const said = [...result.warnings, ...result.mustFix].join("\n");
    expect(said).toMatch(/"nothing" is not the id of a part/);
    expect(said).toMatch(/ball.*moves under forces: its move, turn, grow, slide and swing are ignored/);
    expect(said).toMatch(/spring.*is a link: a rod, or a spring/);
    expect(result.mustFix.join("\n")).toMatch(/loose.*joins no body with a mass/);
    finite(result);
  });

  it("holds every pose within reach, and says so when a body falls out of the picture", () => {
    const result = drawn({ type: "illustration", parts: [{ id: "rock", ellipse: [50, 10, 3], material: "rock" }], motion: { period: 60, gravity: 100, scale: 1000, parts: { rock: { mass: 1, velocity: [100, -100] } } } });
    expect(result.notes.join("\n")).toMatch(/rock.*leaves the picture at t = /);
    const poses = result.timeline!.loop!.a.filter((action) => action[0] === 0);
    for (const action of poses) for (const value of action.slice(2)) expect(Math.abs(Number(value))).toBeLessThan(100_000);
    finite(result);
  });

  it("frames a body only until it leaves the picture for good, and fades its label out as it goes", () => {
    const ledge = (period: number, extra: object = {}) => ({
      type: "illustration",
      parts: [
        { id: "ledge", rect: [0, 30, 40, 6], material: "wood" },
        { id: "ball", ellipse: [10, 25, 5], material: "red", label: "Ball" },
      ],
      motion: { period, parts: { ledge: { fixed: true }, ball: { mass: 1, velocity: [4, 0], friction: 0, ...extra } } },
    });
    // The drawing's frame, height over width: the first clip drawn is the panel's.
    const shape = (result: Drawn): number => {
      const frame = result.svg.match(/<clipPath id="[^"]*"><rect[^>]*width="([\d.]+)" height="([\d.]+)"/)!;
      return Number(frame[2]) / Number(frame[1]);
    };
    const lost = drawn(ledge(3));
    expect(lost.notes.join("\n")).toMatch(/ball.*leaves the picture at t = 0\.\d+ and doesn't come back/);
    // Well out of the drawing (0–100 wide and 60 high, or the parts' own box, and 30 more around), it is not followed:
    // falling for longer frames it the same.
    expect(shape(drawn(ledge(2.2)))).toBeCloseTo(shape(lost), 1);
    expect(shape(lost)).toBeLessThan(1);
    // Its copy in another material leaves with it.
    expect(shape(drawn(ledge(3, { set: [[0.1, "blue"]] })))).toBeCloseTo(shape(lost), 1);
    const fades = lost.timeline!.loop!.a.filter((action) => action[0] === 6);
    expect(fades.map((action) => action[1]).sort()).toEqual(["c1", "l1"]);
    for (const action of fades) expect(action.slice(-4)).toEqual([expect.any(Number), 0, 1, 0]);
    finite(lost);
  });

  it("frames a lone falling ball no narrower than tall, not in a strip as narrow as the ball", () => {
    const result = drawn({ type: "illustration", parts: [{ id: "ball", ellipse: [50, 20, 5], material: "red", label: "Ball" }], motion: { period: 2, parts: { ball: { mass: 1 } } } });
    expect(result.mustFix).toEqual([]);
    const frame = result.svg.match(/<clipPath id="[^"]*"><rect[^>]*width="([\d.]+)" height="([\d.]+)"/)!;
    expect(Number(frame[2]) / Number(frame[1])).toBeLessThanOrEqual(1.01);
    // Drawn away from the canvas and wider than tall, it is framed as it would be standing still.
    const away = (motion: boolean) => drawn({ type: "illustration", parts: [{ id: "floor", rect: [120, 50, 60, 5] }, { id: "ball", ellipse: [150, 20, 5], label: "Ball" }], ...(motion ? { motion: { period: 2, parts: { ball: { mass: 1 }, floor: { fixed: true } } } } : {}) });
    const clip = (result: Drawn) => result.svg.match(/<clipPath id="[^"]*"><rect[^>]*width="([\d.]+)" height="([\d.]+)"/)!.slice(1).join(" ");
    expect(clip(away(true))).toBe(clip(away(false)));
  });

  it("never takes a body a rod holds for gone, wherever the period leaves it in its swing", () => {
    const pendulum = (period: number) =>
      drawn({
        type: "illustration",
        parts: [
          { rect: [46, -4, 8, 4], material: "wood" },
          { id: "pivot", ellipse: [50, 0, 1.2], material: "dark" },
          { id: "rod", link: ["pivot", "bob"], width: 0.6, material: "dark" },
          { id: "bob", ellipse: [50, 100, 3], material: "steel", label: "Bob" },
        ],
        motion: { period, loop: true, parts: { bob: { mass: 1, velocity: [12, 0] } } },
      });
    for (const period of [5, 5.6]) {
      const result = pendulum(period);
      expect(result.notes.join("\n")).not.toMatch(/leaves the picture/);
      expect(result.timeline!.loop!.a.some((action) => action[0] === 6)).toBe(false);
    }
  });

  it("says when a body starts inside a fixed part, and when a spring is stiffer than a step can follow", () => {
    const result = drawn({
      type: "illustration",
      parts: [
        { id: "box", rect: [20, 60, 60, 30], material: "wood" },
        { id: "ball", ellipse: [50, 70, 4], material: "red" },
        { id: "spring", link: ["ball", [50, 5]], coils: 8, width: 3, material: "steel" },
      ],
      motion: { parts: { box: { fixed: true }, ball: { mass: 0.001 }, spring: { stiffness: 1_000_000, damping: 10_000 } } },
    });
    const notes = result.notes.join("\n");
    expect(notes).toMatch(/ball.*starts overlapping "box"/);
    expect(notes).toMatch(/spring.*too stiff for its masses to follow/);
    expect(notes).toMatch(/spring.*damped more than its masses can follow/);
    finite(result);
  });

  it("leaves a body to the formula or rod that already moves it, and judges formulas by whether the figure loops", () => {
    const result = drawn({
      type: "illustration",
      parts: [
        { id: "floor", rect: [0, 90, 100, 6], material: "wood" },
        { id: "cart", rect: [30, 70, 20, 10], material: "wood" },
        { id: "wheel", ellipse: [35, 82, 4], material: "dark", fuse: "cart" },
        { id: "arm", rect: [70, 20, 2, 20], material: "steel" },
        { id: "ball", ellipse: [80, 20, 3], material: "red" },
      ],
      motion: { parts: { cart: { move: ["10*sin(2*pi*t)", 0] }, wheel: { mass: 1 }, arm: { turn: "90*t" }, floor: { fixed: true }, ball: { mass: 1 } } },
    });
    expect(result.warnings.join("\n")).toMatch(/wheel.*another entry already moves/);
    // The cart keeps its formula: it moves sideways and does not fall.
    const cart = result.timeline!.loop!.a.find((action) => action[1] === "p1")!.slice(7);
    expect(Math.max(...cart.filter((_, k) => k % 5 === 0).map(Number))).toBeGreaterThan(5);
    expect(Math.max(...cart.filter((_, k) => k % 5 === 1).map(Number).map(Math.abs))).toBeLessThan(0.01);
    // It plays once, so the arm that does not come back is not said to jump.
    expect(result.timeline!.loop!.r).toBe(false);
    expect(result.notes.join("\n")).not.toMatch(/every loop jumps/);
  });

  it("never lets a fast body pass through a thin wall, or another body: the step is cut finer for it", () => {
    for (const [scale, speed] of [[1000, 25], [1000, 50], [200, 60], [10, 100]] as const) {
      const result = drawn({
        type: "illustration",
        parts: [{ id: "wall", rect: [60, 0, 2, 100], material: "rock" }, { id: "ball", ellipse: [40, 50, 3], material: "red" }],
        motion: { period: 1, gravity: 0, scale, parts: { wall: { fixed: true }, ball: { mass: 1, velocity: [speed, 0], bounce: 0.5 } } },
      });
      const dx = result.timeline!.loop!.a.find((action) => action[1] === "p1")!.slice(7).filter((_, k) => k % 5 === 0).map(Number);
      // In pixels; the wall's near face is 17 units from the ball's edge, about 150 px: it never gets past it.
      expect(Math.max(...dx), `scale ${scale}, ${speed} m/s`).toBeLessThan(160);
      expect(result.notes.join("\n")).not.toMatch(/too fast/);
    }
    // Two balls head on, each at 80 m/s at a scale of 100: they bounce apart rather than swap places.
    const world: World = { bodies: [body({ x: 0.2, y: 0, vx: 80, radius: 0.04, hw: 0.04, hh: 0.04, bounce: 1 }), body({ x: 0.8, y: 0, vx: -80, radius: 0.04, hw: 0.04, hh: 0.04, bounce: 1 })], ties: [], gravity: 0 };
    simulate(world, 0.006, 6);
    expect(world.bodies[0]!.x).toBeLessThan(world.bodies[1]!.x);
    expect(world.bodies[0]!.vx).toBeLessThan(0);
  });

  it("says when it ignores physics on a flow, a rod's length, or a spring fastened to a part that follows its rod", () => {
    const flow = drawn({ type: "illustration", parts: [{ id: "a", ellipse: [20, 20, 3], material: "red" }], flows: [{ id: "fl", path: [[10, 10], [90, 10]] }], motion: { parts: { fl: { mass: 1, fixed: true }, a: { mass: 1 } } } });
    expect(flow.warnings.join("\n")).toMatch(/fl.*is a flow: it has no mass/);
    const rod = drawn({ type: "illustration", parts: [{ id: "bob", ellipse: [50, 60, 3], material: "steel" }, { id: "rod", link: [[50, 10], "bob"], material: "dark" }], motion: { parts: { bob: { mass: 1 }, rod: { length: 30, damping: 2 } } } });
    expect(rod.warnings.join("\n")).toMatch(/rod.*is a rod: it keeps its drawn length/);
    const slider = drawn({
      type: "illustration",
      parts: [
        { id: "wheel", ellipse: [22, 50, 12], material: "metal" },
        { id: "pin", ellipse: [30, 50, 2], material: "dark", fuse: "wheel" },
        { id: "slider", rect: [70, 43, 14, 14], material: "wood" },
        { id: "rod", link: ["pin", "slider"], width: 3, material: "steel" },
        { id: "ball", ellipse: [77, 20, 3], material: "red" },
        { id: "spring", link: ["slider.top", "ball"], coils: 6, width: 2, material: "steel" },
      ],
      motion: { parts: { wheel: { turn: "-360*t" }, slider: { slide: [1, 0] }, ball: { mass: 1 }, spring: { stiffness: 50 } } },
    });
    expect(slider.mustFix.join("\n")).not.toMatch(/joins no body/);
    expect(slider.warnings.join("\n")).toMatch(/spring.*fastened to a part that slides or swings/);
  });

  it("takes at most 24 bodies and 24 rods and springs, saying which are left out", () => {
    const balls = R(27, (k) => ({ id: `b${k}`, ellipse: [10 + k * 4.5, 20, 1.5], material: "red" }));
    const rods = R(26, (k) => ({ id: `r${k}`, link: [`b${k % 15}`, [10 + k * 3, 2]], material: "steel" }));
    const result = drawn({ type: "illustration", parts: [...balls, ...rods], motion: { parts: Object.fromEntries(balls.map((ball) => [ball.id, { mass: 1 }])) } });
    const must = result.mustFix.join("\n");
    // A motion names at most 24 parts, which is also the most bodies: the caps meet, and the first to be hit speaks.
    expect(must).toMatch(/names 27 parts; only the first 24 move/);
    expect(must).toMatch(/one rod or spring too many: at most 24/);
    finite(result);
  });

  it("draws the worst case within the limits quickly: 15 bodies and a floor, springs among them, for 60 seconds", () => {
    const balls = R(15, (k) => ({ id: `b${k}`, ellipse: [20 + (k % 5) * 12, 20 + Math.floor(k / 5) * 12, 5], material: "red" }));
    const springs = R(8, (k) => ({ id: `s${k}`, link: [`b${k}`, `b${k + 5}`], coils: 6, width: 2, material: "steel" }));
    const rods = R(16, (k) => ({ id: `r${k}`, link: [`b${k % 15}`, `b${(k + 1) % 15}`], material: "steel" }));
    const motion = {
      period: 60,
      parts: { floor: { fixed: true }, ...Object.fromEntries(balls.map((ball) => [ball.id, { mass: 1, bounce: 0.6, velocity: [1, -2] }])), ...Object.fromEntries(springs.map((spring) => [spring.id, { stiffness: 80, damping: 1 }])) },
    };
    const spec = { type: "illustration", parts: [{ id: "floor", rect: [0, 90, 100, 6], material: "wood" }, ...balls, ...springs, ...rods], motion };
    const started = performance.now();
    const result = drawn(spec);
    const took = performance.now() - started;
    expect(took).toBeLessThan(5_000);
    finite(result);
    expect(drawn(spec).timeline).toEqual(result.timeline);
  });
});
