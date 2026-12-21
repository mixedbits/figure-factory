type Bag = Record<string, unknown>;
type Result = {
    ok: true;
    value: Bag;
    repairs: string[];
} | {
    ok: false;
    message: string;
};
/** Called on bounded input. Leave JSON (including the reader's prose and fence repairs) to readJson. */
export declare function readScript(text: string): Result | undefined;
/** Only called on canonical v1 data. Any other top-level field fits in one property line. */
export declare function writeScript(spec: Bag): string;
export {};
