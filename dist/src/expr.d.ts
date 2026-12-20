/**
 * A function of one variable written as text (`sin(x) + x^2 / 4`, or of `t` for motion), read into a tree of
 * closures. It is never evaluated as code: the reader knows numbers, its one variable, `pi`, `e`, five operators and
 * a fixed list of functions, and nothing else. Length is capped by the spec's limits and nesting here, so reading
 * and evaluating are both bounded: a tree has at most one node for each character read.
 */
export type Fn = (x: number) => number;
/** Reads `text` into a function of `variable` (x unless said), or says why it cannot be read. */
export declare function compile(text: string, variable?: string): {
    fn: Fn | undefined;
    error: string;
};
