import { readFileSync } from "node:fs";
import { createFigures } from "figurefactory";
import { expect, test } from "vitest";
import { MAX_BET, MAX_TEXT, total } from "./game.ts";
import { blackjack } from "./index.ts";

const figures = createFigures({ kinds: [blackjack] });
const deal = { type: "blackjack", dealer: "6c", player: "8d8s" };

test.each(["double", "split", "soft"])("%s round trips and renders every step", name => {
  const script = readFileSync(new URL(`../examples/${name}.figurescript`, import.meta.url), "utf8");
  const normal = figures.normalise(script);
  if (!normal.ok) throw Error(normal.errors.join());
  const written = figures.formatSpec(normal.spec);
  expect(written.ok && figures.normalise(written.text)).toEqual(normal);
  const result = figures.renderFigure(script);
  if (!result.ok || !result.timeline) throw Error("No replay");
  for (let step = 0; step <= result.timeline.steps.length; step++) {
    const still = figures.renderFigure(normal.spec, { step, maxWidth: 320 });
    expect(still.ok && still.mustFix).toEqual([]);
  }
});

test("scores soft aces, naturals and split hands", () => {
  expect(total(["As", "Ad", "8c"])).toEqual({ value: 20, soft: true });
  expect(total(["As", "Ad", "8c", "4c"])).toEqual({ value: 14, soft: false });
  const push = figures.renderFigure({ ...deal, player: "AsTh", dealer: "Kd", moves: "/ Ah" }, { step: 1 });
  expect(push.ok && push.svg).toContain("Blackjack · Push");
  const split = figures.renderFigure({ ...deal, moves: "p3sKh dTc s / 9h 4d" }, { step: 5 });
  if (!split.ok) throw Error(split.errors.join());
  expect(split.svg).toContain("Hand 1 · 21 · Win, 8d 3s Tc, bet 20");
  expect(split.svg).toContain("Hand 2 · 18 · Loss, 8s Kh, bet 10");
  const surrender = figures.renderFigure({ ...deal, moves: "r" }, { step: 1 });
  expect(surrender.ok && surrender.svg).toContain("Surrender");
});

test("writes a ten as 10, marks the hand to play and the result, and gives two short hands one row", () => {
  const draw = (moves: string, step: number) => {
    const still = figures.renderFigure({ ...deal, moves }, { step, maxWidth: 300 });
    if (!still.ok) throw Error(still.errors.join());
    return still;
  };
  const isMarked = (svg: string, hand: number) => svg.includes(`data-k="split${hand}turnx">`);
  const split = draw("p3sTh h7c s s / Td 9h", 1);
  expect(split.svg).toContain(">10</text>");
  expect([isMarked(split.svg, 0), isMarked(split.svg, 1)]).toEqual([true, false]);
  const over = draw("p3sTh h7c s s / Td 9h", 6);
  expect([isMarked(over.svg, 0), isMarked(over.svg, 1)]).toEqual([false, false]);
  expect(over.svg).toMatch(/fill="#f0c66f"\/><text[^>]*>18 · Win</);
  expect(draw("p3sTh h2c h2d h2h s s", 6).height).toBeGreaterThan(split.height + 100);
});

test("rejects impossible decisions, extra hits on soft 17 and malformed cards", () => {
  for (const moves of ["hZZ", "s h2d", "d2c s", "h2s d5d", "/ Kd", "s /", "s / As 2c", "p2c", "p2c2h p3h4h", "hKs h2c"]) {
    expect(figures.renderFigure({ ...deal, moves }).ok, moves).toBe(false);
  }
  expect(figures.renderFigure({ ...deal, player: "8d7c", moves: "p3sKh" }).ok).toBe(false);
});

test("bounds bets and text and keeps untrusted data out of artwork", () => {
  const limit = { ...deal, bet: MAX_BET, moves: "s".padEnd(MAX_TEXT) };
  expect(figures.renderFigure(limit).ok).toBe(true);
  expect(figures.renderFigure({ ...limit, moves: limit.moves + " " }).ok).toBe(false);
  for (const bet of [MAX_BET + 1, 0, -1, 1.2, "constructor"]) expect(figures.renderFigure({ ...deal, bet }).ok).toBe(false);
  for (const player of ["<script>", "__proto__", "constructor", [], {}, "As", "AsKd7c"]) {
    expect(figures.renderFigure({ ...deal, player }).ok).toBe(false);
  }
  const title = figures.renderFigure({ ...deal, title: "<script>" });
  expect(title.ok && title.svg).toContain("&lt;script&gt;");
  expect(figures.renderFigure(Object.assign(Object.create({ dealer: "6s" }), { type: "blackjack", player: "8s8c" })).ok).toBe(false);
});

test("supports 40 steps and rejects one more", () => {
  const hand = [...Array(7).fill("hAd"), "h2d", ...Array(8).fill("hAc"), "s"];
  const moves = ["pAsAh", ...hand, ...hand, "/", "As", "As", "Ad", "As", "Ah"].join(" ");
  const input = { type: "blackjack", player: "2c2h", dealer: "Ac", moves };
  const result = figures.renderFigure(input, { maxWidth: 320 });
  expect(result.ok && result.timeline?.steps.length).toBe(40);
  expect(figures.renderFigure({ ...input, moves: moves + " Ah" }).ok).toBe(false);
});
