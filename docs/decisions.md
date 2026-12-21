# Decisions

Choices that shape the repository, with the reasons and what was weighed against them. The roadmap is in
[`PLAN.md`](../PLAN.md).

## The MCP server's library (2026-12-19)

**Decision.** The MCP server (`packages/mcp`) uses the official MCP TypeScript SDK's v2 server package,
`@modelcontextprotocol/server` 2.6.0 (**Apache-2.0**), pinned exactly. It brings its own core
(`@modelcontextprotocol/core`, Apache-2.0), `zod` (MIT) and `@opentelemetry/api` (Apache-2.0). Its low-level `Server`
is used with the tools' JSON Schemas written by hand, so every argument reaches the server's own checks as it was
sent (v2 marks `Server` deprecated in favour of `McpServer`, whose `registerTool` validates arguments against a schema
before the handler sees them, but documents and keeps it for servers that do their own dispatch). The server is connected to a `StdioServerTransport`, as with v1, so it serves the protocol revisions v1 served
(2024-10-07 to 2025-11-25), and a client that negotiates the revision falls back to one of them.

**The notices of what v2 compiles in.** v2's published files have other libraries compiled into them, without
their licence texts: in 2.6.0, ajv 8.18.0, ajv-formats 3.0.1, json-schema-traverse 1.0.0, fast-deep-equal 3.1.3 and
`@cfworker/json-schema` 4.1.1 (MIT), fast-uri 3.1.9 (BSD-3-Clause), json-schema-typed 8.0.2 (BSD-2-Clause, in the
type declarations), content-type 1.0.5 (MIT), the bundler's runtime helpers (rolldown 1.0.0-beta.57, MIT, with
what they derive from rollup and esbuild, MIT), and Standard Schema's interfaces (`@standard-schema/spec` 1.0.0, MIT),
which the SDK's sources say they vendor and which end up in the server's type declarations. A bundle redistributes them, so FigureFactory supplies their texts:
`scripts/licenses/mcp-sdk-bundled.sh <version>` finds each library by the build paths the published files keep (in
their source maps and region comments), checks its version against the SDK's lockfile at the release's tag, copies
its licence text from its npm package (or, for `@cfworker/json-schema`, whose package ships none, from its repository
at the release's tag), searches the published files for "vendored from", "adapted from", "ported from" and "copied
from" and attributes each note through a table in the script (stopping on one it can't attribute), stops on a licence
off the allowlist, and writes `scripts/licenses/mcp-sdk-<version>-bundled.md`.
Its SHA-256 is recorded under `bundled` in `scripts/notices.json`, with the SDK packages' published files under
`packages`; `pnpm run notices` fails any package or bundle that holds one of those files (known by its digest, under
any name) or an SDK v2 package without that notice, and `--write` copies it into a bundle's `licenses/`. A new SDK
version means running the script again, reviewing its diff and recording both. The check sees packages by their
folders and their files' digests; if a bundler that merges packages into one file is ever used, the merged packages'
notices have to be generated and carried by hand the same way.

**The SDK's documentation is CC-BY-4.0.** The SDK's licence file puts its code under Apache-2.0 (with MIT for older
contributions not yet relicensed) and its documentation under CC-BY-4.0, so the `README.md` of each SDK package is
CC-BY-4.0. The READMEs are kept in bundles: the notices check holds every third-party package to its files exactly as
published, which leaving files out would weaken, and CC-BY-4.0 allows redistribution with attribution, which an
unmodified README beside the SDK's licence and a notice naming the licence and its address give. CC-BY-4.0 is allowed
for documentation only: `scripts/notices.ts` accepts it when a package's licence file names it (and requires the
bundle's notices to say so, with <https://creativecommons.org/licenses/by/4.0/>), never as a package's licence, and
fails any other Creative Commons licence a licence file names.

**Weighed.** v1 (`@modelcontextprotocol/sdk` 1.32.3, MIT), used until this change: it installs each library as a
package with its own licence, which the notices check reads, but it is maintained with fixes only until about
2027-01-27, and it brings express, hono, cors and some 90 small packages that a stdio server never runs. On
darwin-arm64 the bundle went from 97 runtime packages and 3,897 files (26.5 MB of files, 36 MB on disk) on v1 to 9
packages and 1,829 files (26.3 MB, 30 MB on disk) on v2. Serving the 2026-07-28 revision too (v2's `serveStdio`) is
left for later: today's harnesses speak the 2025 revisions, and only a client pinned to 2026-07-28 would need it.

## PNG output: the rasteriser, the font and the package (2026-12-19)

**Decision.** PNG output is a package of its own, `figurefactory-png` in `packages/png` (a pnpm workspace in this
repository). It turns the engine's SVG into a PNG with **resvg-js** (`@resvg/resvg-js` 2.6.2, native, **MPL-2.0**)
and sets every text in **Liberation Sans** (2.1.5, **SIL OFL 1.1**), which it bundles. The core keeps no runtime
dependencies.

**For the owner to confirm: the rasteriser is MPL-2.0.** It is a weak, file-level copyleft. As it is used here
(a dependency installed from the registry, unmodified, called through its published interface) it asks nothing of
this repository's code, which stays Apache-2.0: MPL-2.0 §3.3 allows a larger work under other terms, and MPL-2.0
and Apache-2.0 are compatible. What it does ask, only if someone distributes resvg-js's own files (for example a
bundled single-file build of the MCP server): keep its licence notice and say where its source is. A modified
resvg-js would have to be published under MPL-2.0. No LGPL or GPL code is used.

### The rasteriser

| Candidate | Licence | Kind | Install | SVG the engine writes | Speed | Verdict |
|---|---|---|---|---|---|---|
| **@resvg/resvg-js** | MPL-2.0 | native (Rust, prebuilt) | about 4 MB: one binary for the platform | everything: gradients, masks, clip paths, patterns, `use`, `feDropShadow`, `feGaussianBlur`, `paint-order` | an example in 15–90 ms at scale 2 (diagrams more, below) | **chosen** |
| @resvg/resvg-wasm | MPL-2.0 | WebAssembly | 2.4 MB | the same engine, byte-identical PNGs | 3–5 times slower, measured (a flowchart 870 ms against 175 ms) | used beside the native build to set text in the system's fonts as outlines (below); not a fallback yet |
| sharp (librsvg) | Apache-2.0, but its prebuilt libvips and librsvg are LGPL-3.0 | native | about 20 MB | good | fast | rejected for the LGPL |
| @napi-rs/canvas, skia-canvas | MIT | native (Skia) | about 30 MB | Skia's SVG module; not measured | – | larger, and its SVG support is narrower than resvg's |
| canvg with node-canvas | MIT, Cairo LGPL | native build | large | filters partly | – | rejected |
| a headless browser | various | a browser | over 100 MB, seconds to start | exact | slow to start | only for the tests that compare against one |

resvg-js publishes prebuilt binaries for macOS (x64, arm64), Linux (x64 and arm64, glibc and musl; armv7), Windows
(x64, ia32, arm64) and Android, so nothing is compiled on install and no browser is needed. It works offline. It reads
the font files it is given and nothing else: never the system's whole font list (`loadSystemFonts` is off).

### The font

The engine measures text with a table of advance widths: for each character, the widest of the fonts its stack may
resolve to (`src/widths.ts`). Whatever sets the text must be no wider, or labels run out of their boxes. Measured in
Chromium the same way the table was made:

| Font | Licence | Against the table |
|---|---|---|
| **Liberation Sans** (regular, bold) | OFL 1.1 | no character wider; a sample sentence 2.6% narrower |
| Inter (regular, medium, semibold) | OFL 1.1 | 49–75 of the 95 ASCII characters wider; up to 4.6% wider over a sentence |

Liberation Sans has Arial's widths by design, and Arial is in the engine's stack, so it is never wider. Its look is
close to the browser's on Windows and Linux; on a Mac the browser shows SF Pro, which differs in the shapes of the
letters, not in where the text goes. The fonts are bundled unmodified (an OFL font that is changed, a subset
included, must drop its reserved name), so the PNG is the same on every machine. 1.2 MB for three faces: regular,
bold and italic; the engine's weight 500 is set in the regular face and 600 in the bold. When a text has a character
Liberation Sans lacks (CJK, Thai, Arabic…), the package lists the system's font files once a process (only their
character tables are read; 3,000 files at most, about 130 ms on a Mac) and hands resvg the few that have the
characters. The native build reads a font file again for every text it sets, which for a CJK font of 20 MB took
28 s for a dense diagram; so such a figure's text is first set as outlines by the WebAssembly build, which takes fonts
as bytes, and then drawn by the native build: within 1.2 times the time of the same figure in Latin text, and the
same pixels (0.003% differ). A colour emoji font made of pictures (Apple's, most Linux systems' Noto) is one resvg
draws nothing from, so an emoji there is drawn as a box; a character no font has is drawn as a box too, and the
notes say which.

### What is drawn, and how long it may take

`toPng` takes a result from anywhere, so the SVG in it is read before resvg sees it: by a small tokenizer, one pass
over the text, with no document type, entity, processing instruction, CDATA section or prefixed name of any kind.
Every element and attribute must be on the list the engine writes from (`WRITTEN_SVG`, which the player mounts by
too), and every reference must be to an id in the figure. Every size is in the figure's own units
(`userSpaceOnUse`, all the engine writes; a pattern always says so). The figure's `viewBox` must be exactly its size, and a
figure within it (a panel of its steps) stands only on the figure itself. Every quantity that sets the cost of drawing
must be within two to four times what the engine writes at the most over 650 figures, the worst the limits allow
among them (in brackets):

| Quantity | Bound | The engine |
|---|---|---|
| elements | 60,000 | 20,267 |
| elements drawn, each `use`, mask and pattern counted again where it is drawn | 100,000 | 35,862 |
| depth | 16 | 8 |
| layers open at once | 10 | 5 |
| filters, masks and clips, opacities drawn | 16, 2,500, 5,000 | 8, 848, 1,920 |
| enlargement, multiplied down every chain of transforms, panels and references | 4 | 1.84 |
| blur, stroke width, text size | 20, 120, 64 | 9.3, 47.6, 22 |
| dashes drawn (each dashed path's length, its curves by their control polygons, over its pattern) | 300,000 | 75,394 |
| pattern tile | 4 to 256 | 18 to 96 |
| `pathLength` | 400 | 100 |
| any number | 60,000 | 20,158 |

`pnpm png-check shape` measures the engine's figures against these.

The pixels are made in a few processes apart (up to four), started when first needed. The caller's event loop is
never held. Each process does the work in a worker thread and keeps watch from its main thread: it ends itself when
its caller goes (it was killed, or ended), when a picture runs past its time, and when it holds more than 1.5 GB
(looked at every 25 ms); its JavaScript heap is held to 256 MB. A picture's time starts once its process has started
and loaded resvg. Finding the system's fonts has its own time (20 s; the first time a process needs them it lists
them), apart from the picture's `timeout` (10 s by default, 30 s at most). A picture not made in its time, or that
needed too much memory, gives the SVG with a must-fix note and no PNG; one that waited for a busy process, or for the
fonts, gives the SVG with a note that does not blame the figure.

### The package

A second package rather than an optional peer dependency of the core behind `figurefactory/png`: the core's
manifest stays free of any dependency, even an optional one, and the plan already makes the rasteriser and the MCP
server packages of their own (FE11). `figurefactory-png` has the core as a peer dependency, so a host has one copy
of the engine.

## Every bundle carries its notices, and the release skill enforces it (2026-12-19)

**Decision.** Whatever FigureFactory ships, a package on npm or a downloadable bundle (the MCP server's first, apps
later), carries FigureFactory's `LICENSE` (Apache-2.0) and `NOTICE`; when it holds resvg-js (MPL-2.0), the MPL-2.0
text and where resvg-js's source is; when it holds resvg-js's native binary, the notices of the Rust crates, the
Rust standard library and mimalloc built into it, which resvg-js's packages lack
(`scripts/licenses/resvg-js-<version>-crates.md`; the same for resvg-wasm's WebAssembly binary when one ships); when it holds the bundled Liberation Sans (SIL OFL 1.1), the OFL
text. MPL-2.0 and OFL files ship unmodified: each MPL-2.0 package's files are checked against those it was
published with, and no MPL-2.0 dependency may be patched. `pnpm run notices` (`scripts/notices.ts`) checks this,
writes a bundle's `THIRD-PARTY-NOTICES.md` and `licenses/`, and holds the fonts and the full licence texts to their
upstream checksums (`scripts/notices.json`); the release skill (`.claude/skills/release/SKILL.md`) runs it, and a
release does not ship while it fails. Runtime dependencies are limited to MIT, ISC, BSD-2-Clause, BSD-3-Clause,
Apache-2.0, 0BSD and MPL-2.0 (with its notice); GPL, LGPL, AGPL, UNLICENSED and unknown licences fail. The Rust crates built into resvg-js's binary are held to a list of their own, the licences they actually
carry (`scripts/licenses/about.toml`): MIT, Apache-2.0, MPL-2.0, BSD-2-Clause, BSD-3-Clause, ISC, and also
Unicode-3.0 and Zlib, two permissive licences that only ask for their notice, which the crates file carries.

## Subject recipes, and the colours nothing names (2026-12-19)

**Recipes.** A model draws a subject's figures better when it knows how textbooks draw them: the heart seen from
the front with its right side on the viewer's left, blood coloured by oxygen, forces drawn from the object they act
on. That knowledge is per subject, and most figures need one subject, so it is kept out of `FIGURES_HELP` (which
every figure pays for) and given one subject at a time: `recipeFor(subject)`, and `figure_help` with a `subject`.
Each recipe is a pattern (which kind, which materials, which conventions, which mistakes), never a picture to copy,
and says what the engine cannot draw yet so a model does not fake it.

The recipes restate, in their own words, conventions that are common to textbooks and standards: IUPAC's
recommendations for drawing structures and curved arrows, SBGN's process notation, NOAA's weather-map symbols,
USGS's material on plate boundaries and the water cycle, the FGDC standard for geologic maps, CPK atom colours,
the Okabe–Ito colour-blind-safe palette, and common practice in introductory physics, anatomy, statistics and
computing texts. No sentence is copied from any source.

**Colours.** A spec that named no colour came out mostly blue: services and APIs were blue cards, every state a
blue pill, every solid `sky`. Worse, a cache was red beside a blue service, and red with blue means something in
science (blood rich and poor in oxygen, warm and cold fronts, + and −, hot and cold, oxygen and nitrogen atoms),
so a reader looks for a meaning that isn't there. Now, when nothing is named:

- an architecture or sequence role keeps its own hue, but none is red or blue, and roles that often sit side by side
  stay apart to a colour-blind eye (services teal, databases indigo, caches pink, gateways violet);
- states share one calm accent, teal, or take their group's hue, so states that belong together match;
- solids take one calm material per shape, in the order sky, yellow, teal, pink, purple, green, orange, grey,
  skipping any another solid names. Sky stays first, so a figure of one solid looks as before.

Named colours and materials are untouched, and nothing in the format changes. Charts keep their series order: it is
already checked for colour-blindness, and red comes fifth. An illustration's part with no material stays `grey`: a
picture of a thing should be in that thing's materials, which the help now asks for.

## Molecules: SMILES in, a layout of the engine's own (2026-12-20)

**Decision.** A `molecule` is written as a SMILES string, and the engine reads it and lays it out itself
(`src/molecule/`), with no library: the reader, the ring perception, the Kekulé form, the hydrogens and the flat
layout are written for this engine from the notation's published description and from how textbooks draw skeletal
formulas, and no code is copied or ported from a cheminformatics toolkit.

**Why SMILES.** Models know it: most molecules a lesson needs have a SMILES a model can write from memory, and one
string says the whole structure, so a spec cannot place an atom badly. Coordinates in the spec would ask a model for
what it does worst, and would let it draw a ring that is not one.

**Why our own.** The core has no runtime dependencies and reads no file, so a toolkit could not be a dependency of
it; the toolkits that lay molecules out are large, and some are under licences that would bind what ships with the
engine. What a lesson's figures need is small: the organic subset, brackets, rings, branches, charges, a Kekulé form,
and a layout of regular rings and zigzag chains. Bounds (500 characters, 100 atoms other than hydrogen, branches 16
deep, a budget for the Kekulé search) keep its work small whatever a spec holds.

**What it leaves out.** Stereochemistry is read and not drawn (no wedges: a wedge drawn the wrong way round is worse
than none), as are the directions of double bonds. A large ring or a crowded cage can come out with atoms close
together; the engine says so in a note. The graph is kept apart from the drawing, so a 3D ball-and-stick view can be
built on it.

## Molecules in 3D: a view of the molecule kind, the shape worked out by the engine (2026-12-20)

**Decision.** A molecule's ball-and-stick model is the `molecule` kind with `"view": "3d"` (`"skeletal"`, the
default, is the flat formula). The engine works out the shape from the same graph the skeletal formula is drawn
from (`src/molecule/geometry.ts`) and paints balls and sticks itself (`src/molecule/balls.ts`), with the 3D scenes'
camera, light and turning. Written for this engine; nothing is ported from a cheminformatics toolkit.

**Why a view, not a kind.** It is the same molecule, numbered the same way, with the same marks and interactions:
one key that only adds keeps format v1 and lets a model switch a figure between the two by one word. A `solid`
scene of spheres and rods would ask the model for every coordinate, which is what SMILES spares it.

**How the shape is found.** Each atom's steric number (neighbours and lone pairs, from its valence electrons and
charge) gives the angles round it: 180°, 120° or 109.5°, closed up by lone pairs (104.5° for two, 107° for one), and
the trigonal-bipyramid and octahedral places for five and six, lone pairs first in the equator and opposite each
other. An aromatic atom and a nitrogen next to a double bond are flat. Ring atoms take their polygon's angle in a flat
ring and pucker in a saturated one. Bond lengths come from a table by element pair and order, and covalent radii
otherwise. The atoms start from the flat layout, nudged off its plane, and are moved by projecting constraints in
turn: bonds, angles (as 1–3 distances), flat groups (an atom in its neighbours' plane, the atoms round a double bond
in one plane), straight angles, staggered single bonds between tetrahedral atoms, and atoms that are not bonded
kept apart. A last round with only bonds and angles brings every bond to its length. The rounds are bounded by the
pairs of atoms. A 3D view holds at most 120 atoms, hydrogens included (`MOST_3D_ATOMS`): more is unreadable
as balls and slow to work out, so a bigger molecule (or a bracket atom written with many hydrogens) is drawn skeletal
with a warning. The largest 3D view takes under 100 ms.

**The picture.** Painted far to near (balls, and each bond as two half-sticks in the colours of their atoms), what is
further away faded toward the page; double and triple bonds as two or three thin sticks in the plane of their
neighbours. The first view is the usual camera turned to where balls cover each other least, and not along the
thinnest direction of a molecule of one centre that is not flat (ammonia from above looks flat). The figure is sized to the
ball the molecule turns inside, so it keeps its size as it turns.

**What it leaves out.** Handedness (`@`, `@@`) is not followed: each centre has the right shape but may be the mirror
image, and the engine says so. Rings are not forced into a chair; they settle into a pucker with no clashes. A
reaction is drawn skeletal. Space-filling models and lone pairs drawn as lobes are not drawn.

## Motion over time: formulas sampled when the figure is drawn, the player plays numbers (2026-12-20)

**Decision.** An illustration may carry `motion`: it then moves on its own, again and again (or once), instead of in
steps. Time `t` runs from 0 to 1 over each `period` in seconds, so a formula that comes back at `t = 1` loops without
a jump whatever the period, and `phases` are written as times of the same cycle. The spec names parts and says what
becomes of them, never a frame:

```json
"motion": {"period": 4, "loop": true, "still": 0,
  "parts": {"crank": {"turn": "-720*t"}, "bob": {"turn": "25*cos(2*pi*t)", "about": "pivot"},
            "spark": {"show": [[0.5, 0.54]]}, "gas": {"set": [[0, "sky"], [0.5, "fire"]]}},
  "phases": [{"to": 0.5, "caption": "Intake"}, {"to": 1, "caption": "Power"}]}
```

`move`, `turn` and `grow` mean what a step's do (from where the part was drawn, degrees anticlockwise, a factor),
each a number or a formula of `t`; `about` (an id, `"id.top"` or a point) is what it turns and grows about. `show` is
when a part or a flow is seen; `set` its material from each time on, drawn as a step's change of material is, with a
copy of the part in each material. One object per part was chosen over one per verb (as steps have it) because a
moving part's values belong together, and a model writes one part's motion at a time. A figure with `motion` is not
also played in steps (its `steps` are ignored, with a warning), and one with panels is not played.

**Where the formulas are evaluated.** When the figure is drawn, never in the page. The engine samples every formula
at evenly spaced times (24 frames a second of the cycle, 48 to 192 frames), works out each part's pose in pixels,
and what follows it frame by frame, as the timeline does for a step: the rod of a `link`, a label's leader, what is
clipped inside it. The timeline gets a `loop`: `[POSE, key, 0, period, 0, originX, originY, …one pose a frame]` and
`[FADE, key, t, opacity, …]`. The player turns each into a Web Animations keyframe list played linearly and sets
every animation's time from one clock: playing on, playing one phase and stopping at its end, or held at a time.
So the runtime holds no formula reader and no solver, trusts numbers only (each checked, as a step's are), and a
page that only shows results needs nothing new to be safe. The cost is size: a part that moves takes about 30
characters a frame; the examples' loops are 4 to 15 KB; 24 parts moving, turning and growing over 192 frames take 220 KB. Interpolating
in a straight line between frames is within a pixel at these frame rates for the turns and swings tried.

**The formula reader.** The engine's own, the one `plot` uses (`src/expr.ts`), given the variable to read (`t`), and
with the functions motion needs added for both: min, max, clamp, mod, step, sign, atan2. It reads text into a tree of
closures (one node a character at most), never runs it as code, knows a closed list of names and nothing else, and
refuses nesting past 40. A formula is at most 120 characters. A value that is no number is replaced (0, or 1 for
`grow`) and said as a must-fix with the time where it happened; every value is held to bounds (moves within the
canvas, turns within 100 turns, growth 0.05 to 8), so nothing that is not a finite number reaches the SVG or the
timeline.

**Stills.** The figure as drawn shows `still` (0 by default); with `step: k` the middle of phase k; with
`stepsAsPanels` a lettered panel for the middle of each phase, under its caption, or for four quarters of a cycle
without phases, under their times. A phase's middle was chosen over its end (a step's still) because at a stroke's
end an engine's valves have closed and its flows have gone: the middle shows what the phase is about. Under reduced
motion the player opens still on the first phase and Next and Back show each phase's middle.

**The help.** Motion is a section of its own (`helpFor("motion")`). The whole help has to stay under 7,000
characters, so a section of `HELP.md` may hold details after a `<!-- more -->` line that only that kind's help gives
(`FIGURES_HELP_FULL` in `src/help.ts`); the whole help keeps the essentials and one example. To make room, the tree
shape, a solid's corner points and cut spheres, and `animate` moved below that line in their sections.

**What it leaves out.** Solids and 3D figures do not move over time. A part turned `about` a point turns about where
that point is drawn, not where a moving part has taken it. Flows are shown and hidden, not run. A loop that does not
come back to where it began jumps, with advice.

## Linkages: parts that follow their rods, solved in closed form when the figure is drawn (2026-12-20)

**Decision.** A part under `motion.parts` may `slide` (along a direction `[dx, dy]`) or `swing` (about a part or a
point) instead of having formulas. At each frame it is placed so that a `link` fastened to it keeps the length it
is drawn with while the rod's other end is carried by a part already placed: a crank's pin, or another part that
follows its rod.

```json
"parts": {"crank": {"turn": "-360*t"}, "piston": {"slide": [0, 1]}, "rocker": {"swing": "base"}}
```

A model then writes what a mechanism is (which rod joins what, which part turns), never the geometry of its
motion: the piston's drop formula the first part of this work needed (`r(1 − cos θ) + L − √(L² − r² sin² θ)`) is
gone, and a four-bar linkage, which has no such short formula, can be drawn at all. The rod's length is the one
drawn, so the drawing is the mechanism, as a model or a reader sees it.

**How it is solved.** In closed form, in the engine, frame by frame, on the same evenly spaced times as formulas:
a slider is where a line meets the circle of the rod's reach (a quadratic), a rocker where two circles meet. Each
has two answers; the one nearest the frame before is taken (0 at the first frame, as drawn), so a piston keeps to
its side of the crank and a rocker to its way of closing the loop. A joint is solved once the rod it follows is
carried by a part already placed, so a chain is solved in order whatever order the spec names it in; joints whose
rods only lead to each other are said and left where drawn. Where no answer exists (the rod can't reach), the part
is held where it last was and that is a must-fix with the time. The work is a few arithmetic operations a joint a
frame, at most 24 joints and 193 frames; the player still gets only numbers.

**What it leaves out.** A general solver (several closed loops at once, a part fastened by two rods, a coupler
with a point of its own, gears): what one rod and one degree of freedom a part can't say is still written with
formulas. A gear pair is two `turn` formulas in the ratio of their teeth.

## Physics: bodies under forces, simulated when the figure is drawn (2026-12-20)

**Decision.** A part under `motion.parts` given a `mass` is a body that moves under forces: gravity, springs,
drag, friction and collisions. A part that is `fixed` is something bodies hit (a floor, a wall). A `link` joined
to a body is a rod that keeps its drawn length, or, given a `stiffness`, a spring of its drawn length (or `length`)
with `damping`. On `motion`, `gravity` (m/s², down; 9.81) and `scale` (the figure's units in a metre; 10) say how
the figure's units meet the world's.

```json
"parts": {"floor": {"fixed": true}, "ball": {"mass": 0.5, "velocity": [1.2, 0], "bounce": 0.75}}
```

A model writes what a scene is (what weighs what, how fast it starts, what it hits, what joins what), never where
anything is at any time: a ball bouncing lower each time, two blocks colliding, a damped spring settling, a
pendulum swung wide and a ball slowed by the air have no short formula, and are drawn at all. Units are SI, so a
model can use the numbers of the problem it is drawing; the figure's own units stay 0–100 for where things are drawn.

**How it is simulated.** By a small simulator written for the engine (`src/motion/physics.ts`), no library: steps
of at most a millisecond, landing exactly on the cycle's frames, in the small-steps style of position-based
dynamics. Each step: springs, gravity and drag change speeds; bodies move; rods are put back to their length along
the line they lay on at the start of the step (SHAKE; along the new line a pendulum loses about 2% of its swing a
period at 90°, and with SHAKE none); overlapping bodies are pushed apart; speeds are taken from how far each body
went; then each contact's bounce (the speed they met at, worked out at the moment in the step they touched) and
friction (Coulomb, from how hard they pressed together) change those speeds. A touch slower than gravity gives in
two steps does not bounce, so a ball comes to rest. Springs too stiff, or too damped, for a step to follow are
softened to what it can, with a note; what a step can follow is a body's total over every spring on it, so several
springs on one body are softened together. Drag is taken as a share of the speed, so it never turns a body round.
A step is cut into pieces (at most 64) wherever two bodies could meet within it and would otherwise close by more
than half the sum of their smaller half-sizes, so a fast body never gets past the middle of a thin wall or of
another body; at most 60,000 pieces (or twice the steps) are added to a run, and a body still too fast for them
is said.

Checked against solutions worked out apart, each within 2%: a ball's bounces (each top bounce² of the one before),
two blocks colliding (momentum, and the speeds of a collision of that restitution), a damped spring (the equation
of a damped oscillator, at every sample), a pendulum at 10°, 90° and 150° (the exact period from the
arithmetic–geometric mean; it keeps its swing), and a projectile with drag (fourth-order Runge–Kutta in 10 µs steps).

**The same everywhere.** It uses only + − × ÷ and square roots, which IEEE 754 computes the same on every platform,
in one fixed order; the same spec gives the same frames on every run and platform. The frames are sampled into the
poses formulas give, so the player and the format of the timeline do not change: they still receive only numbers.

**Bounded.** At most 24 bodies (moving and fixed: also the most parts a motion names) and 24 rods and springs; a period of at most 60 s, so at most
60,000 steps; every pose held within reach. The worst case at the limits (15 balls and a floor, 8 springs and 16
rods, 60 s) draws in about 200 ms. A body that leaves the picture is said, with the time.
The figure is not framed to follow it: a body that ends the period more than 30 units outside the drawing (the canvas,
0–100 wide and 60 high, or the parts' own box) is framed only up to the moment it goes past that, unless rods and springs tie it (through other bodies or not)
to something fixed, which always brings it back, and its label fades
out as it does; otherwise one ball with no floor under it framed the drawing to everywhere it fell, and shrank the
rest. 30 units leaves room for what forces hold just past the drawing, a weight hanging low on its spring.
A figure with a body moved by physics is framed no narrower than it is tall, widened about its own middle: a lone
falling ball was framed in a strip as narrow as itself. Not to the canvas's 0–100: a figure drawn away from it would
be framed with empty canvas beside it.

**What it looks like.** A body only travels, so its label goes with it, text and leader as drawn, rather than its
leader stretching across the picture. A figure moved by physics plays once unless `loop` says otherwise: what forces
do does not come back to where it began.

**Spin and slopes (after 0.1.6).** A first version had no spin: it read as lifeless, a ball sliding where it
should roll, nothing on a slope. A circle now has an angle and a turning speed. A touch's friction is an impulse
at the circle's edge, so it changes both the circle's speed and its turn; a circle counts as a disk, three times
as heavy against a push at its edge as against one through its middle, so a disk rolls down a slope at two thirds
of the pace a block slides, and one that skids onto rough ground ends up rolling at two thirds of its speed (both
checked against the exact answers, within 2%). The angle is the pose's rotation, so the player is unchanged;
what is fused to the ball turns with it (a bar across it shows the turn), and its label goes with it upright.
A `fixed` part drawn as a convex `poly` collides as drawn, with circles (the nearest side or corner) and boxes
(the way of least overlap among its sides and the box's own axes); only + − × ÷ and square roots, as before, and
a turn is kept as an angle, never as a sine and cosine. Up to 24 bodies, as many as a motion may name, for a board
of pegs.

**Scale decides how fast it looks.** The simulation is exact in metres, but what a viewer judges is the drawn size:
at the default 10 units a metre, a ball drawn 8 units across is 80 cm wide and takes 1.25 s to fall 7.6 m, which
looks like slow motion. A scene sets `scale` to match what it draws (a ball 7 cm across drawn 7 units: 100); the
help says so, and the scenes `loops/6` and `11` to `13` do (30 to 45, with periods to match: at 50 to 80 the fall looked too fast).

**What it still leaves out.** A box slides and falls but never tips: a stack does not topple. A moving or concave
polygon collides as the box around it, said in a note. A part with no mass and no `fixed` is not in the world. A
rod or spring fastened to a part moved by formulas holds that end where it is drawn. Planck.js or Rapier would add
tumbling boxes; they are not needed for what the plan's cases ask.
