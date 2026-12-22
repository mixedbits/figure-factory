import { type KindDrawing, type KindSetting } from "figurefactory/kind";
import { type Chess } from "./read.ts";
/** Drawing a board: the squares, what is marked on them, the pieces, the arrows, and the names along two sides. */
/** The colours of the squares, for each theme. On paper the light theme's are used. */
export declare const SQUARES: {
    readonly light: {
        readonly light: "#eceff3";
        readonly dark: "#a9b8c9";
    };
    readonly dark: {
        readonly light: "#8f9dad";
        readonly dark: "#56657a";
    };
};
export declare function drawChess(data: Chess, { theme, id, maxWidth, played }: KindSetting): KindDrawing;
/** The figure in words, for someone who can't see it, as it is once `played` steps have played: who is to move, what is shown, where the pieces stand, what is marked. */
export declare function describe(data: Chess, played: number): string;
