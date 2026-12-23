# figurefactory-go

Draw Go positions and replay short sequences in FigureFactory. The add-on computes liberties,
removes captured groups and marks the latest move. Each move or pass takes one player step.

```figurescript
go "Capture two stones"
size 9
black "C4 D3 E3 F4 D5"
white "D4 E4"
moves E5
```

Use matching checkouts of FigureFactory and this package. From the workspace root, run
`pnpm install` and `pnpm build`. Register the kind when creating the engine.

```js
import { createFigures } from "figurefactory";
import { mount } from "figurefactory/mount";
import { go } from "figurefactory-go";

const figures = createFigures({ kinds: [go] });
const result = figures.renderFigure('go\nsize 9\nmoves "C3 G7 C7 G3"');
if (result.ok) mount(element, result, { autoplay: false });
```

| Field | Meaning |
| --- | --- |
| `size` | 9, 13 or 19. Defaults to 19. |
| `black`, `white` | Starting stones, one space-separated list per color. |
| `turn` | First player, `black` by default. Set `white` for a handicap position. |
| `moves` | Up to 40 alternating intersections or `PASS`. |
| `mark` | Points to circle throughout the replay. |

A1 is the lower left. Skip I, so the upper right is J9, N13 or T19. Each intersection has a
corresponding box in `result.places`. Render a still with `{ step: 2 }` for the position after two moves.
For a longer game, supply the position at the start of the sequence you want to show.

The reader rejects occupied intersections, setup groups without liberties, suicide and immediate
ko recapture. Replay uses simple ko. Passes advance the turn. Scoring, superko and game termination
are left to the host.

Run the workspace MCP server with `--add-on go`. Request `figure_help` with `{"kind":"go"}` for the
compact grammar. See the [opening, capture and ko examples](examples).
