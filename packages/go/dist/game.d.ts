import { type Bag, type KindData, type Report } from "figurefactory/kind";
export declare const FILES = "ABCDEFGHJKLMNOPQRST";
export declare const MAX_TEXT = 1500;
export declare const MAX_MOVES = 40;
export type Color = "black" | "white";
export interface Stone {
    point: number;
    color: Color;
    born: number;
    taken?: number;
}
export interface Go extends KindData {
    size: number;
    stones: Stone[];
    marks: number[];
    turns: {
        color: Color;
        point?: number;
        caption: string;
    }[];
}
export declare function coordinate(point: number, size: number): string;
export declare function readGo(bag: Bag, out: Report): Go | undefined;
