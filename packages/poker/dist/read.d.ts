import { type Bag, type KindData, type Report } from "figurefactory/kind";
export declare const GAMES: {
    readonly holdem: "Texas Hold’em";
    readonly omaha: "Omaha";
    readonly omaha8: "Omaha Hi/Lo";
    readonly stud: "Seven-Card Stud";
    readonly stud8: "Seven-Card Stud Hi/Lo";
    readonly "27": "2–7 Triple Draw";
};
type Game = keyof typeof GAMES;
export declare const MAX: {
    readonly seats: 8;
    readonly streets: 6;
    readonly steps: 40;
    readonly chips: 100000000;
    readonly actions: 600;
    readonly deal: 240;
};
export interface Seat {
    id: string;
    stack: number;
    cards: string[];
    paid: number;
    folded: boolean;
}
export interface Frame {
    street: string;
    board: string[];
    seats: Seat[];
    pot: number;
    action: string;
    actor?: string;
    /** Cards burned so far, where the hand shows them. */
    burned?: number;
}
export interface Poker extends KindData {
    game: Game;
    frames: Frame[];
    /** Seats, visible cards or "pot" to circle for teaching. */
    mark: string[];
}
/** burns: whether a hand without a burn row shows its burned cards. */
export declare function readPoker(bag: Bag, out: Report, burns?: boolean): Poker | undefined;
export {};
