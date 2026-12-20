/**
 * A function of `x` written as text (`sin(x) + x^2 / 4`), read into a tree of closures. It is never evaluated as
 * code: the reader knows numbers, `x`, `pi`, `e`, five operators and a fixed list of functions, and nothing else.
 * Length is capped by the spec's limits and nesting here, so reading and evaluating are both bounded.
 */
export type Fn = (x: number) => number;
/** Reads `text` into a function of x, or says why it cannot be read. */
export declare function compile(text: string): {
    fn: Fn | undefined;
    error: string;
};
