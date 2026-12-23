import { readFileSync } from "node:fs";
import { createFigures } from "figurefactory";
import { describe, expect, test } from "vitest";
import { poker } from "./index.ts";
import { MAX } from "./read.ts";

const figures = createFigures({ kinds: [poker] });
const sample = (name: string) => readFileSync(new URL(`../examples/${name}.figurescript`, import.meta.url), "utf8");
const seats = [{ id: "A", stack: 100 }, { id: "B", stack: 100 }];
const base = { type: "poker", seats };

describe("Poker hand replay", () => {
  test.each(["holdem", "omaha", "omaha8", "stud", "stud8", "triple-draw"])("%s round-trips and settles", (name) => {
    const script = sample(name);
    const normal = figures.normalise(script);
    expect(normal.ok).toBe(true);
    if (!normal.ok) return;
    const printed = figures.formatSpec(normal.spec);
    expect(printed.ok).toBe(true);
    if (printed.ok) expect(figures.normalise(printed.text)).toEqual(normal);
    const render = figures.renderFigure(script);
    expect(render.ok).toBe(true);
    if (!render.ok) return;
    expect(render.mustFix).toEqual([]);
    const steps = render.timeline?.steps.length ?? 0;
    expect(steps).toBeGreaterThan(5);
    const final = figures.renderFigure(normal.spec, { step: steps });
    expect(final.ok && final.svg).toMatch(/aria-label="[^"]*Pot 0\./);
  });

  test("betting never fades the shared cards or either hand", () => {
    const result = figures.renderFigure(sample("holdem"));
    if (!result.ok || !result.timeline) throw Error("Expected a hand replay");
    const bet = result.timeline.steps.find(step => step.c === "A · Bets 4");
    expect(bet).toBeDefined();
    const cardKeys = [...result.svg.matchAll(/<g data-k="([^"]+)"[^>]*>(?:(?!<g data-k=)[\s\S])*?(?:[♠♣♥♦]|-weave\))/g)].map(match => match[1]);
    expect(cardKeys.length).toBeGreaterThanOrEqual(7);
    for (const action of bet!.a) {
      expect(cardKeys).not.toContain(action[1]);
      expect(action[2]).toBe(0);
    }
  });

  test("pot totals include posted chips, calls, raises and uncalled returns", () => {
    const script = 'poker\nseat A 100\nseat B 100\nstreet pre "A:p1 B:p2 A:r8 B:c"\nstreet flop "A:b10 B:f A:u10 A:w16" cards=2c3c4c';
    const raised = figures.renderFigure(script, { step: 4 });
    expect(raised.ok && raised.svg).toMatch(/aria-label="[^"]*Raises to 8\. Pot 10\./);
    const called = figures.renderFigure(script, { step: 5 });
    expect(called.ok && called.svg).toMatch(/aria-label="[^"]*Calls 6\. Pot 16\./);
    const returned = figures.renderFigure(script, { step: 9 });
    expect(returned.ok && returned.svg).toMatch(/aria-label="[^"]*Takes back 10\. Pot 16\./);
  });

  test("rejects duplicate cards, unknown references, unfunded actions and unordered streets", () => {
    for (const streets of [
      [{ name: "flop", cards: "AsKdQh" }],
      [{ name: "pre", actions: "C:b2" }],
      [{ name: "pre", actions: "A:b101" }],
      [{ name: "pre", actions: "A:w1" }],
      [{ name: "pre" }, { name: "flop", cards: "AsAsQh" }],
    ]) expect(figures.renderFigure({ ...base, streets }).ok).toBe(false);
  });

  test("triple draw can reuse an earlier discard but cannot redeal a card still held", () => {
    const script = 'poker\ngame 27\nseat A 40 2s3c4h9dKd\nseat B 40 2h3d5s8hTc\nstreet deal\nstreet draw1 deal="A:5:Jd B:0"';
    expect(figures.renderFigure(`${script}\nstreet draw2 deal="B:5:Kd"`).ok).toBe(true);
    expect(figures.renderFigure(`${script}\nstreet draw2 deal="B:5:Jd"`).ok).toBe(false);
  });

  test("bounds the number of seats and action frames", () => {
    const manySeats = Array.from({ length: MAX.seats }, (_, i) => ({ id: `S${i}`, stack: 10 }));
    expect(figures.renderFigure({ type: "poker", seats: manySeats }).ok).toBe(true);
    expect(figures.renderFigure({ type: "poker", seats: [...manySeats, { id: "Extra", stack: 10 }] }).ok).toBe(false);
    const actions = Array.from({ length: MAX.steps - 1 }, (_, i) => i % 2 ? "B:k" : "A:k").join(" ");
    expect(figures.renderFigure({ ...base, streets: [{ name: "pre", actions }] }).ok).toBe(true);
    expect(figures.renderFigure({ ...base, streets: [{ name: "pre", actions: actions + " A:k" }] }).ok).toBe(false);
    expect(figures.renderFigure({ ...base, streets: [{ name: "pre", actions: " ".repeat(MAX.actions + 1) }] }).ok).toBe(false);
  });

  test("markup stays text and inherited keys do not supply fields or variants", () => {
    const title = '<script>alert(1)</script>';
    const render = figures.renderFigure({ ...base, title });
    expect(render.ok && render.svg).toContain("&lt;script&gt;");
    expect(render.ok && render.svg).not.toContain("<script>");
    for (const game of ["constructor", "__proto__", { toString: 0, valueOf: 0 }]) {
      expect(figures.renderFigure({ ...base, game }).ok).toBe(false);
    }
    expect(figures.renderFigure({ ...base, seats: [Object.create(seats[0]!), seats[1]] }).ok).toBe(false);
  });
});
