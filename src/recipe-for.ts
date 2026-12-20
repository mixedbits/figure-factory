import { RECIPES } from "./recipes.ts";

/**
 * One subject's recipe, for a host that knows what a figure is about (the MCP server's `figure_help` with a
 * `subject`). `RECIPES.md` is split at its `##` headings; a heading's words, lower case and joined by `-`, name the
 * subject (`## Earth science` is `earth-science`). The recipes are not part of `FIGURES_HELP`.
 */

interface Recipe {
  subject: string;
  text: string;
}

function subjectOf(heading: string): string {
  return heading.slice(3).trim().toLowerCase().split(/\s+/).join("-");
}

const recipes: Recipe[] = RECIPES.split(/\n(?=## )/)
  .slice(1)
  .map((text) => ({ subject: subjectOf(text.slice(0, text.indexOf("\n"))), text: text.trim() }));

/** Every subject `recipeFor` has a recipe for, in the order of `RECIPES.md`. */
export const RECIPE_SUBJECTS: readonly string[] = recipes.map((recipe) => recipe.subject);

/** How textbooks draw one subject's figures, or nothing for a subject there is no recipe for. Spaces read as `-`. */
export function recipeFor(subject: unknown): string | undefined {
  if (typeof subject !== "string") return undefined;
  const name = subjectOf(`## ${subject}`);
  return recipes.find((recipe) => recipe.subject === name)?.text;
}
