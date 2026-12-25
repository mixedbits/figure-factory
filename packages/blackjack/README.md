# figurefactory-blackjack

Show a decision or replay a recorded Blackjack hand. The renderer draws a felt table, the
dealer’s upcard and card back, the player's cards, chip bets and running totals. A split creates
two hands with separate decisions, bets and results, side by side while their cards fit. A gold
outline marks the split hand to play, and a plate marks each result, gold for a win.

```figurescript
blackjack "Double on eleven"
dealer 6d
player 5s6c
moves "dTh / Ts 9c"
```

Register the add-on with the same version of FigureFactory. In this checkout run `pnpm install`
and `pnpm build` at the root. For MCP, start the built server with `--add-on blackjack` and request
`figure_help` for `blackjack`.

```js
import { createFigures } from "figurefactory";
import { mount } from "figurefactory/mount";
import { blackjack } from "figurefactory-blackjack";

const figures = createFigures({ kinds: [blackjack] });
const result = figures.renderFigure('blackjack\ndealer 6d\nplayer 5s6c\nmoves "dTh / Ts 9c"');
if (result.ok) mount(element, result, { autoplay: false })?.go(0);
```

Use one dealer card and two player cards. Write the rank followed by c, d, h or s.
Use T for ten. The optional `bet` is 1 to 1,000,000 chips and defaults to 10.
For an unanswered question, omit future cards and actions from the supplied script.
A replay includes future steps in the SVG.

| Move | Effect |
| --- | --- |
| `h4h` | Hit with the four of hearts |
| `s` | Stand |
| `dTh` | Double the bet, receive the ten of hearts and finish the hand |
| `p3sKh` | Split a same-rank pair and deal a card to each hand |
| `r` | Surrender the original two-card hand |
| `/ Ts 9c` | Reveal the dealer's ten of spades, then draw the nine of clubs |

Play the first split hand before the second. Double on two cards, including after a split.
Split once. Split aces receive one card each. A total of 21 or a bust ends that hand.
Dealer stands on soft and hard 17. A two-card 21 after a split is an ordinary 21.
The replay shows win, loss, push or surrender. Specifying cards from a multi-deck shoe is
allowed. Shoe composition, strategy and bankroll settlement belong to the host.

Stop at any decision or supply up to 40 steps in 240 characters of moves.
See the [double, split and soft-hand examples](examples).
