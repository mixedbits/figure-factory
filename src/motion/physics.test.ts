import { describe, expect, it } from "vitest";
import { renderFigure, type RenderResult } from "../index.ts";
import { STEP, simulate, type SimBody, type World } from "./physics.ts";

/** Physics: motion from forces, simulated when the figure is drawn, checked against solutions worked out apart. */

const G = 9.81;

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
  });

  it("takes steps of at most a millisecond, landing on every sample", () => {
    expect(STEP).toBe(0.001);
    const world: World = { bodies: [body({ x: 0, y: 0, vx: 1 })], ties: [], gravity: 0 };
    const track = simulate(world, 1, 7)[0]!;
    expect(track).toHaveLength(8);
    track.forEach((at, k) => expect(at.x).toBeCloseTo(k / 7, 9));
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

const R = <T>(count: number, make: (index: number) => T): T[] => Array.from({ length: count }, (_, index) => make(index));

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

  it("takes at most 16 bodies and 24 rods and springs, saying which are left out", () => {
    const balls = R(18, (k) => ({ id: `b${k}`, ellipse: [10 + k * 4.5, 20, 1.5], material: "red" }));
    const rods = R(26, (k) => ({ id: `r${k}`, link: [`b${k % 15}`, [10 + k * 3, 2]], material: "steel" }));
    const result = drawn({ type: "illustration", parts: [...balls, ...rods], motion: { parts: Object.fromEntries(balls.map((ball) => [ball.id, { mass: 1 }])) } });
    const must = result.mustFix.join("\n");
    expect(must).toMatch(/b16.*one body too many: at most 16/);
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
    expect(took).toBeLessThan(2_000);
    finite(result);
    expect(drawn(spec).timeline).toEqual(result.timeline);
  });
});
