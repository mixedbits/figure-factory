import { readFileSync } from "node:fs";
import { createFigures } from "figurefactory";
import { describe, expect, test } from "vitest";
import { poker, pokerWithBurns } from "./index.ts";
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

  test("a pot already made starts the hand on any street of a game with a board", () => {
    const script = 'poker\npot 12\nseat A 94 AsKd\nseat B 94\nstreet turn "B:b6" cards=2c7dJh4s\nstreet river cards=9c';
    const normal = figures.normalise(script);
    expect(normal.ok).toBe(true);
    if (!normal.ok) return;
    const printed = figures.formatSpec(normal.spec);
    expect(printed.ok && figures.normalise(printed.text)).toEqual(normal);
    const first = figures.renderFigure(script, { step: 0 });
    expect(first.ok && first.svg).toMatch(/aria-label="[^"]*Turn\. Turn\. Pot 12\. Board 2c 7d Jh 4s/);
    const last = figures.renderFigure(script, { step: 2 });
    expect(last.ok && last.svg).toMatch(/aria-label="[^"]*Pot 18\. Board 2c 7d Jh 4s 9c/);
    for (const over of [
      { pot: 0 }, { pot: 1.5 }, { pot: "12" }, { pot: MAX.chips + 1 }, { pot: 12, game: "stud" }, { pot: 12, game: "27" },
      { pot: 12, streets: [{ name: "turn", cards: "2c7dJh" }] },
      { pot: 12, streets: [{ name: "turn", cards: "2c7dJh4s" }, { name: "flop", cards: "3c4c5c" }] },
      { pot: 12, streets: [Object.create({ name: "turn" })] },
      { pot: 12, streets: [{ name: "constructor" }] },
      { pot: 12, streets: [{ name: { toString: 1, valueOf: 1 } }] },
      { streets: [{ name: "turn", cards: "2c7dJh4s" }] },
    ]) expect(figures.renderFigure({ ...base, ...over }).ok).toBe(false);
  });

  test("burns a card before each later street when asked, and draws the same as before when not", () => {
    const burned = (name: string, steps?: number) => {
      const script = sample(name).replace(/^seat/m, "burn true\nseat");
      const all = figures.renderFigure(script);
      if (!all.ok) throw Error(all.errors[0]);
      const at = figures.renderFigure(script, { step: steps ?? all.timeline!.steps.length });
      return at.ok ? /(\d) burned/.exec(at.svg)?.[1] : undefined;
    };
    expect(["holdem", "omaha8", "stud", "triple-draw"].map(name => burned(name))).toEqual(["3", "3", "4", "3"]);
    expect(burned("holdem", 1)).toBeUndefined();
    const normal = figures.normalise('poker\nburn true\nseat A 9\nseat B 9');
    expect(normal.ok && figures.formatSpec(normal.spec)).toMatchObject({ ok: true, text: expect.stringContaining("burn true") });
    const without = ["", "burn false\n"].map(row => {
      const drawn = figures.renderFigure(sample("holdem").replace(/^seat/m, `${row}seat`));
      return drawn.ok ? drawn.svg.replaceAll(/pattern id="([^"]+)-weave/.exec(drawn.svg)![1]!, "id") : "";
    });
    expect(without[0]).not.toMatch(/burned|Burn/);
    expect(without[1]).toBe(without[0]);
    for (const burn of ["yes", 1]) expect(figures.renderFigure({ ...base, burn }).ok).toBe(false);
  });

  test("circles marked seats, visible cards and the pot, and refuses anything else", () => {
    const script = 'poker "Pointing"\nmark "A As Kd pot"\nseat A 100 AsKd\nseat B 100 QcQh\nstreet pre "A:p1 B:p2 A:c B:k"\nstreet flop cards=2c7dJh';
    const normal = figures.normalise(script);
    expect(normal.ok).toBe(true);
    if (!normal.ok) return;
    const printed = figures.formatSpec(normal.spec);
    expect(printed.ok && figures.normalise(printed.text)).toEqual(normal);
    const render = figures.renderFigure(script, { step: 99 });
    expect(render.ok).toBe(true);
    if (!render.ok) return;
    expect(render.svg).toMatch(/aria-label="[^"]*Marked: A As Kd pot\.[^"]*"/);
    expect(render.svg.match(/stroke="#73e6ff"/g)?.length).toBeGreaterThanOrEqual(4);
    // The marks ride on the accent, without shifting the named parts or their steps.
    const plain = figures.renderFigure(script.replace('mark "A As Kd pot"\n', ""), { step: 99 });
    expect(plain.ok).toBe(true);
    if (plain.ok) expect(render.timeline).toEqual(plain.timeline);
    // A single position keeps all four named parts of each seat when marked.
    const position = figures.renderFigure('poker "Point"\nmark "A As pot"\nseat A 100 AsKd\nseat B 100 QcQh');
    expect(position.ok).toBe(true);
    if (position.ok) {
      expect(position.svg).toMatch(/<g data-k="seat0name"[^>]*>(?:(?!<g data-k=)[\s\S])*?A   ·   100/);
      expect(position.svg).toMatch(/<g data-k="seat0cards"[^>]*>(?:(?!<g data-k=)[\s\S])*?♠/);
      expect(position.svg).toContain('data-k="seat1name"');
      expect(position.svg).toContain('data-k="seat1cards"');
      expect(position.svg).toContain('data-k="seat1bet"');
      expect(position.svg).toContain('data-k="board4"');
    }
    const many = Array.from({ length: 13 }, (_, i) => `seat${i}`);
    for (const bad of [
      { mark: "" }, { mark: "A A" }, { mark: "C" }, { mark: "2h" }, { mark: "As As" }, { mark: "A pot Qc" },
      { mark: "pot pot" }, { mark: "??" }, { mark: "As, Kd" }, { mark: { toString: 1, valueOf: 1 } },
      { mark: many.join(" ") }, { mark: "A".repeat(161) },
      { seats: [{ id: "pot", stack: 100 }, { id: "B", stack: 100 }], mark: "pot" },
      { seats: [{ id: "As", stack: 100 }, { id: "B", stack: 100 }], mark: "As" },
    ]) {
      const drawn = figures.renderFigure({ ...base, ...bad, streets: [{ name: "pre" }] });
      expect(drawn.ok, JSON.stringify(bad)).toBe(false);
    }
  });

  test("a host can have the burned cards shown unless the hand says not to", () => {
    const burning = createFigures({ kinds: [pokerWithBurns] });
    // Every drawing has ids of its own.
    const drawn = (engine: typeof figures, spec: unknown) => {
      const { svg } = engine.renderFigure(spec, { step: 99 }) as { svg: string };
      return svg.replaceAll(/pattern id="([^"]+)-weave/.exec(svg)![1]!, "id");
    };
    for (const name of ["holdem", "omaha", "omaha8", "stud", "stud8", "triple-draw"]) {
      const asked = (value: boolean) => sample(name).replace(/^seat/m, `burn ${value}\nseat`);
      expect(drawn(burning, sample(name))).toMatch(/aria-label="[^"]*\d burned/);
      expect(drawn(burning, sample(name))).toBe(drawn(figures, asked(true)));
      expect(drawn(burning, asked(false))).toBe(drawn(figures, sample(name)));
      // The strict form says which it is, so that either engine draws it the same.
      for (const script of [sample(name), asked(false)]) {
        const normal = burning.normalise(script);
        if (!normal.ok) throw Error(normal.errors[0]);
        expect(normal.spec).toMatchObject({ burn: script === sample(name) });
        expect(drawn(burning, normal.spec)).toBe(drawn(burning, script));
        expect(drawn(figures, normal.spec)).toBe(drawn(burning, script));
      }
    }
    for (const burn of ["no", 0]) expect(burning.renderFigure({ ...base, burn }).ok).toBe(false);
    expect(burning.helpFor("poker")).toContain("`burn false` hides them");
    expect(figures.helpFor("poker")).not.toContain("burn false");
  });

  test("a position on its own names its parts, the same whatever is on them", () => {
    const parts = (rows: string) => {
      const drawn = figures.renderFigure(`poker\nburn true\n${rows}seat A 9\nseat B 9`);
      return drawn.ok ? [...drawn.svg.matchAll(/data-k="([^"]+)"/g)].map(match => match[1]) : [];
    };
    expect(parts("")).toEqual(["street", "action", "pot", "board0", "board1", "board2", "board3", "board4",
      "seat0turn", "seat0name", "seat0cards", "seat0bet", "seat1turn", "seat1name", "seat1cards", "seat1bet", "burn"]);
    expect(parts("game stud\n")).toEqual(parts(""));
    expect(parts("").length).toBe(new Set(parts("")).size);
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
