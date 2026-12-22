/**
 * The pieces: one set, drawn for this project in the engine's flat style. Each is drawn on a square of 100 by 100 and
 * stands near its foot. A white piece is white with a dark edge; a black one is dark, with a light edge round it and
 * light seams between its parts. So each stands out on both colours of square, on a light page, a dark one and paper.
 */
export type Kind = "P" | "N" | "B" | "R" | "Q" | "K";
export declare const DARK_INK = "#1f2937";
export declare const WHITE_FACE = "#ffffff";
export declare const LIGHT_EDGE = "#f3f4f6";
/** A piece on its square of 100 by 100, for `defs`: `edge` is how wide its edge is there. */
export declare function pieceShape(kind: Kind, white: boolean, edge: number, id: string): string;
