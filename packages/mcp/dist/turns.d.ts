/**
 * Turns at something at most `capacity` callers may do at once. Waiting callers go smallest first, and in the order
 * they came when the same size; `take` resolves with the function that ends the turn.
 */
export declare class Turns {
    private readonly waiting;
    private held;
    private readonly capacity;
    constructor(capacity?: number);
    take(size: number): Promise<() => void>;
    private pass;
}
