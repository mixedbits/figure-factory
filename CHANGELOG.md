# Changelog

## Unreleased

- A drawing can be fixed by its lines: `numberLines` shows them, `EDIT_HELP` tells a model how, and `editLines` puts in only what changed.
- `figurefactory-poker`: `pokerWithBurns` shows the burned cards on every table unless the hand says `burn false`. `poker` is as it was.
- `helpForKinds` gives the help for several kinds at once, and `LAID_OUT_KINDS` names the kinds the engine lays out itself.

## figurefactory 0.3.0, figurefactory-chess 0.3.0, figurefactory-mcp 0.3.0, figurefactory-png 0.3.0 (2026-12-22)

- Kinds from add-ons: `createFigures({ kinds, library })` gives an engine that also knows the kinds it is handed, with
  no global registry. An add-on is written against `figurefactory/kind`. `mount` takes such an engine as `figures`.
  An add-on's step can have `beats`, parts played one after another, and a caption of up to 320 characters.
- The player: a thing that changes the same way more than once in one step plays each change in turn.
- `figurefactory-chess`: a chessboard on which the moves of a game are played in steps, with arrows and marked squares,
  and the rules of chess as a module of their own. A game with more moves
  than there is room for beside its other steps, 40 in all, is grouped by itself.
- The MCP server draws chess when started with `--add-on chess`, once the add-on, a download of its own, is unpacked into
  it. Neither the engine nor the server comes with it, and without the option the tools are as they were.
- In an add-on's kind, a word with signs in it (`Rd8#`, `f3>e5`) needs no quotes in FigureScript. One with an `=` in it
  needs them where a row's first values stand without a name, since `a=b` there names a field.
- A result can say where an add-on's things are in the drawing (`places`).
- A spec of a kind that is an add-on not installed is refused with the name of its package.

## figurefactory 0.2.0, figurefactory-mcp 0.2.0, figurefactory-png 0.2.0 (2026-12-22)

- Write figures in FigureScript, the default output for models. Existing v1 JSON still renders and remains available on request.
- Use whole-number grids, tiled parts, reusable figures and native motion rows to shorten scripts.
- The MCP server teaches FigureScript and supports templates. The PNG package targets core 0.2.0.

- Physics: circles spin and roll. Friction at a touch turns a ball as well as slowing it, so it rolls down a slope
  instead of sliding, and what is fused to it turns with it; its label stays upright. A rod or spring fastened to a
  turning circle stays where it was fastened.
- Physics: a `fixed` part drawn as a convex `poly` (at most 32 corners) is a slope, collided with as drawn. A moving or
  concave polygon collides as its box, with a note.
- Physics: up to 24 bodies, for a board of pegs. The help says to set `scale` so sizes look real.
- Examples: a ball rolling down a ramp into a block, five balls through pegs, and a ball down some stairs.
- Schema: its `$id` is now `https://raw.githubusercontent.com/mixedbits/figure-factory/main/schema/figure.v1.schema.json`,
  after the repository's rename. The old address still serves.

## figurefactory 0.1.6 (2026-12-20)

- Physics: a body that falls away with nothing to stop it no longer grows the layout. One that ends the period more
  than 30 units outside the drawing, and that no rod or spring ties to something fixed, is framed only up to the
  moment it goes: it falls out of view and its label fades out. The note says it leaves and doesn't come back.
- Physics: a figure with a body moved by physics is framed no narrower than it is tall, so a lone falling ball is no
  longer drawn in a narrow strip. The damped spring example is framed wider.

## figurefactory 0.1.5 (2026-12-20)

- Physics: a part given a `mass` moves under forces from where it is drawn, starting at its `velocity` (m/s): it
  falls under `gravity`, is slowed by `drag`, and bounces off other bodies and off parts that are `fixed` (a floor, a
  wall), with `bounce` and `friction`. A `link` from a body is a rod that keeps its drawn length, or a spring with
  `stiffness`, `damping` and `length`; `scale` says how many of the figure's units make a metre. Simulated by the
  engine when it draws, the same on every platform, and played as numbers like any other motion; a figure moved by
  physics plays once unless `loop` says otherwise, and a moving body's label goes with it. Format v1 only gains keys.
- Help: physics in `helpFor("motion")`; the physics recipe says when to simulate and when a formula is enough.

## figurefactory 0.1.4 (2026-12-20)

- Motion over time: an illustration's `motion` moves its parts on their own, again and again or once, each `move`,
  `turn` and `grow` a number or a formula of `t` (0 to 1 over the `period`), with `show` and `set` for when a part is
  seen and what it is made of, and `phases` to walk through with Next and Back or play on. The engine samples the
  formulas when it draws; the player plays the numbers, with Play/Pause and a phase's still under reduced motion.
  Stills: `still`, a phase's middle with `step`, phases as panels. Format v1 only gains keys.
- Linkages: a part that `slide`s along a line or `swing`s about a point follows the `link` fastened to it, kept at
  its drawn length, solved by the engine each frame from the part that drives it: a piston after its crank, a
  four-bar linkage. A rod that can't reach is a must-fix with the time; a part with more than one rod says it follows one.
- Help: a section for `motion`, with details given by `helpFor("motion")`; a section's text after `<!-- more -->`
  is given only by that kind's help. The physics recipe moves waves and machines with `motion`.

## figurefactory 0.1.3 (2026-12-20)

- A new kind, `molecule`: a skeletal formula drawn from a SMILES string, read and laid out by the engine itself (rings
  as regular polygons, fused rings, zigzag chains, heteroatoms with their hydrogens, charges, Kekulé double bonds).
  Atoms can be marked by number with a label or a colour, `interactions` draw dashed bonds such as hydrogen bonds
  between two molecules, and `A.B>>C` draws a reaction with its `conditions` over the arrow. Format v1 only gains keys.
- A molecule can be drawn in 3D: `"view": "3d"` gives a ball-and-stick model whose shape the engine works out from
  the SMILES (VSEPR angles from each atom's bonds and lone pairs, bond lengths by element and order, every hydrogen,
  flat aromatic rings, staggered single bonds, atoms kept apart), in the usual element colours with a key, shaded by
  depth, and turned like a solid. A hydrogen bond between two molecules sets them against each other, straight.
  A 3D view holds at most 120 atoms, hydrogens included; a bigger molecule is drawn skeletal with a warning.
- Normalising a sequence keeps an empty `messages` list, so its `steps` are not read as messages.
- Help: a section for `molecule`; a few lines elsewhere said more briefly to keep the whole help under 7,000
  characters. The chemistry and biochemistry recipes use `molecule` for structures, and its 3D view for shape,
  angles and hydrogen bonds.

## figurefactory 0.1.2 (2026-12-19)

- Subject recipes: `RECIPE_SUBJECTS` and `recipeFor(subject)` give short guidance on how textbooks draw figures in
  chemistry, biochemistry, biology, physics, earth science, math and computing. The MCP server's `figure_help` takes
  a `subject`.
- Default colours: when a spec names none, diagram roles, states and solids of different shapes get distinct
  colours, never an arbitrary red and blue. Named colours and materials draw as before.
- Help: name a `material` for real things and a `color` only for a meaning.

## figurefactory 0.1.1 (2026-12-19)

- A see-through solid's label points at that solid, not at a solid inside it, and stays there while the figure is turned.
- Help: in an illustration y grows downward and anything underground goes below its ground line; a part `in` another
  moves with it in steps.

`figurefactory-png` and the MCP server (`figurefactory-mcp`) are added at 0.1.0, not yet published.

## figurefactory 0.1.0

- First version: format v1, diagrams, charts, illustrations, 3D solids and steps.
