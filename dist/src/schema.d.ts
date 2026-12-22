import type { FigureKind } from "./kind.ts";
/**
 * The JSON Schema (draft 2020-12) of a spec, version 1: the strict form of what the reader reads. It is built here
 * from the format's own tables (`format.ts`) and the engine's limits: every object's properties are the keys the
 * reader checks against, and every `enum` is the list the reader looks a name up in. The value under each key is
 * written out below; `objectSchema` refuses to build an object whose values and keys do not match one for one, so a
 * key cannot be added to the format without saying here what it holds.
 *
 * The reader is more lenient than the schema: other spellings, names in other words, a number where a list of one
 * is meant. `normalise` turns what the reader accepts into what the schema describes.
 *
 * What a schema cannot say is left to the reader: that an id names something, that a list has something to draw.
 */
export type Schema = {
    readonly [keyword: string]: unknown;
};
/** The JSON Schema of a spec, version 1. One object, built once; treat it as read-only. */
export declare const FIGURE_SCHEMA: Schema;
export declare function definitionName(type: string): string;
/** The schema of an engine that also knows `kinds`: this one, with a form for each. */
export declare function schemaWith(kinds: readonly FigureKind[]): Schema;
/** The names of the definitions, for a test that every one of them is reached. */
export declare function definitionNames(): string[];
