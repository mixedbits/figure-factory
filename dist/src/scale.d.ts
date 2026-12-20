/** Axes: round tick values for a range of data, and numbers written the way a reader expects them. */
export interface Ticks {
    values: number[];
    low: number;
    high: number;
    step: number;
}
/** About `count` ticks at round values (1, 2 or 5 times a power of ten) covering `low`…`high`. */
export declare function niceTicks(low: number, high: number, count?: number): Ticks;
/** How many decimals a tick step needs to be told from its neighbours. */
export declare function decimalsFor(step: number): number;
/**
 * A number for an axis or a label: in full with thousands separators below ten thousand, compact (12.5K, 3M) on a
 * scale that reaches it. `scaleMax` is the largest value on the same axis, so every tick is written one way.
 */
export declare function formatNumber(value: number, step: number, scaleMax: number, unit?: string): string;
/** A value along an x axis of numbers: years are written without a separator. */
export declare function formatPlain(value: number, step: number): string;
