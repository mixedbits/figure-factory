import { COLORS, type FigureKind, LIMITS } from "figurefactory/kind";
import { drawChess } from "./draw.ts";
import { stepsOf } from "./game.ts";
import { type Chess, MOST, readChess, VIEWS } from "./read.ts";

/**
 * Chessboards for FigureFactory. Hand `chess` to an engine: `createFigures({ kinds: [chess] })`. The rules of chess
 * are a module of their own, `figurefactory-chess/rules`.
 */

const SQUARES = { type: "string", minLength: 2, maxLength: MOST.squares } as const;
const ROW = { type: "object", properties: { squares: SQUARES, color: { enum: COLORS } }, required: ["squares"], additionalProperties: false } as const;

const STEP = {
  type: "object",
  properties: { caption: { type: "string", minLength: 1, maxLength: LIMITS.caption }, moves: { type: "string", minLength: 2, maxLength: MOST.moveText }, arrow: SQUARES, mark: SQUARES, color: { enum: COLORS } },
  additionalProperties: false,
} as const;

export const HELP = `## \`chess\`

A chessboard. Write the moves; the board, the pieces and their motion are drawn for you. Never describe the motion.

\`\`\`figurescript
chess "The Ruy Lopez"
moves "e4 e5 Nf3 Nc6"
step "The bishop attacks the knight that guards e5" moves="Bb5" arrow="b5>c6 c6>e5"
\`\`\`

- \`moves\` plays one move a step (a longer game, several), as SAN (\`Nf3\`, \`O-O\`, \`e8=Q\`) or from square to square (\`g1f3\`). Only legal moves are played: a wrong one stops the figure there, with a note of what could be.
- \`step "caption" moves="Nf3 Nc6" arrow="f3>e5" mark="e5" color=red\` plays its moves together, then points at things until the next step. Every part is optional. Steps play on after \`moves\`. At most 40 steps, a move of \`moves\` counting as one.
- \`position\` is the FEN to start from; without it, the start of a game. One made up to look at may leave pieces out; to play moves it needs both kings.
- \`arrow "f3>e5 c4>f7"\` draws arrows from square to square; \`mark "e5 f7"\` marks squares. Each takes one \`color\` and stays throughout.
- \`view black\` shows the board from Black's side. \`squares "e4 h8"\` shows only the part between two corners.
- \`caption\` as for any figure.

To teach: one idea a step. Say in its caption why the move is good, point at the reason with an arrow, and mark what is attacked. For a puzzle, give the position and ask, without the answer in the figure.`;

export const chess: FigureKind<Chess> = {
  type: "chess",
  aliases: ["chessboard"],
  rows: { mark: ["marks", "squares"], arrow: ["arrows", "squares"], step: ["steps", "caption"] },
  properties: {
    position: { type: "string", minLength: 15, maxLength: 120 },
    moves: { type: "string", minLength: 2, maxLength: MOST.moveText },
    steps: { type: "array", maxItems: MOST.steps, items: STEP },
    view: { enum: VIEWS },
    squares: { type: "string", pattern: "^[a-h][1-8] [a-h][1-8]$" },
    marks: { type: "array", maxItems: MOST.rows, items: ROW },
    arrows: { type: "array", maxItems: MOST.rows, items: ROW },
  },
  help: HELP,
  read: readChess,
  steps: stepsOf,
  draw: drawChess,
};
