import type { ShadeName, TextureName, Tones } from "./materials.ts";
/**
 * The `<defs>` an illustration adds to its figure. Asking twice for the same key gives the same id and writes nothing
 * new. Ids are the figure's id and a number in base 36 (`f1x2-1`, `f1x2-2`…); the count stays far below the four
 * characters a named definition such as `-card` has, so the two never meet.
 */
export declare class Defs {
    private readonly prefix;
    private readonly idByKey;
    private readonly markup;
    private count;
    constructor(figureId: string);
    /** A fresh id, for something used once. */
    nextId(): string;
    add(markup: string): void;
    /** The id of the shared definition named `key`, built by `build` the first time it is asked for. */
    shared(key: string, build: (id: string) => string): string;
    toString(): string;
}
/**
 * The gradient that shades a body. Light comes from the upper left in every figure, so the bright spot of a round
 * thing and the pale end of a soft one are always on that side.
 */
export declare function shadeGradient(id: string, shade: ShadeName, tones: Tones): string;
/** A light texture laid over a material's shading. Each tile repeats without a seam. */
export declare function texturePattern(id: string, texture: TextureName, tones: Tones): string;
