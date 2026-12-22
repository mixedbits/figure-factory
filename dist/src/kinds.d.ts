import type { FigureKind, KindData, KindDrawing, KindSetting, KindSteps } from "./kind.ts";
import type { Plan } from "./motion/plan.ts";
import type { Schema } from "./schema.ts";
/**
 * The kinds from add-ons one engine knows beside the core's own. They are handed to `createFigures`, checked once,
 * and passed along with each spec it reads: nothing is registered for anyone else. The reader, the writer, the
 * schema and the help ask here for a kind they don't have themselves; the core alone asks `NO_KINDS`.
 */
/** A row of FigureScript: the list it adds to, and the fields that may stand without a name. */
export type Row = readonly [list: string, ...fields: string[]];
export interface AddedKind {
    kind: FigureKind;
    rows: ReadonlyMap<string, Row>;
    /** For each list, the word of the row that writes it. */
    commands: ReadonlyMap<string, string>;
}
/** An add-on that can't be used as it is: a mistake in its code, not in a spec. */
export declare class KindFailure extends Error {
}
export declare class Kinds {
    private readonly added;
    private readonly words;
    /** The schema of a spec this engine reads. */
    readonly schema: Schema;
    constructor(kinds?: readonly FigureKind[]);
    private add;
    get types(): string[];
    get(type: string): AddedKind | undefined;
    /** The kind a word names, by its type or an alias. */
    named(word: string): string | undefined;
    /** What to say of a spec whose type is an add-on's that is not here, if it is a known one. */
    missing(type: string): string | undefined;
}
export declare const NO_KINDS: Kinds;
/** Runs an add-on's own code: what it throws refuses the figure, and says which kind it was. */
export declare function asked<T>(kind: FigureKind, what: string, run: () => T): T;
/** The steps an add-on gives, as the engine plans them. */
export declare function planOf(kind: FigureKind, given: KindSteps): Plan;
/** What a figure larger than any may be is refused with. */
export declare function tooLarge(size: number, most: number): string;
/** Whether a plan's steps name anything the drawing should have marked. */
export declare function namesSomething(plan: Plan): boolean;
/** An add-on's drawing, held to what the engine itself writes. `most` is the most characters a figure may be. */
export declare function drawAdded(kind: FigureKind, data: KindData, setting: KindSetting, most: number): KindDrawing;
