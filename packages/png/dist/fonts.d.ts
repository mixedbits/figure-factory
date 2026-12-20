/**
 * Which characters a font has, read from its `cmap` table without reading the rest of the file, and which of the
 * system's font files to hand resvg for the characters the bundled font lacks. The system's fonts are listed once
 * a process, the first time a figure needs one, from their character tables alone; the list has a bound.
 */
/** The characters a font file has, as sorted ranges: `[first, last, first, last, …]`. */
export type Ranges = readonly number[];
/** Reads `length` bytes at `offset` of a font file. */
type Reader = (offset: number, length: number) => DataView;
/** The ranges of characters in a font, from its first face's (or, in a collection, every face's) `cmap`. */
export declare function rangesOf(read: Reader, size: number): Ranges;
/** Whether `code` is in `ranges`. */
export declare function has(ranges: Ranges, code: number): boolean;
/** The ranges of the font file at `path`; none when it can't be read as a font. */
export declare function rangesOfFile(path: string): Ranges;
/**
 * The system's font files that have the characters in `missing`, a few at most, and the characters none has. An
 * emoji is looked for in an emoji font first; a colour emoji font made of pictures (Apple's, Noto's) is not one resvg
 * can draw, so on such a system an emoji is drawn as a box and the notes say so.
 */
export declare function fontsFor(missing: Iterable<number>): {
    files: string[];
    none: number[];
};
export {};
