import type { FigureKind } from "figurefactory/kind";
import { drawGo, stepsOf } from "./draw.ts";
import { type Go, MAX_TEXT, readGo } from "./game.ts";

const points = { type: "string", minLength: 1, maxLength: MAX_TEXT } as const;

export const HELP = `## \`go\`

Draw a Go position or replay a sequence. Use columns A–T skipping I, rows from 1 at the bottom.

\`\`\`figurescript
go "Capture two stones"
size 9
black "C4 D3 E3 F4 D5"
white "D4 E4"
moves "E5"
\`\`\`

- \`size\` is 9, 13 or 19 (default). Set up stones with \`black\` and \`white\`.
- \`turn white\` lets White start. Otherwise Black plays first.
- \`moves "D4 Q16 PASS K10"\` alternates colors, one step per move, up to 40. Captures and the last move indicator are automatic. Occupied points, suicide and immediate ko recapture are illegal.
- \`mark "C3 F5"\` circles teaching points throughout. Use \`caption\` for the explanation.`;

export const go: FigureKind<Go> = {
  type: "go",
  properties: {
    size: { enum: [9, 13, 19] },
    turn: { enum: ["black", "white"] },
    black: points, white: points, moves: points, mark: points,
  },
  help: HELP,
  read: readGo,
  steps: stepsOf,
  draw: drawGo,
};
