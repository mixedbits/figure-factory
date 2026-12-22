import { type Bag, type HueName, type KindData, type Report } from "figurefactory/kind";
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
    arrows: Arrow[];
    marks: Mark[];
}
/** The most rows of arrows, and of marks, and the most arrows and marked squares in all. */
export declare const MOST: {
    readonly rows: 24;
    readonly arrows: 24;
    readonly marks: 64;
    readonly squares: 400;
};
export declare const VIEWS: readonly ["white", "black"];
export declare function shows(part: Chess["part"], square: number): boolean;
export declare function readChess(bag: Bag, out: Report): Chess | undefined;
