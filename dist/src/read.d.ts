/**
 * The small readers every kind of spec is read with: each turns one untrusted JSON value into a text, a number or a
 * word of known shape, or into nothing.
 */
export type Bag = Record<string, unknown>;
export declare function isBag(value: unknown): value is Bag;
export declare function listOf(value: unknown): unknown[];
/** A text from the spec: numbers are written out, anything else is empty; cleaned and cut to `max` characters. */
export declare function textOf(value: unknown, max: number): string;
/** The first of `keys` that `bag` has a text for. */
export declare function firstText(bag: Bag, keys: readonly string[], max: number): string;
export declare function numberOf(value: unknown): number | undefined;
/** A word reduced to its lower-case letters and digits, so `Load-Balancer` and `load_balancer` read the same. */
export declare function wordOf(value: unknown): string;
/** The texts every kind of figure may carry: a title and subtitle above it, a caption beneath. */
export declare function titlesOf(bag: Bag): {
    title: string;
    subtitle: string;
    caption: string;
};
/**
 * A table to look a spec's own words up in. It inherits nothing, so a word that every object happens to have
 * ("constructor", "toString") is not in it unless it was put there.
 */
export declare function table<T>(entries: Record<string, T>): Readonly<Record<string, T>>;
