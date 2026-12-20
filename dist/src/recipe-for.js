import { RECIPES } from "./recipes.js";
function subjectOf(heading) {
    return heading.slice(3).trim().toLowerCase().split(/\s+/).join("-");
}
const recipes = RECIPES.split(/\n(?=## )/)
    .slice(1)
    .map((text) => ({ subject: subjectOf(text.slice(0, text.indexOf("\n"))), text: text.trim() }));
/** Every subject `recipeFor` has a recipe for, in the order of `RECIPES.md`. */
export const RECIPE_SUBJECTS = recipes.map((recipe) => recipe.subject);
/** How textbooks draw one subject's figures, or nothing for a subject there is no recipe for. Spaces read as `-`. */
export function recipeFor(subject) {
    if (typeof subject !== "string")
        return undefined;
    const name = subjectOf(`## ${subject}`);
    return recipes.find((recipe) => recipe.subject === name)?.text;
}
