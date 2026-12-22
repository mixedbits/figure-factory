# figurefactory-chess

Chessboards for FigureFactory. A model says what is on the board by the names of squares; the board, the pieces and
every place on the page are the package's.

```js
import { createFigures } from "figurefactory";
import { chess } from "figurefactory-chess";

const figures = createFigures({ kinds: [chess] });
const result = figures.renderFigure(`chess "The knight takes aim"
position "r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3"
arrow "f3>e5"
mark "e5" color=red`);

result.places.e5; // where the square is in the picture: { x, y, w, h }
```

| Row | What it does |
| --- | --- |
| `position "…"` | The position, as FEN. Without it, the start of a game |
| `arrow "f3>e5 c4>f7" color=blue` | Arrows from square to square |
| `mark "e5 f7" color=red` | Marked squares |
| `view black` | The board from Black's side |
| `squares "e4 h8"` | Only the part between two corners |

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
