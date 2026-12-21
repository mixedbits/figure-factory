# Recipes

How good textbooks draw each subject's figures, as patterns. Name a material for real things and a colour for
things that carry meaning; say the meaning in a label or the caption too.

## Chemistry

- Energy profile: `plot`, energy up, reaction progress across. Reactants a plateau on the left, products on the
  right (lower if exothermic), the transition state the peak. A catalyst lowers only the peak: a second curve.
- Particles in solid, liquid, gas: `illustration` `panels`, one box each; same particle size in all, only spacing
  and order change. Use `repeat` with `in`.
- Apparatus: `illustration` side view; vessels `glass`, liquids `water` or `fluid`, stands `metal`, heat `fire`.
- Structural formulas: `molecule` from SMILES (skeletal: carbons are corners, OH and NH₂ written). Mark a group
  with `atoms` (`label`, `color`). A reaction is `"A.B>>C.D"`, its conditions in `conditions`.
- Shape in space (VSEPR, bond angles, bent water, pyramidal ammonia, tetrahedral carbon, a puckered ring):
  `molecule` with `"view":"3d"`, a ball-and-stick model the engine builds from the SMILES, hydrogens and colours
  included; skeletal for connectivity, functional groups and reactions. Say the angle in the caption.
- Trends (radius, boiling point): `bar` or `line`.
- Mistakes: a catalyst changing ΔH; gas particles drawn bigger; red and blue used for anything but O and N.
- Not yet: Lewis structures, wedge and dash bonds, curved-arrow mechanisms, the periodic table.

```json
{"type":"plot","title":"Exothermic reaction","xLabel":"Reaction progress","yLabel":"Energy",
 "functions":[{"label":"Uncatalysed","expr":"1-x/10+3*exp(-(x-5)^2)"},
              {"label":"Catalysed","expr":"1-x/10+1.5*exp(-(x-5)^2)"}],"domain":[0,10]}
```

## Biochemistry

- Pathway: `flow` (`direction` `right`), metabolites as nodes, enzymes as edge labels, cofactors in the node's
  `note` (ATP → ADP). Cycles (Krebs, Calvin): `state`, one node per intermediate, in order.
- Signalling cascade: `flow` down; an inhibition is an edge labelled "inhibits", never a plain arrow.
- Membrane: `illustration`, outside on top, cytoplasm below, both labelled. The bilayer is a `band` of
  `membrane`; proteins span it as `blob`s of `purple` or `teal`; sugars only on the outer face. Transport as
  `flows` from high to low concentration; say "ATP" in an active pump's label.
- Enzyme and substrate: `illustration` with `steps` (`move` the substrate into the site). The enzyme comes out
  unchanged.
- Small molecules (amino acids, sugars, bases, drugs): `molecule` from SMILES; mark the α carbon or a group with
  `atoms`. A hydrogen bond: write that H as `[H]` and join it to the N or O with `interactions`; with
  `"view":"3d"` join the two O or N atoms and the bond is drawn from the hydrogen, straight. 3D for shape and
  H-bonding, skeletal for structure.
- Kinetics (Michaelis–Menten): `plot` or `scatter`, rate against [S], Vmax and Km in labels or the caption.
- Mistakes: membranes with no sides named; an inhibitor drawn as an arrow; enzymes used up.
- Not yet: ribbon protein structures, the DNA helix, SBGN symbols. Describe them or use a host's own tool.

## Biology

- Organ in section (heart, kidney, eye, leaf, skin): `illustration`, `cut: true` on the sectioned body. Draw the
  organ as one outer wall (`muscle`, `tissue`, `leaf`), then the cavities inside it, each with `in` the wall.
  Vessels and ducts go before the wall in `parts`, so they pass behind it and enter it.
- Front view: the subject faces you, so its right is on your left. A heart: right atrium and ventricle on your
  left, the left ventricle the larger, the septum the wall between them.
- Blood: material `red` rich in oxygen, `blue` poor in oxygen (the pulmonary artery is `blue`, the pulmonary veins
  `red`); never `fluid`. Flow arrows in the same colours, kept inside the chambers and vessels.
- Other colours: nerves `yellow`, bone `bone`, fat `fat`, muscle `muscle`, chloroplasts `leaf`, nucleus `purple`.
- Cell: membrane outside, organelles to scale (the nucleus the largest); a plant cell has a wall, a vacuole and
  chloroplasts. Cycles (cell cycle, life cycle): `state` in order, or `panels`.
- Labels: the key structures only (a heart: chambers and main vessels), fewer for a narrow screen. Name the view
  in the subtitle.
- Mistakes: chambers as separate balls; vessels floating beside the organ; left and right swapped.
- Not yet: body outlines, phylogenetic trees, pedigrees. A Punnett square is a table.

## Physics

- Free-body diagram: `solid`, a `box` or `sphere`, forces as `vectors` from it, lengths in proportion, labelled
  F_N, F_g, T, f. Only forces on the object; no velocity.
- Incline: `wedge` with the object `on` it; `dir` `normal` and `uphill`; `angles` for θ.
- x–t, v–t, a–t: separate `line` or `plot` figures, time across with units, one time range.
- Waves: `plot` (`sin(x)`), wavelength and amplitude labelled; travelling: beads in `motion`, bead k
  `"move":[0,"4*sin(2*pi*(t-k/12))"]`.
- Machines (`illustration`, `motion`): pendulum bob `"turn":"25*cos(2*pi*t)","about":"pivot"`, string a `link`;
  crank `"turn":"-720*t"`, rod a `link` pin to piston, piston `"slide":[0,1]`; rocker `"swing":"pivot"`; valves by
  `step`; `phases` per stroke; gas `set` `sky`, `air`, `fire`, `ash`.
- Forces, when no formula gives the motion (bounce, roll, collision, spring, wide swing, drag): bodies
  `"mass"`, `"velocity"`, `bounce`, `friction`; floor `"fixed":true`, a ramp a fixed `poly`; balls roll (`fuse` a bar
  to show it); a spring a `link` with `"stiffness"`.
- Colours: one per quantity (forces `dark`, velocity `teal`); `red` and `blue` only with a + or − sign beside.
- Mistakes: forces the object exerts; a "force of motion"; equal arrows for unequal forces.
- Not yet: circuits, ray diagrams, field lines: use words.

```json
{"type":"solid","title":"Forces on a resting crate","solids":[{"id":"b","box":[1,1,1],"material":"wood","label":"Crate"}],
 "vectors":[{"from":"b","dir":"up","length":1.5,"label":"F_N"},{"from":"b","dir":"down","length":1.5,"label":"F_g"}]}
```

## Earth science

- Layers of the Earth: `solid` sphere, `cut` `octant`, `layers`: inner core `yellow`, outer core `orange`, mantle
  `lava`, crust `brown`; depths (km) in labels; say the crust is drawn thicker than it is.
- Plate boundary, volcano, strata: `illustration` section; ground as `band`s of `rock`, `soil`, `sand`; magma
  `magma`; sea `water`; oldest layer at the bottom. At a convergent boundary the denser oceanic plate sinks.
  Motion as `flows` on each plate, opposed or apart.
- Water cycle: a landscape `illustration`, `flows` for evaporation, condensation, precipitation, runoff,
  infiltration and groundwater, each labelled. Include storage (ocean, ice, ground), not one loop.
- Rock cycle: `flow` network of igneous, sedimentary, metamorphic, magma, sediment; processes on the edges.
- Atmosphere: `illustration` `band`s by height, or `line` of temperature against altitude.
- Colours: water `water`, ice `ice`, magma `magma`, plants `leaf`, soil `soil`; warm `red`, cold `blue` only for
  temperature or fronts.
- Mistakes: equal layer thicknesses unsaid; the continent sinking; a water cycle with no groundwater.
- Not yet: weather maps with front symbols, isobars, contour maps.

## Math

- Functions: `plot`, each `functions` entry with its own label; pick `domain` and `range` that show intercepts,
  turning points and asymptotes. Name key points in the caption.
- Calculus: `plot` with `steps` (show one function, then another); f and f′ as two figures on one domain.
- Statistics: `histogram` (bins over numbers, state the width), `bar` for categories (from zero), `scatter` with
  `trend`, `pie` only for parts of one whole. No dual axes.
- Geometry in 3D: `solid` with `dims`, `angles`, `hidden` for dashed far edges, `net`, `"views":"three"`.
  Vertices as `points` with capital letters.
- Probability tree: `flow` `right`, probabilities on edges, outcomes at the leaves.
- Colours: one per object, kept the same across figures; leave them out when nothing differs.
- Mistakes: a figure that looks like it shows a property the problem does not give; unlabelled points.
- Not yet: 2D constructions with tick and arc marks, shaded areas, Venn diagrams, number lines, box plots.
  Where the host has its own graph, geometry or number-line blocks, use them for those.

## Computing

- System design: `architecture`; nodes by `kind` (they get their look from it), `groups` for tiers or trust
  boundaries, every edge labelled with what flows (HTTPS, events, rows). Data left to right.
- Request over time: `sequence`, callers left, calls `sync`, answers `reply`, fire-and-forget `async`.
- State machine: `state`, an edge from `"*"` for the start, to `"*"` for an end; events on the edges.
- Algorithm or process: `flow`, `start`, `decision` (a question), `end`; yes and no on the edges.
- Load, latency, cost: `bar` or `line`.
- Colours: leave them out; `kind` and groups carry the meaning. Name one only to mark a failing or new part.
- Mistakes: unlabelled edges; control and data flow mixed (use `kind` `data` or `async`); more than 12 nodes.
- Not yet: arrays, linked lists, trees and ER diagrams as their own layouts; a `flow` or a table is close.
