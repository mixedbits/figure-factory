import { type Kinds } from "./kinds.ts";
/**
 * A spec as the format has it. The reader is lenient: it reads other spellings of keys and names, mends common
 * slips in the JSON, ignores what it does not know and leaves out what it cannot read. `normalise` gives back the
 * spec written the strict way, saying the same thing: the keys and names of the format, nothing the reader ignored,
 * no entry it left out.
 *
 * There is one reader. As it reads a spec to draw it, it writes down each value it accepts under the format's own
 * key (`reading.ts`), and what it has written down by the end is the strict form. So the strict form is exactly
 * what was read: drawing it gives the picture the spec given gives, and reading it again changes nothing.
 */
export type Normalised = {
    ok: true;
    spec: Record<string, unknown>; /** What the reader ignored, left out, replaced or repaired. */
    warnings: string[];
} | {
    ok: false;
    errors: string[];
    warnings: string[];
};
/**
 * The spec written the way the format has it, and what the reader had to say about it as given. A spec the reader
 * refuses is refused here, with the same errors.
 */
export declare function normalise(input: unknown): Normalised;
export declare function normaliseWith(input: unknown, kinds: Kinds): Normalised;
/** What is wrong with a spec as an instance of the schema: nothing when it is in the format's own form. */
export declare function checkSpec(value: unknown): string[];
export declare function checkWith(value: unknown, kinds: Kinds): string[];
export type Formatted = {
    ok: true;
    text: string;
    warnings: string[];
} | {
    ok: false;
    errors: string[];
    warnings: string[];
};
/** Write validated data as FigureScript for a model or indented JSON for inspection. */
export declare function formatSpec(input: unknown, format?: "figurescript" | "json"): Formatted;
export declare function formatWith(input: unknown, format: "figurescript" | "json", kinds: Kinds): Formatted;
