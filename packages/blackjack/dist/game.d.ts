import { type Bag, type KindData, type Report } from "figurefactory/kind";
export declare const MAX_BET = 1000000;
export declare const MAX_MOVES = 40;
export declare const MAX_TEXT = 240;
export interface Hand {
    cards: string[];
    bet: number;
    done: boolean;
    surrendered: boolean;
}
export interface Frame {
    dealer: string[];
    hands: Hand[];
    action: string;
}
export interface Blackjack extends KindData {
    frames: Frame[];
}
export declare function total(cards: string[]): {
    value: number;
    soft: boolean;
};
export declare function score(cards: string[], split?: boolean): string;
export declare function outcome(frame: Frame, hand: Hand): string;
export declare function readBlackjack(bag: Bag, out: Report): Blackjack | undefined;
