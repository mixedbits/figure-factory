/**
 * Fixing a figure by its lines. A model shown a FigureScript drawing with its lines numbered (`numberLines`) can
 * answer with only the lines that change, not the whole drawing again, and `editLines` puts them in. It works on
 * text alone: what comes out is a script like any other, read by the one reader with the same limits.
 */
/** What a model is told about it: for a host to put in its instructions, beside a script with numbered lines. */
export declare const EDIT_HELP = "Fix by line number, one change a line, numbered as given:\n`3: node a \"New label\"` replaces line 3, `3:` alone removes it, `3+: edge a b` adds a line after line 3 (repeat it to add more).\nWrite each changed line whole. Lines you don't name stay as they are.";
/** The script as a model is shown it: each line after its number, counted from 1. */
export declare function numberLines(script: string): string;
export type Edited = {
    ok: true;
    text: string;
} | {
    ok: false;
    error: string;
};
/**
 * The script with the changes put in. All of them count from the script as given, in whatever order they come. A line
 * that is no change, a number the script has no line for, or a line changed twice refuses the lot: half a fix is none.
 * Whether the result draws is for `renderFigure` to say.
 */
export declare function editLines(script: string, edits: string): Edited;
