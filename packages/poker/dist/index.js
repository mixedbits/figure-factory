import { drawPoker, stepsOf } from "./draw.js";
import { GAMES, MAX, readPoker } from "./read.js";
const BURN = "- `burn true` shows the card burned before each later street.";
export const HELP = `## \`poker\`

Replay a hand. Name seats, cards and actions; the player draws the table and totals chips.

\`\`\`figurescript
poker "A flop bet"
seat A 100 AsKd
seat B 100
street pre "A:p1 B:p2 A:c B:k"
street flop "A:b4 B:c" cards=2c7dJh
\`\`\`

- \`game\`: holdem (default), omaha, omaha8, stud, stud8, or 27 (2–7 Triple Draw).
- \`seat ID stack cards\`: two to eight seats; omit unknown cards, or write ?? per card. Join rank/suit pairs, using T for ten.
- \`street name "actions"\`: pre/flop/turn/river with new community \`cards\`; third/fourth/fifth/sixth/seventh with \`deal="A:4s B:7h"\` after third; deal/draw1/draw2/draw3 with \`deal="A:24:3h7d B:0"\` (replace slots 2 and 4; B stands pat).
- Actions: a ante, p post, b bet, r raise **to**, i all-in (chips added), c call, k check, f fold, u return, w award, h high award, l low award. Use e.g. \`A:r12 B:c\`. Specify amounts except for c/k/f.
- \`pot 12\` before the seats: 12 chips are in already (games with a board), so start on the street you show, with its whole board: \`street turn "B:b6" cards=2c7dJh4s\`. Leave out what came before.
${BURN}
- Optional final \`street show\` reveals hands via \`deal="A:AsKd"\` and records awards. Limit 40 steps. Use awards from the hand history.
- \`mark "A As Kd pot"\` circles up to 12 marked items (seats, visible cards or the pot). Use \`caption\` for the explanation.`;
export const poker = {
    type: "poker",
    help: HELP,
    rows: { seat: ["seats", "id", "stack", "cards"], street: ["streets", "name", "actions"] },
    required: ["seats"],
    properties: {
        game: { enum: Object.keys(GAMES) },
        pot: { type: "integer", minimum: 1, maximum: MAX.chips },
        burn: { type: "boolean" },
        mark: { type: "string", minLength: 1, maxLength: 160 },
        seats: { type: "array", minItems: 2, maxItems: MAX.seats, items: {
                type: "object", required: ["id", "stack"], additionalProperties: false, properties: {
                    id: { type: "string", pattern: "^[a-zA-Z][a-zA-Z0-9]{0,7}$" },
                    stack: { type: "integer", minimum: 1, maximum: MAX.chips },
                    cards: { type: "string", maxLength: 32 },
                },
            } },
        streets: { type: "array", maxItems: MAX.streets, items: {
                type: "object", required: ["name"], additionalProperties: false, properties: {
                    name: { enum: ["pre", "flop", "turn", "river", "third", "fourth", "fifth", "sixth", "seventh", "deal", "draw1", "draw2", "draw3", "show"] },
                    actions: { type: "string", maxLength: MAX.actions }, cards: { type: "string", maxLength: 16 },
                    deal: { type: "string", maxLength: MAX.deal },
                },
            } },
    },
    read: (bag, out) => readPoker(bag, out),
    draw: drawPoker,
    steps: stepsOf,
};
/**
 * The same kind for a host that wants the burned cards on every table: they are shown unless the hand says `burn false`.
 * Version 1 fixes the defaults of the format, so `poker` itself goes on drawing them only when asked.
 */
export const pokerWithBurns = {
    ...poker,
    help: HELP.replace(BURN, "- A burned card is shown before each later street; `burn false` hides them."),
    read: (bag, out) => readPoker(bag, out, true),
};
