import { describe, expect, it } from "vitest";
import { FIGURES_HELP, HELP_KINDS, helpFor } from "./index.ts";

/** One kind's instructions at a time: the part of the help a host gives for `figure_help` or `help <kind>`. */

const TYPES = ["architecture", "state", "flow", "sequence", "bar", "line", "area", "scatter", "pie", "donut", "histogram", "plot", "illustration", "solid", "molecule"];
const length = (text: string): number => [...text].length;

describe("helpFor", () => {
  it("knows every type, steps and motion", () => {
    expect([...HELP_KINDS].sort()).toEqual([...TYPES, "steps", "motion", "figurescript"].sort());
  });

  it("gives each kind the opening, its own section and the list of kinds, within the bounds", () => {
    for (const kind of HELP_KINDS) {
      const text = helpFor(kind);
      expect(text.startsWith("# Figures\n"), kind).toBe(true);
      expect(text, kind).toContain(kind);
      expect(text.endsWith(`Kinds: ${HELP_KINDS.join(", ")}.`), kind).toBe(true);
      expect(text.match(/^## /gm), kind).toHaveLength(1);
      expect(length(text), kind).toBeLessThan(3500);
    }
    expect(length(helpFor("sequence"))).toBeLessThan(1000);
    expect(helpFor("bar")).not.toContain("```figurescript\nplot");
    expect(helpFor("bar")).not.toContain("## Diagrams");
    expect(helpFor("illustration")).toContain("Materials:");
    expect(helpFor("steps")).toContain("## Steps (any type)");
    // A kind's help says more than the whole help does: the details after `<!-- more -->`.
    expect(helpFor("motion")).toContain("clamp(v,lo,hi)");
    expect(FIGURES_HELP).not.toContain("clamp(v,lo,hi)");
    expect(helpFor("motion")).not.toContain("<!--");
  });

  it("takes every section of the help, nothing more", () => {
    const sections = FIGURES_HELP.split(/\n(?=## )/).slice(1).map((text) => text.trim());
    const given = new Set(HELP_KINDS.map((kind) => helpFor(kind)));
    expect(given.size).toBe(HELP_KINDS.length);
    for (const section of sections) expect([...given].filter((text) => text.includes(section))).toHaveLength(1);
  });

  it("reads a kind loosely, and gives only the list for anything else", () => {
    expect(helpFor(" Flow ")).toBe(helpFor("flow"));
    const list = `No help for that kind. Kinds: ${HELP_KINDS.join(", ")}.`;
    for (const odd of ["", "nope", "toString", "__proto__", "constructor", "<script>", "../flow", "flow\n## x", 1, null, undefined, {}, ["flow"], true]) {
      expect(helpFor(odd), String(odd)).toBe(list);
    }
  });
});
