/** Every subject `recipeFor` has a recipe for, in the order of `RECIPES.md`. */
export declare const RECIPE_SUBJECTS: readonly string[];
/** How textbooks draw one subject's figures, or nothing for a subject there is no recipe for. Spaces read as `-`. */
export declare function recipeFor(subject: unknown): string | undefined;
