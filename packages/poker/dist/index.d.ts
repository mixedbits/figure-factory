import type { FigureKind } from "figurefactory/kind";
import { type Poker } from "./read.ts";
export declare const HELP = "## `poker`\n\nReplay a hand. Name seats, cards and actions; the player draws the table and totals chips.\n\n```figurescript\npoker \"A flop bet\"\nseat A 100 AsKd\nseat B 100\nstreet pre \"A:p1 B:p2 A:c B:k\"\nstreet flop \"A:b4 B:c\" cards=2c7dJh\n```\n\n- `game`: holdem (default), omaha, omaha8, stud, stud8, or 27 (2\u20137 Triple Draw).\n- `seat ID stack cards`: two to eight seats; omit unknown cards, or write ?? per card. Join rank/suit pairs, using T for ten.\n- `street name \"actions\"`: pre/flop/turn/river with new community `cards`; third/fourth/fifth/sixth/seventh with `deal=\"A:4s B:7h\"` after third; deal/draw1/draw2/draw3 with `deal=\"A:24:3h7d B:0\"` (replace slots 2 and 4; B stands pat).\n- Actions: a ante, p post, b bet, r raise **to**, i all-in (chips added), c call, k check, f fold, u return, w award, h high award, l low award. Use e.g. `A:r12 B:c`. Specify amounts except for c/k/f.\n- `pot 12` before the seats: 12 chips are in already (games with a board), so start on the street you show, with its whole board: `street turn \"B:b6\" cards=2c7dJh4s`. Leave out what came before.\n- `burn true` shows the card burned before each later street.\n- Optional final `street show` reveals hands via `deal=\"A:AsKd\"` and records awards. Limit 40 steps. Use awards from the hand history.";
export declare const poker: FigureKind<Poker>;
/**
 * The same kind for a host that wants the burned cards on every table: they are shown unless the hand says `burn false`.
 * Version 1 fixes the defaults of the format, so `poker` itself goes on drawing them only when asked.
 */
export declare const pokerWithBurns: FigureKind<Poker>;
