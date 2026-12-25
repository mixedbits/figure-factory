import type { FigureKind } from "figurefactory/kind";
import { drawBlackjack, stepsOf } from "./draw.ts";
import { type Blackjack, MAX_BET, MAX_TEXT, readBlackjack } from "./game.ts";

export const HELP = `## \`blackjack\`

A player's cards against the dealer's upcard, and the hand played in steps.

\`\`\`figurescript
blackjack "Double on eleven"
dealer 6d
player 5s6c
moves "dTh / Ts 9c"
\`\`\`

Cards are rank and suit (T is ten). Optional \`bet 20\` (default 10).
Moves: \`h4h\` hit, \`s\` stand, \`dTh\` double, \`r\` surrender, \`p3sKh\` split a pair with a card for each hand (left hand plays first; split aces get no more).
A bust, 21 or double ends a hand. After \`/\`: the hole card, then dealer hits; the dealer stands on all 17s. Up to 40 steps.
For a question, stop at the decision: write no later cards.`;

export const blackjack: FigureKind<Blackjack> = {
  type: "blackjack",
  required: ["dealer", "player"],
  properties: {
    dealer: { type: "string", pattern: "^[2-9TJQKA][cdhs]$" },
    player: { type: "string", pattern: "^([2-9TJQKA][cdhs]){2}$" },
    bet: { type: "integer", minimum: 1, maximum: MAX_BET },
    moves: { type: "string", maxLength: MAX_TEXT },
  },
  help: HELP,
  read: readBlackjack,
  draw: drawBlackjack,
  steps: stepsOf,
};
