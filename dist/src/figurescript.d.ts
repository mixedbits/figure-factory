import { type Kinds } from "./kinds.ts";
type Bag = Record<string, unknown>;
/** Internal, already size-checked FigureScript data. The private brand cannot be
 * supplied in model text. It keeps large numeric tables on the text size budget. */
export declare class ScriptData {
    #private;
    constructor(data: Bag);
    static unwrap(input: unknown): Bag | undefined;
    toJSON(): Bag;
}
type Result = {
    ok: true;
    value: Bag;
    repairs: string[];
} | {
    ok: false;
    message: string;
};
/** Read one edit value with the same nesting and quoting limits as a row. */
export declare function editValue(text: string): unknown;
/** Called on bounded input. Leave JSON (including the reader's prose and fence repairs) to readJson. */
export declare function readScript(text: string, kinds?: Kinds): Result | undefined;
export declare function encode(v: unknown): string;
/** Only called on canonical v1 data. Any other top-level field fits in one property line. */
export declare function writeScript(spec: Bag, kinds?: Kinds): string;
export {};
