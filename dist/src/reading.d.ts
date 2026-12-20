import { type ObjectFormat } from "./format.ts";
import { type Bag } from "./read.ts";
import { type Report } from "./report.ts";
/**
 * One object of a spec as the reader goes through it. Every key the reader takes from a spec is asked for here, by
 * the format's own name for it: the value comes back from whichever spelling the spec used, and a key that is not
 * in the format's table for the object cannot be asked for at all. That is what keeps the reader to the format.
 *
 * As the reader accepts a value it writes it down under the format's key (`put`). What is written down is the spec
 * in the format's own form: exactly what was read, with nothing the reader ignored and nothing it left out. So the
 * strict form of a spec is made by the one reader that draws it, and the two cannot disagree.
 */
export declare class Entry {
    readonly bag: Bag;
    readonly where: string;
    /** The object in the format's own form, when the reader was asked to write one. */
    readonly canon: Bag | undefined;
    private readonly format;
    private readonly out;
    constructor(bag: Bag, format: ObjectFormat, where: string, out: Report, also?: readonly string[]);
    private spellings;
    /** The value under `key`, or under the first other spelling of it that has one. */
    raw(key: string): unknown;
    /** The value under a key of another form of the object: a chart's numbers under `data`, a group's `nodes`. */
    other(key: string): unknown;
    /** The text under `key`, or under the first other spelling of it that has any; written down when there is some. */
    text(key: string, max: number): string;
    /** The word under `key`, reduced to its letters and digits. */
    word(key: string): string;
    /** Writes down what was read for `key`, in the format's own form. */
    put(key: string, value: unknown): void;
    /** Writes down a value under a key that goes with this one object: its shape. */
    putShape(key: string, value: unknown): void;
}
/**
 * The ids of one spec. An id is letters, digits, `_` and `-`, so that it can never be taken for a reference with a
 * dot or an arrow in it. A spec whose ids are anything else is still read by them as they are; where the spec is
 * written down in the format's own form, each such id is given a name that is one, the same wherever it is used,
 * and the spec is told once.
 */
export declare class Ids {
    private readonly names;
    private readonly taken;
    private readonly respelt;
    /** The spec being read, looked through for the ids it has the first time one of them has to be respelt. */
    source: unknown;
    private reserved;
    /** Whether `raw` is an id something in the spec has. */
    has(raw: string): boolean;
    /** The id something has, as the format writes it. */
    declare(raw: string): string;
    /** A reference to an id, as the format writes it: the name its id was given, or one that names nothing. */
    ref(raw: string): string;
    /** `raw` as an id no other id has: what is not a letter, a digit, `_` or `-` becomes `_`. */
    private free;
    /** Says, once, which ids are not ids of the format. */
    report(out: Report): void;
}
export declare const NO_ALIASES: Readonly<Record<string, string>>;
/**
 * A name from a closed list, read from `key` of an object and written down: the word itself, or another word read
 * as one of the list. A word that is neither is said, with the names there are and what is done instead, and
 * nothing is written down.
 */
export declare function readName<T extends string>(entry: Entry, key: string, names: readonly T[], aliases: Readonly<Record<string, string>>, instead: string, out: Report): T | undefined;
/** The name of `names` a value is: the word itself, or another word read as one. */
export declare function nameIn<T extends string>(value: unknown, names: readonly T[], aliases: Readonly<Record<string, string>>): T | undefined;
/** A number brought back inside its bounds, with a word about it when it was outside. */
export declare function clamped(value: number, bounds: readonly [number, number], where: string, out: Report): number;
/** The title, subtitle and caption every kind of figure may carry, written down as they are read. */
export declare function titlesOf(top: Entry): {
    title: string;
    subtitle: string;
    caption: string;
};
