# figurefactory-poker

Replay a recorded poker hand as a FigureFactory illustration. Each street and betting action is a
step. The table shows cards, chip stacks, street contributions and a running pot. List the button
seat first in Hold’em, Omaha and Triple Draw. Chip stacks illustrate the amounts printed beside them.

| Game | `game` | Streets |
| --- | --- | --- |
| Texas Hold’em | `holdem` (default) | `pre flop turn river` |
| Omaha | `omaha` | `pre flop turn river` |
| Omaha Hi/Lo | `omaha8` | `pre flop turn river` |
| Seven-Card Stud | `stud` | `third fourth fifth sixth seventh` |
| Seven-Card Stud Hi/Lo | `stud8` | `third fourth fifth sixth seventh` |
| 2–7 Triple Draw | `27` | `deal draw1 draw2 draw3` |

Register `poker` from `figurefactory-poker` with the engine. Use the same engine version declared by
the add-on. The add-on also exposes the grammar through `figures.helpFor("poker")`. With the package
installed beside the MCP server, start the server with `--add-on poker` to expose its help and drawing tools.

```js
import { createFigures } from "figurefactory";
import { mount } from "figurefactory/mount";
import { poker } from "figurefactory-poker";

const figures = createFigures({ kinds: [poker] });
const result = figures.renderFigure(`poker "A flop bet"
seat A 100 AsKd
seat B 100
street pre "A:p1 B:p2 A:c B:k"
street flop "A:b4 B:c" cards=2c7dJh`);

if (result.ok) mount(element, result);
```

- `seat ID stack cards` starts a seat with an integer chip count. Each card is a rank and suit, such as
  `As`, `Td` or `7h`. Join the cards without spaces. Write `??` for an unknown card or omit all hole cards.
- Community games add three flop cards and one each on the turn and river. For Stud, the seat gives
  the first three cards in order. Add one per seat after third street with `deal="A:4s B:7h"`.
  Known upcards use a tinted face. A shared seventh-street card can be written as `cards=4s`.
- For Triple Draw, `deal="A:24:3h7d B:0"` replaces A’s second and fourth cards. B stands pat.
- `pot 12` puts chips in the middle before the first row. The hand can then start on the street in
  question, with its whole board and no earlier betting: `street turn "B:b6" cards=2c7dJh4s`. For
  games with a board.
- `burn true` shows a face-down card burned before each street after the first, beside the board.
  A page that wants them on every table registers `pokerWithBurns` instead of `poker`: there `burn false` hides them.
- The optional final `street show` can reveal previously unknown cards with `deal="A:AsKd"`.
  Include awards from the hand history, using separate `h` and `l` actions in Hi/Lo.
- `mark "A As Kd pot"` circles up to 12 marked items (seats, visible cards or the pot) in bright cyan. Use the
  table's `caption` to say what the marks mean.

| Notation | Action |
| --- | --- |
| `A:a1`, `A:p2` | Ante and forced post (blind or bring-in) |
| `A:b4`, `A:r12`, `A:i32` | Bet 4, raise to 12, go all-in by adding 32 |
| `A:c`, `A:k`, `A:f` | Call the outstanding bet up to the stack, check, fold |
| `A:u4` | Return four uncalled chips |
| `A:w16`, `A:h8`, `A:l8` | Award 16 from the pot, 8 for high, 8 for low |

A figure of a single position (one frame, no steps) names its parts with `data-k`: `street`, `action`, `pot`, `board0` to `board4`,
`burn`, and for each seat `seat0turn`, `seat0name`, `seat0cards` and `seat0bet`. A page that draws one
position after another can use them to move only what changed.

Replay accepts up to eight seats and 40 timeline steps. It checks card counts, references, known-card
duplicates and chip balances. The input supplies payouts, including any side-pot or split awards.
Hand ranking, automatic settlement and live game enforcement are outside the replay format.

[Six example hands](examples) · [FigureScript reference](../../docs/figurescript.md)
