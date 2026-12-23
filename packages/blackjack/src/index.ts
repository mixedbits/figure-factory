import type { FigureKind } from "figurefactory/kind";
import { drawBlackjack, stepsOf } from "./draw.ts";
import { type Blackjack, MAX_BET, MAX_TEXT, readBlackjack } from "./game.ts";

export const HELP = `## \`blackjack\`

Show one player's deal against the dealer and optionally replay recorded decisions.

\`\`\`figurescript
blackjack "Double on eleven"
dealer 6d
player 5s6c
moves "dTh / Ts 9c"
\`\`\`

Use rank and suit (T for ten). Give one dealer upcard and two player cards. Optional \`bet 10\` sets chips.
Use \`h4h\` to hit, \`s\` to stand, \`dTh\` to double, \`r\` to surrender or \`p3sKh\` to split a pair and deal one card to each hand.
Finish the left hand first. A bust, 21 or double ends a hand automatically. Split aces get one card each.
After \`/\`, write the hole card then dealer hits. Dealer stands on all 17s. Up to 40 steps.
For a question, stop at the decision and omit all future cards.`;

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
