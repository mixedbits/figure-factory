import type { KindSteps } from "figurefactory/kind";
import type { Chess } from "./read.ts";
import { type Move, type Piece, type Position, type Side } from "./rules.ts";
/**
 * Moves played one after another, and what each does to the pieces on the board: which slide, along what way, which
 * are taken and which come in their place. A piece keeps one key from where it first stood to where it is taken.
 */
export interface PlayedMove {
    move: Move;
    san: string;
    side: Side;
    /** The move with its number, as a game is written down: `3. Bb5`, `3… a6`. */
    caption: string;
}
/** The positions of a game, from the first, and the move between each and the next. */
export interface Game {
    positions: Position[];
    moves: PlayedMove[];
}
/** The moves in a line of a game: numbers, comments, other lines, marks of worth and a result are read past. */
export declare function wordsOfMoves(value: unknown, most: number): {
    words: string[];
    wrong: string | undefined;
};
/** Plays `words` on from the game's last position. Stops at a move that can't be played, and says why. */
export declare function playOut(game: Game, words: readonly string[]): string | undefined;
/** A piece of the figure: where it is drawn, whether it is there from the start, and every square it stands on. */
export interface Actor {
    key: string;
    piece: Piece;
    square: number;
    there: boolean;
    stands: number[];
    /** The squares it only passes over on its way. */
    passes: number[];
}
/** What one move does, by the pieces' keys. A castling is two parts: the king, then the rook. */
interface Deed {
    moves: {
        key: string;
        from: number;
        to: number;
    }[];
    hide: string[];
    show: string[];
}
export declare function actorsOf(game: Game): {
    actors: Actor[];
    deeds: Deed[][];
};
/** The square of a king in check after move `k`, if one is. */
export declare function checkedAfter(game: Game, k: number): number | undefined;
/** What the figure's steps do, by the keys `drawChess` marks: `p…` and `q…` pieces, `t…` the last move, `c…` a check. */
export declare function stepsOf(data: Chess): KindSteps | undefined;
export {};
