import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FIGURES_BRIEF, FIGURES_HELP, RECIPE_SUBJECTS, recipeFor, renderFigure } from "./index.ts";
import { RECIPES } from "./recipes.ts";

/** How textbooks draw each subject: one recipe a subject, kept apart from the help every figure is given. */

const SUBJECTS = ["chemistry", "biochemistry", "biology", "physics", "earth-science", "math", "computing"];
const length = (text: string): number => [...text].length;

function specsIn(text: string): string[] {
  return [...text.matchAll(/```figurescript\n([\s\S]*?)```/g)].map((match) => match[1]!);
}

describe("recipeFor", () => {
  it("is RECIPES.md, as a string", () => {
    expect(RECIPES).toBe(readFileSync(new URL("../RECIPES.md", import.meta.url), "utf8").trim());
  });

  it("knows every subject, each recipe short and its own", () => {
    expect([...RECIPE_SUBJECTS]).toEqual(SUBJECTS);
    for (const subject of RECIPE_SUBJECTS) {
      const text = recipeFor(subject)!;
      expect(text.startsWith("## "), subject).toBe(true);
      expect(text.match(/^## /gm), subject).toHaveLength(1);
      expect(length(text), subject).toBeGreaterThan(800);
      expect(length(text), subject).toBeLessThan(1600);
      expect(text, subject).toContain("Not yet:");
    }
  });

  it("is not part of the help or the brief", () => {
    expect(FIGURES_HELP).not.toContain("## Chemistry");
    expect(FIGURES_BRIEF).not.toContain("## Chemistry");
  });

  it("reads a subject loosely, and gives nothing for anything else", () => {
    expect(recipeFor(" Physics ")).toBe(recipeFor("physics"));
    expect(recipeFor("Earth science")).toBe(recipeFor("earth-science"));
    for (const odd of ["", "nope", "toString", "__proto__", "constructor", "<script>", "physics\n## x", "## physics", 1, null, undefined, {}, ["physics"], true]) {
      expect(recipeFor(odd), String(odd)).toBeUndefined();
    }
  });

  it("draws every spec a recipe shows, with nothing to fix", () => {
    const specs = RECIPE_SUBJECTS.flatMap((subject) => specsIn(recipeFor(subject)!));
    expect(specs.length).toBeGreaterThan(1);
    for (const spec of specs) {
      const result = renderFigure(spec);
      expect(result.ok, spec).toBe(true);
      if (!result.ok) continue;
      expect(result.mustFix, spec).toEqual([]);
      expect(result.warnings, spec).toEqual([]);
    }
  });
});
