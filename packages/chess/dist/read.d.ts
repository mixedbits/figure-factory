import { type Bag, type HueName, type KindData, type Report } from "figurefactory/kind";
import { type Game } from "./game.ts";
import { type Position, type Side } from "./rules.ts";
/** Reading a `chess` spec: its squares by name, its position from FEN. Nothing here is a place on the page. */
export interface Arrow {
    from: number;
    to: number;
    hue: HueName | undefined;
}
export interface Mark {
    square: number;
    hue: HueName | undefined;
}
export interface Chess extends KindData {
    position: Position;
    /** The side at the foot of the board. */
    view: Side;
    /** The files and ranks shown, from 0. */
    part: {
        files: [number, number];
        ranks: [number, number];
    };
    /** What is there from the start and stays. */
    arrows: Arrow[];
    marks: Mark[];
    /** What is played from the position, a step at a time. */
    game: Game;
    steps: Step[];
}
export interface Step {
    caption: string;
    /** Which of the game's moves are played in it: from the first up to, not with, the last. */
    moves: [from: number, to: number];
    arrows: Arrow[];
    marks: Mark[];
}
/**
 * The most rows of arrows, and of marks, and the most arrows and marked squares in all or in one step; the longest
 * list of squares and of moves; the most steps, moves of one step and moves of a figure.
 */
export declare const MOST: {
    readonly rows: 24;
    readonly arrows: 24;
    readonly marks: 64;
    readonly squares: 400;
    readonly moveText: 2000;
    readonly steps: 40;
    readonly stepMoves: 40;
    readonly moves: 200;
};
export declare const VIEWS: readonly ["white", "black"];
export declare function shows(part: Chess["part"], square: number): boolean;
export declare function readChess(bag: Bag, out: Report): Chess | undefined;
