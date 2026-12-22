# Chess: the plan

A chess add-on: a board, a set of good-looking pieces, arrows and marked squares, and moves played
one after another. The rows and what each must show are in [`PLAN.md`](../PLAN.md) (FE20–FE23).

The add-on support (FE20) is built: see [`add-ons.md`](add-ons.md). The board, the pieces, the rules (FE21) and moves in
steps (FE22) are in [`packages/chess`](../packages/chess/README.md). The MCP server draws chess when started with
`--add-on chess` (FE23), and comes without it: the add-on is a download of its own. First released in 0.3.0.

## What it is for

A model explains an opening, a tactic or an endgame, and the reader sees the board. The model writes the moves, which
it knows well. It never places a piece by coordinates or draws one: the board, the pieces, the arrows and the motion
are in the package.

```figurescript
chess "The Ruy Lopez"
moves "e4 e5 Nf3 Nc6 Bb5"
```

These two lines are the whole figure: five moves to step through, each piece sliding to its square, with the last move
marked. Drawing the same as an `illustration` would take a part for every square and piece, and a path for each move.

## An add-on, not a kind of the core

The core stays small and has no runtime dependencies. PNG output and the MCP server are packages of their own, and
chess is one too: `figurefactory-chess`, installed by who wants it.

Today every kind is built into the core: the reader, the drawing, the schema and the help each name `molecule`. There is
no way to add a kind from outside, so that comes first (FE20):

```js
import { createFigures } from "figurefactory";
import { chess } from "figurefactory-chess";

const figures = createFigures({ kinds: [chess] });
figures.renderFigure('chess "The Ruy Lopez"\nmoves "e4 e5 Nf3 Nc6 Bb5"');
```

- **Bound to an instance.** Like `createFigureLibrary`, nothing is registered globally: `renderFigure` on its own does
  what it did, and two hosts in one process don't change each other.
- **First class once added.** The instance's reader, `normalise`, `formatSpec`, `checkSpec`, schema, `helpFor`, steps,
  stills, panels and `mount` all know the kind, as they know the core's own.
- **What an add-on gives:** its type and aliases, its FigureScript rows (its own under its type: `arrow` is already a row of an
  illustration, and means another thing there), its part of the schema, its help, a reader from
  a spec to checked data, a drawing from that data, and what its steps do.
- **What it is held to.** An add-on is code the host chose to install, so it is trusted as any package is. Its output is
  still checked: only the elements and attributes in `WRITTEN_SVG`, the size limit, the work budget, and notes in the
  engine's form. It gets the reader, the theme, text measuring and the marks for motion through one documented entry
  point, `figurefactory/kind`, and not the engine's insides.
- **With a library.** `createFigures({ kinds, library })` takes the named figures of `createFigureLibrary` too, and a template can be of
  an add-on's kind. The MCP server draws through a library, so FE23 needs this.
- **Not installed.** A `chess` spec given to an engine without the add-on is refused, and the error names the package.

## What a spec says

| Row or field | Example | What it does |
| --- | --- | --- |
| `position` | `position "r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3"` | The position to start from, as FEN; the usual starting position without it |
| `moves` | `moves "e4 e5 Nf3"` | Moves played from there, one a step |
| `step` | `step "Develop, and attack e5" moves="Nf3"` | Moves played together under a caption |
| `arrow` | `arrow "f3>e5 c4>f7" color=red` | Arrows from square to square: an idea or a threat, with no move made |
| `mark` | `mark "e5 f7" color=red` | Marked squares |
| `view` | `view black` | Seen from Black's side |
| `squares` | `squares "e4 h8"` | Only the part of the board between two corners |

- Moves are standard algebraic notation (`Nf3`, `exd5`, `O-O`, `e8=Q+`), as models and books write them, or from and to
  (`g1f3`, `e7e8q`), as chess engines do. Move numbers, `!`, `?` and a result are read past.
- Arrows and marks are written the same in a step: `step "The fork" moves="Nxf7" arrow="f7>d8 f7>h8"`. Those outside a step
  are there from the start.
- `moves` comes first, whatever the order of the lines, and the steps play on from where it ends.
- A step may have only
  arrows, to talk about a position before playing on.
- A position that couldn't come up in a game (three pieces for an exercise) is drawn. Moves are played only from one with
  a king each side.
- **A wrong move is a must-fix, never a guess:** `moves: "Nf6" can't be played by White here (move 3)`, with the moves
  that piece could make. The board is drawn up to it. This is where a model errs most, and a wrong board teaches the
  wrong thing.

## Squares and engine moves

The add-on knows the board by its squares, `a1` to `h8`, and works out every place on the page itself. Neither a model
nor a host ever gives a position in pixels.

- Every row that names a place takes squares: `arrow "f3>e5"`, `mark "e5"`, `squares "e4 h8"`.
- A move from a chess engine goes in as the engine writes it: `moves "e2e4 e7e5 g1f3"`, with castling as the king's move
  (`e1g1`) and a promotion with its piece (`e7e8q`). It can stand beside SAN in one line.
- `figurefactory-chess/rules` plays such a move on a position and gives the next one:
  `play(position, "e2e4")` answers with the new FEN and the move in SAN, or with why it can't be played. That is all a
  host needs to pass moves between a chess engine and the board.
- The files and ranks are written at the board's edge, and turn with `view black`.

## The rules

SAN can't be read without the rules: `Nf3` means the one knight that can go there without leaving its king in check. The
package has a small module of its own for positions, legal moves, SAN and FEN, with no drawing in it and no dependency.
It is an entry point of its own, `figurefactory-chess/rules`, so a host can use it without a figure.

It is checked against published move counts (perft), which catch mistakes in castling, en passant, pins and promotion.

It is not a chess engine: it doesn't judge a position or choose a move. Positions are FEN and moves can be from and to, which is
what chess engines read and write, so a host can put one beside it. The result of drawing says where every
square is, so a host can put its own controls over the board. Playing on the board with the mouse
is not in these rows.

## The pieces

One set, drawn for this project: twelve pieces as filled paths, in the engine's flat style, made to be told apart at
28 px a square and to look good at 90. White pieces have a dark edge and Black's a light one, so both stand out on both
colours of square, in the light and dark themes and in print. They are defined once in the SVG and placed with `use`,
which the engine already writes.

Drawn here rather than taken from an existing set for two reasons: the best-known free sets come under several licences,
some of which would bind what ships with them, and a set of our own can match the engine's colours. If ours doesn't come
out well enough, the fallback is an existing set under a permissive licence, checked before use, its notice carried.

**The owner approves the pieces** from a sheet of all twelve, at three sizes and in both themes, before FE21 merges.

## Motion

A piece travels the way it moves in the game. A bishop, a rook, a queen, a king or a pawn slides along its line. A knight
goes in its L, two squares and then one. In castling the king goes first and the rook follows. Only a legal move is
played. A model writes the moves and nothing about the motion, so motion costs it no tokens.

Everything uses what the player has: a move slides its piece, a captured piece fades as the other arrives, castling moves
two pieces, a promotion fades one into the other. An arrow draws itself. The squares of the last move are tinted, and a
king in check is marked. Next, Back and Replay work as for any figure; with reduced motion each step shows its end. Without
the player, the figure is a still after the last move, and `stepsAsPanels` gives a board a step, for print: eight at
most, as for any figure, spread evenly over a longer game.

A chess figure has at most 40 steps, which is the most the player plays: each move of `moves` is one, and a `step` is one
however many moves it has (at most 40, and 200 in all). When `moves` has more than there is room for, each of its steps
plays a whole move of both sides, or more: a model never has to send a long game twice. Measured on 2026-12-22: 33 moves in 33 steps, a whole game, are
158 characters to write, 28 KB of SVG and 2 ms to draw, so the 20 steps of other figures would save little here. A caption may be 320 characters long, since
it is the lesson; a longer one is cut, with advice that says so.

## What it costs a model

- The two lines above are under 60 characters. A position with an arrow and two marked squares is under 150.
- Measured on 2026-12-22 with `o200k_base`: the ten figures in [`packages/chess/examples`](../packages/chess/examples) are
  783 tokens. The same boards as `illustration`s, with plain discs for pieces, no arrows and only the first 20 steps, written by a
  program as the engine's own shortest FigureScript, are 3,224: 4.1 times as many, for less.
- `chess`'s section of the help is under 1,500 characters (other kinds have up to 3,500) and is sent only when the add-on is
  turned on. The core's help and brief don't grow.

## Left out

A chess engine, playing on the board, clocks, whole PGN files with variations, other variants, a 3D board, and more
than one set of pieces. Each can come later without changing a spec written for these rows.
