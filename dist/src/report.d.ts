import type { ObjectFormat } from "./format.ts";
import { Ids } from "./reading.ts";
/**
 * What the engine has to say about one spec, in one format for every kind of figure: `where: what`. `where` is the
 * place in the spec (`nodes[2].kind`, `parts[0].material`) or the thing in the picture (`label "Crust"`).
 *
 * - An error refuses the spec: it is not JSON, has no known type, is over a limit, or leaves nothing to draw.
 * - A warning is something in the spec that was ignored, left out or replaced; the figure is drawn all the same.
 * - A note is about the picture as it came out: what a second look would catch and a revised spec could fix.
 *
 * Notes and warnings come in two classes. `mustFix` holds what makes the picture wrong to show as it is: something
 * the spec asked for is not there, is cut or is hidden, or the text is too small to read. `advice` holds the rest:
 * what could be better in a picture that can be shown. Only the first is worth another round with the writer.
 *
 * Each list is capped, so a spec that is wrong a thousand times says so a few dozen times.
 */
export declare class Report {
    /**
     * Whether the reader writes the spec down in the format's own form as it reads it (`spec`). Off for a figure
     * that is only drawn, which then costs nothing for it.
     */
    writes: boolean;
    /** The spec in the format's own form, when `writes` is on and the spec was read. */
    spec: Record<string, unknown> | undefined;
    private everyId;
    /** The ids of the spec being read. */
    get ids(): Ids;
    readonly errors: string[];
    readonly warnings: string[];
    readonly mustFix: string[];
    readonly advice: string[];
    error(where: string, message: string): void;
    warn(where: string, message: string): void;
    /** A warning for something the spec asked for that is not in the picture: it also needs fixing. */
    leftOut(where: string, message: string): void;
    /** A note that the picture should not be shown as it is. */
    must(where: string, message: string): void;
    /** A note of advice: the picture can be shown, and could be better. */
    note(where: string, message: string): void;
    private get noteCount();
    /** Every warning and note once, warnings first: all a revised spec could fix. */
    get notes(): string[];
    get failed(): boolean;
    /** Refuses a list longer than its limit. */
    tooMany(where: string, count: number, limit: number): boolean;
    /** The spellings from before the format was fixed that this spec has been told about already. */
    private told;
    /**
     * Checks the keys of `bag` against the format of the object it is. A key of the format, or one of `also` (the
     * keys that go with this one object, such as its shape's), passes. Another spelling of a key is read without
     * comment. A spelling from before the format was fixed is read too, and said once for the whole spec. Anything
     * else is ignored with a warning that names the keys there are.
     */
    checkKeys(bag: Record<string, unknown>, format: ObjectFormat, where: string, also?: readonly string[]): void;
    /** How many keys this spec had that the format does not: what a spec in its canonical form has none of. */
    unknownKeyCount: number;
    /** Says, once for each spelling, that `old` is read as the key the format has for it. */
    renamed(where: string, old: string, now: string): void;
}
/** A piece of the spec's own text as it is shown inside a message: short, on one line, without quotes of its own. */
export declare function quoted(text: string): string;
/** Any value of a spec as a message shows it: text and numbers cut short, anything else by a word for it. */
export declare function shown(value: unknown): string;
