import { COLORS, type FigureKind } from "figurefactory/kind";
import { drawChess } from "./draw.ts";
import { type Chess, MOST, readChess, VIEWS } from "./read.ts";

/**
 * Chessboards for FigureFactory. Hand `chess` to an engine: `createFigures({ kinds: [chess] })`. The rules of chess
 * are a module of their own, `figurefactory-chess/rules`.
 */

const SQUARES = { type: "string", minLength: 2, maxLength: MOST.squares } as const;
const ROW = { type: "object", properties: { squares: SQUARES, color: { enum: COLORS } }, required: ["squares"], additionalProperties: false } as const;

export const HELP = `## \`chess\`

A chessboard. Say what is on it by the names of squares, \`a1\` to \`h8\`; the board, the pieces and their places are drawn for you.

\`\`\`figurescript
chess "The knight takes aim"
position "r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3"
arrow "f3>e5"
mark "e5" color=red
\`\`\`

- \`position\` is FEN. Without it the board is set up for the start of a game. A position made up for an exercise may leave pieces out.
- \`arrow "f3>e5 c4>f7"\` draws arrows from square to square; \`mark "e5 f7"\` marks squares. Each takes one \`color\`; use a second row for another.
- \`view black\` shows the board from Black's side. \`squares "e4 h8"\` shows only the part between two corners.
- \`title\`, \`subtitle\` and \`caption\` as for any figure.`;

export const chess: FigureKind<Chess> = {
  type: "chess",
  aliases: ["chessboard"],
  rows: { mark: ["marks", "squares"], arrow: ["arrows", "squares"] },
  properties: {
    position: { type: "string", minLength: 15, maxLength: 120 },
    view: { enum: VIEWS },
    squares: { type: "string", pattern: "^[a-h][1-8] [a-h][1-8]$" },
    marks: { type: "array", maxItems: MOST.rows, items: ROW },
    arrows: { type: "array", maxItems: MOST.rows, items: ROW },
  },
  help: HELP,
  read: readChess,
  draw: drawChess,
};
