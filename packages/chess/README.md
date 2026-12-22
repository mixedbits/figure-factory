# figurefactory-chess

Chessboards for FigureFactory. A model says what is on the board by the names of squares; the board, the pieces and
every place on the page are the package's.

It is an add-on: FigureFactory comes without it. Install it beside the engine, at the same version:

```sh
pnpm add "github:mixedbits/figure-factory#<tag>" "github:mixedbits/figure-factory#<tag>&path:/packages/chess"
```

For the MCP server, see [its add-ons](../mcp/README.md#add-ons).

```js
import { createFigures } from "figurefactory";
import { chess } from "figurefactory-chess";

const figures = createFigures({ kinds: [chess] });
const result = figures.renderFigure(`chess "The Ruy Lopez"
moves "e4 e5 Nf3 Nc6"
step "The bishop attacks the knight that guards e5" moves="Bb5" arrow="b5>c6 c6>e5"`);

mount(element, result); // from "figurefactory/mount": the pieces move, with Back, Next and Replay
result.places.e5; // where the square is in the picture: { x, y, w, h }
```

| Row | What it does |
| --- | --- |
| `moves "e4 e5 Nf3"` | Plays each move as a step (several in one, when there are more than 40 steps have room for), as SAN or from square to square (`g1f3`) |
| `step "caption" moves="Nf3 Nc6" arrow="f3>e5" mark="e5" color=red` | Plays its moves in one step, one after another, then points at things until the next step |
| `position "…"` | The position, as FEN. Without it, the start of a game |
| `arrow "f3>e5 c4>f7" color=blue` | Arrows from square to square |
| `mark "e5 f7" color=red` | Marked squares |
| `view black` | The board from Black's side |
| `squares "e4 h8"` | Only the part between two corners |

A piece goes as it does in the game: a knight in its L, castling the king and then the rook, and what is taken goes as
the other arrives. Only legal moves are played. At one that isn't, the figure stops, and `mustFix` says which move and what
that piece could play. The model writes nothing about motion.

The [examples](examples) are ten figures to start from: openings, tactics, mates, the special moves and a whole game.

`figures.helpFor("chess")` is what to give a model before it draws one.

## The rules

`figurefactory-chess/rules` has the rules alone, with no drawing. It takes a move as people write it or as a chess engine
does:

```js
import { play, START } from "figurefactory-chess/rules";

const played = play(START, "e2e4"); // or "e4"
played.fen; // the next position
played.san; // "e4"
play(START, "Nf6").error; // why it can't be played, and what that piece could play
```

`readFen`, `writeFen`, `legalMoves`, `sanOf` and `perft` are there too. It is not a chess engine: it says what may be
played, not what is good.

Apache-2.0. The pieces were drawn for this project.
