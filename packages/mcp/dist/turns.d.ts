/**
 * Turns at something one caller may do at a time. Waiting callers go smallest first, and in the order they came when
 * the same size; `take` resolves with the function that ends the turn.
 */
export declare class Turns {
    private readonly waiting;
    private held;
    take(size: number): Promise<() => void>;
    private pass;
}
