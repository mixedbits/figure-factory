import type { FigureKind } from "figurefactory/kind";
import { type Blackjack } from "./game.ts";
export declare const HELP = "## `blackjack`\n\nA player's cards against the dealer's upcard, and the hand played in steps.\n\n```figurescript\nblackjack \"Double on eleven\"\ndealer 6d\nplayer 5s6c\nmoves \"dTh / Ts 9c\"\n```\n\nCards are rank and suit (T is ten). Optional `bet 20` (default 10).\nMoves: `h4h` hit, `s` stand, `dTh` double, `r` surrender, `p3sKh` split a pair with a card for each hand (left hand plays first; split aces get no more).\nA bust, 21 or double ends a hand. After `/`: the hole card, then dealer hits; the dealer stands on all 17s. Up to 40 steps.\nFor a question, stop at the decision: write no later cards.";
export declare const blackjack: FigureKind<Blackjack>;
