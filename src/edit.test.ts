import { describe, expect, it } from "vitest";
import { EDIT_HELP, editLines, formatSpec, HELP_KINDS, helpFor, helpForKinds, LAID_OUT_KINDS, LIMITS, numberLines, renderFigure } from "./index.ts";

const FLOW = 'flow "Order"\nnode a Start\nnode b Pay\nedge a b';
const edited = (edits: string, script = FLOW): string => {
  const result = editLines(script, edits);
  if (!result.ok) throw new Error(result.error);
  return result.text;
};

describe("fixing a figure by its lines", () => {
  it("shows a script with its lines numbered from 1", () => {
    expect(numberLines(FLOW)).toBe('1: flow "Order"\n2: node a Start\n3: node b Pay\n4: edge a b');
  });

  it("replaces, removes and adds lines, all counted from the script as given and in any order", () => {
    expect(edited('3: node b "Pay now"')).toBe('flow "Order"\nnode a Start\nnode b "Pay now"\nedge a b');
    expect(edited("4:\n3:")).toBe('flow "Order"\nnode a Start');
    expect(edited("4+: edge b c\n3+: node c Ship\n1: flow\n3+: node d Done")).toBe("flow\nnode a Start\nnode b Pay\nnode c Ship\nnode d Done\nedge a b\nedge b c");
    expect(edited("  2:node a Begin \r\n\n2+:node z Z")).toBe('flow "Order"\nnode a Begin\nnode z Z\nnode b Pay\nedge a b');
    // A colon, a number and a replacement pattern in a line are its own text.
    expect(edited('2: node a "3: $& $1"')).toContain('node a "3: $& $1"');
  });

  it("counts lines as the reader's errors do, with blank lines or a fence around the script", () => {
    const rows = 'flow\nnode a A\nnode b B C D\nedge a b';
    for (const script of [rows, `\n\n${rows}\n`, "```figurescript\n" + rows + "\n```", "\n```figurescript\r\n\n" + rows + "\n```\n"]) {
      const refused = renderFigure(script);
      expect(refused.ok ? "" : refused.errors[0]).toContain("line 3");
      expect(numberLines(script).split("\n")[2]).toBe("3: node b B C D");
      expect(renderFigure(edited('3: node b "B C D"', script)).ok).toBe(true);
    }
  });

  it("teaches what it reads, and a fixed figure draws as one written whole", () => {
    for (const [, example] of EDIT_HELP.matchAll(/`([^`]+)`/g)) expect(editLines(FLOW, example!).ok, example).toBe(true);
    const whole = renderFigure('flow "Order"\nnode a Start\nnode b "Pay now"\nnode c Ship\nedge a b\nedge b c', { id: "same" });
    expect(renderFigure(edited('3: node b "Pay now"\n3+: node c Ship\n4+: edge b c'), { id: "same" })).toEqual(whole);
    expect(whole.ok).toBe(true);
  });

  it("refuses the lot when any of it is no change of a line there is", () => {
    for (const edits of ["", " \n ", "FINE", "0: x", "5: x", "5+: x", "-1: x", "1.5: x", "2+:", "2: x\n2: y", "2:\n2: y", "2: ok\nand more words", "99999999999999999999: x", "1e1: x", "__proto__: x", "constructor: x", "```figure\n2: x\n```"]) {
      const result = editLines(FLOW, edits);
      expect(result.ok, edits).toBe(false);
    }
  });

  it("is bounded, in time as well, and adds nothing the reader would let through", () => {
    expect(editLines("x".repeat(LIMITS.input + 1), "1: y").ok).toBe(false);
    expect(editLines(FLOW, "1: " + "y".repeat(LIMITS.input)).ok).toBe(false);
    expect(editLines("x".repeat(LIMITS.input - 5), "1+: " + "y".repeat(100)).ok).toBe(false);
    const started = performance.now();
    expect(editLines(FLOW, "2+: a\n".repeat(30_000)).ok).toBe(true);
    expect(editLines(FLOW, " ".repeat(LIMITS.input)).ok).toBe(false);
    expect(editLines(FLOW, "1".repeat(LIMITS.input)).ok).toBe(false);
    expect(performance.now() - started).toBeLessThan(500);
    const markup = renderFigure(edited('2: node a "<script>do()</script>"'));
    expect(markup.ok && !markup.svg.includes("<script>")).toBe(true);
    expect(renderFigure(edited("2: __proto__ x")).ok).toBe(false);
    expect(Object.hasOwn(Object.prototype, "x")).toBe(false);
  });

  it("costs a small part of the figure written again", () => {
    const rows = Array.from({ length: 24 }, (_, i) => `ellipse rock [${10 + i * 3},50,6,4] id=p${i} label="Part ${i}"`);
    const script = formatSpec(["illustration", ...rows].join("\n"));
    if (!script.ok) throw new Error("not read");
    const fix = '7: ellipse magma [25,50,6,4] id=p5 label="Part 5"';
    expect(fix.length * 10).toBeLessThan(script.text.length);
    expect(renderFigure(edited(fix, script.text)).ok).toBe(true);
  });
});

describe("the help for some of the kinds", () => {
  it("has the opening once, those kinds' sections as the whole help has them, and the list of kinds", () => {
    const text = helpForKinds(["flow", "steps", "molecule", "state"]);
    expect(text.match(/^# Figures$/gm)).toHaveLength(1);
    expect(text.match(/^## .*/gm)).toEqual(["## Diagrams: `architecture`, `state`, `flow`", "## `molecule`", "## Steps (any type)"]);
    expect(text.endsWith(`Kinds: ${HELP_KINDS.join(", ")}.`)).toBe(true);
    expect(text).not.toContain("more -->");
    expect(helpForKinds(["steps", "Flow ", "molecule"])).toBe(helpForKinds(["molecule", "flow", "steps"]));
    expect(helpForKinds(["nope", "__proto__", "constructor"])).toBe(helpFor("nope"));
    expect(helpForKinds([])).toBe(helpFor(undefined));
  });
});

describe("the kinds the engine lays out", () => {
  it("are kinds of its own, without those where the writer places things or marks atoms", () => {
    for (const kind of LAID_OUT_KINDS) expect(HELP_KINDS).toContain(kind);
    for (const kind of ["illustration", "solid", "molecule", "plot"]) expect(LAID_OUT_KINDS).not.toContain(kind);
  });
});
