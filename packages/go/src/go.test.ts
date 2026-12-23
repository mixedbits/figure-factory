import { readFileSync } from "node:fs";
import { createFigures } from "figurefactory";
import { expect, test } from "vitest";
import { go, HELP } from "./index.ts";
import { MAX_MOVES, MAX_TEXT } from "./game.ts";

const figures = createFigures({ kinds: [go] });
const example = (name: string) => readFileSync(new URL(`../examples/${name}.figurescript`, import.meta.url), "utf8");

test.each(["opening", "ko", "capture"])("%s round trips and renders every step", name => {
  const script = example(name);
  const normal = figures.normalise(script);
  if (!normal.ok) throw Error(normal.errors.join());
  const written = figures.formatSpec(normal.spec);
  expect(written.ok && figures.normalise(written.text)).toEqual(normal);
  const result = figures.renderFigure(script);
  if (!result.ok || !result.timeline) throw Error("Missing replay");
  expect(result.mustFix).toEqual([]);
  for (let step = 0; step <= result.timeline.steps.length; step++) {
    const still = figures.renderFigure(normal.spec, { step });
    expect(still.ok && still.mustFix).toEqual([]);
  }
});

test("captures the entire string and updates the position description", () => {
  const result = figures.renderFigure(example("capture"), { step: 1 });
  if (!result.ok) throw Error(result.errors.join());
  const label = /aria-label="([^"]+)"/.exec(result.svg)![1]!;
  expect(label).toContain("captures 2");
  expect(label).toContain("black E5");
  expect(label).not.toContain("white D4");
  expect(label).not.toContain("white E4");
  expect(result.places!.A1!.y).toBeGreaterThan(result.places!.A9!.y);
  expect(result.places!.J9!.x).toBeGreaterThan(result.places!.H9!.x);
  expect(result.places!.I9).toBeUndefined();
});

test("rejects immediate ko, occupied points, dead setup groups and self-capture", () => {
  const ko = example("ko").replace("C4 K10 K9 C3", "C4 C3");
  for (const input of [ko, 'go\nmoves "A1 A1"', 'go\nblack A1\nwhite "B1 A2"', 'go\nwhite "B1 A2"\nmoves A1']) {
    expect(figures.renderFigure(input).ok).toBe(false);
  }
  const snap = figures.renderFigure('go\nblack "B2 C1"\nwhite "B1 A2"\nmoves A1', { step: 1 });
  expect(snap.ok && snap.svg).toContain("captures 1");
});

test("handles passes, first player, step limits and text limits", () => {
  const result = figures.renderFigure('go\nturn white\nmoves "pass t19"');
  expect(result.ok && result.timeline?.steps.map(step => step.c)).toEqual(["White passes", "Black T19"]);
  const moves = Array(MAX_MOVES).fill("PASS").join(" ");
  const base = { type: "go", moves };
  expect(figures.renderFigure(base).ok).toBe(true);
  expect(figures.renderFigure({ ...base, moves: moves + " PASS" }).ok).toBe(false);
  expect(figures.renderFigure({ ...base, moves: moves.padEnd(MAX_TEXT) }).ok).toBe(true);
  expect(figures.renderFigure({ ...base, moves: moves.padEnd(MAX_TEXT + 1) }).ok).toBe(false);
});

test("rejects invalid inputs, escapes markup and ignores inherited moves", () => {
  for (const moves of ["I4", "T20", "A0", "J10", "constructor", "__proto__", "<script>", 1, {}, ["B2"]]) {
    expect(figures.renderFigure({ type: "go", size: 9, moves }).ok).toBe(false);
  }
  const input = Object.assign(Object.create({ moves: "A1 A1" }), { type: "go", title: "<script>" });
  const result = figures.renderFigure(input);
  expect(result.ok && result.svg).toContain("&lt;script&gt;");
  expect(result.ok && result.timeline).toBeUndefined();
  expect(figures.renderFigure({ type: "go", size: 20 }).ok).toBe(false);
  expect(figures.renderFigure({ type: "go", mark: "X1" }).ok).toBe(false);
  expect(figures.renderFigure({ type: "go", black: "A1", white: "A1" }).ok).toBe(false);
  expect(figures.renderFigure(HELP.split("figurescript\n")[1]!.split("\n\x60")[0]).ok).toBe(true);
});
