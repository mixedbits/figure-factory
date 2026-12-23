# <img src="docs/icon.svg" width="40" height="40" align="absmiddle" alt=""> FigureFactory

**FigureFactory is a drawing engine built for [OpenMente](https://github.com/mixedbits/open-mente).**
It works with any model and any host. Connect the [MCP server](packages/mcp/README.md) to a chat app to draw
figures in a conversation, or embed the player directly so readers can step through a process and rotate 3D models.

**[FigureScript](docs/figurescript.md) is a drawing language for LLMs designed to use fewer tokens.** A model describes the figure in
short rows. FigureFactory lays it out and returns an SVG
with notes on what to check. The core runs locally with no runtime dependencies or network requests.

- Diagrams: `architecture`, `state`, `flow`, `sequence`.
- Charts: `bar`, `line`, `area`, `scatter`, `pie`, `donut`, `histogram`, `plot`.
- Illustrations: `illustration`, a labelled picture of a thing built from rough shapes with a material each.
- 3D: `solid`, shaded solids placed by size and relation, with dimensions, vectors, cut-aways, three views and nets.
- Molecules: `molecule`, a skeletal formula drawn from SMILES, with marked atoms, hydrogen bonds and reactions, or
  a ball-and-stick model in 3D (`"view": "3d"`) that can be turned.
- Any of them can be played in steps.

**Status: pre-release.** Nothing is published yet. The first release waits for PNG output and the MCP server, so it
will hold the engine, the player, the PNG option and the MCP server; the command-line tool's other commands, the
skill, the tool definitions and the Markdown renderers follow. See [`PLAN.md`](PLAN.md).

## FigureScript demos

Explore the [API cache](docs/figurescript.md#walk-through-a-cache-hit),
[chart](docs/figurescript.md#plot-two-series), [seesaw](docs/figurescript.md#balance-a-seesaw),
[rocking beam](docs/figurescript.md#animate-a-beam) and [3D molecule](docs/figurescript.md#rotate-a-molecule)
in the [FigureScript guide](docs/figurescript.md).

Use [compact drawings](docs/figurescript.md#compact-drawings) to generate a grid of parts in one
`tile` row or send only the changes to a figure already registered with `createFigureLibrary`.

## Chess

The optional [`figurefactory-chess`](packages/chess/README.md) add-on draws chessboards and plays games
move by move. Start from the opening position or supply a FEN. Use arrows and square highlights to
explain tactics. For a printed exercise, show a still position or lay out steps as panels.

```figurescript
chess "The Ruy Lopez"
moves "e4 e5 Nf3 Nc6"
step "The bishop attacks the knight that guards e5" moves=Bb5 arrow="b5>c6 c6>e5"
```

Register the add-on with `createFigures({ kinds: [chess] })`, render the script, and pass the result to
`mount` for Back, Next and Replay. Moves can use standard algebraic notation (`Nf3`) or square-to-square
notation (`g1f3`). If a move is illegal, playback stops before it and the result explains which move failed.

Start the MCP server with `--add-on chess` and call `figure_help` with `{"kind":"chess"}` for the syntax.
Use the [MCP add-on setup](packages/mcp/README.md#add-ons) to install the matching chess package.
Browse the [chess examples](packages/chess/examples) for openings, tactics, promotion and a full game.

## Go

The optional [Go add-on](packages/go/README.md) draws 9×9, 13×13 and 19×19 boards.
Set up a position, mark intersections or step through moves and captures.

```figurescript
go "Capture two stones"
size 9
black "C4 D3 E3 F4 D5"
white "D4 E4"
moves E5
```

Use `createFigures({ kinds: [go] })` or start the workspace MCP server with `--add-on go`.
[See the example positions](packages/go/examples).

## Blackjack

The optional [Blackjack add-on](packages/blackjack/README.md) draws a deal and replays recorded
decisions. Follow soft totals, bets, split hands and the dealer reveal in the [examples](packages/blackjack/examples).

```figurescript
blackjack "Double on eleven"
dealer 6d
player 5s6c
moves "dTh / Ts 9c"
```

## Poker

The optional [`figurefactory-poker`](packages/poker/README.md) add-on replays Texas Hold’em, Omaha,
Omaha Hi/Lo, Seven-Card Stud, Seven-Card Stud Hi/Lo and 2–7 Triple Draw. Compact street and action
rows drive the player, chip stacks and running pot. See the [six recorded hands](packages/poker/examples)
or use `--add-on poker` with the MCP server.

## An example

```figurescript
flow "Password reset"
node start "Reset requested" kind=start
node known "Email on file?" kind=decision
node send "Send reset link"
node stop Stop kind=end
edge start known
edge known send yes
edge known stop no
```

Start with the figure type, then write one row per item. Refer to nodes by id. Put options after the label.
See [the language reference](SPEC.md#figurescript) or call `figure_help` with `{"kind":"figurescript"}` over MCP.
Ask for a type such as `architecture` to get just its syntax and a working example.

![The password reset flow, as the engine draws it](docs/example.svg)

## Install

For FigureScript, install the current build with `pnpm add github:mixedbits/figure-factory#main` (or the same
with `npm install`). The built files are committed under `dist/`, so nothing is built on install. The package is
marked `private` until the first release, which removes the mark and publishes it to npm.

It needs Node 24.11 or later, or any bundler for the page.

## Use

```ts
import { formatSpec, renderFigure, needsRevision } from "figurefactory";

const script = `flow
node a Start kind=start
node b Done kind=end
edge a b`;

const result = renderFigure(script);
const source = formatSpec(script); // FigureScript by default
const readable = formatSpec(script, "json"); // indented JSON for human inspection
if (readable.ok) console.log(readable.text);

if (result.ok) {
  result.svg; // the picture
  result.mustFix; // what makes it wrong to show as it is
  result.advice; // what could be better
} else {
  result.errors; // why the spec was refused
}
needsRevision(result); // whether to ask the writer again, once
```

- `renderFigure(spec, options)` takes FigureScript, JSON text or the parsed value, and never throws on a bad spec.
- `FIGURES_HELP` is what a model is given before it draws ([`HELP.md`](HELP.md), under 7,000 characters);
  `FIGURES_BRIEF` is a few lines for a prompt that only needs to say drawing is possible.
- `normalise(spec)` gives the spec in the format's own strict form; `checkSpec(value)` checks one against the
  schema; `FIGURE_SCHEMA` is the schema.
- `mount(element, figure)` from `figurefactory/mount` shows a figure in a page, plays its steps and lets a 3D one be
  turned. `figure` is a result of `renderFigure`, or a spec (text is always read as a spec). SVG as text is never
  mounted: the player takes only what the engine wrote, checks it against the list of elements and attributes
  the engine writes, and refuses anything else whole.
- Options: `maxWidth`, `theme` (`light`, `dark`), `step`, `stepsAsPanels`, `id`, and `print` for paper: a figure
  drawn with nothing a PDF converter commonly drops (no filter, no `paint-order`).

- `createFigures({ kinds, library })` gives an engine that also knows kinds of figure from add-ons, with the same
  functions. See [add-ons](docs/add-ons.md). [`figurefactory-chess`](packages/chess/README.md) is one: chessboards on which
  the moves of a game are played.

No runtime dependencies. Nothing in a spec is run or becomes markup: it is parsed as data, validated against closed
lists and hard limits, and all text is escaped.

Every input is bounded. A spec is at most 200,000 characters, as text or as a value. One render has one budget of
work and of output: a figure's steps are drawn as eight panels at most (six of a 3D figure), a crowded 3D scene is
shaded more coarsely, and no figure is more than 3 MB of SVG. `node scripts/worst.ts` times the costliest specs the
limits allow.

**Messages are text.** Errors, warnings and notes quote the spec (a key, an id, a label, cut to 40 characters).
Show them as text, never as HTML, and do not hand them to anything that interprets them.

## PNG

For a host that can only show a picture, the optional package `figurefactory-png` (in
[`packages/png`](packages/png)) makes a figure a PNG, locally and offline. The core does not need it and does not
import it.

```ts
import { renderPng } from "figurefactory-png";

const result = await renderPng(spec, { theme: "dark", scale: 2 });
if (result.ok) {
  result.png; // the bytes of a PNG file, `scale` times the figure's size (missing if it took too long)
  result.notes; // the same notes as renderFigure gives, and result.svg the SVG it was made from
} else {
  result.errors;
}
```

- `renderPng(spec, options)` takes the options of `renderFigure` (`theme`, `maxWidth`, `step`, `stepsAsPanels`,
  `print`), `scale` (image pixels per CSS pixel: 2 by default, from 0.25 to 4) and `timeout` (10,000 ms by default,
  30,000 at most). It never throws or rejects. A host that draws for a model, like the MCP server, sets the timeout
  itself and does not let the model choose it.
- `toPng(result, { scale, timeout })` makes a PNG of a result `renderFigure` already gave. It takes only an SVG the
  engine could have written: the elements and attributes it writes, and no more of anything than it writes.
- The pixels are made in a process apart, so the caller's event loop is never held. A picture that takes longer than
  `timeout`, or more than 1.5 GB of memory, is stopped: the result has the SVG and no PNG, and a must-fix note says
  why. The process ends with its caller.
- An image has 8 million pixels at most: a figure that would be larger is made at a lower scale, and the notes say so.
- It draws with [resvg](https://github.com/yisibl/resvg-js) and sets text in Liberation Sans, which it brings, so a
  PNG looks the same on every machine and no label is wider than the engine measured it. A character that font lacks
  is drawn from the system's fonts; one no font has is drawn as a box, and the notes say so. Why these, and their
  licences: [`docs/decisions.md`](docs/decisions.md).

Until the first release, install the core and the PNG package from GitHub, both at the same tag, with pnpm, the
core first: the PNG package needs the core beside it and does not fetch it.
`pnpm add "github:mixedbits/figure-factory#<tag>"`, then
`pnpm add "github:mixedbits/figure-factory#<tag>&path:/packages/png"`.

## MCP server

For a model in a harness that speaks MCP, `figurefactory-mcp` (in [`packages/mcp`](packages/mcp)) is a local
server over stdio with two tools: `draw` takes a spec and gives back the picture as a PNG, the engine's notes and the
paths of the saved SVG and PNG; `figure_help` gives one kind's instructions and, with a `subject`, how textbooks
draw that subject's figures. It listens on nothing, makes no network request and writes only into the directory it
is given. Setup for each harness is in its [README](packages/mcp/README.md).

`helpFor(kind)` in the core gives the same one-kind instructions (`HELP_KINDS` lists the kinds), for any host, and
`recipeFor(subject)` the same recipes ([`RECIPES.md`](RECIPES.md); `RECIPE_SUBJECTS` lists the subjects: chemistry,
biochemistry, biology, physics, earth science, math, computing). They are not part of `FIGURES_HELP`.

## The format, and what may change

The format is **version 1** and is fixed: [`SPEC.md`](SPEC.md) lists every key and every name, and
[`schema/figure.v1.schema.json`](schema/figure.v1.schema.json) is its JSON Schema (draft 2020-12).

A spec may say `"version": 1`; one that says nothing is version 1.

**The compatibility rule.** Within version 1 the format only grows: a new type, a new optional key, a new name in a
closed list, a limit that is raised. A spec that is valid stays valid and keeps its meaning, and what it draws
changes only by polish. Anything that breaks that (a key or a name removed or renamed, a meaning, a unit or a
default changed, a reference form changed) is version 2, which a version 1 reader refuses with a message that says
which versions it reads.

Frozen in version 1: the type names; the key names; the shape of every value; the members of every closed list; ids
(letters, digits, `_` and `-`); the ways one thing names another (`"from>to"`, `"id.top"`, `"id.+-+"`); the 0–100 box of an illustration, with y down;
the axes of a 3D figure (x toward the viewer, y to the right, z up); angles in degrees, anticlockwise; the defaults.

The reader is lenient where the schema is strict: it reads other spellings, mends common slips in the JSON, ignores
a key it does not know and leaves out what it cannot read. `normalise` gives the strict form of what it read: the one
reader writes it down as it reads, so the strict form draws exactly the same picture. The other spellings are a
convenience outside the contract; [`SPEC.md`](SPEC.md) says what is guaranteed.

A copy of the schema is a snapshot: the schema grows with the format, so a host must not use an old copy to turn a
spec down. Warnings never call for another round with the writer; only a refusal or a must-fix does.

## Checking an implementation

[`conformance/`](conformance) holds every example, every spec a model wrote in the live runs, and cases written to
be wrong in one way, each with what is expected of it. [`CONFORMANCE.md`](CONFORMANCE.md) says how to run it.

## Working on it

The browser checks need a Chromium that Playwright installed: `pnpm exec playwright-core install chromium` once.

```
pnpm test          unit tests, the schema against the reader, the conformance suite
pnpm typecheck
pnpm build         compiles to dist/; commit what it changes
pnpm bench         median draw time of every example
pnpm mount-test    the player in a real browser
pnpm run help      writes src/help.ts from HELP.md (plain `pnpm help` is pnpm's own)
pnpm run schema    writes schema/figure.v1.schema.json from the format's tables
pnpm run spec      writes the tables of SPEC.md
pnpm conformance   runs the suite; `-- --write` records a change that is meant
pnpm png-check     PNG output against Chromium's pictures, its times, and the worst cases' time and memory
```

Pictures the scripts write (`scripts/shots.ts`, `scripts/motion.ts`) go to `out/`, which is not committed. How to
work on the repository is in [`AGENTS.md`](AGENTS.md); the roadmap is in [`PLAN.md`](PLAN.md).

## Licence

Apache-2.0. See [`LICENSE`](LICENSE) and [`NOTICE`](NOTICE).
