import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { compile } from "../expr.ts";
import { FIGURES_HELP, helpFor, LIMITS, renderFigure, type RenderResult, type Timeline } from "../index.ts";
import { fadeOf } from "./cycle.ts";
import { FADE, POSE } from "./timeline.ts";

/** Motion over time: formulas of t, read by the engine's own reader, sampled into a loop of numbers. */

type Drawn = Extract<RenderResult, { ok: true }>;

function drawn(spec: unknown, options: Parameters<typeof renderFigure>[1] = {}): Drawn {
  const result = renderFigure(spec, options);
  if (!result.ok) throw new Error(result.errors.join(" | "));
  return result;
}

function loopOf(result: Drawn): NonNullable<Timeline["loop"]> {
  const loop = result.timeline?.loop;
  if (loop === undefined) throw new Error("no loop");
  return loop;
}

const R = <T>(count: number, make: (index: number) => T): T[] => Array.from({ length: count }, (_, index) => make(index));

const wheel = (motion: unknown, extra: object = {}) => ({
  type: "illustration",
  parts: [
    { id: "axle", ellipse: [50, 50, 2], material: "dark" },
    { id: "wheel", ring: [50, 50, 20, 16], material: "steel", label: "Wheel" },
    { id: "spoke", capsule: [50, 50, 50, 32], width: 2, material: "metal", fuse: "wheel" },
    { id: "lamp", ellipse: [80, 20, 4], material: "yellow", label: "Lamp" },
  ],
  flows: [{ id: "wind", path: [[5, 90], [40, 90]], color: "blue", label: "Wind" }],
  motion,
  ...extra,
});

/** Everything in a loop but its captions: what the player writes into styles and looks elements up by. */
function checkLoop(loop: NonNullable<Timeline["loop"]>): void {
  expect(loop.p).toBeGreaterThanOrEqual(500);
  expect(loop.p).toBeLessThanOrEqual(60_000);
  for (const action of loop.a) {
    expect(String(action[1])).toMatch(/^[a-z0-9~]+$/);
    action.forEach((entry, k) => {
      if (k !== 1) expect(Number.isFinite(entry), String(action.slice(0, 8))).toBe(true);
    });
    if (action[0] === POSE) {
      expect((action.length - 7) % 5).toBe(0);
      expect((action.length - 7) / 5).toBeLessThanOrEqual(193);
    } else {
      expect(action[0]).toBe(FADE);
      const times = action.slice(2).filter((_, k) => k % 2 === 0).map(Number);
      expect(times).toEqual([...times].sort((a, b) => a - b));
      expect(times[0]).toBe(0);
      expect(times[times.length - 1]).toBe(1);
    }
  }
}

describe("formulas of t", () => {
  it("are read by the engine's own reader: numbers, t, pi, e, + - * / ^, brackets and a closed list of functions", () => {
    const at = (text: string, t: number): number => compile(text, "t").fn!(t);
    expect(at("30*sin(2*pi*t)", 0.25)).toBeCloseTo(30);
    expect(at("-360*t", 0.5)).toBe(-180);
    expect(at("2t + 1", 2)).toBe(5);
    expect(at("min(t, 0.3, 0.2)", 1)).toBe(0.2);
    expect(at("max(t, 0.3)", 0.1)).toBe(0.3);
    expect(at("clamp(5*t, 0, 1)", 0.5)).toBe(1);
    expect(at("mod(t + 0.75, 1)", 0.5)).toBe(0.25);
    expect(at("mod(-0.25, 1)", 0)).toBe(0.75);
    expect(at("step(0.25 - t)", 0.2)).toBe(1);
    expect(at("step(0.25 - t)", 0.3)).toBe(0);
    expect(at("sign(t - 1)", 0)).toBe(-1);
    expect(at("atan2(1, 1)", 0)).toBeCloseTo(Math.PI / 4);
    expect(at("2^3^2", 0)).toBe(512);
  });

  it("are never run as code: names, calls and markup it does not know are refused, saying where", () => {
    const hostile = [
      "constructor", "__proto__", "t.constructor", "process.exit()", "Function('return 1')()", "eval(t)", "this", "globalThis",
      "toString(t)", "valueOf(t)", "hasOwnProperty(t)", "x", "sin t", "${t}", "`t`", "t; 1", "t, 1", "<script>", "t]", "[t]", "{}",
      "sin(t", "min(t)", "clamp(t, 1)", "mod(t)", "max(t,1,2,3,4,5,6,7,8)", "1 +", "* t", "t ** ", "∞", "t\u0000",
    ];
    for (const text of hostile) {
      const compiled = compile(text, "t");
      expect(compiled.fn, text).toBeUndefined();
      expect(compiled.error, text).not.toBe("");
    }
  });

  it("is bounded: nesting is refused past its depth, and a long formula is refused before it is read", () => {
    expect(compile(`${"(".repeat(60)}t${")".repeat(60)}`, "t").fn).toBeUndefined();
    const spec = wheel({ parts: { wheel: { turn: `${"t+".repeat(70)}t` } } });
    const result = drawn(spec);
    expect(result.mustFix.join(" ")).toContain("longer than 120 characters");
    expect(result.timeline?.loop?.a ?? []).toHaveLength(0);
  });

  it("says when a formula gives no number, and nothing that is no number reaches the picture", () => {
    for (const formula of ["1/(t - 0.5)", "sqrt(-1 - t)", "ln(t - 2)", "1e400*t", "0/0", "t^1e9"]) {
      const result = drawn(wheel({ parts: { wheel: { turn: formula, grow: formula, move: [formula, formula] } } }));
      expect(result.svg, formula).not.toMatch(/NaN|Infinity/);
      expect(JSON.stringify(result.timeline), formula).not.toMatch(/NaN|Infinity|null/);
      checkLoop(loopOf(result));
      for (const at of [0, 1, 2]) expect(drawn(wheel({ parts: { wheel: { turn: formula } }, phases: [{ to: 0.5 }, { to: 1 }] }), { step: at }).svg).not.toMatch(/NaN|Infinity/);
    }
    const divided = drawn(wheel({ parts: { wheel: { turn: "1/(t - 0.5)" } } }));
    expect(divided.mustFix.join(" ")).toContain("gives no number at t = 0.5");
  });

  it("says plainly what cannot be read, with the formula and why", () => {
    const result = drawn(wheel({ parts: { wheel: { turn: "sin(2*pi*t", move: ["cos(t)", "tan"] }, lamp: { grow: "pulse(t)" } } }));
    const said = result.mustFix.join("\n");
    expect(said).toContain('motion.parts.wheel.turn: "sin(2*pi*t" can\'t be read: a `)` is missing');
    expect(said).toContain("motion.parts.wheel.move[1]");
    expect(said).toContain('"pulse" is not a variable or a function here: use t');
  });
});

describe("motion over time", () => {
  it("draws a figure with no motion exactly as before", () => {
    const plain = drawn(wheel(undefined));
    expect(plain.timeline).toBeUndefined();
    expect(plain.svg).not.toContain("data-k");
  });

  it("turns a wheel round once a cycle, with what is fused to it, as a loop of numbers", () => {
    const result = drawn(wheel({ period: 2, parts: { wheel: { turn: "-360*t" } } }));
    const loop = loopOf(result);
    checkLoop(loop);
    expect(loop.p).toBe(2000);
    expect(loop.r).toBe(true);
    const turn = loop.a.find((action) => action[0] === POSE)!;
    const poses = turn.slice(7).map(Number);
    // Clockwise on the page, a whole turn: from 0 to 360 degrees, one pose a frame.
    expect(poses[2]).toBe(0);
    expect(poses[poses.length - 3]).toBe(360);
    expect(result.advice.join(" ")).not.toContain("jumps");
    expect(result.svg).toContain("data-timeline");
  });

  it("says when a loop does not come back to where it began", () => {
    const result = drawn(wheel({ parts: { lamp: { move: ["10*t", 0] } } }));
    expect(result.advice.join(" ")).toContain("is not back where it started at t = 1");
    expect(drawn(wheel({ loop: false, parts: { lamp: { move: ["10*t", 0] } } })).advice.join(" ")).not.toContain("not back");
  });

  it("turns a part about another part, so a pendulum swings about its pivot", () => {
    const pendulum = readFileSync(new URL("../../examples/loops/1-pendulum.json", import.meta.url), "utf8");
    const loop = loopOf(drawn(pendulum, { maxWidth: 680 }));
    const bob = loop.a.find((action) => action[0] === POSE && action[1] === "p3")!;
    const poses = bob.slice(7).map(Number);
    // At t = 0 the bob is swung out 25 degrees to the right of straight down: moved right and up, and turned.
    expect(poses[0]).toBeGreaterThan(0);
    expect(poses[1]).toBeLessThan(0);
    expect(poses[2]).toBe(-25);
    // The string follows it.
    expect(loop.a.some((action) => action[0] === POSE && action[1] === "p2~o")).toBe(true);
  });

  it("shows a thing only in its ranges, and changes a part's material at the times given", () => {
    const result = drawn(wheel({ parts: { lamp: { show: [[0.5, 0.75]], set: [[0.25, "fire"], [0.75, "ash"]] }, wind: { show: [0, 0.5] } } }));
    const loop = loopOf(result);
    checkLoop(loop);
    const fades = loop.a.filter((action) => action[0] === FADE);
    // The lamp, its label and leader, the flow and its label, and the lamp's copies in fire and ash.
    expect(fades.length).toBeGreaterThanOrEqual(5);
    expect(fadeOf([[0.5, 0.75]])).toEqual([[0, 0], [0.5, 0], [0.515, 1], [0.735, 1], [0.75, 0], [1, 0]]);
    expect(fadeOf([[0, 0.5]])).toEqual([[0, 1], [0.485, 1], [0.5, 0], [1, 0]]);
  });

  it("only shows or hides a flow or a link, and leaves out a name that is nothing, saying so", () => {
    const spec = {
      type: "illustration",
      parts: [
        { id: "a", ellipse: [20, 50, 5], material: "steel" },
        { id: "b", ellipse: [80, 50, 5], material: "steel" },
        { id: "rod", link: ["a", "b"], width: 2, material: "dark" },
      ],
      flows: [{ id: "f", path: [[10, 80], [60, 80]], label: "F" }],
      motion: { parts: { rod: { turn: "90*t", show: [0, 0.5] }, f: { move: [1, 1] }, ghost: { turn: 1 } } },
    };
    const result = drawn(spec);
    expect(result.warnings.join("\n")).toContain("motion.parts.rod: is a link");
    expect(result.warnings.join("\n")).toContain("motion.parts.f: is a flow");
    expect(result.mustFix.join("\n")).toContain('"ghost" is not the id of a part or a flow');
  });

  it("is walked through by phases: a still in the middle of each, and each as a lettered panel", () => {
    const four = readFileSync(new URL("../../examples/loops/3-four-stroke-cycle.json", import.meta.url), "utf8");
    const result = drawn(four, { maxWidth: 680 });
    const loop = loopOf(result);
    expect(loop.ph.map((phase) => phase.slice(0, 2))).toEqual([[0, 0.25], [0.25, 0.5], [0.5, 0.75], [0.75, 1]]);
    expect(loop.ph[2]![2]).toContain("Power");
    const stills = [1, 2, 3, 4].map((step) => drawn(four, { maxWidth: 680, step }).svg);
    expect(new Set(stills).size).toBe(4);
    for (const still of stills) expect(still).not.toContain("data-timeline");
    const panels = drawn(four, { maxWidth: 680, stepsAsPanels: true });
    for (const tag of ["(a)", "(b)", "(c)", "(d)"]) expect(panels.svg).toContain(`>${tag}<`);
    expect(panels.svg).toContain("Compression");
    expect(panels.svg).not.toContain("data-timeline");
  });

  it("draws a cycle without phases as four quarters, captioned by time, and its still at `still`", () => {
    const spec = wheel({ period: 2, still: 0.5, parts: { wheel: { turn: "-360*t" } } });
    const panels = drawn(spec, { stepsAsPanels: true });
    expect(panels.svg).toContain(">1.5 s<");
    expect(panels.svg).toContain(">(d)<");
    expect(drawn(spec).svg).toMatch(/rotate\(180\)/);
  });

  it("plays motion instead of steps, says so, and is not played with panels", () => {
    const both = drawn(wheel({ parts: { wheel: { turn: "-360*t" } } }, { steps: [{ caption: "x", show: ["lamp"] }] }));
    expect(both.warnings.join(" ")).toContain('steps: ignored: the figure has "motion"');
    expect(both.timeline?.steps).toEqual([]);
    const panelled = drawn({ type: "illustration", panels: [{ parts: [{ id: "a", ellipse: [50, 50, 9], material: "steel" }] }], motion: { parts: { a: { turn: "360*t" } } } });
    expect(panelled.warnings.join(" ")).toContain("a figure with panels is not played");
    expect(panelled.timeline).toBeUndefined();
  });

  it("reads loosely and writes the format's form: other spellings, a number as text, one range without its list", () => {
    const result = renderFigure(wheel({ duration: "3", repeat: false, parts: { wheel: { rotate: "-360*t", pivot: "axle", visible: [0, 0.5] } }, stages: [{ end: 0.5, text: "Half" }, { to: 1 }] }));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const loop = loopOf(result);
    expect(loop.p).toBe(3000);
    expect(loop.r).toBe(false);
    expect(loop.ph).toEqual([[0, 0.5, "Half"], [0.5, 1, ""]]);
  });

  it("holds its numbers to their bounds, and refuses phases out of order", () => {
    const result = drawn(wheel({ period: 999, still: 7, parts: { wheel: { turn: "1e7*t", grow: "100" } }, phases: [{ to: 0.5 }, { from: 0.2, to: 0.6 }, { to: 2 }] }));
    const loop = loopOf(result);
    expect(loop.p).toBe(60_000);
    expect(loop.s).toBe(1);
    expect(loop.ph).toHaveLength(1);
    expect(result.advice.join(" ")).toContain("goes outside -36000 to 36000; held there");
  });

  it("plays every looping example with no must-fix, each within its bounds", () => {
    const folder = new URL("../../examples/loops/", import.meta.url).pathname;
    const names = readdirSync(folder).filter((name) => name.endsWith(".json"));
    expect(names.length).toBeGreaterThanOrEqual(3);
    for (const name of names) {
      const result = drawn(readFileSync(folder + name, "utf8"), { maxWidth: 680 });
      expect(result.mustFix, name).toEqual([]);
      checkLoop(loopOf(result));
      expect(JSON.stringify(result.timeline).length, name).toBeLessThan(80_000);
    }
  });

  it("is bounded at its limits: every part driven by long formulas over the longest cycle draws in time", () => {
    const formula = `3*sin(2*pi*t + 0.1)*cos(4*pi*t) + 2*min(abs(sin(6*pi*t)), 0.5) - clamp(mod(t + 0.3, 1), 0.2, 0.8)`;
    expect([...formula].length).toBeLessThanOrEqual(LIMITS.expression);
    const parts = R(80, (i) => ({ id: `p${i}`, ellipse: [6 + (i % 10) * 10, 6 + Math.floor(i / 10) * 11, 3], material: "steel", label: `Part ${i}` }));
    const motion = {
      period: 60,
      parts: Object.fromEntries(R(LIMITS.driven, (i) => [`p${i}`, { move: [formula, formula], turn: formula, grow: `1 + 0.1*${formula}`.slice(0, 120), show: R(8, (k) => [k / 8, k / 8 + 0.1]) }])),
      phases: R(LIMITS.phases, (k) => ({ to: (k + 1) / LIMITS.phases, caption: `Phase ${k + 1}` })),
    };
    const spec = { type: "illustration", parts, motion };
    for (const options of [{}, { stepsAsPanels: true }]) {
      const started = performance.now();
      const result = drawn(spec, options);
      const ms = performance.now() - started;
      expect(ms, `${JSON.stringify(options)} took ${Math.round(ms)} ms`).toBeLessThan(1500);
      expect(result.svg.length).toBeLessThan(3_000_000);
    }
    const loop = loopOf(drawn(spec));
    checkLoop(loop);
    expect(JSON.stringify(loop).length).toBeLessThan(600_000);
    // A part more than the limit is left out, saying so.
    const over = drawn({ type: "illustration", parts, motion: { parts: Object.fromEntries(R(30, (i) => [`p${i}`, { turn: "360*t" }])) } });
    expect(over.mustFix.join(" ")).toContain(`only the first ${LIMITS.driven} move`);
  }, 30_000);

  it("never makes the engine throw, whatever `motion` holds", () => {
    const odd: unknown[] = [null, 1, "loop", [], true, { parts: [] }, { parts: { wheel: null } }, { parts: { wheel: { move: "x" } } }, { parts: { wheel: { move: [1] } } }, { parts: { __proto__: { turn: 1 } } }, { parts: { constructor: { turn: 1 } } }, { phases: "a" }, { phases: [null, 1, { to: "x" }] }, { period: -1, still: "x", loop: "yes" }, { parts: { wheel: { about: {}, show: "x", set: [[0.5, "nothing"]] } } }, { parts: { wheel: { about: "wheel.nowhere" } } }, { parts: { wheel: { about: "nobody" } } }];
    for (const motion of odd) {
      const result = renderFigure(wheel(motion));
      expect(result.ok, JSON.stringify(motion)).toBe(true);
      if (result.ok) expect(result.svg).not.toMatch(/NaN|Infinity|undefined/);
    }
  });

  it("is in the help, one section of its own within the bounds, whose example draws as it is", () => {
    expect(FIGURES_HELP).toContain("## Motion");
    expect([...helpFor("motion")].length).toBeLessThan(3500);
    const example = /`(\{"period"[^`]*\})`/.exec(FIGURES_HELP)![1]!;
    const pendulum = JSON.parse(readFileSync(new URL("../../examples/loops/1-pendulum.json", import.meta.url), "utf8")) as Record<string, unknown>;
    const result = drawn({ ...pendulum, motion: JSON.parse(example) });
    expect(result.warnings).toEqual([]);
    expect(result.notes).toEqual([]);
    expect(loopOf(result).ph).toHaveLength(2);
  });
});
