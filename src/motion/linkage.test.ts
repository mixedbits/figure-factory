import { describe, expect, it } from "vitest";
import { parseSpec, renderFigure } from "../index.ts";
import type { Figure } from "../figure/types.ts";
import { Report } from "../report.ts";
import type { Pt } from "../svg.ts";
import { planCycle } from "./cycle.ts";
import { posedPoint } from "./linkage.ts";
import type { BodyPose } from "../figure/scene.ts";

/** Linkages: parts that slide or swing to keep their rods' lengths, solved frame by frame from one driver. */

const R = <T>(count: number, make: (index: number) => T): T[] => Array.from({ length: count }, (_, index) => make(index));

/** The motion planned for a spec, and what was said about it. */
function planned(spec: unknown): { poses: Map<string, BodyPose[]>; out: Report } {
  const out = new Report();
  const figure = parseSpec(spec).spec as Figure;
  const plan = planCycle(figure, out);
  return { poses: plan!.cycle!.poses, out };
}

const crankSlider = (slider: object, extra: object[] = []) => ({
  type: "illustration",
  parts: [
    { id: "wheel", ellipse: [25, 50, 12], material: "metal" },
    { id: "pin", ellipse: [33, 50, 2], material: "dark", fuse: "wheel" },
    { id: "slider", rect: [60, 44, 12, 12], material: "wood" },
    { id: "rod", link: ["pin", "slider"], width: 3, material: "steel" },
    ...extra,
  ],
  motion: { parts: { wheel: { turn: "-360*t" }, slider } },
});

const fourBar = {
  type: "illustration",
  parts: [
    { id: "crank", capsule: [25, 70, 25, 58], width: 3, material: "metal" },
    { id: "b", ellipse: [25, 58, 1.5], material: "dark", fuse: "crank" },
    { id: "rocker", capsule: [70, 70, 70, 40], width: 3, material: "metal" },
    { id: "c", ellipse: [70, 40, 1.5], material: "dark", fuse: "rocker" },
    { id: "coupler", link: ["b", "c"], width: 2, material: "steel" },
    { id: "a", ellipse: [25, 70, 2], material: "dark" },
    { id: "d", ellipse: [70, 70, 2], material: "dark" },
  ],
  motion: { parts: { crank: { turn: "-360*t", about: "a" }, rocker: { swing: "d" } } },
};

const distance = (a: Pt, b: Pt): number => Math.hypot(a.x - b.x, a.y - b.y);

describe("linkages", () => {
  it("slides a part along its line so its rod keeps the length it is drawn with, as a crank turns", () => {
    const { poses, out } = planned(crankSlider({ slide: [1, 0] }));
    expect(out.mustFix).toEqual([]);
    const crank = poses.get("p0")!;
    const slider = poses.get("p2")!;
    const pinAt = { x: 33, y: 50 };
    const sliderAt = { x: 66, y: 50 };
    for (let k = 0; k < crank.length; k++) {
      const pin = posedPoint(pinAt, { x: 25, y: 50 }, crank[k]!);
      const end = { x: sliderAt.x + slider[k]!.dx, y: sliderAt.y + slider[k]!.dy };
      expect(distance(pin, end)).toBeCloseTo(33, 6);
      expect(slider[k]!.dy).toBeCloseTo(0, 9);
    }
    // Half a turn on, the slider has come in by twice the crank: from 33 + 33 to 17 + 33.
    expect(slider[(slider.length - 1) / 2]!.dx).toBeCloseTo(-16, 6);
    expect(slider[slider.length - 1]!.dx).toBeCloseTo(0, 6);
  });

  it("matches the closed form a piston's drop was written with", () => {
    const { poses } = planned(crankSlider({ slide: [1, 0] }));
    const slider = poses.get("p2")!;
    const frames = slider.length - 1;
    slider.forEach((pose, k) => {
      const angle = (2 * Math.PI * k) / frames;
      const expected = 25 + 8 * Math.cos(angle) + Math.sqrt(33 ** 2 - (8 * Math.sin(angle)) ** 2) - 66;
      expect(pose.dx).toBeCloseTo(expected, 6);
    });
  });

  it("swings a rocker about its pivot so the coupler keeps its length, staying on one branch through the turn", () => {
    const { poses, out } = planned(fourBar);
    expect(out.mustFix).toEqual([]);
    const crank = poses.get("p0")!;
    const rocker = poses.get("p2")!;
    const coupler = distance({ x: 25, y: 58 }, { x: 70, y: 40 });
    let before = 0;
    for (let k = 0; k < crank.length; k++) {
      const b = posedPoint({ x: 25, y: 58 }, { x: 25, y: 64 }, crank[k]!);
      const c = posedPoint({ x: 70, y: 40 }, { x: 70, y: 55 }, rocker[k]!);
      expect(distance(b, c)).toBeCloseTo(coupler, 5);
      // The rocker's pivot stays where it is.
      expect(distance(posedPoint({ x: 70, y: 70 }, { x: 70, y: 55 }, rocker[k]!), { x: 70, y: 70 })).toBeCloseTo(0, 6);
      // No jump to the other way of closing the loop: a frame turns it a few degrees at most.
      expect(Math.abs(rocker[k]!.rot - before)).toBeLessThan(10);
      before = rocker[k]!.rot;
    }
    expect(Math.abs(rocker[rocker.length - 1]!.rot)).toBeLessThan(1e-6);
    expect(Math.max(...rocker.map((pose) => Math.abs(pose.rot)))).toBeLessThan(90);
  });

  it("says when a rod can't reach, with the time, and holds the part where it last was", () => {
    const spec = {
      type: "illustration",
      parts: [
        { id: "wheel", ellipse: [25, 60, 12], material: "metal" },
        { id: "pin", ellipse: [35, 60, 2], material: "dark", fuse: "wheel" },
        { id: "rocker", capsule: [45, 70, 45, 60], width: 3, material: "metal" },
        { id: "tip", ellipse: [45, 60, 1.5], material: "dark", fuse: "rocker" },
        { id: "rod", link: ["pin", "tip"], width: 2, material: "steel" },
        { id: "base", ellipse: [45, 70, 2], material: "dark" },
      ],
      motion: { parts: { wheel: { turn: "-360*t" }, rocker: { swing: "base" } } },
    };
    const { poses, out } = planned(spec);
    expect(out.mustFix).toHaveLength(1);
    expect(out.mustFix[0]).toMatch(/^motion\.parts\.rocker: can't keep its rod's length at t = 0\.\d+/);
    for (const pose of poses.get("p2")!) expect(Number.isFinite(pose.rot) && Number.isFinite(pose.dx)).toBe(true);
  });

  it("asks for a rod when a part to slide has none, and ignores formulas on a part that follows its rod", () => {
    const spec = crankSlider({ slide: [1, 0], turn: 30 });
    spec.parts = spec.parts.slice(0, 3);
    const { poses, out } = planned(spec);
    expect(out.mustFix.join(" ")).toMatch(/has no rod: fasten a link/);
    expect(out.warnings.join(" ")).toMatch(/its move, turn and grow are ignored/);
    expect(poses.has("p2")).toBe(false);
  });

  it("solves a chain in order, whatever order the spec names it in, and says when joints only lead to each other", () => {
    // A second slider driven by the first, named before it.
    const chained = crankSlider({ slide: [1, 0] }, [
      { id: "second", rect: [85, 44, 6, 12], material: "wood" },
      { id: "rod2", link: ["slider.right", "second"], width: 2, material: "steel" },
    ]);
    chained.motion.parts = { second: { slide: [1, 0] }, wheel: { turn: "-360*t" }, slider: { slide: [1, 0] } } as never;
    const { poses, out } = planned(chained);
    expect(out.mustFix).toEqual([]);
    const first = poses.get("p2")!;
    const second = poses.get("p4")!;
    // Joined along the line they both slide on, the second moves just as the first does.
    first.forEach((pose, k) => expect(second[k]!.dx).toBeCloseTo(pose.dx, 6));

    const looped = {
      type: "illustration",
      parts: [
        { id: "a", rect: [10, 10, 5, 5], material: "wood" },
        { id: "b", rect: [40, 10, 5, 5], material: "wood" },
        { id: "rod", link: ["a", "b"], width: 2, material: "steel" },
      ],
      motion: { parts: { a: { slide: [1, 0] }, b: { slide: [0, 1] } } },
    };
    const waiting = planned(looped).out;
    expect(waiting.mustFix.join(" ")).toMatch(/fastened only to parts that are solved from it/);
  });

  it("draws the linkage examples with nothing to fix, and never writes a number that isn't one", () => {
    for (const spec of [crankSlider({ slide: [1, 0] }), fourBar, crankSlider({ slide: [0, 0] }), crankSlider({ slide: ["x", 1] }), crankSlider({ swing: "nobody" }), crankSlider({ swing: [1e9, 1e9] })]) {
      const result = renderFigure(spec);
      expect(result.ok).toBe(true);
      if (result.ok) expect(result.svg).not.toMatch(/NaN|Infinity|undefined/);
    }
  });

  it("is bounded at its limits: every driven part a joint in one long chain over the longest cycle draws in time", () => {
    const count = 23;
    const spec = {
      type: "illustration",
      parts: [
        { id: "wheel", ellipse: [10, 50, 4], material: "metal" },
        { id: "pin", ellipse: [12, 50, 0.5], material: "dark", fuse: "wheel" },
        ...R(count, (k) => ({ id: `s${k}`, rect: [16 + k * 3.5, 48, 2, 4], material: "wood" })),
        { id: "r0", link: ["pin", "s0"], width: 0.5, material: "steel" },
        ...R(count - 1, (k) => ({ id: `r${k + 1}`, link: [`s${k}`, `s${k + 1}`], width: 0.5, material: "steel" })),
      ],
      motion: { period: 60, parts: { ...Object.fromEntries(R(count, (k) => [`s${count - 1 - k}`, { slide: k % 2 === 0 ? [1, 0] : [1, 0.2] }])), wheel: { turn: "-360*t" } } },
    };
    const started = performance.now();
    const result = renderFigure(spec);
    const took = performance.now() - started;
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.mustFix).toEqual([]);
    expect(took).toBeLessThan(1500);
  });
});
